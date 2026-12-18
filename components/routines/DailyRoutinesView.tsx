'use client';

import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  Sun,
  Moon,
  Sparkles,
  Dumbbell,
  Plus,
  Check,
  Trash2,
  Pencil,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  AlertTriangle,
  FileText,
  Timer,
  Target,
  Trophy,
  Scale,
  X,
  Copy,
  BookmarkCheck,
  Save,
  Clock,
  Star,
} from 'lucide-react';
import { DailyRoutineItem, DailyRoutineType, RoutineTrackingMode, CompletedRoutineLog } from '@/lib/types';
import { localDb } from '@/lib/storage';
import { soundManager } from '@/lib/sound';
import {
  getTodayDateKey,
  formatReadableDateKey,
  generateRoutinesReportText,
  copyTextToClipboard,
} from '@/lib/export-ai';
import { formatSafeNumber } from '@/lib/utils';
import { RoutineMovementCard } from './RoutineMovementCard';
import { firebaseSync } from '@/lib/firebase-sync';
import {
  resolveRoutineWarningsOnSave,
  type RoutineWarningMetaMap,
} from '@/lib/notes-warnings-helpers';

const ROUTINE_WARNING_META_KEY = 'osama_routine_warning_meta_v1';
const ROUTINE_SESSION_NOTES_KEY = 'osama_routine_session_notes';

function loadRoutineWarningMeta(): RoutineWarningMetaMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ROUTINE_WARNING_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as RoutineWarningMetaMap) : {};
  } catch {
    return {};
  }
}

function saveRoutineWarningMeta(meta: RoutineWarningMetaMap): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ROUTINE_WARNING_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage errors
  }
}

interface DailyRoutinesViewProps {
  onBackToWorkout?: () => void;
  onTriggerRestTimer?: (seconds: number) => void;
  weightUnit?: string;
  userName?: string;
  routineLogs?: CompletedRoutineLog[];
  onSaveRoutineLog?: (log: CompletedRoutineLog) => void;
  onDeleteRoutineLog?: (logId: string) => void;
  onLiveStateChange?: (routines: DailyRoutineItem[], handGripReps: number) => void;
  syncRevision?: number;
}

export const DailyRoutinesView: React.FC<DailyRoutinesViewProps> = ({
  onTriggerRestTimer,
  weightUnit = 'kg',
  userName = 'Osama',
  routineLogs = [],
  onSaveRoutineLog,
  onDeleteRoutineLog,
  onLiveStateChange,
  syncRevision = 0,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'morning' | 'night' | 'handgrip'>('all');
  const [quickModeOnly, setQuickModeOnly] = useState(false);
  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const todayKeyRef = React.useRef<string>(todayKey);
  const [routines, setRoutines] = useState<DailyRoutineItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedReport, setCopiedReport] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [routineSessionNotes, setRoutineSessionNotes] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem(ROUTINE_SESSION_NOTES_KEY) || '';
      } catch {
        // Ignore
      }
    }
    return '';
  });
  const [routineLogInstanceId] = useState(() => `routine-log-${Date.now()}`);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!routineSessionNotes) {
        localStorage.removeItem(ROUTINE_SESSION_NOTES_KEY);
      } else {
        localStorage.setItem(ROUTINE_SESSION_NOTES_KEY, routineSessionNotes);
      }
    } catch {
      // Ignore storage errors
    }
  }, [routineSessionNotes]);

  // Hand Grip state (0 to 2,000 reps)
  const [handGripReps, setHandGripReps] = useState<number>(0);
  const [handGripInput, setHandGripInput] = useState<string>('');

  const onLiveStateChangeRef = React.useRef(onLiveStateChange);
  useEffect(() => {
    onLiveStateChangeRef.current = onLiveStateChange;
  }, [onLiveStateChange]);

  useEffect(() => {
    if (!isLoading) {
      onLiveStateChangeRef.current?.(routines, handGripReps);
    }
  }, [isLoading, routines, handGripReps]);

  // Exercise Editor Modal State
  const [editorState, setEditorState] = useState<{
    isOpen: boolean;
    mode: 'add' | 'edit';
    itemId?: string;
    routineType: DailyRoutineType;
    title: string;
    category: DailyRoutineItem['category'];
    trackingMode: RoutineTrackingMode;
    durationMinutes?: string;
    weight?: string;
    targetSets?: string;
    targetReps?: string;
    cues?: string;
    notes?: string;
    warning?: string;
  } | null>(null);

  // Quick Inline Note Editor State
  const [inlineNoteItemId, setInlineNoteItemId] = useState<string | null>(null);
  const [inlineNoteText, setInlineNoteText] = useState<string>('');

  // Quick Inline Warning Editor State
  const [inlineWarningItemId, setInlineWarningItemId] = useState<string | null>(null);
  const [inlineWarningText, setInlineWarningText] = useState<string>('');

  // Delete Routine Item Confirmation Modal
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<{
    id: string;
    title: string;
  } | null>(null);

  // Reset Hand Grip Confirmation Modal
  const [isResetGripConfirmOpen, setIsResetGripConfirmOpen] = useState(false);

  // Reset Routine Checks Confirmation Modal
  const [resetRoutineConfirmType, setResetRoutineConfirmType] = useState<DailyRoutineType | null>(null);

  // Reset ALL Routine Progress (Morning, Night, and Hand Grip) Confirmation Modal
  const [isResetAllConfirmOpen, setIsResetAllConfirmOpen] = useState(false);

  // 1. Initial Load + 5:00 AM Rollover Refresh Watcher
  useEffect(() => {
    let mounted = true;
    const loadDataForDay = async (targetDayKey: string) => {
      try {
        todayKeyRef.current = targetDayKey;
        setTodayKey(targetDayKey);

        // Load routines
        const storedRoutines = await localDb.loadDailyRoutines();
        // Load today's checkmark states
        const savedChecksRaw = localStorage.getItem(`osama_routine_checks_${targetDayKey}`);
        let completedSet = new Set<string>();
        if (savedChecksRaw) {
          try {
            const parsed = JSON.parse(savedChecksRaw);
            if (Array.isArray(parsed)) completedSet = new Set(parsed);
          } catch {
            // ignore
          }
        }

        const hydrated = storedRoutines.map((item) => ({
          ...item,
          trackingMode: item.trackingMode || (item.weight ? 'weight_reps' : 'time_reps'),
          completed: completedSet.has(item.id),
        }));

        if (mounted) {
          setRoutines(hydrated);
        }

        // Load Hand Grip Reps
        const reps = await localDb.loadHandGripReps(targetDayKey);
        if (mounted) {
          setHandGripReps(reps);
          setHandGripInput(reps > 0 ? String(reps) : '');
          setIsLoading(false);
        }
      } catch (e) {
        console.warn('Error loading daily routines', e);
        if (mounted) setIsLoading(false);
      }
    };

    const initialDay = getTodayDateKey();
    loadDataForDay(initialDay);

    const checkDayRollover = () => {
      const currentDay = getTodayDateKey();
      if (currentDay !== todayKeyRef.current) {
        loadDataForDay(currentDay);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDayRollover();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = setInterval(checkDayRollover, 60000);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(interval);
    };
  }, [syncRevision]);

  // Save Hand Grip Reps helper
  const handleUpdateHandGrip = async (newVal: number) => {
    const clamped = Math.max(0, Math.min(2000, newVal));
    setHandGripReps(clamped);
    setHandGripInput(clamped > 0 ? String(clamped) : '');
    soundManager.playClickPop();

    // Trigger celebration at 1,000 reps (Standard Goal) and 2,000 reps (Max)
    if ((clamped === 1000 && handGripReps < 1000) || (clamped === 2000 && handGripReps < 2000)) {
      soundManager.playOverloadLevelUp();
      try {
        confetti({
          particleCount: 60,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#d4b26f', '#eed891', '#ffffff', '#10b981'],
        });
      } catch {
        // ignore
      }
    }

    try {
      const today = getTodayDateKey();
      await localDb.saveHandGripReps(clamped, today);
      localStorage.setItem(`osama_hand_grip_${today}`, String(clamped));
      localStorage.setItem('osama_hand_grip_today', String(clamped));
      firebaseSync.queueDailyStateSync(today, { handGripReps: clamped });
    } catch {
      // ignore
    }
  };

  // Toggle routine item completion
  const handleToggleItem = (itemId: string) => {
    soundManager.playClickPop();
    const nextRoutines = routines.map((r) =>
      r.id === itemId ? { ...r, completed: !r.completed } : r
    );
    setRoutines(nextRoutines);

    // Save checks for today
    try {
      const today = getTodayDateKey();
      const completedIds = nextRoutines.filter((r) => r.completed).map((r) => r.id);
      localStorage.setItem(`osama_routine_checks_${today}`, JSON.stringify(completedIds));
      const routineChecks: Record<string, boolean> = {};
      completedIds.forEach((id) => {
        routineChecks[id] = true;
      });
      firebaseSync.queueDailyStateSync(today, { routineChecks });
    } catch {
      // ignore
    }

    // If all completed in this category, celebrate
    const item = routines.find((r) => r.id === itemId);
    if (item && !item.completed) {
      const sameTypeItems = nextRoutines.filter((r) => r.routineType === item.routineType);
      if (sameTypeItems.length > 0 && sameTypeItems.every((r) => r.completed)) {
        soundManager.playOverloadLevelUp();
        try {
          confetti({
            particleCount: 40,
            spread: 55,
            origin: { y: 0.6 },
            colors: ['#d4b26f', '#eed891', '#ffffff'],
          });
        } catch {
          // ignore
        }
      }
    }
  };

  // Step item value (reps, sets, weight, duration)
  const handleStepItemValue = (
    itemId: string,
    field: 'reps' | 'sets' | 'weight' | 'duration',
    delta: number
  ) => {
    soundManager.playClickPop();
    const updated = routines.map((r) => {
      if (r.id !== itemId) return r;
      if (field === 'reps') {
        const current = r.targetReps || 10;
        const next = Math.max(1, current + delta);
        return { ...r, targetReps: next };
      }
      if (field === 'sets') {
        const current = r.targetSets || 3;
        const next = Math.max(1, current + delta);
        return { ...r, targetSets: next };
      }
      if (field === 'weight') {
        const current = r.weight || 0;
        const next = Math.max(0, Number((current + delta).toFixed(1)));
        return { ...r, weight: next };
      }
      if (field === 'duration') {
        const current = r.durationMinutes || 5;
        const next = Math.max(1, current + delta);
        return { ...r, durationMinutes: next };
      }
      return r;
    });

    setRoutines(updated);
    localDb.saveDailyRoutines(updated);
    firebaseSync.queueDailyRoutinesSync(updated);
  };

  // Move routine item up or down
  const handleMoveItem = (itemId: string, direction: 'up' | 'down') => {
    soundManager.playClickPop();
    const item = routines.find((r) => r.id === itemId);
    if (!item) return;

    const sameTypeItems = routines.filter((r) => r.routineType === item.routineType);
    const otherTypeItems = routines.filter((r) => r.routineType !== item.routineType);

    const index = sameTypeItems.findIndex((r) => r.id === itemId);
    if (index === -1) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === sameTypeItems.length - 1) return;

    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...sameTypeItems];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    const indexed = reordered.map((r, i) => ({ ...r, order: i + 1 }));
    const combined = [...otherTypeItems, ...indexed];
    setRoutines(combined);
    localDb.saveDailyRoutines(combined);
    firebaseSync.queueDailyRoutinesSync(combined);
  };

  // Open Add modal
  const openAddItem = (routineType: DailyRoutineType) => {
    soundManager.playClickPop();
    setEditorState({
      isOpen: true,
      mode: 'add',
      routineType,
      title: '',
      category: routineType === 'night' ? 'stretching' : 'stretching',
      trackingMode: 'time_reps',
      durationMinutes: '10',
      weight: '10',
      targetSets: '3',
      targetReps: '15',
      cues: '',
      notes: '',
      warning: '',
    });
  };

  // Open Edit modal
  const openEditItem = (item: DailyRoutineItem) => {
    soundManager.playClickPop();
    setEditorState({
      isOpen: true,
      mode: 'edit',
      itemId: item.id,
      routineType: item.routineType,
      title: item.title,
      category: item.category,
      trackingMode: item.trackingMode || (item.weight ? 'weight_reps' : 'time_reps'),
      durationMinutes: item.durationMinutes ? String(item.durationMinutes) : '',
      weight: item.weight !== undefined ? String(item.weight) : '',
      targetSets: item.targetSets ? String(item.targetSets) : '',
      targetReps: item.targetReps ? String(item.targetReps) : '',
      cues: item.cues || '',
      notes: item.notes || '',
      warning: item.warning || '',
    });
  };

  // Save routine item from editor modal
  const handleSaveEditorItem = () => {
    if (!editorState || !editorState.title.trim()) return;
    soundManager.playClickPop();

    const parsedDur = editorState.durationMinutes ? parseInt(editorState.durationMinutes, 10) : undefined;
    const parsedWeight = editorState.weight ? parseFloat(editorState.weight) : undefined;
    const parsedSets = editorState.targetSets ? parseInt(editorState.targetSets, 10) : undefined;
    const parsedReps = editorState.targetReps ? parseInt(editorState.targetReps, 10) : undefined;
    const nextWarning = editorState.warning?.trim() || undefined;
    const meta = loadRoutineWarningMeta();

    if (editorState.mode === 'edit' && editorState.itemId) {
      const prevItem = routines.find((r) => r.id === editorState.itemId);
      const prevWarning = prevItem?.warning?.trim() || undefined;
      if (!nextWarning) {
        delete meta[editorState.itemId];
      } else if (nextWarning !== prevWarning) {
        meta[editorState.itemId] = { createdDateKey: todayKey, sessionId: routineLogInstanceId };
      }
      saveRoutineWarningMeta(meta);

      const updated = routines.map((r) =>
        r.id === editorState.itemId
          ? {
              ...r,
              title: editorState.title.trim(),
              category: editorState.category,
              trackingMode: editorState.trackingMode,
              durationMinutes: editorState.trackingMode === 'time_reps' && parsedDur && !isNaN(parsedDur) ? parsedDur : undefined,
              weight: editorState.trackingMode === 'weight_reps' && parsedWeight && !isNaN(parsedWeight) ? parsedWeight : undefined,
              targetSets: parsedSets && !isNaN(parsedSets) ? parsedSets : undefined,
              targetReps: parsedReps && !isNaN(parsedReps) ? parsedReps : undefined,
              cues: editorState.cues?.trim() || undefined,
              notes: editorState.notes?.trim() || undefined,
              warning: nextWarning,
            }
          : r
      );
      setRoutines(updated);
      localDb.saveDailyRoutines(updated);
      firebaseSync.queueDailyRoutinesSync(updated);
    } else {
      const sameTypeCount = routines.filter((r) => r.routineType === editorState.routineType).length;
      const newId = `dr-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (nextWarning) {
        meta[newId] = { createdDateKey: todayKey, sessionId: routineLogInstanceId };
        saveRoutineWarningMeta(meta);
      }
      const newItem: DailyRoutineItem = {
        id: newId,
        routineType: editorState.routineType,
        title: editorState.title.trim(),
        category: editorState.category,
        trackingMode: editorState.trackingMode,
        durationMinutes: editorState.trackingMode === 'time_reps' && parsedDur && !isNaN(parsedDur) ? parsedDur : undefined,
        weight: editorState.trackingMode === 'weight_reps' && parsedWeight && !isNaN(parsedWeight) ? parsedWeight : undefined,
        targetSets: parsedSets && !isNaN(parsedSets) ? parsedSets : undefined,
        targetReps: parsedReps && !isNaN(parsedReps) ? parsedReps : undefined,
        cues: editorState.cues?.trim() || undefined,
        notes: editorState.notes?.trim() || undefined,
        warning: nextWarning,
        completed: false,
        order: sameTypeCount + 1,
      };
      const updated = [...routines, newItem];
      setRoutines(updated);
      localDb.saveDailyRoutines(updated);
      firebaseSync.queueDailyRoutinesSync(updated);
    }

    setEditorState(null);
  };

  // Save inline note
  const handleSaveInlineNote = (itemId: string) => {
    soundManager.playClickPop();
    const updated = routines.map((r) =>
      r.id === itemId ? { ...r, notes: inlineNoteText.trim() || undefined } : r
    );
    setRoutines(updated);
    localDb.saveDailyRoutines(updated);
    firebaseSync.queueDailyRoutinesSync(updated);
    setInlineNoteItemId(null);
  };

  // Save inline warning
  const handleSaveInlineWarning = (itemId: string) => {
    soundManager.playClickPop();
    const trimmed = inlineWarningText.trim() || undefined;
    const meta = loadRoutineWarningMeta();
    if (!trimmed) {
      delete meta[itemId];
    } else {
      meta[itemId] = { createdDateKey: todayKey, sessionId: routineLogInstanceId };
    }
    saveRoutineWarningMeta(meta);

    const updated = routines.map((r) =>
      r.id === itemId ? { ...r, warning: trimmed } : r
    );
    setRoutines(updated);
    localDb.saveDailyRoutines(updated);
    firebaseSync.queueDailyRoutinesSync(updated);
    setInlineWarningItemId(null);
  };

  // Delete item handler
  const handleExecuteDeleteItem = (itemId: string) => {
    soundManager.playClickPop();
    const filtered = routines.filter((r) => r.id !== itemId);
    setRoutines(filtered);
    localDb.saveDailyRoutines(filtered);
    firebaseSync.queueDailyRoutinesSync(filtered);
    setDeleteConfirmItem(null);
    if (editorState?.itemId === itemId) {
      setEditorState(null);
    }
  };

  // Reset checkmarks for morning or night
  const handleConfirmResetRoutineChecks = (type: DailyRoutineType) => {
    soundManager.playClickPop();
    const updated = routines.map((r) => (r.routineType === type ? { ...r, completed: false } : r));
    setRoutines(updated);
    setResetRoutineConfirmType(null);

    try {
      const today = getTodayDateKey();
      const completedIds = updated.filter((r) => r.completed).map((r) => r.id);
      localStorage.setItem(`osama_routine_checks_${today}`, JSON.stringify(completedIds));
      const routineChecks: Record<string, boolean> = {};
      completedIds.forEach((id) => {
        routineChecks[id] = true;
      });
      firebaseSync.queueDailyStateSync(today, { routineChecks });
    } catch {
      // ignore
    }
  };

  // Reset ALL Routine Progress for Today (Morning, Night, and Hand Grip count)
  const handleConfirmResetAllToday = async () => {
    soundManager.playClickPop();
    const updated = routines.map((r) => ({ ...r, completed: false }));
    setRoutines(updated);
    setHandGripReps(0);
    setHandGripInput('');
    setIsResetAllConfirmOpen(false);

    try {
      const today = getTodayDateKey();
      localStorage.setItem(`osama_routine_checks_${today}`, JSON.stringify([]));
      localStorage.setItem(`osama_hand_grip_${today}`, '0');
      localStorage.setItem('osama_hand_grip_today', '0');
      await localDb.saveHandGripReps(0, today);
      firebaseSync.queueDailyStateSync(today, { handGripReps: 0, routineChecks: {} });
    } catch {
      // ignore
    }
  };

  const morningItems = routines.filter((r) => r.routineType === 'morning');
  const nightItems = routines.filter((r) => r.routineType === 'night');
  const hasStarredCore = routines.some((r) => r.isEssential);
  const displayedMorningItems = quickModeOnly
    ? hasStarredCore
      ? morningItems.filter((r) => r.isEssential)
      : morningItems.slice(0, 2)
    : morningItems;
  const displayedNightItems = quickModeOnly
    ? hasStarredCore
      ? nightItems.filter((r) => r.isEssential)
      : nightItems.slice(0, 2)
    : nightItems;

  const morningDone = morningItems.filter((r) => r.completed).length;
  const nightDone = nightItems.filter((r) => r.completed).length;

  const handGripTarget = 1000;
  const handGripMax = 2000;
  const handGripPercent = Math.min(100, Math.round((handGripReps / handGripMax) * 100));

  const todayRoutineLog = routineLogs.find((l) => l.date === todayKey);

  const totalSetsCompleted = routines.reduce((sum, item) => {
    if (item.sets && item.sets.length > 0) {
      return sum + item.sets.filter((s) => s.completed).length;
    }
    return sum + (item.completed ? (item.targetSets || 1) : 0);
  }, 0);

  const totalRepsCompleted = routines.reduce((sum, item) => {
    if (item.sets && item.sets.length > 0) {
      return sum + item.sets.reduce((setSum, s) => setSum + (s.completed ? (s.reps ?? s.targetReps ?? 15) : 0), 0);
    }
    return sum + (item.completed ? ((item.targetReps ?? 15) * (item.targetSets ?? 1)) : 0);
  }, 0) + handGripReps;

  const formatLogTime = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const handleSaveCurrentRoutineProgress = () => {
    soundManager.playOverloadLevelUp();
    try {
      confetti({
        particleCount: 65,
        spread: 70,
        origin: { y: 0.65 },
        colors: ['#d4b26f', '#eed891', '#ffffff', '#10b981'],
      });
    } catch {
      // ignore
    }

    const uniqueLogId = todayRoutineLog?.id || routineLogInstanceId;
    const nowIso = new Date().toISOString();

    const log: CompletedRoutineLog = {
      id: uniqueLogId,
      date: todayKey,
      completedAt: nowIso,
      morningCompletedCount: morningDone,
      morningTotalCount: morningItems.length,
      nightCompletedCount: nightDone,
      nightTotalCount: nightItems.length,
      handGripReps: handGripReps,
      handGripTarget: 1000,
      totalSetsCompleted,
      totalRepsCompleted,
      items: routines.map((r) => {
        const modeStr = typeof r.trackingMode === 'string' ? r.trackingMode : 'time';
        return {
          id: r.id,
          title: r.title,
          routineType: r.routineType,
          category: r.category,
          trackingMode: modeStr,
          completed: !!r.completed,
          targetSets: r.targetSets,
          targetReps: r.targetReps,
          weight: r.weight,
          durationMinutes: r.durationMinutes,
          durationSeconds: r.durationSeconds,
          cues: r.cues,
          warning: r.warning,
          notes: r.notes?.trim() || undefined,
          sets: r.sets?.map((s) => ({
            setNumber: s.setNumber,
            completed: s.completed,
            reps: s.reps,
            weight: s.weight,
            durationSeconds: s.durationSeconds,
          })),
        };
      }),
      userNotes: routineSessionNotes.trim() || undefined,
    };

    onSaveRoutineLog?.(log);

    // Clear prior-day caution warnings once routines are trained & saved again today,
    // while keeping warnings created/updated today intact through tonight's routine.
    const currentMeta = loadRoutineWarningMeta();
    const resolvedWarnings = resolveRoutineWarningsOnSave({
      routines,
      warningMeta: currentMeta,
      todayDateKey: todayKey,
      currentSessionId: routineLogInstanceId,
    });
    saveRoutineWarningMeta(resolvedWarnings.nextWarningMeta);
    if (resolvedWarnings.clearedCount > 0) {
      setRoutines(resolvedWarnings.routines);
      localDb.saveDailyRoutines(resolvedWarnings.routines);
      firebaseSync.queueDailyRoutinesSync(resolvedWarnings.routines);
    }

    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2600);
  };

  const handleUpdateRoutineItem = (updated: DailyRoutineItem) => {
    const prevItem = routines.find((r) => r.id === updated.id);
    const prevWarning = prevItem?.warning?.trim() || undefined;
    const nextWarning = updated.warning?.trim() || undefined;
    if (prevWarning !== nextWarning) {
      const meta = loadRoutineWarningMeta();
      if (!nextWarning) {
        delete meta[updated.id];
      } else {
        meta[updated.id] = { createdDateKey: todayKey, sessionId: routineLogInstanceId };
      }
      saveRoutineWarningMeta(meta);
    }

    const nextRoutines = routines.map((r) => (r.id === updated.id ? updated : r));
    setRoutines(nextRoutines);
    localDb.saveDailyRoutines(nextRoutines);
    firebaseSync.queueDailyRoutinesSync(nextRoutines);
    try {
      const today = getTodayDateKey();
      const completedIds = nextRoutines.filter((r) => r.completed).map((r) => r.id);
      localStorage.setItem(`osama_routine_checks_${today}`, JSON.stringify(completedIds));
      const routineChecks: Record<string, boolean> = {};
      completedIds.forEach((id) => {
        routineChecks[id] = true;
      });
      firebaseSync.queueDailyStateSync(today, { routineChecks });
    } catch {
      // ignore
    }
  };

  const handleDeleteRoutineItem = (itemId: string) => {
    soundManager.playClickPop();
    const nextRoutines = routines.filter((r) => r.id !== itemId);
    setRoutines(nextRoutines);
    localDb.saveDailyRoutines(nextRoutines);
    firebaseSync.queueDailyRoutinesSync(nextRoutines);
  };

  const handleCopyRoutinesReport = async () => {
    const text = generateRoutinesReportText({
      dateKey: todayKey,
      userName,
      routines,
      handGripReps,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedReport(true);
      soundManager.playClickPop();
      setTimeout(() => setCopiedReport(false), 2200);
    }
  };

  // Render routine movement card using Boxing Drill Card visual architecture
  const renderRoutineCard = (item: DailyRoutineItem, index: number, isLast: boolean) => {
    return (
      <RoutineMovementCard
        key={item.id}
        item={item}
        itemIndex={index}
        totalItems={item.routineType === 'morning' ? morningItems.length : nightItems.length}
        weightUnit={weightUnit}
        onUpdateItem={handleUpdateRoutineItem}
        onDeleteItem={handleDeleteRoutineItem}
        onMoveUp={index > 0 ? () => handleMoveItem(item.id, 'up') : undefined}
        onMoveDown={!isLast ? () => handleMoveItem(item.id, 'down') : undefined}
        onTriggerRestTimer={onTriggerRestTimer}
      />
    );
  };

  return (
    <div className="space-y-4 pb-28 text-white select-none">
      {/* HEADER SECTION */}
      <div className="rounded-3xl border border-white/[0.08] bg-gradient-to-b from-[#181820] to-[#121216] p-4 sm:p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#d4b26f]/20 text-[#eed891]">
                <Sparkles className="w-3.5 h-3.5" />
              </span>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                Daily Routines
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 font-medium">
              Morning &amp; Night Habits • Time &amp; Weight Reps • 2,000 Hand Grip
            </p>
          </div>
          <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
            <button
              type="button"
              onClick={handleCopyRoutinesReport}
              className="flex items-center gap-1.5 rounded-xl border border-[#d4b26f]/40 bg-[#d4b26f]/15 hover:bg-[#d4b26f]/25 px-3 py-1.5 text-xs font-black uppercase text-[#eed891] transition active:scale-95 cursor-pointer shadow-xs min-h-[36px]"
              title="Copy Daily Routines & Habits Report"
            >
              {copiedReport ? (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[3] text-emerald-400" />
                  <span className="text-emerald-400">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Routines Report</span>
                </>
              )}
            </button>

            {(morningDone > 0 || nightDone > 0 || handGripReps > 0) && (
              <button
                type="button"
                onClick={() => setIsResetAllConfirmOpen(true)}
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#16161c] px-2.5 py-1.5 text-xs font-bold text-zinc-400 hover:text-rose-300 hover:border-rose-500/30 transition active:scale-95 cursor-pointer min-h-[36px]"
                title="Reset all routines and hand grip reps for today"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}

            <span className="rounded-lg bg-white/[0.05] px-2.5 py-1.5 font-mono text-xs font-bold text-[#eed891] block min-h-[36px] flex items-center">
              {formatReadableDateKey(todayKey)}
            </span>
          </div>
        </div>

        {/* PILL NAVIGATION TABS */}
        <div className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-[#0b0b0e] p-1 border border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              soundManager.playClickPop();
              setActiveTab('all');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'all'
                ? 'bg-[#d4b26f] text-black shadow-sm font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.playClickPop();
              setActiveTab('morning');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'morning'
                ? 'bg-[#d4b26f] text-black shadow-sm font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Morning</span>
            {morningItems.length > 0 && (
              <span className="text-[10px] font-mono opacity-80">({morningDone}/{morningItems.length})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.playClickPop();
              setActiveTab('night');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'night'
                ? 'bg-[#d4b26f] text-black shadow-sm font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Night</span>
            {nightItems.length > 0 && (
              <span className="text-[10px] font-mono opacity-80">({nightDone}/{nightItems.length})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.playClickPop();
              setActiveTab('handgrip');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'handgrip'
                ? 'bg-[#d4b26f] text-black shadow-sm font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Dumbbell className="w-3.5 h-3.5" />
            <span>Grip</span>
            <span className="text-[10px] font-mono opacity-80">({formatSafeNumber(handGripReps)})</span>
          </button>
        </div>

        {/* Low-Energy Quick Filter: All Movements vs 5-Min Core */}
        {activeTab !== 'handgrip' && (
          <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-xl bg-[#0b0b0e] p-1 border border-white/[0.06] gap-1">
              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  setQuickModeOnly(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  !quickModeOnly
                    ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                All Movements ({morningItems.length + nightItems.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  setQuickModeOnly(true);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  quickModeOnly
                    ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Star className={`w-3 h-3 ${quickModeOnly ? 'fill-black' : 'text-[#d4b26f]'}`} />
                <span>5-Min Core</span>
              </button>
            </div>
            <span className="text-[10px] text-zinc-400">
              {quickModeOnly
                ? hasStarredCore
                  ? 'Showing your ★ pinned essentials'
                  : 'Tap ★ on any card to customize'
                : 'Tap ★ on key movements for busy days'}
            </span>
          </div>
        )}
      </div>

      {/* SAVED TOAST ALERT */}
      {savedToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-2xl border border-emerald-400/50 bg-[#121f18] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-emerald-300 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-top-4">
          <Check className="w-4 h-4 stroke-[3] text-emerald-400" />
          <span>Routine progress saved to history!</span>
        </div>
      )}

      {/* 🌟 SAVE TODAY'S ROUTINES PROGRESS ACTION CARD */}
      <div className={`rounded-3xl border p-4 sm:p-5 shadow-lg space-y-3 transition-all ${
        todayRoutineLog
          ? 'border-emerald-500/40 bg-gradient-to-r from-[#111e17] via-[#14141c] to-[#121218]'
          : 'border-[#d4b26f]/40 bg-gradient-to-r from-[#181824] via-[#14141c] to-[#121218]'
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              todayRoutineLog
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
                : 'bg-[#d4b26f]/20 text-[#eed891] border border-[#d4b26f]/40 shadow-sm'
            }`}>
              {todayRoutineLog ? (
                <BookmarkCheck className="w-6 h-6 stroke-[2.5]" />
              ) : (
                <Save className="w-6 h-6 stroke-[2.5]" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-black text-white">
                  {todayRoutineLog ? "Today's Routine Saved" : "Save Routine Progress"}
                </h3>
                {todayRoutineLog ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                    <Check className="w-3 h-3 stroke-[3]" />
                    {formatLogTime(todayRoutineLog.completedAt) || 'Logged'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-2 py-0.5 text-[10px] font-bold text-[#eed891]">
                    Log Routine
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                {morningDone}/{morningItems.length} Morning · {nightDone}/{nightItems.length} Night · {formatSafeNumber(handGripReps)} Grip Reps · {totalSetsCompleted} Sets Done
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveCurrentRoutineProgress}
              className={`flex h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-2xl px-5 text-xs font-black uppercase tracking-wide transition active:scale-95 cursor-pointer shadow-md min-h-[44px] ${
                todayRoutineLog
                  ? 'border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200'
                  : 'bg-[#d4b26f] hover:bg-[#e2c487] text-black'
              }`}
            >
              {todayRoutineLog ? (
                <>
                  <RotateCcw className="w-4 h-4 stroke-[2.5]" />
                  <span>Update Routine Log</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 stroke-[2.5]" />
                  <span>Save Progress to History</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick Session Reflection / Overall Notes input */}
        <div className="pt-0.5">
          <input
            type="text"
            placeholder="Today's routine reflection (e.g. Great hip mobility, felt loose, good grip endurance)..."
            value={routineSessionNotes}
            onChange={(e) => setRoutineSessionNotes(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-zinc-950/80 px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
          />
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. HAND GRIP REPS TRACKER CARD (2,000 REPS WITH 100-REP BUTTONS)     */}
      {/* ===================================================================== */}
      {(activeTab === 'all' || activeTab === 'handgrip') && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#14141a] p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
                <Dumbbell className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-white">Hand Grip Reps Tracker</h3>
                  <span className="rounded-full bg-[#d4b26f]/20 px-2 py-0.5 text-[10px] font-bold text-[#eed891]">
                    قبضة اليد
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Target: 1,000 reps/day • Ranges to 2,000 max
                </p>
              </div>
            </div>

            {handGripReps > 0 && (
              <button
                type="button"
                onClick={() => setIsResetGripConfirmOpen(true)}
                className="text-xs font-semibold text-zinc-500 hover:text-rose-400 transition cursor-pointer"
                title="Reset reps"
              >
                Reset
              </button>
            )}
          </div>

          {/* LARGE CURRENT REPS DISPLAY */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-black/40 p-3.5 border border-white/[0.04]">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-black font-mono text-[#eed891] tracking-tight">
                  {formatSafeNumber(handGripReps)}
                </span>
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  / 2,000 Reps
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs">
                {handGripReps >= handGripMax ? (
                  <span className="font-bold text-emerald-400 flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5" /> 2,000 Reps Maximum Complete!
                  </span>
                ) : handGripReps >= handGripTarget ? (
                  <span className="font-bold text-[#eed891] flex items-center gap-1">
                    <Target className="w-3.5 h-3.5" /> 1,000 Daily Target Achieved! ({2000 - handGripReps} to Max)
                  </span>
                ) : (
                  <span className="text-zinc-400 font-mono">
                    {formatSafeNumber(handGripTarget - handGripReps)} reps to daily target
                  </span>
                )}
              </div>
            </div>

            {/* Quick Step Buttons */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleUpdateHandGrip(handGripReps - 100)}
                disabled={handGripReps <= 0}
                className="flex h-10 w-12 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-xs font-bold text-zinc-300 hover:bg-white/10 disabled:opacity-25 transition cursor-pointer"
                title="Subtract 100 reps"
              >
                -100
              </button>
              <button
                type="button"
                onClick={() => handleUpdateHandGrip(handGripReps + 100)}
                disabled={handGripReps >= 2000}
                className="flex h-10 px-3.5 items-center justify-center rounded-xl bg-[#d4b26f] text-xs font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 disabled:opacity-25 transition cursor-pointer shadow-md"
                title="Add 100 reps"
              >
                +100 Reps
              </button>
            </div>
          </div>

          {/* PROGRESS BAR WITH 1,000 TARGET MARKER */}
          <div className="space-y-1">
            <div className="relative h-3 w-full overflow-hidden rounded-full bg-zinc-950 border border-white/[0.08]">
              {/* Progress fill */}
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  handGripReps >= handGripMax
                    ? 'bg-gradient-to-r from-[#d4b26f] to-emerald-400'
                    : handGripReps >= handGripTarget
                    ? 'bg-gradient-to-r from-amber-500 to-[#eed891]'
                    : 'bg-[#d4b26f]'
                }`}
                style={{ width: `${handGripPercent}%` }}
              />
              {/* 1,000 reps marker (50%) */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white/70 z-10"
                style={{ left: '50%' }}
                title="1,000 Reps Target Marker"
              />
            </div>
            <div className="flex justify-between text-[10px] font-mono font-bold text-zinc-500">
              <span>0</span>
              <span className="text-[#eed891]">🎯 1,000 (Target)</span>
              <span>2,000 (Max)</span>
            </div>
          </div>

          {/* 20 BUTTONS (EACH BUTTON MAKES 100 REPS, TOTAL 2,000) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                100-Rep Milestone Buttons (1 to 20):
              </span>
              <span className="text-[11px] font-mono text-zinc-400">
                Tap button to set level
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {Array.from({ length: 20 }, (_, i) => {
                const buttonReps = (i + 1) * 100;
                const isFilled = handGripReps >= buttonReps;
                const isTarget = buttonReps === 1000;
                const isMax = buttonReps === 2000;

                return (
                  <button
                    key={buttonReps}
                    type="button"
                    onClick={() => {
                      if (handGripReps === buttonReps) {
                        // Tapping current last filled decreases by 100 (like water tracker)
                        handleUpdateHandGrip(buttonReps - 100);
                      } else {
                        handleUpdateHandGrip(buttonReps);
                      }
                    }}
                    className={`relative flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all cursor-pointer min-h-[48px] ${
                      isFilled
                        ? isMax
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-sm'
                          : isTarget
                          ? 'border-[#d4b26f] bg-[#d4b26f]/30 text-[#eed891] shadow-md ring-1 ring-[#d4b26f]/40'
                          : 'border-[#d4b26f]/40 bg-[#d4b26f]/15 text-white'
                        : 'border-white/[0.06] bg-zinc-950/60 text-zinc-500 hover:border-white/20 hover:text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-mono text-xs font-black">
                      {isFilled && <Check className="w-3 h-3 text-[#eed891]" />}
                      <span>{buttonReps}</span>
                    </div>
                    <span className="text-[9px] uppercase font-bold tracking-tight opacity-75">
                      {isMax ? '🏆 Max' : isTarget ? '🎯 Target' : `+100`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Custom Input Bar */}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="number"
              min="0"
              max="2000"
              step="10"
              placeholder="Exact reps e.g. 750"
              value={handGripInput}
              onChange={(e) => setHandGripInput(e.target.value)}
              className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-mono font-bold text-white placeholder-zinc-600 focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => {
                const parsed = parseInt(handGripInput, 10);
                if (!isNaN(parsed)) handleUpdateHandGrip(parsed);
              }}
              className="rounded-xl border border-white/10 bg-zinc-900 px-4 py-2 text-xs font-bold text-white hover:bg-white/10 transition cursor-pointer min-h-[44px]"
            >
              Set
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. MORNING ROUTINE SECTION (Stretching, Abs, Rope Jumping)            */}
      {/* ===================================================================== */}
      {(activeTab === 'all' || activeTab === 'morning') && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#14141a] p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
                <Sun className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-white">Morning Routine</h3>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    صباحًا
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Stretching, Ab exercises &amp; Jump Rope
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-xs font-bold text-[#eed891]">
                {morningDone}/{morningItems.length} Done
              </span>
              {morningDone > 0 && (
                <button
                  type="button"
                  onClick={() => setResetRoutineConfirmType('morning')}
                  className="text-xs font-semibold text-zinc-500 hover:text-zinc-300 transition cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* List of Morning Routine Items */}
          <div className="space-y-3">
            {displayedMorningItems.length > 0 ? (
              displayedMorningItems.map((item, index) =>
                renderRoutineCard(item, index, index === displayedMorningItems.length - 1)
              )
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-400">
                No Morning movements pinned to 5-Min Core yet. Switch to All Movements or tap ★ on a movement.
              </div>
            )}
          </div>

          {/* Add Morning Item Button */}
          <button
            type="button"
            onClick={() => openAddItem('morning')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#d4b26f]/40 bg-[#d4b26f]/5 py-3.5 text-xs font-black text-[#eed891] hover:bg-[#d4b26f]/10 active:scale-98 transition cursor-pointer min-h-[44px]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>+ Add Morning Exercise / Stretch</span>
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. NIGHT ROUTINE SECTION (Decompression, Mobility, Core)             */}
      {/* ===================================================================== */}
      {(activeTab === 'all' || activeTab === 'night') && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#14141a] p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
                <Moon className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-white">Night Routine</h3>
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                    مساءً
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Decompression, Hip Mobility &amp; Night Reps
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-xs font-bold text-[#eed891]">
                {nightDone}/{nightItems.length} Done
              </span>
              {nightDone > 0 && (
                <button
                  type="button"
                  onClick={() => setResetRoutineConfirmType('night')}
                  className="text-xs font-semibold text-zinc-500 hover:text-zinc-300 transition cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* List of Night Routine Items */}
          <div className="space-y-3">
            {displayedNightItems.length > 0 ? (
              displayedNightItems.map((item, index) =>
                renderRoutineCard(item, index, index === displayedNightItems.length - 1)
              )
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-400">
                No Night movements pinned to 5-Min Core yet. Switch to All Movements or tap ★ on a movement.
              </div>
            )}
          </div>

          {/* Add Night Item Button */}
          <button
            type="button"
            onClick={() => openAddItem('night')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#d4b26f]/40 bg-[#d4b26f]/5 py-3.5 text-xs font-black text-[#eed891] hover:bg-[#d4b26f]/10 active:scale-98 transition cursor-pointer min-h-[44px]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>+ Add Night Exercise / Stretch</span>
          </button>
        </div>
      )}

      {/* BOTTOM ACTION CTA FOR MOBILE */}
      <div className="pt-2 pb-1">
        <button
          type="button"
          onClick={handleSaveCurrentRoutineProgress}
          className={`flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 px-4 text-xs sm:text-sm font-black uppercase tracking-wider transition active:scale-98 cursor-pointer shadow-xl min-h-[50px] ${
            todayRoutineLog
              ? 'border-2 border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200'
              : 'bg-[#d4b26f] hover:bg-[#e2c487] text-black shadow-[0_4px_20px_rgba(212,178,111,0.25)]'
          }`}
        >
          {todayRoutineLog ? (
            <>
              <RotateCcw className="w-5 h-5 stroke-[2.5]" />
              <span>Update Routine Log ({morningDone + nightDone} Done · {formatSafeNumber(handGripReps)} Reps)</span>
            </>
          ) : (
            <>
              <Save className="w-5 h-5 stroke-[2.5]" />
              <span>Save Today&apos;s Routines Progress</span>
            </>
          )}
        </button>
      </div>

      {/* ===================================================================== */}
      {/* EXERCISE / STRETCH EDITOR MODAL                                       */}
      {/* ===================================================================== */}
      {editorState?.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#14141a] p-5 sm:p-6 shadow-2xl text-white space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d4b26f]/20 text-[#eed891]">
                  {editorState.routineType === 'morning' ? (
                    <Sun className="w-5 h-5" />
                  ) : (
                    <Moon className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    {editorState.mode === 'add' ? 'Add Routine Exercise' : 'Edit Routine Exercise'}
                  </h3>
                  <p className="text-xs text-zinc-400 capitalize">
                    {editorState.routineType} Routine
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorState(null)}
                className="text-zinc-500 hover:text-white cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* TRACKING MODE SWITCHER (Time & Reps vs Weight & Reps) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Exercise Tracking Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditorState({ ...editorState, trackingMode: 'time_reps' })}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    editorState.trackingMode === 'time_reps'
                      ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891] shadow-sm'
                      : 'border-white/10 bg-zinc-950 text-zinc-400 hover:border-white/20'
                  }`}
                >
                  <Timer className="w-4 h-4" />
                  <span>Time &amp; Reps</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorState({ ...editorState, trackingMode: 'weight_reps' })}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    editorState.trackingMode === 'weight_reps'
                      ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891] shadow-sm'
                      : 'border-white/10 bg-zinc-950 text-zinc-400 hover:border-white/20'
                  }`}
                >
                  <Scale className="w-4 h-4" />
                  <span>Weight &amp; Reps</span>
                </button>
              </div>
            </div>

            {/* Exercise Title */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Exercise / Movement Name
              </label>
              <input
                type="text"
                placeholder="e.g. Dynamic Hamstring Stretch, Plank, Primal Squat..."
                value={editorState.title}
                onChange={(e) => setEditorState({ ...editorState, title: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-3 text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
              />
            </div>

            {/* Category Selector */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Category
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {(['stretching', 'mobility', 'abs', 'rope', 'weight'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setEditorState({ ...editorState, category: cat })}
                    className={`py-2 px-1 text-xs font-bold rounded-xl border text-center transition cursor-pointer capitalize ${
                      editorState.category === cat
                        ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891]'
                        : 'border-white/10 bg-zinc-950 text-zinc-400 hover:border-white/20'
                    }`}
                  >
                    {cat === 'stretching'
                      ? '🧘 Stretch'
                      : cat === 'mobility'
                      ? '🔄 Mobility'
                      : cat === 'abs'
                      ? '⚡ Abs'
                      : cat === 'rope'
                      ? '⏱️ Rope'
                      : '🏋️ Weight'}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Inputs Based on Tracking Mode */}
            <div className="grid grid-cols-3 gap-2">
              {editorState.trackingMode === 'weight_reps' ? (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    placeholder="e.g. 10"
                    value={editorState.weight || ''}
                    onChange={(e) => setEditorState({ ...editorState, weight: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Duration (min)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 10"
                    value={editorState.durationMinutes || ''}
                    onChange={(e) => setEditorState({ ...editorState, durationMinutes: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Sets
                </label>
                <input
                  type="number"
                  placeholder="e.g. 3"
                  value={editorState.targetSets || ''}
                  onChange={(e) => setEditorState({ ...editorState, targetSets: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Reps
                </label>
                <input
                  type="number"
                  placeholder="e.g. 15"
                  value={editorState.targetReps || ''}
                  onChange={(e) => setEditorState({ ...editorState, targetReps: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[44px]"
                />
              </div>
            </div>

            {/* Caution Warning Input (Gym feature request) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-amber-400 mb-1 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Caution Warning (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Don't arch lower back, keep elbows tucked, left hamstring caution..."
                value={editorState.warning || ''}
                onChange={(e) => setEditorState({ ...editorState, warning: e.target.value })}
                className="w-full rounded-xl border border-amber-500/40 bg-zinc-950 p-3 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            {/* Focus & Form Cues (Permanent) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#d4b26f] mb-1">
                Focus &amp; Form Cue (Permanent · Short lines)
              </label>
              <textarea
                rows={2}
                placeholder={'• Keep spine neutral\n• Breathe calmly through nose'}
                value={editorState.cues || ''}
                onChange={(e) => setEditorState({ ...editorState, cues: e.target.value })}
                className="w-full rounded-xl border border-[#d4b26f]/30 bg-zinc-950 p-3 text-sm font-mono text-white focus:border-[#d4b26f] focus:outline-none resize-none"
              />
            </div>

            {/* Today's Session Note (Temporary) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-sky-300 mb-1">
                Today&apos;s Session Note (Temporary · Resets daily)
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Left hip felt tight during warm-up today..."
                value={editorState.notes || ''}
                onChange={(e) => setEditorState({ ...editorState, notes: e.target.value })}
                className="w-full rounded-xl border border-sky-500/30 bg-zinc-950 p-3 text-sm text-white focus:border-sky-400 focus:outline-none resize-none"
              />
            </div>

            {/* Modal Actions */}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditorState(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!editorState.title.trim()}
                onClick={handleSaveEditorItem}
                className="flex-1 rounded-xl bg-[#d4b26f] py-3 text-xs font-black uppercase text-black hover:bg-[#e2c487] disabled:opacity-30 cursor-pointer transition min-h-[44px]"
              >
                {editorState.mode === 'add' ? 'Add Movement' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DELETE CONFIRMATION MODAL (No window.confirm)                         */}
      {/* ===================================================================== */}
      {deleteConfirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-rose-400 mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Delete Movement?</h3>
                <p className="text-[11px] text-zinc-400">Permanently remove</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2 leading-relaxed">
              Are you sure you want to remove <span className="text-white font-bold">&ldquo;{deleteConfirmItem.title}&rdquo;</span> from your routine?
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmItem(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleExecuteDeleteItem(deleteConfirmItem.id)}
                className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-black uppercase text-white shadow-lg cursor-pointer transition min-h-[44px]"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RESET HAND GRIP CONFIRMATION MODAL                                    */}
      {/* ===================================================================== */}
      {isResetGripConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-amber-400 mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <RotateCcw className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Reset Grip Reps?</h3>
                <p className="text-[11px] text-zinc-400">Clear today&apos;s reps</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2">
              Reset today&apos;s hand grip count back to 0 reps?
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setIsResetGripConfirmOpen(false)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleUpdateHandGrip(0);
                  setIsResetGripConfirmOpen(false);
                }}
                className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 py-2.5 text-xs font-black uppercase text-black cursor-pointer transition min-h-[44px]"
              >
                Reset to 0
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RESET ROUTINE CHECKS CONFIRMATION MODAL                               */}
      {/* ===================================================================== */}
      {resetRoutineConfirmType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-amber-400 mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <RotateCcw className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white capitalize">
                  Reset {resetRoutineConfirmType} Checks?
                </h3>
                <p className="text-[11px] text-zinc-400">Clear completed checkmarks</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2">
              Uncheck all completed exercises in your {resetRoutineConfirmType} routine? Your custom exercise list stays safe.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setResetRoutineConfirmType(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmResetRoutineChecks(resetRoutineConfirmType)}
                className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 py-2.5 text-xs font-black uppercase text-black cursor-pointer transition min-h-[44px]"
              >
                Reset Checks
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RESET ALL ROUTINE PROGRESS CONFIRMATION MODAL                         */}
      {/* ===================================================================== */}
      {isResetAllConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-amber-400 mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <RotateCcw className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Reset Today&apos;s Routines?</h3>
                <p className="text-[11px] text-zinc-400">Clear morning, night &amp; grip reps</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2 leading-relaxed">
              Reset today&apos;s morning checkmarks, night checkmarks, and hand grip reps back to 0? Your movements, custom exercises, and history logs stay completely safe.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setIsResetAllConfirmOpen(false)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetAllToday}
                className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 py-2.5 text-xs font-black uppercase text-black cursor-pointer transition min-h-[44px]"
              >
                Reset All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
