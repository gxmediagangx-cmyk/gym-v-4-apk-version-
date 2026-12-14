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

export interface AppDataSnapshot {
  settings: AppSettings;
  workoutSystems: WorkoutSystem[];
  mealSystems: MealSystem[];
  walkingSessions: WalkingSession[];
  workoutLogs: CompletedSessionLog[];
  boxingWorkouts: BoxingWorkout[];
  boxingLogs: CompletedBoxingLog[];
  nutritionLogs: CompletedNutritionLog[];
  routineLogs: CompletedRoutineLog[];
  dailyRoutines: DailyRoutineItem[];
  deletedMealIds?: string[];
  dailyStates?: Record<string, DailyStatePayload>;
}

export interface DailyStatePayload {
  id: string;
  date: string;
  handGripReps: number;
  routineChecks?: Record<string, boolean>;
  wakeTime?: string;
  sleepTime?: string;
  morningWeight?: string;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  pendingCount: number;
  lastError: string | null;
}

/**
 * Recursively removes `undefined` fields from objects and `undefined` items from arrays
 * so Firestore never receives invalid undefined values for optional fields.
 */
export function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Converts any arbitrary client ID into a Firestore-safe document ID
 * matching `^[a-zA-Z0-9_-]{1,128}$`.
 */
export function toSafeFirestoreDocId(rawId: string): string {
  const cleaned = String(rawId || 'doc')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : 'doc_1';
}

export function hasCustomLocalData(
  snapshot: Partial<AppDataSnapshot>,
  defaults: {
    settings: AppSettings;
    workoutSystems: WorkoutSystem[];
    mealSystems: MealSystem[];
    boxingWorkouts: BoxingWorkout[];
    dailyRoutines: DailyRoutineItem[];
    workoutLogs: CompletedSessionLog[];
    boxingLogs: CompletedBoxingLog[];
    walkingSessions: WalkingSession[];
  },
  hasExplicitLocalModificationFlag = false
): boolean {
  if (hasExplicitLocalModificationFlag) return true;

  if (snapshot.settings) {
    if (
      snapshot.settings.userName !== defaults.settings.userName ||
      snapshot.settings.weightUnit !== defaults.settings.weightUnit ||
      snapshot.settings.themeId !== defaults.settings.themeId ||
      snapshot.settings.dailyStepGoal !== defaults.settings.dailyStepGoal
    ) {
      return true;
    }
  }

  if (
    snapshot.workoutSystems &&
    JSON.stringify(stripUndefined(snapshot.workoutSystems)) !==
      JSON.stringify(stripUndefined(defaults.workoutSystems))
  ) {
    return true;
  }

  if (
    snapshot.mealSystems &&
    JSON.stringify(stripUndefined(snapshot.mealSystems)) !==
      JSON.stringify(stripUndefined(defaults.mealSystems))
  ) {
    return true;
  }

  if (
    snapshot.boxingWorkouts &&
    JSON.stringify(stripUndefined(snapshot.boxingWorkouts)) !==
      JSON.stringify(stripUndefined(defaults.boxingWorkouts))
  ) {
    return true;
  }

  if (
    snapshot.dailyRoutines &&
    JSON.stringify(stripUndefined(snapshot.dailyRoutines)) !==
      JSON.stringify(stripUndefined(defaults.dailyRoutines))
  ) {
    return true;
  }

  if (snapshot.nutritionLogs && snapshot.nutritionLogs.length > 0) return true;
  if (snapshot.routineLogs && snapshot.routineLogs.length > 0) return true;

  if (
    snapshot.workoutLogs &&
    JSON.stringify(stripUndefined(snapshot.workoutLogs)) !==
      JSON.stringify(stripUndefined(defaults.workoutLogs))
  ) {
    return true;
  }

  if (
    snapshot.boxingLogs &&
    JSON.stringify(stripUndefined(snapshot.boxingLogs)) !==
      JSON.stringify(stripUndefined(defaults.boxingLogs))
  ) {
    return true;
  }

  if (
    snapshot.walkingSessions &&
    JSON.stringify(stripUndefined(snapshot.walkingSessions)) !==
      JSON.stringify(stripUndefined(defaults.walkingSessions))
  ) {
    return true;
  }

  if (snapshot.dailyStates) {
    for (const st of Object.values(snapshot.dailyStates)) {
      if (
        st.handGripReps > 0 ||
        (st.routineChecks && Object.values(st.routineChecks).some(Boolean)) ||
        Boolean(st.wakeTime || st.sleepTime || st.morningWeight)
      ) {
        return true;
      }
    }
  }

  return false;
}

export type ReconcileAction =
  | 'upload_local_to_cloud'
  | 'restore_cloud_to_local'
  | 'flush_pending_then_restore'
  | 'no_op';

export function decideSignInReconciliation(params: {
  cloudHasData: boolean;
  localHasCustomData: boolean;
  localPendingCount: number;
  lastSyncedUid: string | null;
  currentUid: string;
  hasPendingBackupRestore?: boolean;
}): ReconcileAction {
  const {
    cloudHasData,
    localHasCustomData,
    localPendingCount,
    lastSyncedUid,
    currentUid,
    hasPendingBackupRestore = false,
  } = params;
  const sameUserMirror = lastSyncedUid === currentUid;

  // Explicit user JSON backup import must NEVER be overwritten by older cloud state
  if (hasPendingBackupRestore) {
    return 'upload_local_to_cloud';
  }

  // Brand-new cloud account -> NEVER wipe local data; upload local data if modified (or seed clean defaults)
  if (!cloudHasData) {
    if (localHasCustomData || localPendingCount > 0 || !sameUserMirror) {
      return 'upload_local_to_cloud';
    }
    return 'no_op';
  }

  // Same user had offline edits queued while disconnected -> push pending writes first, then sync down
  if (sameUserMirror && localPendingCount > 0) {
    return 'flush_pending_then_restore';
  }

  // Cloud has existing data (e.g., new device, cleared phone cache, or switching user accounts) -> restore from cloud
  return 'restore_cloud_to_local';
}

/**
 * Non-destructive merge: keeps every existing record whose key is missing from `incoming`,
 * replaces matching records with `incoming`, and appends any brand-new records from `incoming`.
 */
export function mergeByKey<T>(
  existing: T[],
  incoming: T[],
  getKey: (item: T) => string
): T[] {
  const incomingMap = new Map<string, T>();
  for (const item of incoming) {
    incomingMap.set(getKey(item), item);
  }

  const seenKeys = new Set<string>();
  const merged: T[] = existing.map((item) => {
    const key = getKey(item);
    seenKeys.add(key);
    return incomingMap.has(key) ? incomingMap.get(key)! : item;
  });

  for (const item of incoming) {
    const key = getKey(item);
    if (!seenKeys.has(key)) {
      merged.push(item);
      seenKeys.add(key);
    }
  }

  return merged;
}
