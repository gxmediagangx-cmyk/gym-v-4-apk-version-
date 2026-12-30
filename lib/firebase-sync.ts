'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import { get as rawIdbGet, set as rawIdbSet } from 'idb-keyval';
import { TimeoutCircuitBreaker, withTimeout, withVoidTimeout } from './boot-resilience';
import type { User } from 'firebase/auth';
import { getFirebaseDb } from './firebase';
import { handleFirestoreError } from './firebase';
import {
  OperationType,
  isOfflineNetworkError,
  isPermissionDeniedError,
} from './firebase-errors';
import {
  type AppDataSnapshot,
  type CloudSyncState,
  type DailyStatePayload,
  type SyncStatus,
  decideSignInReconciliation,
  hasCustomLocalData,
  stripUndefined,
  toSafeFirestoreDocId,
} from './firebase-sync-helpers';
import {
  DEFAULT_BOXING_LOGS,
  DEFAULT_BOXING_WORKOUTS,
  DEFAULT_DAILY_ROUTINES,
  DEFAULT_MEAL_SYSTEMS,
  DEFAULT_SETTINGS,
  DEFAULT_WALKING_SESSIONS,
  DEFAULT_WORKOUT_LOGS,
  DEFAULT_WORKOUT_SYSTEMS,
  localDb,
} from './storage';
import { getTodayDateKey, toLocalDateKey } from './export-ai';
import {
  NUTRITION_LAST_RESET_DATE_KEY,
  hasMealSystemProgress,
  resetAllMealSystemsChecks,
  resetMealSystemChecks,
} from './nutrition-helpers';
import {
  buildAutoSavedBoxingLogsAndReset,
  buildAutoSavedNutritionLog,
  buildAutoSavedWorkoutLogsAndReset,
  dedupeLogsByDate,
  dedupeLogsById,
  upsertLogByDate,
  upsertLogById,
} from './auto-save-helpers';
import {
  REMOVED_BOXING_TEMPLATE_ID,
  REMOVED_SAMPLE_BOXING_LOG_ID,
  SPEED_BOXING_WORKOUT_ID,
  reconcileBoxingLogsCleanup,
} from './boxing-helpers';
import type {
  AppSettings,
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  DailyRoutineItem,
  MealSystem,
  WalkingSession,
  WorkoutSystem,
} from './types';

const syncIdbBreaker = new TimeoutCircuitBreaker(30000, 300000);

async function get<T>(key: IDBValidKey): Promise<T | undefined> {
  if (syncIdbBreaker.isOpen()) return undefined;
  return withTimeout<T | undefined>(
    rawIdbGet<T>(key),
    800,
    undefined,
    () => syncIdbBreaker.trip(),
    () => syncIdbBreaker.recordSuccess()
  );
}

async function set(key: IDBValidKey, value: unknown): Promise<void> {
  if (syncIdbBreaker.isOpen()) return;
  return withVoidTimeout(
    rawIdbSet(key, value),
    1200,
    () => syncIdbBreaker.trip(),
    () => syncIdbBreaker.recordSuccess()
  );
}

type PendingOpKind =
  | 'profile'
  | 'settings'
  | 'workoutSystems'
  | 'mealSystems'
  | 'boxingWorkouts'
  | 'dailyRoutines'
  | 'dailyState'
  | 'workoutLog'
  | 'deleteWorkoutLog'
  | 'boxingLog'
  | 'deleteBoxingLog'
  | 'nutritionLog'
  | 'deleteNutritionLog'
  | 'routineLog'
  | 'deleteRoutineLog'
  | 'walkingSession'
  | 'deleteWalkingSession'
  | 'fullSnapshot';

interface PendingSyncItem {
  key: string;
  kind: PendingOpKind;
  docId?: string;
  payload?: unknown;
  queuedAt: number;
}

const LAST_SYNCED_UID_KEY = 'osama_cloud_last_synced_uid';
const LOCAL_MODIFIED_FLAG_KEY = 'osama_local_modified';
const PENDING_BACKUP_RESTORE_KEY = 'osama_pending_backup_restore';

function pendingQueueStorageKey(uid: string): string {
  return `osama_cloud_pending_queue_${uid}`;
}

function lastSyncedTimeStorageKey(uid: string): string {
  return `osama_cloud_last_synced_at_${uid}`;
}

export function markLocalDataModified(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_MODIFIED_FLAG_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export function hasLocalModificationFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(LOCAL_MODIFIED_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function hasPendingBackupRestoreFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(PENDING_BACKUP_RESTORE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearPendingBackupRestoreFlag(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PENDING_BACKUP_RESTORE_KEY);
  } catch {
    // Ignore
  }
}

type SyncListener = (state: CloudSyncState) => void;

class CloudSyncEngine {
  private listeners = new Set<SyncListener>();
  private state: CloudSyncState = {
    status: 'idle',
    lastSyncedAt: null,
    pendingCount: 0,
    lastError: null,
  };
  private currentUid: string | null = null;
  private knownDocIds = new Map<string, Set<string>>();
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private flushInProgress: Promise<boolean> | null = null;
  private queueLock: Promise<void> = Promise.resolve();
  private initializedListeners = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.attachNetworkListeners();
    }
  }

  private attachNetworkListeners(): void {
    if (this.initializedListeners || typeof window === 'undefined') return;
    this.initializedListeners = true;

    window.addEventListener('online', () => {
      if (this.currentUid) {
        void this.flushPendingQueue(this.currentUid);
      } else {
        this.emit({ ...this.state, status: 'idle' });
      }
    });

    window.addEventListener('offline', () => {
      this.emit({
        ...this.state,
        status: 'offline',
      });
    });
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): CloudSyncState {
    return this.state;
  }

  private emit(next: CloudSyncState): void {
    this.state = next;
    this.listeners.forEach((l) => l(next));
  }

  private isOnline(): boolean {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
  }

  private getKnownSet(collectionName: string): Set<string> {
    let setRef = this.knownDocIds.get(collectionName);
    if (!setRef) {
      setRef = new Set<string>();
      this.knownDocIds.set(collectionName, setRef);
    }
    return setRef;
  }

  private async loadPendingQueue(uid: string): Promise<Record<string, PendingSyncItem>> {
    if (typeof window === 'undefined') return {};
    try {
      const idb = await get<Record<string, PendingSyncItem>>(pendingQueueStorageKey(uid));
      if (idb && typeof idb === 'object') return idb;
    } catch {
      // Fallback to localStorage
    }
    try {
      const raw = localStorage.getItem(pendingQueueStorageKey(uid));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, PendingSyncItem>;
      }
    } catch {
      // Ignore
    }
    return {};
  }

  private async savePendingQueue(
    uid: string,
    queue: Record<string, PendingSyncItem>
  ): Promise<void> {
    if (typeof window === 'undefined') return;
    const count = Object.keys(queue).length;
    try {
      await set(pendingQueueStorageKey(uid), queue);
    } catch {
      // Ignore
    }
    try {
      localStorage.setItem(pendingQueueStorageKey(uid), JSON.stringify(queue));
    } catch {
      // Ignore
    }

    const nextStatus: SyncStatus = !this.isOnline()
      ? 'offline'
      : count > 0
      ? this.state.status === 'syncing'
        ? 'syncing'
        : 'offline'
      : this.state.lastSyncedAt
      ? 'synced'
      : 'idle';

    this.emit({
      ...this.state,
      pendingCount: count,
      status: nextStatus,
    });
  }

  private readLastSyncedAt(uid: string): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(lastSyncedTimeStorageKey(uid));
    } catch {
      return null;
    }
  }

  private writeLastSyncedAt(uid: string, iso: string): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(lastSyncedTimeStorageKey(uid), iso);
      localStorage.setItem(LAST_SYNCED_UID_KEY, uid);
    } catch {
      // Ignore
    }
  }

  async setActiveUser(uid: string | null): Promise<void> {
    this.currentUid = uid;
    this.knownDocIds.clear();
    this.debounceTimers.forEach((timer) => clearTimeout(timer));
    this.debounceTimers.clear();

    if (!uid) {
      this.emit({
        status: this.isOnline() ? 'idle' : 'offline',
        lastSyncedAt: null,
        pendingCount: 0,
        lastError: null,
      });
      return;
    }

    const queue = await this.loadPendingQueue(uid);
    const pendingCount = Object.keys(queue).length;
    const lastSyncedAt = this.readLastSyncedAt(uid);

    this.emit({
      status: !this.isOnline() ? 'offline' : pendingCount > 0 ? 'syncing' : lastSyncedAt ? 'synced' : 'idle',
      lastSyncedAt,
      pendingCount,
      lastError: null,
    });
  }

  private withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queueLock.then(fn, fn);
    this.queueLock = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async enqueuePending(uid: string, item: PendingSyncItem): Promise<void> {
    await this.withQueueLock(async () => {
      const queue = await this.loadPendingQueue(uid);
      queue[item.key] = item;
      await this.savePendingQueue(uid, queue);
    });
  }

  private async replaceQueueWithSingleItem(uid: string, item: PendingSyncItem): Promise<void> {
    await this.withQueueLock(async () => {
      await this.savePendingQueue(uid, { [item.key]: item });
    });
  }

  private async removePending(uid: string, key: string): Promise<void> {
    await this.withQueueLock(async () => {
      const queue = await this.loadPendingQueue(uid);
      if (key in queue) {
        delete queue[key];
        await this.savePendingQueue(uid, queue);
      }
    });
  }

  private getDeletedMealIdsFromLocal(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('osama_deleted_meal_ids');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      // Ignore
    }
    return [];
  }

  private readLocalDailyState(dateKey: string): DailyStatePayload {
    const handGripRaw =
      typeof window !== 'undefined' ? localStorage.getItem(`osama_hand_grip_${dateKey}`) : null;
    const handGripReps = handGripRaw ? Math.max(0, Math.min(5000, parseInt(handGripRaw, 10) || 0)) : 0;

    let routineChecks: Record<string, boolean> | undefined;
    if (typeof window !== 'undefined') {
      try {
        const checksRaw = localStorage.getItem(`osama_routine_checks_${dateKey}`);
        if (checksRaw) {
          const parsed = JSON.parse(checksRaw);
          if (Array.isArray(parsed)) {
            routineChecks = {};
            parsed.forEach((id) => {
              if (typeof id === 'string') routineChecks![id] = true;
            });
          } else if (parsed && typeof parsed === 'object') {
            routineChecks = parsed as Record<string, boolean>;
          }
        }
      } catch {
        // Ignore
      }
    }

    const wakeTime =
      typeof window !== 'undefined'
        ? localStorage.getItem(`osama_nutrition_wake_time_${dateKey}`) || undefined
        : undefined;
    const sleepTime =
      typeof window !== 'undefined'
        ? localStorage.getItem(`osama_nutrition_sleep_time_${dateKey}`) || undefined
        : undefined;
    const morningWeight =
      typeof window !== 'undefined'
        ? localStorage.getItem(`osama_nutrition_morning_weight_${dateKey}`) || undefined
        : undefined;

    return stripUndefined({
      id: toSafeFirestoreDocId(dateKey),
      date: dateKey,
      handGripReps,
      routineChecks,
      wakeTime,
      sleepTime,
      morningWeight,
    });
  }

  private async applyDailyStateToLocal(state: DailyStatePayload): Promise<void> {
    if (typeof window === 'undefined') return;
    await localDb.saveHandGripReps(state.handGripReps ?? 0, state.date);
    if (state.routineChecks) {
      const checkedIds = Object.entries(state.routineChecks)
        .filter(([, checked]) => Boolean(checked))
        .map(([id]) => id);
      localStorage.setItem(`osama_routine_checks_${state.date}`, JSON.stringify(checkedIds));
    }
    if (state.wakeTime !== undefined) {
      localStorage.setItem(`osama_nutrition_wake_time_${state.date}`, state.wakeTime);
    }
    if (state.sleepTime !== undefined) {
      localStorage.setItem(`osama_nutrition_sleep_time_${state.date}`, state.sleepTime);
    }
    if (state.morningWeight !== undefined) {
      localStorage.setItem(`osama_nutrition_morning_weight_${state.date}`, state.morningWeight);
    }
  }

  async collectCurrentLocalSnapshot(): Promise<AppDataSnapshot> {
    const [
      settings,
      workoutSystems,
      mealSystems,
      walkingSessions,
      workoutLogs,
      boxingWorkouts,
      boxingLogs,
      nutritionLogs,
      routineLogs,
      dailyRoutines,
    ] = await Promise.all([
      localDb.loadSettings(),
      localDb.loadWorkoutSystems(),
      localDb.loadMealSystems(),
      localDb.loadWalkingSessions(),
      localDb.loadWorkoutLogs(),
      localDb.loadBoxingWorkouts(),
      localDb.loadBoxingLogs(),
      localDb.loadNutritionLogs(),
      localDb.loadRoutineLogs(),
      localDb.loadDailyRoutines(),
    ]);

    const todayKey = getTodayDateKey();
    const todayGrip = await localDb.loadHandGripReps(todayKey);
    const dailyState = this.readLocalDailyState(todayKey);
    dailyState.handGripReps = todayGrip;

    return {
      settings,
      workoutSystems,
      mealSystems,
      walkingSessions,
      workoutLogs,
      boxingWorkouts,
      boxingLogs,
      nutritionLogs,
      routineLogs,
      dailyRoutines,
      deletedMealIds: this.getDeletedMealIdsFromLocal(),
      dailyStates: {
        [todayKey]: dailyState,
      },
    };
  }

  async persistSnapshotToLocal(snapshot: Partial<AppDataSnapshot>): Promise<void> {
    if (snapshot.settings) await localDb.saveSettings(snapshot.settings);
    if (snapshot.workoutSystems) await localDb.saveWorkoutSystems(snapshot.workoutSystems);
    if (snapshot.deletedMealIds && typeof window !== 'undefined') {
      localStorage.setItem('osama_deleted_meal_ids', JSON.stringify(snapshot.deletedMealIds));
      await set('osama_deleted_meal_ids', snapshot.deletedMealIds);
    }
    if (snapshot.mealSystems) await localDb.saveMealSystems(snapshot.mealSystems);
    if (snapshot.walkingSessions) await localDb.saveWalkingSessions(snapshot.walkingSessions);
    if (snapshot.workoutLogs) await localDb.saveWorkoutLogs(snapshot.workoutLogs);
    if (snapshot.boxingWorkouts) await localDb.saveBoxingWorkouts(snapshot.boxingWorkouts);
    if (snapshot.boxingLogs) await localDb.saveBoxingLogs(snapshot.boxingLogs);
    if (snapshot.nutritionLogs) await localDb.saveNutritionLogs(snapshot.nutritionLogs);
    if (snapshot.routineLogs) await localDb.saveRoutineLogs(snapshot.routineLogs);
    if (snapshot.dailyRoutines) await localDb.saveDailyRoutines(snapshot.dailyRoutines);
    if (snapshot.dailyStates) {
      for (const st of Object.values(snapshot.dailyStates)) {
        await this.applyDailyStateToLocal(st);
      }
    }
  }

  private async upsertDoc(
    uid: string,
    collectionName: string,
    rawDocId: string,
    data: Record<string, unknown>
  ): Promise<void> {
    const db = getFirebaseDb();
    if (!db) return;

    const docId = toSafeFirestoreDocId(rawDocId);
    const path = `users/${uid}/${collectionName}/${docId}`;
    const docRef = doc(db, 'users', uid, collectionName, docId);
    const knownSet = this.getKnownSet(collectionName);
    let existsInCloud = knownSet.has(docId);

    if (!existsInCloud) {
      try {
        const snap = await getDoc(docRef);
        existsInCloud = snap.exists();
        if (existsInCloud) knownSet.add(docId);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.GET, path);
        }
        throw err;
      }
    }

    const sanitized = stripUndefined({
      ...data,
      id: docId,
      ownerId: uid,
    });

    try {
      if (existsInCloud) {
        await setDoc(
          docRef,
          {
            ...sanitized,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        await setDoc(docRef, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownSet.add(docId);
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(
          err,
          existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
      throw err;
    }
  }

  private async removeDoc(uid: string, collectionName: string, rawDocId: string): Promise<void> {
    const db = getFirebaseDb();
    if (!db) return;
    const docId = toSafeFirestoreDocId(rawDocId);
    const path = `users/${uid}/${collectionName}/${docId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, collectionName, docId));
      this.getKnownSet(collectionName).delete(docId);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
      throw err;
    }
  }

  private async syncCollectionArray<T extends { id: string }>(
    uid: string,
    collectionName: string,
    items: T[],
    transform: (item: T) => Record<string, unknown>
  ): Promise<void> {
    const knownSet = this.getKnownSet(collectionName);
    const nextIds = new Set(items.map((item) => toSafeFirestoreDocId(item.id)));

    for (const item of items) {
      await this.upsertDoc(uid, collectionName, item.id, transform(item));
    }

    // Delete any removed items that used to exist in cloud
    for (const existingId of Array.from(knownSet)) {
      if (!nextIds.has(existingId)) {
        await this.removeDoc(uid, collectionName, existingId);
      }
    }
  }

  async ensureUserProfile(user: User): Promise<void> {
    const db = getFirebaseDb();
    if (!db || !this.isOnline()) return;

    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      const profilePayload = stripUndefined({
        uid: user.uid,
        email: user.email || undefined,
        displayName: user.displayName || undefined,
      });

      if (snap.exists()) {
        await setDoc(
          userRef,
          {
            ...profilePayload,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        await setDoc(userRef, {
          ...profilePayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
      if (!isOfflineNetworkError(err)) {
        console.warn('Note updating user profile:', err);
      }
    }
  }

  private toWorkoutSystemPayload(sys: WorkoutSystem): Record<string, unknown> {
    const { createdAt, ...rest } = sys;
    return stripUndefined({
      ...rest,
      systemCreatedAt: createdAt || new Date().toISOString().slice(0, 10),
    });
  }

  private toMealSystemPayload(sys: MealSystem): Record<string, unknown> {
    const deletedMealIds = this.getDeletedMealIdsFromLocal();
    return stripUndefined({
      ...sys,
      deletedMealIds: deletedMealIds.length > 0 ? deletedMealIds : undefined,
    });
  }

  private async migrateMealSystemsIfNeeded(
    uid: string,
    systems: MealSystem[]
  ): Promise<MealSystem[]> {
    const flagKey = `osama_migrated_nutrition_plan_v3_cloud_${uid}`;
    const mealMigrated = localDb.ensureNewNutritionPlanV2(systems, flagKey, {
      deferFlag: true,
    });
    if (!mealMigrated.migrated) {
      localDb.markNutritionMigrationComplete(flagKey);
      return systems;
    }

    let allUploaded = true;
    for (const sys of mealMigrated.systems) {
      try {
        await this.upsertDoc(uid, 'mealSystems', sys.id, this.toMealSystemPayload(sys));
      } catch (err) {
        allUploaded = false;
        console.warn('Could not upload migrated meal system yet:', sys.id, err);
      }
    }

    if (allUploaded) {
      localDb.markNutritionMigrationComplete(flagKey);
    }

    return mealMigrated.systems;
  }

  private extractTimestampIso(raw: unknown): string | null {
    if (!raw) return null;
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'object' && raw !== null) {
      const maybeTs = raw as { toDate?: () => Date; seconds?: number };
      if (typeof maybeTs.toDate === 'function') {
        try {
          const d = maybeTs.toDate();
          if (d instanceof Date && !isNaN(d.getTime())) return d.toISOString();
        } catch {
          return null;
        }
      }
      if (typeof maybeTs.seconds === 'number') {
        const d = new Date(maybeTs.seconds * 1000);
        if (!isNaN(d.getTime())) return d.toISOString();
      }
    }
    return null;
  }

  private async resetStaleCloudMealSystemsIfNeeded(
    uid: string,
    systems: MealSystem[],
    updatedAtMap: Record<string, string>,
    existingNutritionLogs: CompletedNutritionLog[] = [],
    dailyStates?: Record<string, DailyStatePayload>
  ): Promise<{
    mealSystems: MealSystem[];
    nutritionLogs: CompletedNutritionLog[];
    autoSavedCount: number;
  }> {
    const todayKey = getTodayDateKey();
    let anyReset = false;
    let nextNutritionLogs = dedupeLogsByDate(existingNutritionLogs);
    const newlyAutoSaved: CompletedNutritionLog[] = [];
    const staleByDate = new Map<string, MealSystem[]>();

    const nextSystems = systems.map((sys) => {
      const updatedIso = updatedAtMap[toSafeFirestoreDocId(sys.id)] || updatedAtMap[sys.id];
      const prevDateKey = updatedIso ? toLocalDateKey(updatedIso) : '';
      const isFromPreviousDay = Boolean(prevDateKey && prevDateKey < todayKey);
      if (!isFromPreviousDay) return sys;

      if (hasMealSystemProgress(sys)) {
        const list = staleByDate.get(prevDateKey) || [];
        list.push(sys);
        staleByDate.set(prevDateKey, list);
      }

      const hasSelectedCustom = sys.meals.some((m) => {
        const selectedOpt = m.options?.find((opt) => opt.id === m.selectedOptionId);
        const hasStandard = m.options?.some((opt) => !opt.isCustom && !opt.id.startsWith('opt-custom-'));
        return Boolean(
          selectedOpt &&
            (selectedOpt.isCustom || selectedOpt.id.startsWith('opt-custom-')) &&
            hasStandard
        );
      });
      if (!hasMealSystemProgress(sys) && !hasSelectedCustom) return sys;

      anyReset = true;
      return resetMealSystemChecks(sys);
    });

    // Save previous-day nutrition reports BEFORE overwriting cloud meal systems with reset state
    for (const [prevDateKey, systemsForDate] of Array.from(staleByDate.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      const cloudState = dailyStates?.[prevDateKey];
      const localState = this.readLocalDailyState(prevDateKey);
      const autoLog = buildAutoSavedNutritionLog({
        mealSystems: systemsForDate,
        dateKey: prevDateKey,
        existingLogs: nextNutritionLogs,
        metrics: {
          wakeTime: cloudState?.wakeTime || localState.wakeTime,
          sleepTime: cloudState?.sleepTime || localState.sleepTime,
          morningWeight: cloudState?.morningWeight || localState.morningWeight,
        },
      });
      if (autoLog) {
        nextNutritionLogs = upsertLogByDate(nextNutritionLogs, autoLog);
        newlyAutoSaved.push(autoLog);
      }
    }

    for (const autoLog of newlyAutoSaved) {
      try {
        await this.upsertDoc(
          uid,
          'nutritionLogs',
          autoLog.date,
          autoLog as unknown as Record<string, unknown>
        );
      } catch (err) {
        console.warn('Could not push auto-saved nutrition report yet:', autoLog.date, err);
      }
    }

    if (anyReset) {
      for (const sys of nextSystems) {
        const prev = systems.find((s) => s.id === sys.id);
        if (prev && prev !== sys) {
          try {
            await this.upsertDoc(uid, 'mealSystems', sys.id, this.toMealSystemPayload(sys));
          } catch (err) {
            console.warn('Could not push daily-reset meal system yet:', sys.id, err);
          }
        }
      }
    }

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(NUTRITION_LAST_RESET_DATE_KEY, todayKey);
      } catch {
        // Ignore
      }
    }

    return {
      mealSystems: anyReset ? nextSystems : systems,
      nutritionLogs: nextNutritionLogs,
      autoSavedCount: newlyAutoSaved.length,
    };
  }

  private async resetStaleCloudWorkoutsIfNeeded(
    uid: string,
    systems: WorkoutSystem[],
    updatedAtMap: Record<string, string>,
    existingWorkoutLogs: CompletedSessionLog[] = []
  ): Promise<{
    workoutSystems: WorkoutSystem[];
    workoutLogs: CompletedSessionLog[];
    autoSavedCount: number;
  }> {
    const todayKey = getTodayDateKey();
    const staleIdsByDate = new Map<string, Set<string>>();

    for (const sys of systems) {
      const updatedIso = updatedAtMap[toSafeFirestoreDocId(sys.id)] || updatedAtMap[sys.id];
      const prevDateKey = updatedIso ? toLocalDateKey(updatedIso) : '';
      if (!prevDateKey || prevDateKey >= todayKey) continue;
      const set = staleIdsByDate.get(prevDateKey) || new Set<string>();
      set.add(sys.id);
      staleIdsByDate.set(prevDateKey, set);
    }

    if (staleIdsByDate.size === 0) {
      return {
        workoutSystems: systems,
        workoutLogs: dedupeLogsById(existingWorkoutLogs),
        autoSavedCount: 0,
      };
    }

    let nextSystems = systems;
    let nextLogs = dedupeLogsById(existingWorkoutLogs);
    const newlyAutoSaved: CompletedSessionLog[] = [];
    const changedSystemIds = new Set<string>();

    for (const [prevDateKey, onlySystemIds] of Array.from(staleIdsByDate.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      const res = buildAutoSavedWorkoutLogsAndReset({
        workoutSystems: nextSystems,
        dateKey: prevDateKey,
        existingLogs: nextLogs,
        onlySystemIds,
      });
      if (res.changed) {
        res.workoutSystems.forEach((sys, idx) => {
          if (sys !== nextSystems[idx]) changedSystemIds.add(sys.id);
        });
        nextSystems = res.workoutSystems;
      }
      for (const log of res.autoLogs) {
        nextLogs = upsertLogById(nextLogs, log);
        newlyAutoSaved.push(log);
      }
    }

    for (const log of newlyAutoSaved) {
      try {
        await this.upsertDoc(uid, 'workoutLogs', log.id, log as unknown as Record<string, unknown>);
      } catch (err) {
        console.warn('Could not push auto-saved workout log yet:', log.id, err);
      }
    }

    for (const sysId of Array.from(changedSystemIds)) {
      const sys = nextSystems.find((s) => s.id === sysId);
      if (!sys) continue;
      try {
        await this.upsertDoc(uid, 'workoutSystems', sys.id, this.toWorkoutSystemPayload(sys));
      } catch (err) {
        console.warn('Could not push daily-reset workout system yet:', sys.id, err);
      }
    }

    return {
      workoutSystems: nextSystems,
      workoutLogs: nextLogs,
      autoSavedCount: newlyAutoSaved.length,
    };
  }

  private async resetStaleCloudBoxingIfNeeded(
    uid: string,
    workouts: BoxingWorkout[],
    updatedAtMap: Record<string, string>,
    existingBoxingLogs: CompletedBoxingLog[] = [],
    weightUnit = 'kg'
  ): Promise<{
    boxingWorkouts: BoxingWorkout[];
    boxingLogs: CompletedBoxingLog[];
    autoSavedCount: number;
  }> {
    const todayKey = getTodayDateKey();
    const staleIdsByDate = new Map<string, Set<string>>();

    for (const workout of workouts) {
      const updatedIso = updatedAtMap[toSafeFirestoreDocId(workout.id)] || updatedAtMap[workout.id];
      const prevDateKey = updatedIso ? toLocalDateKey(updatedIso) : '';
      if (!prevDateKey || prevDateKey >= todayKey) continue;
      const set = staleIdsByDate.get(prevDateKey) || new Set<string>();
      set.add(workout.id);
      staleIdsByDate.set(prevDateKey, set);
    }

    if (staleIdsByDate.size === 0) {
      return {
        boxingWorkouts: workouts,
        boxingLogs: dedupeLogsById(existingBoxingLogs),
        autoSavedCount: 0,
      };
    }

    let nextWorkouts = workouts;
    let nextLogs = dedupeLogsById(existingBoxingLogs);
    const newlyAutoSaved: CompletedBoxingLog[] = [];
    const changedWorkoutIds = new Set<string>();

    for (const [prevDateKey, onlyWorkoutIds] of Array.from(staleIdsByDate.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      const res = buildAutoSavedBoxingLogsAndReset({
        boxingWorkouts: nextWorkouts,
        dateKey: prevDateKey,
        existingLogs: nextLogs,
        weightUnit,
        onlyWorkoutIds,
      });
      if (res.changed) {
        res.boxingWorkouts.forEach((w, idx) => {
          if (w !== nextWorkouts[idx]) changedWorkoutIds.add(w.id);
        });
        nextWorkouts = res.boxingWorkouts;
      }
      for (const log of res.autoLogs) {
        nextLogs = upsertLogById(nextLogs, log);
        newlyAutoSaved.push(log);
      }
    }

    for (const log of newlyAutoSaved) {
      try {
        await this.upsertDoc(uid, 'boxingLogs', log.id, log as unknown as Record<string, unknown>);
      } catch (err) {
        console.warn('Could not push auto-saved boxing log yet:', log.id, err);
      }
    }

    for (const workoutId of Array.from(changedWorkoutIds)) {
      const w = nextWorkouts.find((x) => x.id === workoutId);
      if (!w) continue;
      try {
        await this.upsertDoc(uid, 'boxingWorkouts', w.id, w as unknown as Record<string, unknown>);
      } catch (err) {
        console.warn('Could not push daily-reset boxing workout yet:', w.id, err);
      }
    }

    return {
      boxingWorkouts: nextWorkouts,
      boxingLogs: nextLogs,
      autoSavedCount: newlyAutoSaved.length,
    };
  }

  private async executePendingItem(uid: string, item: PendingSyncItem): Promise<void> {
    switch (item.kind) {
      case 'settings': {
        const settings = (item.payload as AppSettings | undefined) ?? (await localDb.loadSettings());
        await this.upsertDoc(uid, 'settings', 'main', settings as unknown as Record<string, unknown>);
        break;
      }
      case 'workoutSystems': {
        const systems =
          (item.payload as WorkoutSystem[] | undefined) ?? (await localDb.loadWorkoutSystems());
        await this.syncCollectionArray(uid, 'workoutSystems', systems, (s) =>
          this.toWorkoutSystemPayload(s)
        );
        break;
      }
      case 'mealSystems': {
        const rawSystems =
          (item.payload as MealSystem[] | undefined) ?? (await localDb.loadMealSystems());
        const todayKey = getTodayDateKey();
        const prevDateKey =
          item.queuedAt > 0 ? toLocalDateKey(new Date(item.queuedAt).toISOString()) : '';
        const queuedFromPrevDay = Boolean(prevDateKey && prevDateKey < todayKey);
        if (queuedFromPrevDay) {
          const existingLogs = await localDb.loadNutritionLogs();
          const localState = this.readLocalDailyState(prevDateKey);
          const autoLog = buildAutoSavedNutritionLog({
            mealSystems: rawSystems,
            dateKey: prevDateKey,
            existingLogs,
            metrics: {
              wakeTime: localState.wakeTime,
              sleepTime: localState.sleepTime,
              morningWeight: localState.morningWeight,
            },
          });
          if (autoLog) {
            await this.upsertDoc(
              uid,
              'nutritionLogs',
              autoLog.date,
              autoLog as unknown as Record<string, unknown>
            );
            await localDb.saveNutritionLogs(upsertLogByDate(existingLogs, autoLog));
          }
        }
        const systems = queuedFromPrevDay
          ? resetAllMealSystemsChecks(rawSystems).systems
          : rawSystems;
        await this.syncCollectionArray(uid, 'mealSystems', systems, (s) =>
          this.toMealSystemPayload(s)
        );
        break;
      }
      case 'boxingWorkouts': {
        const workouts =
          (item.payload as BoxingWorkout[] | undefined) ?? (await localDb.loadBoxingWorkouts());
        await this.syncCollectionArray(
          uid,
          'boxingWorkouts',
          workouts,
          (w) => w as unknown as Record<string, unknown>
        );
        break;
      }
      case 'dailyRoutines': {
        const routines =
          (item.payload as DailyRoutineItem[] | undefined) ?? (await localDb.loadDailyRoutines());
        await this.syncCollectionArray(
          uid,
          'dailyRoutines',
          routines,
          (r) => r as unknown as Record<string, unknown>
        );
        break;
      }
      case 'dailyState': {
        const state = item.payload as DailyStatePayload;
        if (state) {
          await this.upsertDoc(
            uid,
            'dailyStates',
            state.date,
            state as unknown as Record<string, unknown>
          );
        }
        break;
      }
      case 'workoutLog': {
        const log = item.payload as CompletedSessionLog;
        if (log) {
          await this.upsertDoc(
            uid,
            'workoutLogs',
            log.id,
            log as unknown as Record<string, unknown>
          );
        }
        break;
      }
      case 'deleteWorkoutLog': {
        if (item.docId) {
          await this.removeDoc(uid, 'workoutLogs', item.docId);
        }
        break;
      }
      case 'boxingLog': {
        const log = item.payload as CompletedBoxingLog;
        if (log) {
          await this.upsertDoc(
            uid,
            'boxingLogs',
            log.id,
            log as unknown as Record<string, unknown>
          );
        }
        break;
      }
      case 'deleteBoxingLog': {
        if (item.docId) {
          await this.removeDoc(uid, 'boxingLogs', item.docId);
        }
        break;
      }
      case 'nutritionLog': {
        const log = item.payload as CompletedNutritionLog;
        if (log) {
          await this.upsertDoc(
            uid,
            'nutritionLogs',
            log.date || log.id,
            log as unknown as Record<string, unknown>
          );
        }
        break;
      }
      case 'deleteNutritionLog': {
        if (item.docId) {
          await this.removeDoc(uid, 'nutritionLogs', item.docId);
        }
        break;
      }
      case 'routineLog': {
        const log = item.payload as CompletedRoutineLog;
        if (log) {
          await this.upsertDoc(
            uid,
            'routineLogs',
            log.date || log.id,
            log as unknown as Record<string, unknown>
          );
        }
        break;
      }
      case 'deleteRoutineLog': {
        if (item.docId) {
          await this.removeDoc(uid, 'routineLogs', item.docId);
        }
        break;
      }
      case 'walkingSession': {
        const session = item.payload as WalkingSession;
        if (session) {
          await this.upsertDoc(
            uid,
            'walkingSessions',
            session.id,
            session as unknown as Record<string, unknown>
          );
        }
        break;
      }
      case 'deleteWalkingSession': {
        if (item.docId) {
          await this.removeDoc(uid, 'walkingSessions', item.docId);
        }
        break;
      }
      case 'fullSnapshot': {
        const snapshot =
          (item.payload as AppDataSnapshot | undefined) ??
          (await this.collectCurrentLocalSnapshot());
        await this.pushFullSnapshotToCloud(uid, snapshot, true);
        clearPendingBackupRestoreFlag();
        break;
      }
      default:
        break;
    }
  }

  private async runOrQueue(uid: string | null, item: PendingSyncItem): Promise<void> {
    if (!uid) return;

    await this.enqueuePending(uid, item);

    if (!this.isOnline()) {
      const queue = await this.loadPendingQueue(uid);
      this.emit({
        ...this.state,
        status: 'offline',
        pendingCount: Object.keys(queue).length,
      });
      return;
    }

    await this.flushPendingQueue(uid);
  }

  private scheduleDebounced(
    uid: string | null,
    item: PendingSyncItem,
    delayMs = 650
  ): void {
    if (!uid) return;
    // Queue immediately in IndexedDB/localStorage so data isn't lost if browser closes mid-debounce
    void this.enqueuePending(uid, item);

    const existingTimer = this.debounceTimers.get(item.key);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      this.debounceTimers.delete(item.key);
      if (this.currentUid === uid && this.isOnline()) {
        void this.flushPendingQueue(uid);
      }
    }, delayMs);
    this.debounceTimers.set(item.key, timer);
  }

  async flushPendingQueue(uid: string | null = this.currentUid): Promise<boolean> {
    if (!uid) return false;
    if (!this.isOnline()) {
      const queue = await this.loadPendingQueue(uid);
      this.emit({
        ...this.state,
        status: 'offline',
        pendingCount: Object.keys(queue).length,
      });
      return false;
    }

    if (this.flushInProgress) {
      return this.flushInProgress;
    }

    this.flushInProgress = (async () => {
      const db = getFirebaseDb();
      if (!db) return false;

      // Flush any pending debounce timers immediately so manual "Sync Now" uploads latest edits
      this.debounceTimers.forEach((timer) => clearTimeout(timer));
      this.debounceTimers.clear();

      const queue = await this.loadPendingQueue(uid);
      const items = Object.values(queue).sort((a, b) => a.queuedAt - b.queuedAt);
      if (items.length === 0) {
        try {
          await Promise.race([
            waitForPendingWrites(db),
            new Promise((resolve) => setTimeout(resolve, 4000)),
          ]);
        } catch {
          // Ignore timeout
        }
        const nowIso = new Date().toISOString();
        this.writeLastSyncedAt(uid, nowIso);
        this.emit({
          status: 'synced',
          lastSyncedAt: nowIso,
          pendingCount: 0,
          lastError: null,
        });
        return true;
      }

      this.emit({
        ...this.state,
        status: 'syncing',
        pendingCount: items.length,
        lastError: null,
      });

      for (const item of items) {
        if (!this.isOnline()) {
          const remaining = await this.loadPendingQueue(uid);
          this.emit({
            ...this.state,
            status: 'offline',
            pendingCount: Object.keys(remaining).length,
          });
          return false;
        }
        try {
          await this.executePendingItem(uid, item);
          await this.removePending(uid, item.key);
        } catch (err) {
          if (isOfflineNetworkError(err)) {
            const remaining = await this.loadPendingQueue(uid);
            this.emit({
              ...this.state,
              status: 'offline',
              pendingCount: Object.keys(remaining).length,
            });
            return false;
          }
          const msg = err instanceof Error ? err.message : String(err);
          const remaining = await this.loadPendingQueue(uid);
          this.emit({
            status: 'error',
            lastSyncedAt: this.state.lastSyncedAt,
            pendingCount: Object.keys(remaining).length,
            lastError: msg,
          });
          return false;
        }
      }

      try {
        await Promise.race([
          waitForPendingWrites(db),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } catch {
        // Ignore timeout
      }

      const nowIso = new Date().toISOString();
      this.writeLastSyncedAt(uid, nowIso);
      this.emit({
        status: 'synced',
        lastSyncedAt: nowIso,
        pendingCount: 0,
        lastError: null,
      });
      return true;
    })();

    try {
      return await this.flushInProgress;
    } finally {
      this.flushInProgress = null;
    }
  }

  private async fetchCollectionDocs(
    uid: string,
    collectionName: string
  ): Promise<Array<Record<string, unknown> & { docId: string }>> {
    const db = getFirebaseDb();
    if (!db) return [];
    const path = `users/${uid}/${collectionName}`;
    try {
      const q = query(
        collection(db, 'users', uid, collectionName),
        where('ownerId', '==', uid),
        limit(500)
      );
      const snap = await getDocs(q);
      const knownSet = this.getKnownSet(collectionName);
      knownSet.clear();
      const results: Array<Record<string, unknown> & { docId: string }> = [];
      snap.forEach((docSnap) => {
        knownSet.add(docSnap.id);
        results.push({
          docId: docSnap.id,
          ...(docSnap.data() as Record<string, unknown>),
        });
      });
      return results;
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.LIST, path);
      }
      throw err;
    }
  }

  private stripServerFields<T extends Record<string, unknown>>(raw: T): Omit<T, 'ownerId' | 'createdAt' | 'updatedAt' | 'docId'> {
    const clone = { ...raw } as Record<string, unknown>;
    delete clone.ownerId;
    delete clone.createdAt;
    delete clone.updatedAt;
    delete clone.docId;
    return clone as Omit<T, 'ownerId' | 'createdAt' | 'updatedAt' | 'docId'>;
  }

  async pullCloudSnapshot(uid: string): Promise<{
    cloudHasData: boolean;
    snapshot: Partial<AppDataSnapshot>;
    mealSystemsUpdatedAt: Record<string, string>;
    workoutSystemsUpdatedAt: Record<string, string>;
    boxingWorkoutsUpdatedAt: Record<string, string>;
  }> {
    const db = getFirebaseDb();
    if (!db) {
      return {
        cloudHasData: false,
        snapshot: {},
        mealSystemsUpdatedAt: {},
        workoutSystemsUpdatedAt: {},
        boxingWorkoutsUpdatedAt: {},
      };
    }

    const [
      settingsDocs,
      workoutSystemDocs,
      mealSystemDocs,
      boxingWorkoutDocs,
      dailyRoutineDocs,
      dailyStateDocs,
      workoutLogDocs,
      boxingLogDocs,
      nutritionLogDocs,
      routineLogDocs,
      walkingDocs,
    ] = await Promise.all([
      this.fetchCollectionDocs(uid, 'settings'),
      this.fetchCollectionDocs(uid, 'workoutSystems'),
      this.fetchCollectionDocs(uid, 'mealSystems'),
      this.fetchCollectionDocs(uid, 'boxingWorkouts'),
      this.fetchCollectionDocs(uid, 'dailyRoutines'),
      this.fetchCollectionDocs(uid, 'dailyStates'),
      this.fetchCollectionDocs(uid, 'workoutLogs'),
      this.fetchCollectionDocs(uid, 'boxingLogs'),
      this.fetchCollectionDocs(uid, 'nutritionLogs'),
      this.fetchCollectionDocs(uid, 'routineLogs'),
      this.fetchCollectionDocs(uid, 'walkingSessions'),
    ]);

    const cloudHasData =
      settingsDocs.length > 0 ||
      workoutSystemDocs.length > 0 ||
      mealSystemDocs.length > 0 ||
      boxingWorkoutDocs.length > 0 ||
      dailyRoutineDocs.length > 0 ||
      workoutLogDocs.length > 0 ||
      boxingLogDocs.length > 0 ||
      nutritionLogDocs.length > 0 ||
      routineLogDocs.length > 0 ||
      walkingDocs.length > 0;

    if (!cloudHasData) {
      return {
        cloudHasData: false,
        snapshot: {},
        mealSystemsUpdatedAt: {},
        workoutSystemsUpdatedAt: {},
        boxingWorkoutsUpdatedAt: {},
      };
    }

    const snapshot: Partial<AppDataSnapshot> = {};
    const mealSystemsUpdatedAt: Record<string, string> = {};
    const workoutSystemsUpdatedAt: Record<string, string> = {};
    const boxingWorkoutsUpdatedAt: Record<string, string> = {};

    if (settingsDocs.length > 0) {
      const cleaned = this.stripServerFields(settingsDocs[0]) as Record<string, unknown>;
      delete cleaned.id;
      snapshot.settings = { ...DEFAULT_SETTINGS, ...(cleaned as Partial<AppSettings>) };
    }

    if (workoutSystemDocs.length > 0) {
      snapshot.workoutSystems = workoutSystemDocs.map((d) => {
        const updatedIso = this.extractTimestampIso(d.updatedAt);
        if (updatedIso) {
          workoutSystemsUpdatedAt[d.docId] = updatedIso;
        }
        const cleaned = this.stripServerFields(d) as Record<string, unknown>;
        const systemCreatedAt =
          typeof cleaned.systemCreatedAt === 'string'
            ? cleaned.systemCreatedAt
            : new Date().toISOString().slice(0, 10);
        delete cleaned.systemCreatedAt;
        return {
          ...(cleaned as unknown as WorkoutSystem),
          createdAt: systemCreatedAt,
        };
      });
    }

    if (mealSystemDocs.length > 0) {
      const deletedIds = new Set<string>();
      snapshot.mealSystems = mealSystemDocs.map((d) => {
        const updatedIso = this.extractTimestampIso(d.updatedAt);
        if (updatedIso) {
          mealSystemsUpdatedAt[d.docId] = updatedIso;
        }
        const cleaned = this.stripServerFields(d) as Record<string, unknown>;
        if (Array.isArray(cleaned.deletedMealIds)) {
          cleaned.deletedMealIds.forEach((id) => {
            if (typeof id === 'string') deletedIds.add(id);
          });
        }
        delete cleaned.deletedMealIds;
        return cleaned as unknown as MealSystem;
      });
      snapshot.deletedMealIds = Array.from(deletedIds);
    }

    if (boxingWorkoutDocs.length > 0) {
      snapshot.boxingWorkouts = boxingWorkoutDocs.map((d) => {
        const updatedIso = this.extractTimestampIso(d.updatedAt);
        if (updatedIso) {
          boxingWorkoutsUpdatedAt[d.docId] = updatedIso;
        }
        return this.stripServerFields(d) as unknown as BoxingWorkout;
      });
    }

    if (dailyRoutineDocs.length > 0) {
      snapshot.dailyRoutines = dailyRoutineDocs
        .map((d) => this.stripServerFields(d) as unknown as DailyRoutineItem)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }

    if (dailyStateDocs.length > 0) {
      snapshot.dailyStates = {};
      dailyStateDocs.forEach((d) => {
        const cleaned = this.stripServerFields(d) as unknown as DailyStatePayload;
        if (cleaned.date) {
          snapshot.dailyStates![cleaned.date] = cleaned;
        }
      });
    }

    if (workoutLogDocs.length > 0) {
      snapshot.workoutLogs = dedupeLogsById(
        workoutLogDocs
          .map((d) => this.stripServerFields(d) as unknown as CompletedSessionLog)
          .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
      );
    }

    if (boxingLogDocs.length > 0) {
      snapshot.boxingLogs = dedupeLogsById(
        boxingLogDocs
          .map((d) => this.stripServerFields(d) as unknown as CompletedBoxingLog)
          .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
      );
    }

    if (nutritionLogDocs.length > 0) {
      snapshot.nutritionLogs = dedupeLogsByDate(
        nutritionLogDocs
          .map((d) => this.stripServerFields(d) as unknown as CompletedNutritionLog)
          .sort((a, b) => b.date.localeCompare(a.date))
      );
    }

    if (routineLogDocs.length > 0) {
      snapshot.routineLogs = dedupeLogsByDate(
        routineLogDocs
          .map((d) => this.stripServerFields(d) as unknown as CompletedRoutineLog)
          .sort((a, b) => b.date.localeCompare(a.date))
      );
    }

    if (walkingDocs.length > 0) {
      snapshot.walkingSessions = walkingDocs.map(
        (d) => this.stripServerFields(d) as unknown as WalkingSession
      );
    }

    return {
      cloudHasData: true,
      snapshot,
      mealSystemsUpdatedAt,
      workoutSystemsUpdatedAt,
      boxingWorkoutsUpdatedAt,
    };
  }

  async pushFullSnapshotToCloud(
    uid: string,
    snapshot: AppDataSnapshot,
    pruneMissingDocs = true
  ): Promise<void> {
    const db = getFirebaseDb();
    if (!db) return;

    // Fetch existing doc IDs per collection so createdAt is preserved and stale docs can be deleted cleanly
    const collectionNames = [
      'settings',
      'workoutSystems',
      'mealSystems',
      'boxingWorkouts',
      'dailyRoutines',
      'dailyStates',
      'workoutLogs',
      'boxingLogs',
      'nutritionLogs',
      'routineLogs',
      'walkingSessions',
    ];
    await Promise.all(collectionNames.map((name) => this.fetchCollectionDocs(uid, name)));

    type BatchAction =
      | { type: 'upsert'; col: string; docId: string; data: Record<string, unknown> }
      | { type: 'delete'; col: string; docId: string };

    const actions: BatchAction[] = [];

    const enqueueUpsertList = <T extends { id: string }>(
      col: string,
      items: T[],
      transform: (item: T) => Record<string, unknown>
    ) => {
      const nextIds = new Set<string>();
      for (const item of items) {
        const docId = toSafeFirestoreDocId(item.id);
        nextIds.add(docId);
        actions.push({ type: 'upsert', col, docId, data: transform(item) });
      }
      if (pruneMissingDocs) {
        for (const oldId of Array.from(this.getKnownSet(col))) {
          if (!nextIds.has(oldId)) {
            actions.push({ type: 'delete', col, docId: oldId });
          }
        }
      }
    };

    actions.push({
      type: 'upsert',
      col: 'settings',
      docId: 'main',
      data: snapshot.settings as unknown as Record<string, unknown>,
    });

    enqueueUpsertList('workoutSystems', snapshot.workoutSystems, (s) =>
      this.toWorkoutSystemPayload(s)
    );
    enqueueUpsertList('mealSystems', snapshot.mealSystems, (s) =>
      this.toMealSystemPayload(s)
    );
    enqueueUpsertList(
      'boxingWorkouts',
      snapshot.boxingWorkouts,
      (w) => w as unknown as Record<string, unknown>
    );
    enqueueUpsertList(
      'dailyRoutines',
      snapshot.dailyRoutines,
      (r) => r as unknown as Record<string, unknown>
    );
    enqueueUpsertList(
      'workoutLogs',
      snapshot.workoutLogs,
      (l) => l as unknown as Record<string, unknown>
    );
    enqueueUpsertList(
      'boxingLogs',
      snapshot.boxingLogs,
      (l) => l as unknown as Record<string, unknown>
    );
    enqueueUpsertList(
      'nutritionLogs',
      snapshot.nutritionLogs.map((l) => ({ ...l, id: toSafeFirestoreDocId(l.date || l.id) })),
      (l) => l as unknown as Record<string, unknown>
    );
    enqueueUpsertList(
      'routineLogs',
      snapshot.routineLogs.map((l) => ({ ...l, id: toSafeFirestoreDocId(l.date || l.id) })),
      (l) => l as unknown as Record<string, unknown>
    );
    enqueueUpsertList(
      'walkingSessions',
      snapshot.walkingSessions,
      (w) => w as unknown as Record<string, unknown>
    );

    if (snapshot.dailyStates) {
      for (const st of Object.values(snapshot.dailyStates)) {
        actions.push({
          type: 'upsert',
          col: 'dailyStates',
          docId: toSafeFirestoreDocId(st.date),
          data: st as unknown as Record<string, unknown>,
        });
      }
    }

    // Commit in chunks of 400 operations (Firestore batch limit = 500)
    const CHUNK_SIZE = 400;
    for (let i = 0; i < actions.length; i += CHUNK_SIZE) {
      const chunk = actions.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const act of chunk) {
        const ref = doc(db, 'users', uid, act.col, act.docId);
        const knownSet = this.getKnownSet(act.col);
        if (act.type === 'delete') {
          batch.delete(ref);
          knownSet.delete(act.docId);
        } else {
          const existsInCloud = knownSet.has(act.docId);
          const clean = stripUndefined({
            ...act.data,
            id: act.docId,
            ownerId: uid,
          });
          if (existsInCloud) {
            batch.set(
              ref,
              {
                ...clean,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } else {
            batch.set(ref, {
              ...clean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            knownSet.add(act.docId);
          }
        }
      }
      try {
        await batch.commit();
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }
        throw err;
      }
    }
  }

  /**
   * Called once when a user authenticates or manually clicks "Sync Now" / "Restore from Cloud".
   * Returns a restored snapshot if local storage should hydrate from cloud.
   */
  async reconcileOnSignIn(user: User): Promise<{
    restoredSnapshot: Partial<AppDataSnapshot> | null;
    actionTaken: string;
  }> {
    const uid = user.uid;
    await this.setActiveUser(uid);

    if (!this.isOnline()) {
      return { restoredSnapshot: null, actionTaken: 'offline' };
    }

    this.emit({
      ...this.state,
      status: 'syncing',
      lastError: null,
    });

    try {
      await this.ensureUserProfile(user);
      const localSnapshot = await this.collectCurrentLocalSnapshot();
      const pendingQueue = await this.loadPendingQueue(uid);
      const localPendingCount = Object.keys(pendingQueue).length;
      const lastSyncedUid =
        typeof window !== 'undefined' ? localStorage.getItem(LAST_SYNCED_UID_KEY) : null;

      const {
        cloudHasData,
        snapshot: cloudSnapshot,
        mealSystemsUpdatedAt,
        workoutSystemsUpdatedAt,
        boxingWorkoutsUpdatedAt,
      } = await this.pullCloudSnapshot(uid);

      const localIsModified = hasCustomLocalData(
        localSnapshot,
        {
          settings: DEFAULT_SETTINGS,
          workoutSystems: DEFAULT_WORKOUT_SYSTEMS,
          mealSystems: DEFAULT_MEAL_SYSTEMS,
          boxingWorkouts: DEFAULT_BOXING_WORKOUTS,
          dailyRoutines: DEFAULT_DAILY_ROUTINES,
          workoutLogs: DEFAULT_WORKOUT_LOGS,
          boxingLogs: DEFAULT_BOXING_LOGS,
          walkingSessions: DEFAULT_WALKING_SESSIONS,
        },
        hasLocalModificationFlag()
      );

      const pendingBackupRestore = hasPendingBackupRestoreFlag();

      const action = decideSignInReconciliation({
        cloudHasData,
        localHasCustomData: localIsModified,
        localPendingCount,
        lastSyncedUid,
        currentUid: uid,
        hasPendingBackupRestore: pendingBackupRestore,
      });

      if (action === 'upload_local_to_cloud') {
        await this.pushFullSnapshotToCloud(uid, localSnapshot, pendingBackupRestore);
        clearPendingBackupRestoreFlag();
        await this.withQueueLock(async () => {
          await this.savePendingQueue(uid, {});
        });
        const nowIso = new Date().toISOString();
        this.writeLastSyncedAt(uid, nowIso);
        this.emit({
          status: 'synced',
          lastSyncedAt: nowIso,
          pendingCount: 0,
          lastError: null,
        });
        return { restoredSnapshot: null, actionTaken: 'uploaded_local' };
      }

      if (action === 'flush_pending_then_restore') {
        await this.flushPendingQueue(uid);
        const refreshed = await this.pullCloudSnapshot(uid);
        if (refreshed.cloudHasData) {
          if (refreshed.snapshot.workoutSystems) {
            const seeded = localDb.ensureLowIntensityOsamaSplit(
              refreshed.snapshot.workoutSystems,
              `osama_seeded_low_intensity_osama_cloud_v1_${uid}`
            );
            if (seeded.migrated) {
              refreshed.snapshot.workoutSystems = seeded.systems;
              const lowSystem = seeded.systems.find(
                (s) =>
                  s.id === 'system-low-intensity-osama' ||
                  s.name.trim().toLowerCase() === 'low intensity osama'
              );
              if (lowSystem) {
                await this.upsertDoc(
                  uid,
                  'workoutSystems',
                  lowSystem.id,
                  this.toWorkoutSystemPayload(lowSystem)
                );
              }
            }
          }
          if (refreshed.snapshot.workoutSystems) {
            const workoutRoll = await this.resetStaleCloudWorkoutsIfNeeded(
              uid,
              refreshed.snapshot.workoutSystems,
              refreshed.workoutSystemsUpdatedAt,
              refreshed.snapshot.workoutLogs || []
            );
            refreshed.snapshot.workoutSystems = workoutRoll.workoutSystems;
            refreshed.snapshot.workoutLogs = workoutRoll.workoutLogs;
          }
          if (refreshed.snapshot.mealSystems) {
            const migratedMeals = await this.migrateMealSystemsIfNeeded(
              uid,
              refreshed.snapshot.mealSystems
            );
            const mealRoll = await this.resetStaleCloudMealSystemsIfNeeded(
              uid,
              migratedMeals,
              refreshed.mealSystemsUpdatedAt,
              refreshed.snapshot.nutritionLogs || [],
              refreshed.snapshot.dailyStates
            );
            refreshed.snapshot.mealSystems = mealRoll.mealSystems;
            refreshed.snapshot.nutritionLogs = mealRoll.nutritionLogs;
          }
          if (refreshed.snapshot.boxingWorkouts) {
            const boxingRes = localDb.ensureTwoBoxingSessions(
              refreshed.snapshot.boxingWorkouts,
              `osama_reconciled_boxing_cloud_v2_${uid}`
            );
            if (boxingRes.migrated) {
              refreshed.snapshot.boxingWorkouts = boxingRes.workouts;
              if (boxingRes.removedPartnerTemplate) {
                await this.removeDoc(uid, 'boxingWorkouts', REMOVED_BOXING_TEMPLATE_ID);
              }
              const speedWorkout = boxingRes.workouts.find(
                (w) => w.id === SPEED_BOXING_WORKOUT_ID
              );
              if (speedWorkout && boxingRes.seededSpeed) {
                await this.upsertDoc(
                  uid,
                  'boxingWorkouts',
                  speedWorkout.id,
                  speedWorkout as unknown as Record<string, unknown>
                );
              }
            }
            const boxingRoll = await this.resetStaleCloudBoxingIfNeeded(
              uid,
              refreshed.snapshot.boxingWorkouts,
              refreshed.boxingWorkoutsUpdatedAt,
              refreshed.snapshot.boxingLogs || [],
              refreshed.snapshot.settings?.weightUnit || 'kg'
            );
            refreshed.snapshot.boxingWorkouts = boxingRoll.boxingWorkouts;
            refreshed.snapshot.boxingLogs = boxingRoll.boxingLogs;
          }
          if (refreshed.snapshot.boxingLogs) {
            const logCleanup = reconcileBoxingLogsCleanup(refreshed.snapshot.boxingLogs);
            if (logCleanup.changed) {
              refreshed.snapshot.boxingLogs = logCleanup.logs;
              await this.removeDoc(uid, 'boxingLogs', REMOVED_SAMPLE_BOXING_LOG_ID);
            }
          }
          await this.persistSnapshotToLocal(refreshed.snapshot);
        }
        const nowIso = new Date().toISOString();
        this.writeLastSyncedAt(uid, nowIso);
        this.emit({
          status: 'synced',
          lastSyncedAt: nowIso,
          pendingCount: 0,
          lastError: null,
        });
        return {
          restoredSnapshot: refreshed.cloudHasData ? refreshed.snapshot : null,
          actionTaken: 'flushed_pending_and_synced',
        };
      }

      if (action === 'restore_cloud_to_local' && cloudHasData) {
        if (cloudSnapshot.workoutSystems) {
          const seeded = localDb.ensureLowIntensityOsamaSplit(
            cloudSnapshot.workoutSystems,
            `osama_seeded_low_intensity_osama_cloud_v1_${uid}`
          );
          if (seeded.migrated) {
            cloudSnapshot.workoutSystems = seeded.systems;
            const lowSystem = seeded.systems.find(
              (s) =>
                s.id === 'system-low-intensity-osama' ||
                s.name.trim().toLowerCase() === 'low intensity osama'
            );
            if (lowSystem) {
              await this.upsertDoc(
                uid,
                'workoutSystems',
                lowSystem.id,
                this.toWorkoutSystemPayload(lowSystem)
              );
            }
          }
        }
        if (cloudSnapshot.workoutSystems) {
          const workoutRoll = await this.resetStaleCloudWorkoutsIfNeeded(
            uid,
            cloudSnapshot.workoutSystems,
            workoutSystemsUpdatedAt,
            cloudSnapshot.workoutLogs || []
          );
          cloudSnapshot.workoutSystems = workoutRoll.workoutSystems;
          cloudSnapshot.workoutLogs = workoutRoll.workoutLogs;
        }
        if (cloudSnapshot.mealSystems) {
          const migratedMeals = await this.migrateMealSystemsIfNeeded(
            uid,
            cloudSnapshot.mealSystems
          );
          const mealRoll = await this.resetStaleCloudMealSystemsIfNeeded(
            uid,
            migratedMeals,
            mealSystemsUpdatedAt,
            cloudSnapshot.nutritionLogs || [],
            cloudSnapshot.dailyStates
          );
          cloudSnapshot.mealSystems = mealRoll.mealSystems;
          cloudSnapshot.nutritionLogs = mealRoll.nutritionLogs;
        }
        if (cloudSnapshot.boxingWorkouts) {
          const boxingRes = localDb.ensureTwoBoxingSessions(
            cloudSnapshot.boxingWorkouts,
            `osama_reconciled_boxing_cloud_v2_${uid}`
          );
          if (boxingRes.migrated) {
            cloudSnapshot.boxingWorkouts = boxingRes.workouts;
            if (boxingRes.removedPartnerTemplate) {
              await this.removeDoc(uid, 'boxingWorkouts', REMOVED_BOXING_TEMPLATE_ID);
            }
            const speedWorkout = boxingRes.workouts.find(
              (w) => w.id === SPEED_BOXING_WORKOUT_ID
            );
            if (speedWorkout && boxingRes.seededSpeed) {
              await this.upsertDoc(
                uid,
                'boxingWorkouts',
                speedWorkout.id,
                speedWorkout as unknown as Record<string, unknown>
              );
            }
          }
          const boxingRoll = await this.resetStaleCloudBoxingIfNeeded(
            uid,
            cloudSnapshot.boxingWorkouts,
            boxingWorkoutsUpdatedAt,
            cloudSnapshot.boxingLogs || [],
            cloudSnapshot.settings?.weightUnit || 'kg'
          );
          cloudSnapshot.boxingWorkouts = boxingRoll.boxingWorkouts;
          cloudSnapshot.boxingLogs = boxingRoll.boxingLogs;
        }
        if (cloudSnapshot.boxingLogs) {
          const logCleanup = reconcileBoxingLogsCleanup(cloudSnapshot.boxingLogs);
          if (logCleanup.changed) {
            cloudSnapshot.boxingLogs = logCleanup.logs;
            await this.removeDoc(uid, 'boxingLogs', REMOVED_SAMPLE_BOXING_LOG_ID);
          }
        }
        await this.persistSnapshotToLocal(cloudSnapshot);
        const nowIso = new Date().toISOString();
        this.writeLastSyncedAt(uid, nowIso);
        this.emit({
          status: 'synced',
          lastSyncedAt: nowIso,
          pendingCount: 0,
          lastError: null,
        });
        return { restoredSnapshot: cloudSnapshot, actionTaken: 'restored_from_cloud' };
      }

      const nowIso = new Date().toISOString();
      this.writeLastSyncedAt(uid, nowIso);
      this.emit({
        status: 'synced',
        lastSyncedAt: nowIso,
        pendingCount: 0,
        lastError: null,
      });
      return { restoredSnapshot: null, actionTaken: 'no_op' };
    } catch (err) {
      if (isOfflineNetworkError(err)) {
        const pending = await this.loadPendingQueue(uid);
        this.emit({
          ...this.state,
          status: 'offline',
          pendingCount: Object.keys(pending).length,
        });
        return { restoredSnapshot: null, actionTaken: 'offline' };
      }
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({
        ...this.state,
        status: 'error',
        lastError: msg,
      });
      if (isPermissionDeniedError(err)) throw err;
      return { restoredSnapshot: null, actionTaken: 'error' };
    }
  }

  async restoreFromCloud(user: User): Promise<Partial<AppDataSnapshot> | null> {
    if (!this.isOnline()) return null;
    this.emit({ ...this.state, status: 'syncing', lastError: null });
    try {
      const {
        cloudHasData,
        snapshot,
        mealSystemsUpdatedAt,
        workoutSystemsUpdatedAt,
        boxingWorkoutsUpdatedAt,
      } = await this.pullCloudSnapshot(user.uid);
      if (cloudHasData) {
        if (snapshot.workoutSystems) {
          const workoutRoll = await this.resetStaleCloudWorkoutsIfNeeded(
            user.uid,
            snapshot.workoutSystems,
            workoutSystemsUpdatedAt,
            snapshot.workoutLogs || []
          );
          snapshot.workoutSystems = workoutRoll.workoutSystems;
          snapshot.workoutLogs = workoutRoll.workoutLogs;
        }
        if (snapshot.mealSystems) {
          const migratedMeals = await this.migrateMealSystemsIfNeeded(
            user.uid,
            snapshot.mealSystems
          );
          const mealRoll = await this.resetStaleCloudMealSystemsIfNeeded(
            user.uid,
            migratedMeals,
            mealSystemsUpdatedAt,
            snapshot.nutritionLogs || [],
            snapshot.dailyStates
          );
          snapshot.mealSystems = mealRoll.mealSystems;
          snapshot.nutritionLogs = mealRoll.nutritionLogs;
        }
        if (snapshot.boxingWorkouts) {
          const boxingRoll = await this.resetStaleCloudBoxingIfNeeded(
            user.uid,
            snapshot.boxingWorkouts,
            boxingWorkoutsUpdatedAt,
            snapshot.boxingLogs || [],
            snapshot.settings?.weightUnit || 'kg'
          );
          snapshot.boxingWorkouts = boxingRoll.boxingWorkouts;
          snapshot.boxingLogs = boxingRoll.boxingLogs;
        }
        await this.persistSnapshotToLocal(snapshot);
        clearPendingBackupRestoreFlag();
        await this.withQueueLock(async () => {
          await this.savePendingQueue(user.uid, {});
        });
      }
      const nowIso = new Date().toISOString();
      this.writeLastSyncedAt(user.uid, nowIso);
      this.emit({
        status: 'synced',
        lastSyncedAt: nowIso,
        pendingCount: 0,
        lastError: null,
      });
      return cloudHasData ? snapshot : null;
    } catch (err) {
      if (isOfflineNetworkError(err)) {
        this.emit({ ...this.state, status: 'offline' });
        return null;
      }
      this.emit({
        ...this.state,
        status: 'error',
        lastError: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  // Public Debounced Config Sync Helpers
  queueSettingsSync(settings: AppSettings): void {
    markLocalDataModified();
    this.scheduleDebounced(this.currentUid, {
      key: 'settings',
      kind: 'settings',
      payload: settings,
      queuedAt: Date.now(),
    });
  }

  queueWorkoutSystemsSync(systems: WorkoutSystem[]): void {
    markLocalDataModified();
    this.scheduleDebounced(this.currentUid, {
      key: 'workoutSystems',
      kind: 'workoutSystems',
      payload: systems,
      queuedAt: Date.now(),
    });
  }

  queueMealSystemsSync(systems: MealSystem[]): void {
    markLocalDataModified();
    this.scheduleDebounced(this.currentUid, {
      key: 'mealSystems',
      kind: 'mealSystems',
      payload: systems,
      queuedAt: Date.now(),
    });
  }

  async syncMealSystemsImmediate(systems: MealSystem[]): Promise<void> {
    markLocalDataModified();
    const existingTimer = this.debounceTimers.get('mealSystems');
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.debounceTimers.delete('mealSystems');
    }
    await this.runOrQueue(this.currentUid, {
      key: 'mealSystems',
      kind: 'mealSystems',
      payload: systems,
      queuedAt: Date.now(),
    });
  }

  queueBoxingWorkoutsSync(workouts: BoxingWorkout[]): void {
    markLocalDataModified();
    this.scheduleDebounced(this.currentUid, {
      key: 'boxingWorkouts',
      kind: 'boxingWorkouts',
      payload: workouts,
      queuedAt: Date.now(),
    });
  }

  queueDailyRoutinesSync(routines: DailyRoutineItem[]): void {
    markLocalDataModified();
    this.scheduleDebounced(this.currentUid, {
      key: 'dailyRoutines',
      kind: 'dailyRoutines',
      payload: routines,
      queuedAt: Date.now(),
    });
  }

  queueDailyStateSync(dateKey: string, partial?: Partial<DailyStatePayload>): void {
    markLocalDataModified();
    const merged: DailyStatePayload = {
      ...this.readLocalDailyState(dateKey),
      ...partial,
      id: toSafeFirestoreDocId(dateKey),
      date: dateKey,
    };
    this.scheduleDebounced(this.currentUid, {
      key: `dailyState:${dateKey}`,
      kind: 'dailyState',
      docId: dateKey,
      payload: merged,
      queuedAt: Date.now(),
    });
  }

  // Immediate Critical Action Sync Helpers
  async syncWorkoutLogImmediate(log: CompletedSessionLog): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `workoutLog:${log.id}`,
      kind: 'workoutLog',
      docId: log.id,
      payload: log,
      queuedAt: Date.now(),
    });
  }

  async deleteWorkoutLogImmediate(logId: string): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `deleteWorkoutLog:${logId}`,
      kind: 'deleteWorkoutLog',
      docId: logId,
      queuedAt: Date.now(),
    });
  }

  async syncBoxingLogImmediate(log: CompletedBoxingLog): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `boxingLog:${log.id}`,
      kind: 'boxingLog',
      docId: log.id,
      payload: log,
      queuedAt: Date.now(),
    });
  }

  async deleteBoxingLogImmediate(logId: string): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `deleteBoxingLog:${logId}`,
      kind: 'deleteBoxingLog',
      docId: logId,
      queuedAt: Date.now(),
    });
  }

  async syncNutritionLogImmediate(log: CompletedNutritionLog): Promise<void> {
    markLocalDataModified();
    const keyId = log.date || log.id;
    await this.runOrQueue(this.currentUid, {
      key: `nutritionLog:${keyId}`,
      kind: 'nutritionLog',
      docId: keyId,
      payload: { ...log, id: toSafeFirestoreDocId(keyId) },
      queuedAt: Date.now(),
    });
  }

  async deleteNutritionLogImmediate(dateOrId: string): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `deleteNutritionLog:${dateOrId}`,
      kind: 'deleteNutritionLog',
      docId: dateOrId,
      queuedAt: Date.now(),
    });
  }

  async syncRoutineLogImmediate(log: CompletedRoutineLog): Promise<void> {
    markLocalDataModified();
    const keyId = log.date || log.id;
    await this.runOrQueue(this.currentUid, {
      key: `routineLog:${keyId}`,
      kind: 'routineLog',
      docId: keyId,
      payload: { ...log, id: toSafeFirestoreDocId(keyId) },
      queuedAt: Date.now(),
    });
  }

  async deleteRoutineLogImmediate(dateOrId: string): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `deleteRoutineLog:${dateOrId}`,
      kind: 'deleteRoutineLog',
      docId: dateOrId,
      queuedAt: Date.now(),
    });
  }

  async syncWalkingSessionImmediate(session: WalkingSession): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `walkingSession:${session.id}`,
      kind: 'walkingSession',
      docId: session.id,
      payload: session,
      queuedAt: Date.now(),
    });
  }

  async deleteWalkingSessionImmediate(walkId: string): Promise<void> {
    markLocalDataModified();
    await this.runOrQueue(this.currentUid, {
      key: `deleteWalkingSession:${walkId}`,
      kind: 'deleteWalkingSession',
      docId: walkId,
      queuedAt: Date.now(),
    });
  }

  async syncRestoredBackupImmediate(snapshot: AppDataSnapshot): Promise<void> {
    markLocalDataModified();
    if (!this.currentUid) return;

    // Clear stale debounce timers & older queued config writes so the restored backup wins cleanly
    this.debounceTimers.forEach((timer) => clearTimeout(timer));
    this.debounceTimers.clear();

    const item: PendingSyncItem = {
      key: 'fullSnapshot',
      kind: 'fullSnapshot',
      payload: snapshot,
      queuedAt: Date.now(),
    };
    await this.replaceQueueWithSingleItem(this.currentUid, item);

    if (!this.isOnline()) {
      this.emit({
        ...this.state,
        status: 'offline',
        pendingCount: 1,
      });
      return;
    }

    await this.flushPendingQueue(this.currentUid);
  }
}

export const firebaseSync = new CloudSyncEngine();
