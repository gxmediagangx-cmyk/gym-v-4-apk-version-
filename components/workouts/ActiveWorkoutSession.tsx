'use client';

import React, { useState, useCallback, useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  WorkoutSystem,
  WorkoutDay,
  Exercise,
  AppSettings,
  CompletedSessionLog,
  SessionVibe,
} from '@/lib/types';
import {
  formatExerciseSavedSnapshot,
  getActiveExercisesForDay,
  getDisabledExercisesForDay,
  getShortVariationLabel,
  SESSION_VIBE_OPTIONS,
  setExerciseDisabledState,
} from '@/lib/training-helpers';
import { ExerciseCard } from './ExerciseCard';
import { AddExerciseModal } from './AddExerciseModal';
import {
  ArrowLeft,
  Plus,
  RotateCcw,
  Trophy,
  Timer,
  Clock,
  Pencil,
  Check,
  X,
  EyeOff,
} from 'lucide-react';
import { soundManager } from '@/lib/sound';
import {
  getCurrentTimeHHMM,
  formatTimeTo12h,
  calculateMinutesBetweenTimes,
} from '@/lib/utils';

interface ActiveWorkoutSessionProps {
  system: WorkoutSystem;
  day: WorkoutDay;
  initialVariant?: 'session1' | 'session2';
  settings: AppSettings;
  onExit: () => void;
  onRenameDay?: (newTitle: string) => void;
  onUpdateExercise: (exercise: Exercise) => void;
  onDeleteExercise: (exerciseId: string) => void;
  onAddExercise: (newEx: Exercise) => void;
  onMoveExercise: (exerciseIdOrIndex: string | number, direction: 'up' | 'down') => void;
  onResetChecks: () => void;
  onSaveSession: (log: CompletedSessionLog) => void;
  onTriggerRestTimer: (seconds: number, label?: string) => void;
  onOpenTimer?: () => void;
}

export const ActiveWorkoutSession: React.FC<ActiveWorkoutSessionProps> = ({
  system,
  day,
  initialVariant,
  settings,
  onExit,
  onRenameDay,
  onUpdateExercise,
  onDeleteExercise,
  onAddExercise,
  onMoveExercise,
  onResetChecks,
  onSaveSession,
  onTriggerRestTimer,
  onOpenTimer,
}) => {
  const [currentVariant, setCurrentVariant] = useState<'session1' | 'session2'>(
    initialVariant || day.activeVariant || 'session1'
  );
  const [sessionInstanceId] = useState(() => `sess-${Date.now()}`);
  const [isAddExerciseOpen, setIsAddExerciseOpen] = useState(false);
  const [showSessionCompleteDialog, setShowSessionCompleteDialog] = useState(false);
  const workoutDraftKey = `osama_active_workout_draft_${day.id}`;
  const [sessionNotes, setSessionNotes] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(workoutDraftKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { sessionNotes?: string };
          return parsed.sessionNotes || '';
        }
      } catch {
        // Ignore
      }
    }
    return '';
  });
  const [sessionVibe, setSessionVibe] = useState<SessionVibe | undefined>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(workoutDraftKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { sessionVibe?: SessionVibe };
          return parsed.sessionVibe;
        }
      } catch {
        // Ignore
      }
    }
    return undefined;
  });
  const [exerciseFilter, setExerciseFilter] = useState<'all' | 'remaining' | 'disabled'>('all');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!sessionNotes && !sessionVibe) {
        localStorage.removeItem(workoutDraftKey);
      } else {
        localStorage.setItem(
          workoutDraftKey,
          JSON.stringify({ sessionNotes, sessionVibe })
        );
      }
    } catch {
      // Ignore storage errors
    }
  }, [workoutDraftKey, sessionNotes, sessionVibe]);
  
  // Start Time & Finish Time tracking
  const [workoutStartTime, setWorkoutStartTime] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedDayId = localStorage.getItem('osama_active_workout_start_day_id');
        const saved = localStorage.getItem('osama_active_workout_start_time');
        if (saved && savedDayId === day.id) return saved;
        const now = getCurrentTimeHHMM();
        localStorage.setItem('osama_active_workout_start_time', now);
        localStorage.setItem('osama_active_workout_start_day_id', day.id);
        return now;
      } catch {
        // Ignore storage errors
      }
    }
    return getCurrentTimeHHMM();
  });
  const [workoutEndTime, setWorkoutEndTime] = useState<string>(() => getCurrentTimeHHMM());
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedDayId = localStorage.getItem('osama_active_workout_start_day_id');
        const start =
          savedDayId === day.id
            ? localStorage.getItem('osama_active_workout_start_time') || getCurrentTimeHHMM()
            : getCurrentTimeHHMM();
        const diff = calculateMinutesBetweenTimes(start, getCurrentTimeHHMM());
        return diff > 0 ? diff : 45;
      } catch {
        // Ignore storage errors
      }
    }
    return 45;
  });

  const [isRenamingDay, setIsRenamingDay] = useState(false);
  const [dayTitleInput, setDayTitleInput] = useState(day.title);

  const unit = settings.weightUnit;

  const handleStartTimeChange = (newStart: string) => {
    setWorkoutStartTime(newStart);
    if (typeof window !== 'undefined') {
      localStorage.setItem('osama_active_workout_start_time', newStart);
      localStorage.setItem('osama_active_workout_start_day_id', day.id);
    }
    const diff = calculateMinutesBetweenTimes(newStart, workoutEndTime);
    if (diff > 0) {
      setSessionDurationMinutes(diff);
    }
  };

  const handleEndTimeChange = (newEnd: string) => {
    setWorkoutEndTime(newEnd);
    const diff = calculateMinutesBetweenTimes(workoutStartTime, newEnd);
    if (diff > 0) {
      setSessionDurationMinutes(diff);
    }
  };

  const handleOpenCompleteDialog = () => {
    const now = getCurrentTimeHHMM();
    setWorkoutEndTime(now);
    const diff = calculateMinutesBetweenTimes(workoutStartTime, now);
    if (diff > 0) {
      setSessionDurationMinutes(diff);
    }
    setShowSessionCompleteDialog(true);
  };

  const visibleExercises = getActiveExercisesForDay(day, currentVariant);
  const disabledExercisesForDay = getDisabledExercisesForDay(day);

  const handleEnableFromActiveSession = (
    ex: Exercise,
    nextVariant?: 'both' | 'session1' | 'session2'
  ) => {
    soundManager.playClickPop();
    onUpdateExercise(setExerciseDisabledState(ex, false, nextVariant));
    if (disabledExercisesForDay.length <= 1 && exerciseFilter === 'disabled') {
      setExerciseFilter('all');
    }
  };

  const totalSets = visibleExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const completedSets = visibleExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
    0
  );
  const currentVolume = visibleExercises.reduce(
    (acc, ex) =>
      acc +
      ex.sets
        .filter((s) => s.completed)
        .reduce((sAcc, s) => sAcc + s.weight * s.reps, 0),
    0
  );
  const progressPercent = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

  const handleFinish = (_e?: React.MouseEvent) => {
    let totalVolume = 0;
    let totalSetsDone = 0;
    let totalRepsDone = 0;

    visibleExercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        if (s.completed) {
          totalVolume += s.weight * s.reps;
          totalSetsDone += 1;
          totalRepsDone += s.reps;
        }
      });
    });

    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.7 },
        colors: ['#d4b26f', '#eed891', '#ffffff', '#b38d45'],
      });
    } catch {
      // Ignore
    }

    soundManager.playOverloadLevelUp();

    const activeVariantLabel = currentVariant === 'session1'
      ? (day.session1Label || 'Session 1')
      : (day.session2Label || 'Session 2');

    const finalDayTitle = day.hasVariations
      ? `${day.title} • ${activeVariantLabel}`
      : day.title;

    const log: CompletedSessionLog = {
      id: sessionInstanceId,
      systemId: system.id,
      systemName: system.name,
      dayId: day.id,
      dayTitle: finalDayTitle,
      variant: day.hasVariations ? currentVariant : undefined,
      variantLabel: day.hasVariations ? activeVariantLabel : undefined,
      completedAt: new Date().toISOString(),
      startTime: formatTimeTo12h(workoutStartTime),
      endTime: formatTimeTo12h(workoutEndTime),
      durationMinutes: sessionDurationMinutes,
      totalVolume,
      totalSetsCompleted: totalSetsDone,
      totalRepsCompleted: totalRepsDone,
      exercises: visibleExercises.map((e) => ({
        exerciseId: e.id,
        exerciseName: e.name,
        category: e.category,
        cues: e.cues || undefined,
        notes: e.notes || undefined,
        warning: e.warning || undefined,
        sets: e.sets.map((s) => ({
          setNumber: s.setNumber,
          weight: s.weight,
          reps: s.reps,
          completed: s.completed,
        })),
      })),
      sessionVibe,
      userNotes: sessionNotes || undefined,
    };

    if (typeof window !== 'undefined') {
      localStorage.removeItem('osama_active_workout_start_time');
      localStorage.removeItem('osama_active_workout_start_day_id');
      localStorage.removeItem(workoutDraftKey);
    }

    onSaveSession(log);
    setShowSessionCompleteDialog(false);
    onExit();
  };

  return (
    <div className="space-y-3.5 pb-36">
      {/* Top Controls Bar (Clean normal flow — never overlaps or covers the Active Workout card below) */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={onExit}
          className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-[#14141a] px-3 text-xs font-bold text-zinc-200 hover:text-white active:scale-95 transition touch-manipulation cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Workout Hub</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenTimer && (
            <button
              type="button"
              onClick={onOpenTimer}
              className="flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-white/10 bg-[#16161c] px-2.5 text-xs font-bold text-[#eed891] hover:border-[#d4b26f]/40 hover:text-white active:scale-95 transition touch-manipulation cursor-pointer"
              title="Open rest timer console"
            >
              <Timer className="w-3.5 h-3.5 text-[#d4b26f] shrink-0" />
              <span>Timer</span>
            </button>
          )}

          <button
            type="button"
            onClick={onResetChecks}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#16161c] text-zinc-400 hover:text-white active:scale-95 transition touch-manipulation cursor-pointer"
            title="Reset checkmarks"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsAddExerciseOpen(true)}
            className="flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#d4b26f] px-3 text-xs font-black uppercase tracking-tight text-black hover:bg-[#e2c487] active:scale-95 transition touch-manipulation shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3] shrink-0" />
            <span>Exercise</span>
          </button>
        </div>
      </div>

      {/* Day Overview Telemetry Card */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#d4b26f]">
              Active Workout
            </div>
            {isRenamingDay ? (
              <div className="mt-1 flex items-center gap-1.5 max-w-sm">
                <input
                  type="text"
                  value={dayTitleInput}
                  onChange={(e) => setDayTitleInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (dayTitleInput.trim() && onRenameDay) {
                        onRenameDay(dayTitleInput.trim());
                        soundManager.playClickPop();
                      }
                      setIsRenamingDay(false);
                    } else if (e.key === 'Escape') {
                      setIsRenamingDay(false);
                    }
                  }}
                  autoFocus
                  placeholder="Day title..."
                  className="w-full rounded-xl border border-[#d4b26f] bg-black/80 px-2.5 py-1 text-xs sm:text-sm font-bold text-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (dayTitleInput.trim() && onRenameDay) {
                      onRenameDay(dayTitleInput.trim());
                      soundManager.playClickPop();
                    }
                    setIsRenamingDay(false);
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#d4b26f] text-black hover:bg-[#e2c487]"
                  title="Save title"
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsRenamingDay(false)}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 hover:text-white"
                  title="Cancel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-snug">
                  {day.title}
                </h1>
                {day.hasVariations && (
                  <span className="rounded bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-[#eed891]">
                    {currentVariant === 'session1' ? (day.session1Label || 'Session 1') : (day.session2Label || 'Session 2')}
                  </span>
                )}
                {onRenameDay && (
                  <button
                    type="button"
                    onClick={() => {
                      setDayTitleInput(day.title);
                      setIsRenamingDay(true);
                    }}
                    className="p-1 rounded-md text-zinc-500 hover:text-[#eed891] hover:bg-white/5 transition"
                    title="Rename workout day"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="text-right shrink-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Completed
            </div>
            <div className="font-mono text-base font-black text-[#eed891] mt-0.5">
              {progressPercent}%
            </div>
          </div>
        </div>

        {/* 3 Telemetry Metrics */}
        <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-white/[0.05] pt-3 text-center">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Volume</div>
            <div className="font-mono text-base font-black text-white mt-0.5">
              {currentVolume.toLocaleString()} <span className="text-xs text-zinc-400 font-normal">{unit}</span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Sets Done</div>
            <div className="font-mono text-base font-black text-white mt-0.5">
              {completedSets} <span className="text-zinc-500 font-normal">/ {totalSets}</span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Remaining</div>
            <div className="font-mono text-base font-black text-zinc-200 mt-0.5">
              {totalSets - completedSets}
            </div>
          </div>
        </div>

        <div className="mt-2.5 h-1 w-full rounded-full bg-zinc-900 overflow-hidden">
          <div
            className="h-full bg-[#d4b26f] transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Start Time Quick View & Edit */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/[0.06] px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-3.5 h-3.5 text-[#d4b26f] shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Started Training:
            </span>
            <span className="font-mono text-xs font-black text-[#eed891]">
              {formatTimeTo12h(workoutStartTime)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <label className="text-[10px] uppercase font-bold text-zinc-500 cursor-pointer">
              Edit:
            </label>
            <input
              type="time"
              value={workoutStartTime}
              onChange={(e) => handleStartTimeChange(e.target.value)}
              className="rounded-lg border border-white/10 bg-zinc-900 px-2 py-0.5 font-mono text-xs font-bold text-white focus:border-[#d4b26f] focus:outline-none cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Session Variation Segmented Switcher */}
      {day.hasVariations && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-2.5 shadow-sm">
          <div className="flex items-center justify-between px-1 mb-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Session Variation
              </span>
              <span className="rounded bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#eed891]">
                Continuous Overload
              </span>
            </div>
            <span className="text-[10px] font-medium text-zinc-400">
              Weights carry over automatically
            </span>
          </div>

          <div className="flex rounded-xl bg-black/60 p-1 border border-white/10 gap-1">
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                setCurrentVariant('session1');
                if (typeof window !== 'undefined') {
                  try {
                    localStorage.setItem(`osama_active_workout_variant_${day.id}`, 'session1');
                    localStorage.setItem('osama_active_workout_variant', 'session1');
                  } catch {
                    // Ignore storage error
                  }
                }
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 touch-manipulation cursor-pointer ${
                currentVariant === 'session1'
                  ? 'bg-[#d4b26f] text-black shadow-md font-black'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>{day.session1Label || 'Session 1 (Sunday)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                setCurrentVariant('session2');
                if (typeof window !== 'undefined') {
                  try {
                    localStorage.setItem(`osama_active_workout_variant_${day.id}`, 'session2');
                    localStorage.setItem('osama_active_workout_variant', 'session2');
                  } catch {
                    // Ignore storage error
                  }
                }
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 touch-manipulation cursor-pointer ${
                currentVariant === 'session2'
                  ? 'bg-[#d4b26f] text-black shadow-md font-black'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>{day.session2Label || 'Session 2 (Wednesday)'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Exercises Cards */}
      {(visibleExercises.length > 0 || disabledExercisesForDay.length > 0) ? (() => {
        const remainingExercises = visibleExercises.filter(
          (ex) => ex.sets.length === 0 || !ex.sets.every((s) => s.completed)
        );
        const effectiveFilter =
          exerciseFilter === 'disabled' && disabledExercisesForDay.length === 0
            ? 'all'
            : exerciseFilter;
        const displayedExercises =
          effectiveFilter === 'remaining' ? remainingExercises : visibleExercises;
        const s1Short = getShortVariationLabel(day.session1Label, 'session1', day.session2Label);
        const s2Short = getShortVariationLabel(day.session2Label, 'session2', day.session1Label);

        return (
          <div className="space-y-3">
            {/* Compact Filter Toggle: All / Remaining Only / Disabled (this day only) */}
            <div className="flex items-center justify-between gap-2 px-0.5 flex-wrap">
              <div className="inline-flex flex-wrap rounded-xl bg-[#121217] p-1 border border-white/[0.08] gap-1">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    setExerciseFilter('all');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    effectiveFilter === 'all'
                      ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  All ({visibleExercises.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    setExerciseFilter('remaining');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    effectiveFilter === 'remaining'
                      ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Remaining Only ({remainingExercises.length})
                </button>
                {disabledExercisesForDay.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClickPop();
                      setExerciseFilter('disabled');
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      effectiveFilter === 'disabled'
                        ? 'bg-zinc-200 text-black font-black shadow-xs'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>Disabled ({disabledExercisesForDay.length})</span>
                  </button>
                )}
              </div>
              <span className="text-[11px] font-mono text-zinc-500">
                {visibleExercises.length - remainingExercises.length}/{visibleExercises.length} exercises done
              </span>
            </div>

            {effectiveFilter === 'disabled' ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-white/[0.06] bg-[#121217] px-3.5 py-2.5">
                  <div className="text-xs font-bold text-zinc-200">
                    {day.title} — Disabled Exercises ({disabledExercisesForDay.length})
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Only exercises disabled on this day appear here. Tap Enable to bring any exercise back at your exact saved weights and reps.
                  </p>
                </div>

                {disabledExercisesForDay.map((ex) => {
                  const savedVar = ex.variant || 'both';
                  const savedVarLabel =
                    savedVar === 'session1'
                      ? `${s1Short} Only`
                      : savedVar === 'session2'
                      ? `${s2Short} Only`
                      : 'Both Days';

                  return (
                    <div
                      key={ex.id}
                      className="rounded-2xl border border-zinc-800 bg-[#14141c] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-zinc-100">{ex.name}</span>
                            {day.hasVariations && (
                              <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-400">
                                Was: {savedVarLabel}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[#eed891]/90 mt-1">
                            {formatExerciseSavedSnapshot(ex, unit)}
                          </div>
                          {ex.cues && (
                            <div className="text-[11px] text-zinc-400 mt-1 truncate">
                              📌 {ex.cues}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleEnableFromActiveSession(ex)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#d4b26f] px-3 py-2 text-xs font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Enable</span>
                        </button>
                      </div>

                      {day.hasVariations && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-white/[0.06]">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                            Enable Into:
                          </span>
                          <div className="inline-flex flex-wrap rounded-lg bg-black/70 p-0.5 border border-white/10 gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleEnableFromActiveSession(ex, 'session1')}
                              className="px-2 py-0.5 rounded text-[10px] font-bold text-sky-300 hover:bg-sky-500/20 transition cursor-pointer"
                            >
                              {s1Short} Only
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEnableFromActiveSession(ex, 'both')}
                              className="px-2 py-0.5 rounded text-[10px] font-bold text-[#eed891] hover:bg-[#d4b26f]/20 transition cursor-pointer"
                            >
                              Both Days
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEnableFromActiveSession(ex, 'session2')}
                              className="px-2 py-0.5 rounded text-[10px] font-bold text-indigo-300 hover:bg-indigo-500/20 transition cursor-pointer"
                            >
                              {s2Short} Only
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : visibleExercises.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center space-y-2.5">
                <p className="text-xs text-zinc-400">
                  No active exercises left for {day.hasVariations ? (currentVariant === 'session1' ? (day.session1Label || 'Session 1') : (day.session2Label || 'Session 2')) : day.title}.
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setExerciseFilter('disabled')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#181822] px-3.5 py-2 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                    <span>View Disabled ({disabledExercisesForDay.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddExerciseOpen(true)}
                    className="rounded-xl bg-[#d4b26f] px-4 py-2 text-xs font-bold text-black cursor-pointer"
                  >
                    Add Exercise
                  </button>
                </div>
              </div>
            ) : displayedExercises.length > 0 ? (
              displayedExercises.map((exercise) => {
                const fullIdx = visibleExercises.findIndex((e) => e.id === exercise.id);
                return (
                  <ExerciseCard
                    key={exercise.id}
                    exercise={exercise}
                    exerciseIndex={fullIdx >= 0 ? fullIdx : 0}
                    totalExercises={visibleExercises.length}
                    hasVariations={day.hasVariations}
                    session1Label={day.session1Label}
                    session2Label={day.session2Label}
                    currentVariant={currentVariant}
                    currentDayId={day.id}
                    currentSessionLogId={sessionInstanceId}
                    settings={settings}
                    onUpdateExercise={onUpdateExercise}
                    onDeleteExercise={onDeleteExercise}
                    onMoveUp={() => onMoveExercise(exercise.id, 'up')}
                    onMoveDown={() => onMoveExercise(exercise.id, 'down')}
                    onTriggerRestTimer={onTriggerRestTimer}
                  />
                );
              })
            ) : (
              <div className="rounded-2xl border border-[#d4b26f]/25 bg-[#121217] p-6 text-center space-y-2.5">
                <p className="text-xs sm:text-sm font-bold text-[#eed891]">
                  All exercises checked off for today!
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExerciseFilter('all')}
                    className="rounded-xl border border-white/10 bg-[#181822] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                  >
                    Show All
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenCompleteDialog}
                    className="rounded-xl bg-[#d4b26f] px-3.5 py-1.5 text-xs font-black uppercase text-black hover:bg-[#e2c487] cursor-pointer"
                  >
                    Finish & Save
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })() : (
        <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
          <p className="text-xs text-zinc-400">
            No exercises configured for {currentVariant === 'session1' ? (day.session1Label || 'Session 1') : (day.session2Label || 'Session 2')}.
          </p>
          <button
            onClick={() => setIsAddExerciseOpen(true)}
            className="mt-3 rounded-xl bg-[#d4b26f] px-4 py-2 text-xs font-bold text-black"
          >
            Add Exercise
          </button>
        </div>
      )}

      {/* Mobile-First Docked Bottom Action Bar - Always visible, thumb reachable from any scroll position */}
      {visibleExercises.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#0c0c10]/98 backdrop-blur-2xl px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-12px_36px_rgba(0,0,0,0.85)]">
          <div className="mx-auto max-w-[430px]">
            <button
              type="button"
              onClick={handleOpenCompleteDialog}
              className="flex h-12 w-full items-center justify-between gap-2 whitespace-nowrap rounded-2xl bg-[#d4b26f] px-3.5 text-xs font-black uppercase tracking-wide text-black shadow-xl hover:bg-[#e2c487] active:scale-[0.98] transition touch-manipulation cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/15 text-black">
                  <Trophy className="h-4 w-4 stroke-[2.5]" />
                </div>
                <span className="truncate">Complete & Save Workout</span>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-lg bg-black/15 px-2.5 py-1 font-mono text-[11px] font-black text-black">
                {completedSets}/{totalSets} Sets Done →
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Add Exercise Modal */}
      <AddExerciseModal
        isOpen={isAddExerciseOpen}
        onClose={() => setIsAddExerciseOpen(false)}
        onAddExercise={onAddExercise}
        defaultWeightUnit={settings.weightUnit}
        hasVariations={day.hasVariations}
        session1Label={day.session1Label}
        session2Label={day.session2Label}
        initialVariant={currentVariant}
      />

      {/* Session Finish Modal with Start/Finish Time Tracking & Auto-Calculated Duration */}
      {showSessionCompleteDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#14141a] p-5 sm:p-6 shadow-2xl text-white max-h-[90vh] overflow-y-auto no-scrollbar">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#d4b26f] text-black">
                <Trophy className="h-6 w-6 stroke-[2.5]" />
              </div>
              <div>
                <h3 className="text-base font-black">Workout Completed!</h3>
                <p className="text-xs text-zinc-400">{day.title}</p>
              </div>
            </div>

            <div className="mt-4 space-y-3.5">
              {/* Session Vibe Selector (Energy / Fatigue Context) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    How did this session feel?
                  </label>
                  <span className="text-[10px] text-zinc-500">Optional</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SESSION_VIBE_OPTIONS.map((vibe) => {
                    const isSelected = sessionVibe === vibe.id;
                    return (
                      <button
                        key={vibe.id}
                        type="button"
                        onClick={() => {
                          soundManager.playClickPop();
                          setSessionVibe(isSelected ? undefined : vibe.id);
                        }}
                        className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                          isSelected
                            ? 'border-[#d4b26f] bg-[#d4b26f]/15 text-[#eed891]'
                            : 'border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <span className="text-sm leading-none">{vibe.emoji}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">{vibe.label}</div>
                          <div className="text-[9px] text-zinc-400 truncate">{vibe.shortHint}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Start & Finish Time Inputs */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#d4b26f]" />
                    Started At
                  </label>
                  <input
                    type="time"
                    value={workoutStartTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white font-mono font-bold focus:border-[#d4b26f] focus:outline-none"
                  />
                  <div className="mt-0.5 text-[10px] text-zinc-500 font-mono">
                    {formatTimeTo12h(workoutStartTime)}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-emerald-400" />
                    Finished At
                  </label>
                  <input
                    type="time"
                    value={workoutEndTime}
                    onChange={(e) => handleEndTimeChange(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white font-mono font-bold focus:border-[#d4b26f] focus:outline-none"
                  />
                  <div className="mt-0.5 text-[10px] text-zinc-500 font-mono">
                    {formatTimeTo12h(workoutEndTime)}
                  </div>
                </div>
              </div>

              {/* Auto-Calculated Duration Banner */}
              <div className="flex items-center justify-between rounded-xl border border-[#d4b26f]/30 bg-[#d4b26f]/10 px-3 py-2.5">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#d4b26f]">
                    Total Duration
                  </span>
                  <p className="text-[10px] text-zinc-400">Auto-calculated from times</p>
                </div>
                <div className="flex items-center gap-1 font-mono font-black text-sm text-[#eed891]">
                  <input
                    type="number"
                    value={sessionDurationMinutes}
                    onChange={(e) => setSessionDurationMinutes(parseInt(e.target.value) || 0)}
                    className="w-14 rounded-lg border border-white/10 bg-black/60 px-2 py-1 text-center font-mono text-sm font-black text-white focus:outline-none"
                  />
                  <span>min</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Personal Workout Notes
                </label>
                <textarea
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="e.g. Incline press felt great, hit all targets with solid form..."
                  rows={2}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setShowSessionCompleteDialog(false)}
                className="flex-1 rounded-xl border border-white/10 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
              >
                Back
              </button>
              <button
                onClick={handleFinish}
                className="flex-1 rounded-xl bg-[#d4b26f] py-2.5 text-xs font-black uppercase text-black hover:bg-[#e2c487]"
              >
                Save Workout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
