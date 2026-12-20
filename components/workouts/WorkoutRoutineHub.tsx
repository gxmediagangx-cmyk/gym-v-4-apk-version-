'use client';

import React, { useState } from 'react';
import {
  WorkoutSystem,
  WorkoutDay,
  AppSettings,
  CompletedSessionLog,
  WeeklyScheduleSlot,
  WeeklyScheduleColor,
} from '@/lib/types';
import { withBasePath } from '@/lib/asset-path';
import {
  Dumbbell,
  Play,
  Layers,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Pencil,
  Check,
  X,
  Plus,
  Trash2,
  Copy,
  EyeOff,
  RotateCcw,
} from 'lucide-react';
import { formatSafeDate } from '@/lib/utils';
import { soundManager } from '@/lib/sound';
import { useMounted } from '@/hooks/use-mounted';
import {
  WEEKDAY_SLOTS_META,
  WEEKLY_SCHEDULE_COLOR_OPTIONS,
  WeeklySchedulePresetOption,
  buildQuickSchedulePresetsForSystem,
  formatExerciseSavedSnapshot,
  getActiveExercisesForDay,
  getAllEnabledExercisesForDay,
  getDefaultWeeklyScheduleForSystem,
  getDisabledExercisesForDay,
  getShortVariationLabel,
  getWeeklyScheduleTileClasses,
  resolveWeeklyScheduleForSystem,
  setExerciseDisabledState,
  shiftWeeklySchedule,
  summarizeWeeklySchedule,
  swapWeeklyScheduleSlots,
} from '@/lib/training-helpers';
import { SystemEditorModal } from './SystemEditorModal';
import { CreateSplitModal } from './CreateSplitModal';

const WEEKLY_SCHEDULE_STORAGE_PREFIX = 'osama_weekly_schedule_v1_';

interface StoredWeeklyScheduleOverride {
  weeklySchedule?: WeeklyScheduleSlot[];
  weeklySummary?: string;
}

function readStoredWeeklyScheduleOverride(
  systemId: string
): StoredWeeklyScheduleOverride | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${WEEKLY_SCHEDULE_STORAGE_PREFIX}${systemId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWeeklyScheduleOverride;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredWeeklyScheduleOverride(
  systemId: string,
  data: StoredWeeklyScheduleOverride | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${WEEKLY_SCHEDULE_STORAGE_PREFIX}${systemId}`;
    if (!data) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(data));
    }
  } catch {
    // ignore storage quota errors
  }
}

interface WorkoutRoutineHubProps {
  systems: WorkoutSystem[];
  settings: AppSettings;
  workoutLogs: CompletedSessionLog[];
  onSelectDayToStart: (dayId: string, variant?: 'session1' | 'session2') => void;
  onUpdateSystems: (updated: WorkoutSystem[]) => void;
}

export const WorkoutRoutineHub: React.FC<WorkoutRoutineHubProps> = ({
  systems,
  settings,
  workoutLogs,
  onSelectDayToStart,
  onUpdateSystems,
}) => {
  const mounted = useMounted();
  const currentSystem = systems.find((s) => s.isCurrent) || systems[0] || null;
  const [isSystemEditorOpen, setIsSystemEditorOpen] = useState(false);
  const [isCreateSplitOpen, setIsCreateSplitOpen] = useState(false);
  const [isProgramPickerOpen, setIsProgramPickerOpen] = useState(false);
  const [isEditingSchedule, setIsEditingSchedule] = useState(false);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [slotTagDraft, setSlotTagDraft] = useState('');
  const [expandedDayId, setExpandedDayId] = useState<string | null>(null);
  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [renameExerciseName, setRenameExerciseName] = useState('');
  const [expandedFilter, setExpandedFilter] = useState<Record<string, 'all' | 'session1' | 'session2' | 'disabled'>>({});
  const [selectedVariants, setSelectedVariants] = useState<Record<string, 'session1' | 'session2'>>(() => {
    const initial: Record<string, 'session1' | 'session2'> = {};
    if (typeof window !== 'undefined') {
      try {
        currentSystem?.days.forEach((d) => {
          if (d.hasVariations) {
            const saved = localStorage.getItem(`osama_active_workout_variant_${d.id}`);
            if (saved === 'session1' || saved === 'session2') {
              initial[d.id] = saved;
            } else if (d.activeVariant) {
              initial[d.id] = d.activeVariant;
            }
          }
        });
      } catch {
        // ignore
      }
    }
    return initial;
  });

  const getDayVariant = (day: WorkoutDay): 'session1' | 'session2' => {
    return selectedVariants[day.id] || day.activeVariant || 'session1';
  };

  const handleSelectDayVariant = (dayId: string, variant: 'session1' | 'session2') => {
    soundManager.playClickPop();
    setSelectedVariants((prev) => ({ ...prev, [dayId]: variant }));
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`osama_active_workout_variant_${dayId}`, variant);
        localStorage.setItem('osama_active_workout_variant', variant);
      } catch {
        // ignore
      }
    }
    const updatedDays = currentSystem.days.map((d) =>
      d.id === dayId ? { ...d, activeVariant: variant } : d
    );
    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    onUpdateSystems(updatedSystems);
  };

  const handleSetExerciseVariant = (
    dayId: string,
    exId: string,
    newVariant: 'both' | 'session1' | 'session2'
  ) => {
    const updatedDays = currentSystem.days.map((d) => {
      if (d.id !== dayId) return d;
      return {
        ...d,
        exercises: d.exercises.map((e) => {
          if (e.id !== exId) return e;
          return setExerciseDisabledState(e, false, newVariant);
        }),
      };
    });
    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    soundManager.playClickPop();
    onUpdateSystems(updatedSystems);
  };

  const handleSetExerciseDisabled = (
    dayId: string,
    exId: string,
    disabled: boolean,
    nextVariant?: 'both' | 'session1' | 'session2'
  ) => {
    const updatedDays = currentSystem.days.map((d) => {
      if (d.id !== dayId) return d;
      return {
        ...d,
        exercises: d.exercises.map((e) => {
          if (e.id !== exId) return e;
          return setExerciseDisabledState(e, disabled, nextVariant);
        }),
      };
    });
    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    soundManager.playClickPop();
    onUpdateSystems(updatedSystems);
  };

  if (!currentSystem) {
    return <div className="p-8 text-center text-zinc-500">No workout systems found.</div>;
  }

  const handleStartRename = (day: WorkoutDay) => {
    setEditingDayId(day.id);
    setRenameTitle(day.title);
  };

  const handleStartRenameExercise = (exId: string, currentName: string) => {
    setEditingExerciseId(exId);
    setRenameExerciseName(currentName);
    soundManager.playClickPop();
  };

  const handleSaveRenameExercise = (dayId: string, exId: string) => {
    if (!renameExerciseName.trim()) {
      setEditingExerciseId(null);
      return;
    }
    const updatedDays = currentSystem.days.map((d) => {
      if (d.id !== dayId) return d;
      return {
        ...d,
        exercises: d.exercises.map((e) =>
          e.id === exId ? { ...e, name: renameExerciseName.trim() } : e
        ),
      };
    });
    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    soundManager.playClickPop();
    onUpdateSystems(updatedSystems);
    setEditingExerciseId(null);
  };

  const handleToggleExerciseVariant = (dayId: string, exId: string) => {
    const updatedDays = currentSystem.days.map((d) => {
      if (d.id !== dayId) return d;
      return {
        ...d,
        exercises: d.exercises.map((e) => {
          if (e.id !== exId) return e;
          const nextVariant: 'both' | 'session1' | 'session2' =
            e.variant === 'session1' ? 'session2' : e.variant === 'session2' ? 'both' : 'session1';
          return { ...e, variant: nextVariant };
        }),
      };
    });
    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    soundManager.playClickPop();
    onUpdateSystems(updatedSystems);
  };

  const handleSaveRename = (dayId: string) => {
    if (!renameTitle.trim()) {
      setEditingDayId(null);
      return;
    }
    const updatedDays = currentSystem.days.map((d) =>
      d.id === dayId ? { ...d, title: renameTitle.trim() } : d
    );
    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    soundManager.playClickPop();
    onUpdateSystems(updatedSystems);
    setEditingDayId(null);
  };

  const handleSelectSystem = (systemId: string) => {
    const updated = systems.map((s) => ({
      ...s,
      isCurrent: s.id === systemId,
    }));
    soundManager.playClickPop();
    setIsEditingSchedule(false);
    setSelectedSlotIdx(null);
    onUpdateSystems(updated);
    setIsProgramPickerOpen(false);
  };

  const handleCreateNewSystem = (newSystem: WorkoutSystem) => {
    const updated = systems.map((s) => ({ ...s, isCurrent: false }));
    onUpdateSystems([...updated, { ...newSystem, isCurrent: true }]);
    soundManager.playOverloadLevelUp();
    setIsCreateSplitOpen(false);
    setIsProgramPickerOpen(false);
  };

  const handleDuplicateSystem = (systemId: string) => {
    const source = systems.find((s) => s.id === systemId);
    if (!source) return;
    const timestamp = Date.now();
    const duplicated: WorkoutSystem = {
      ...source,
      id: `system-${timestamp}-${Math.random().toString(36).substring(2, 6)}`,
      name: `${source.name} (Copy)`,
      isCurrent: true,
      createdAt: new Date().toISOString(),
      days: source.days.map((d, dIdx) => ({
        ...d,
        id: `day-${timestamp}-${dIdx}-${Math.random().toString(36).substring(2, 6)}`,
        exercises: d.exercises.map((e, eIdx) => ({
          ...e,
          id: `ex-${timestamp}-${eIdx}-${Math.random().toString(36).substring(2, 6)}`,
          sets: e.sets.map((s, sIdx) => ({
            ...s,
            id: `set-${timestamp}-${sIdx}-${Math.random().toString(36).substring(2, 6)}`,
          })),
        })),
      })),
    };
    const updated = systems.map((s) => ({ ...s, isCurrent: false }));
    onUpdateSystems([...updated, duplicated]);
    soundManager.playOverloadLevelUp();
    setIsProgramPickerOpen(false);
  };

  const handleDeleteSystem = (systemId: string) => {
    if (systems.length <= 1) return;
    const remaining = systems.filter((s) => s.id !== systemId);
    const next = remaining.map((s, idx) => ({
      ...s,
      isCurrent: idx === 0,
    }));
    soundManager.playClickPop();
    onUpdateSystems(next);
    setIsSystemEditorOpen(false);
  };

  const handleMoveExerciseInDay = (
    dayId: string,
    exId: string,
    direction: 'up' | 'down',
    activeVariant?: 'session1' | 'session2'
  ) => {
    const updatedDays = currentSystem.days.map((d) => {
      if (d.id !== dayId) return d;
      const visible = d.hasVariations
        ? d.exercises.filter((ex) => !ex.disabled && (!ex.variant || ex.variant === 'both' || ex.variant === activeVariant))
        : d.exercises.filter((ex) => !ex.disabled);
      const vIdx = visible.findIndex((e) => e.id === exId);
      if (vIdx === -1) return d;
      const targetVIdx = direction === 'up' ? vIdx - 1 : vIdx + 1;
      if (targetVIdx < 0 || targetVIdx >= visible.length) return d;

      const targetEx = visible[targetVIdx];
      const curIndex = d.exercises.findIndex((e) => e.id === exId);
      const targetIndex = d.exercises.findIndex((e) => e.id === targetEx.id);
      if (curIndex === -1 || targetIndex === -1) return d;

      const nextExercises = [...d.exercises];
      const [moved] = nextExercises.splice(curIndex, 1);
      nextExercises.splice(targetIndex, 0, moved);
      return { ...d, exercises: nextExercises };
    });

    const updatedSystems = systems.map((s) =>
      s.id === currentSystem.id ? { ...s, days: updatedDays } : s
    );
    soundManager.playClickPop();
    onUpdateSystems(updatedSystems);
  };

  const getLastCompletedTime = (dayId: string) => {
    const matchingLog = workoutLogs.find((l) => l.dayId === dayId);
    if (!matchingLog) return null;

    const logDate = formatSafeDate(matchingLog.completedAt);
    return `Last: ${logDate}`;
  };

  return (
    <div className="space-y-4 pb-32">
      {/* App Cover Banner Hero */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121217] shadow-xl group">
        <div className="relative aspect-[16/8] sm:aspect-[16/7] w-full overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={withBasePath('/app-cover.jpg')}
            alt="Osama The Best Cover"
            className="h-full w-full object-cover object-top transition duration-700 group-hover:scale-105"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121217] via-[#121217]/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-transparent" />

          <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#d4b26f]/20 border border-[#d4b26f]/40 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#eed891] backdrop-blur-md">
                {currentSystem.id === 'system-aesthetic-4day' ? 'Aesthetic Protocol' : 'Active Training Split'}
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white drop-shadow-md mt-1">
                {currentSystem.name}
              </h2>
            </div>
            <div className="text-right">
              <span className="inline-block rounded-lg bg-black/60 backdrop-blur-md border border-white/10 px-2 py-1 text-[11px] font-bold text-zinc-300 drop-shadow">
                {currentSystem.days.length} Days Split
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Weekly Training Protocol Overview */}
      {(() => {
        const storedOverride =
          mounted && !currentSystem.weeklySchedule
            ? readStoredWeeklyScheduleOverride(currentSystem.id)
            : null;
        const effectiveSystem = storedOverride
          ? {
              ...currentSystem,
              weeklySchedule: storedOverride.weeklySchedule ?? currentSystem.weeklySchedule,
              weeklySummary: storedOverride.weeklySummary ?? currentSystem.weeklySummary,
            }
          : currentSystem;
        const scheduleSlots = resolveWeeklyScheduleForSystem(effectiveSystem);
        const autoSummary = summarizeWeeklySchedule(scheduleSlots);
        const displayedSummary = effectiveSystem.weeklySummary?.trim() || autoSummary;
        const todaySlotIdx = mounted ? new Date().getDay() : -1;
        const activeSlotIdx =
          selectedSlotIdx !== null
            ? selectedSlotIdx
            : isEditingSchedule
            ? todaySlotIdx >= 0
              ? todaySlotIdx
              : 0
            : null;
        const activeSlot = activeSlotIdx !== null ? scheduleSlots[activeSlotIdx] : null;
        const quickPresets = buildQuickSchedulePresetsForSystem(currentSystem);
        const linkedTargetDay =
          activeSlot?.linkedDayId
            ? currentSystem.days.find((d) => d.id === activeSlot.linkedDayId) || null
            : null;

        const commitScheduleUpdate = (
          nextSlots: WeeklyScheduleSlot[],
          nextSummary?: string
        ) => {
          const resolvedSummary =
            nextSummary !== undefined ? nextSummary : effectiveSystem.weeklySummary;
          writeStoredWeeklyScheduleOverride(currentSystem.id, {
            weeklySchedule: nextSlots,
            weeklySummary: resolvedSummary,
          });
          const updatedSystems = systems.map((s) =>
            s.id === currentSystem.id
              ? {
                  ...s,
                  weeklySchedule: nextSlots,
                  weeklySummary: resolvedSummary,
                }
              : s
          );
          onUpdateSystems(updatedSystems);
        };

        const selectSlotIndex = (idx: number) => {
          soundManager.playClickPop();
          if (!isEditingSchedule && selectedSlotIdx === idx) {
            setSelectedSlotIdx(null);
            return;
          }
          setSelectedSlotIdx(idx);
          setSlotTagDraft(scheduleSlots[idx]?.tag || '');
        };

        const handleShiftSchedule = (delta: 1 | -1) => {
          soundManager.playClickPop();
          const shifted = shiftWeeklySchedule(scheduleSlots, delta);
          commitScheduleUpdate(shifted);
          if (activeSlotIdx !== null) {
            const nextFocusIdx = (activeSlotIdx + delta + 7) % 7;
            setSelectedSlotIdx(nextFocusIdx);
            setSlotTagDraft(shifted[nextFocusIdx]?.tag || '');
          }
        };

        const handleSwapActiveSlot = (direction: -1 | 1) => {
          if (activeSlotIdx === null) return;
          soundManager.playClickPop();
          const targetIdx = (activeSlotIdx + direction + 7) % 7;
          const swapped = swapWeeklyScheduleSlots(scheduleSlots, activeSlotIdx, targetIdx);
          commitScheduleUpdate(swapped);
          setSelectedSlotIdx(targetIdx);
          setSlotTagDraft(swapped[targetIdx]?.tag || '');
        };

        const handleApplyPreset = (preset: WeeklySchedulePresetOption) => {
          if (activeSlotIdx === null) return;
          soundManager.playClickPop();
          const nextSlots = scheduleSlots.map((slot, idx) =>
            idx === activeSlotIdx
              ? {
                  ...slot,
                  tag: preset.tag,
                  color: preset.color,
                  linkedDayId: preset.linkedDayId,
                  linkedVariant: preset.linkedVariant,
                }
              : slot
          );
          setSlotTagDraft(preset.tag);
          commitScheduleUpdate(nextSlots);
        };

        const handleChangeSlotColor = (color: WeeklyScheduleColor) => {
          if (activeSlotIdx === null) return;
          soundManager.playClickPop();
          const nextSlots = scheduleSlots.map((slot, idx) =>
            idx === activeSlotIdx ? { ...slot, color } : slot
          );
          commitScheduleUpdate(nextSlots);
        };

        const handleCommitCustomTag = (rawVal: string) => {
          if (activeSlotIdx === null) return;
          const normalized = rawVal.trim() || 'Rest';
          const nextSlots = scheduleSlots.map((slot, idx) =>
            idx === activeSlotIdx
              ? {
                  ...slot,
                  tag: normalized,
                  linkedDayId: normalized.toLowerCase() === 'rest' ? undefined : slot.linkedDayId,
                  linkedVariant: normalized.toLowerCase() === 'rest' ? undefined : slot.linkedVariant,
                  color: normalized.toLowerCase() === 'rest' ? 'zinc' : slot.color,
                }
              : slot
          );
          setSlotTagDraft(normalized);
          commitScheduleUpdate(nextSlots);
        };

        const handleResetSchedule = () => {
          soundManager.playClickPop();
          const resetDefault = getDefaultWeeklyScheduleForSystem(currentSystem);
          writeStoredWeeklyScheduleOverride(currentSystem.id, null);
          const updatedSystems = systems.map((s) =>
            s.id === currentSystem.id
              ? { ...s, weeklySchedule: resetDefault, weeklySummary: '' }
              : s
          );
          onUpdateSystems(updatedSystems);
          if (activeSlotIdx !== null) {
            setSlotTagDraft(resetDefault[activeSlotIdx]?.tag || '');
          }
        };

        return (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-3.5 sm:p-4 shadow-sm">
            {/* Clean 2-line Header: prevents cramped text collision on mobile */}
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <div className="min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#d4b26f] flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#d4b26f] shrink-0" />
                  <span>Weekly Split &amp; Schedule</span>
                </span>
                <p className="text-[11px] font-medium text-zinc-400 mt-1 leading-snug">
                  {displayedSummary}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  const nextOpen = !isEditingSchedule;
                  setIsEditingSchedule(nextOpen);
                  if (nextOpen) {
                    const focusIdx =
                      selectedSlotIdx !== null
                        ? selectedSlotIdx
                        : todaySlotIdx >= 0
                        ? todaySlotIdx
                        : 0;
                    setSelectedSlotIdx(focusIdx);
                    setSlotTagDraft(scheduleSlots[focusIdx]?.tag || '');
                  } else {
                    setSelectedSlotIdx(null);
                  }
                }}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer touch-manipulation ${
                  isEditingSchedule || selectedSlotIdx !== null
                    ? 'border-[#d4b26f]/60 bg-[#d4b26f]/15 text-[#eed891]'
                    : 'border-white/10 bg-[#181820] text-zinc-300 hover:text-white hover:border-white/20'
                }`}
              >
                {isEditingSchedule ? (
                  <>
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Done</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3 h-3" />
                    <span>Customize</span>
                  </>
                )}
              </button>
            </div>

            {/* Uniform 4-col mobile / 7-col desktop grid with fixed height & no multi-line stretching */}
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 text-center">
              {scheduleSlots.map((slot, idx) => {
                const isToday = idx === todaySlotIdx;
                const isSelected = idx === activeSlotIdx;
                const tileColors = getWeeklyScheduleTileClasses(slot.color);

                return (
                  <button
                    key={slot.dayKey}
                    type="button"
                    onClick={() => selectSlotIndex(idx)}
                    title={`${WEEKDAY_SLOTS_META[idx]?.fullName || slot.dayLabel}: ${slot.tag} (Tap to adjust)`}
                    className={`relative rounded-xl border h-[60px] px-1.5 py-1.5 flex flex-col items-center justify-center transition cursor-pointer touch-manipulation active:scale-[0.97] ${tileColors} ${
                      isSelected
                        ? 'ring-2 ring-[#d4b26f] ring-offset-1 ring-offset-[#121217]'
                        : isToday
                        ? 'ring-1 ring-white/40'
                        : 'hover:brightness-110'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider leading-none">
                      <span>{slot.dayLabel}</span>
                      {isToday && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#eed891]"
                          aria-label="Today"
                        />
                      )}
                    </span>
                    <span className="mt-1.5 w-full truncate text-[11px] sm:text-[10px] font-bold leading-tight">
                      {slot.tag}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Interactive Per-Day & Whole-Week Shift Controls */}
            {activeSlot && activeSlotIdx !== null && (
              <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#16161e] p-3 space-y-3 animate-in fade-in">
                {/* Quick Whole-Week Shift + Swap + Start Linked Day */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-extrabold text-white">
                      {WEEKDAY_SLOTS_META[activeSlotIdx]?.fullName || activeSlot.dayLabel}
                    </span>
                    {activeSlotIdx === todaySlotIdx && (
                      <span className="rounded bg-[#d4b26f]/20 border border-[#d4b26f]/40 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#eed891]">
                        Today
                      </span>
                    )}
                    <div className="inline-flex items-center rounded-lg border border-white/10 bg-black/50 p-0.5 gap-0.5 ml-1">
                      <button
                        type="button"
                        onClick={() => handleSwapActiveSlot(-1)}
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-[10px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                        title="Swap with previous weekday"
                      >
                        <ChevronLeft className="w-3 h-3" />
                        <span>Move</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwapActiveSlot(1)}
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-[10px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                        title="Swap with next weekday"
                      >
                        <span>Move</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {linkedTargetDay && (
                      <button
                        type="button"
                        onClick={() => {
                          if (linkedTargetDay.hasVariations && activeSlot.linkedVariant) {
                            handleSelectDayVariant(linkedTargetDay.id, activeSlot.linkedVariant);
                          }
                          onSelectDayToStart(
                            linkedTargetDay.id,
                            linkedTargetDay.hasVariations
                              ? activeSlot.linkedVariant || getDayVariant(linkedTargetDay)
                              : undefined
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#d4b26f] px-2.5 py-1 text-[10px] font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-black stroke-none" />
                        <span>Start {activeSlot.tag}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingSchedule(false);
                        setSelectedSlotIdx(null);
                      }}
                      className="flex h-6 w-6 items-center justify-center rounded-md bg-white/5 text-zinc-400 hover:text-white transition cursor-pointer"
                      aria-label="Close schedule editor"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Shift entire week controls (when returning mid-week or after time off) */}
                <div className="flex items-center justify-between gap-2 flex-wrap border-t border-white/[0.06] pt-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Shift Whole Week:
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleShiftSchedule(-1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-[10px] font-bold text-zinc-200 hover:border-[#d4b26f]/50 hover:text-[#eed891] transition cursor-pointer"
                      title="Shift all workouts 1 weekday earlier"
                    >
                      <ChevronLeft className="w-3 h-3" />
                      <span>-1 Day</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftSchedule(1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-[10px] font-bold text-zinc-200 hover:border-[#d4b26f]/50 hover:text-[#eed891] transition cursor-pointer"
                      title="Shift all workouts 1 weekday later (great when restarting on a new day)"
                    >
                      <span>+1 Day</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleResetSchedule}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-[10px] font-bold text-zinc-400 hover:text-zinc-200 hover:border-white/25 transition cursor-pointer"
                      title="Restore default schedule for this split"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                {/* Quick Assign Chips from the Active Split + Boxing + Rest */}
                <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Quick Assign to {WEEKDAY_SLOTS_META[activeSlotIdx]?.dayLabel}:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPresets.map((preset) => {
                      const isCurrentPreset =
                        activeSlot.tag.toLowerCase() === preset.tag.toLowerCase();
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleApplyPreset(preset)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                            isCurrentPreset
                              ? 'border-[#d4b26f] bg-[#d4b26f] text-black font-black'
                              : 'border-white/10 bg-black/50 text-zinc-200 hover:border-[#d4b26f]/50 hover:text-white'
                          }`}
                        >
                          {preset.tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Label & Color Picker */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-white/[0.06] pt-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Custom Day Label
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={18}
                        value={slotTagDraft}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSlotTagDraft(val);
                          if (val.trim()) {
                            const nextSlots = scheduleSlots.map((slot, idx) =>
                              idx === activeSlotIdx ? { ...slot, tag: val.trim() } : slot
                            );
                            commitScheduleUpdate(nextSlots);
                          }
                        }}
                        onBlur={() => handleCommitCustomTag(slotTagDraft)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCommitCustomTag(slotTagDraft);
                          }
                        }}
                        placeholder="e.g. Chest A, Boxing, Rest"
                        className="w-full rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs font-bold text-white focus:border-[#d4b26f] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Tile Color
                    </span>
                    <div className="flex items-center gap-2 flex-wrap pt-0.5">
                      {WEEKLY_SCHEDULE_COLOR_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChangeSlotColor(opt.id)}
                          title={opt.label}
                          aria-label={`${opt.label} color`}
                          className={`h-6 w-6 rounded-md ${opt.swatchClass} transition cursor-pointer ${
                            activeSlot.color === opt.id
                              ? 'ring-2 ring-white ring-offset-2 ring-offset-[#16161e] scale-105'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Optional Weekly Subtitle Note when in Customize Mode */}
                {isEditingSchedule && (
                  <div className="border-t border-white/[0.06] pt-2.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Schedule Subtitle (Optional — blank uses auto count)
                    </label>
                    <input
                      type="text"
                      maxLength={72}
                      value={effectiveSystem.weeklySummary || ''}
                      onChange={(e) =>
                        commitScheduleUpdate(scheduleSlots, e.target.value)
                      }
                      placeholder={autoSummary}
                      className="w-full rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs font-medium text-zinc-200 placeholder:text-zinc-500 focus:border-[#d4b26f] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Program Selector Card */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-4 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#d4b26f] block">
            Training Split
          </span>
          <span className="text-[11px] font-mono text-zinc-400">
            {systems.length} {systems.length === 1 ? 'split' : 'splits'} loaded
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsProgramPickerOpen(true)}
          className="mt-1.5 flex w-full items-center justify-between gap-3 text-left group touch-manipulation cursor-pointer"
        >
          <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-snug group-hover:text-[#eed891] transition">
            {currentSystem.name}
          </span>
          <ChevronDown className="w-5 h-5 text-zinc-300 shrink-0" />
        </button>

        <p className="text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
          {currentSystem.description || "Select today's workout to start training"}
        </p>

        <div className="mt-4 flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsSystemEditorOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#d4b26f]/30 bg-[#181820] px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-100 hover:text-white hover:border-[#d4b26f]/60 hover:bg-zinc-800 transition touch-manipulation cursor-pointer"
          >
            <Layers className="w-4 h-4 text-[#d4b26f] shrink-0" />
            <span>Edit Split</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreateSplitOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#d4b26f] px-3.5 py-2 text-xs sm:text-sm font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition shadow-sm touch-manipulation cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[3] shrink-0" />
            <span>New Split</span>
          </button>

          <button
            type="button"
            onClick={() => setIsProgramPickerOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141c] px-3 py-2 text-xs sm:text-sm font-semibold text-zinc-300 hover:text-white hover:bg-zinc-800 transition touch-manipulation cursor-pointer ml-auto"
          >
            <span>All Splits ({systems.length})</span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
          </button>
        </div>
      </div>

      {/* Routine Days List */}
      <div className="space-y-3">
        <div className="px-1 space-y-0.5">
          <span className="block text-xs font-black uppercase tracking-wider text-zinc-400">
            Workouts ({currentSystem.days.length} Days)
          </span>
          <span className="block text-xs text-zinc-400">
            Pick any day to begin
          </span>
        </div>

        {currentSystem.days.map((day, idx) => {
          const activeVariant = getDayVariant(day);
          const visibleExercises = getActiveExercisesForDay(day, activeVariant);
          const allEnabledExercises = getAllEnabledExercisesForDay(day);
          const disabledExercises = getDisabledExercisesForDay(day);
          const totalSets = visibleExercises.reduce((acc, e) => acc + e.sets.length, 0);
          const lastTrained = getLastCompletedTime(day.id);
          const isExpanded = expandedDayId === day.id;

          return (
            <div
              key={day.id}
              className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121217] transition-all hover:border-[#d4b26f]/30"
            >
              <div className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#181820] border border-[#d4b26f]/20 font-mono text-sm font-bold text-[#d4b26f]">
                      D{idx + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      {editingDayId === day.id ? (
                        <div className="flex items-center gap-1.5 py-0.5">
                          <input
                            type="text"
                            value={renameTitle}
                            onChange={(e) => setRenameTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(day.id);
                              if (e.key === 'Escape') setEditingDayId(null);
                            }}
                            autoFocus
                            placeholder="Workout Day Name..."
                            className="w-full rounded-xl border border-[#d4b26f] bg-black/80 px-2.5 py-1 text-xs sm:text-sm font-bold text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(day.id)}
                            className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-xl bg-[#d4b26f] text-black hover:bg-[#e2c487] transition active:scale-95 shadow-sm"
                            title="Save title"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDayId(null)}
                            className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 hover:text-white transition"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                            {day.title}
                          </h3>
                          {day.hasVariations ? (
                            <span className="rounded bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-[#eed891]">
                              2x Weekly
                            </span>
                          ) : (
                            <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-400">
                              1x Weekly
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStartRename(day)}
                            className="flex items-center gap-1 p-1 rounded-md text-zinc-500 hover:text-[#eed891] hover:bg-white/5 transition"
                            title="Rename workout day"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-xs sm:text-sm text-zinc-400 mt-1 flex-wrap">
                        <span>{visibleExercises.length} exercises</span>
                        <span className="text-zinc-600">·</span>
                        <span>{totalSets} sets</span>
                        {disabledExercises.length > 0 && (
                          <>
                            <span className="text-zinc-600">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClickPop();
                                setExpandedDayId(day.id);
                                setExpandedFilter((prev) => ({ ...prev, [day.id]: 'disabled' }));
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-900/90 px-1.5 py-0.5 text-[11px] font-bold text-zinc-300 hover:border-[#d4b26f]/50 hover:text-[#eed891] transition cursor-pointer"
                              title={`View disabled exercises for ${day.title}`}
                            >
                              <EyeOff className="w-3 h-3 text-zinc-400" />
                              <span>{disabledExercises.length} Disabled</span>
                            </button>
                          </>
                        )}
                        {lastTrained && (
                          <>
                            <span className="text-zinc-600">·</span>
                            <span suppressHydrationWarning className="text-[#eed891] font-medium">{lastTrained}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectDayToStart(day.id, day.hasVariations ? activeVariant : undefined)}
                    className="flex min-h-[46px] min-w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#d4b26f] px-4 py-2.5 text-xs sm:text-sm font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 shadow-md transition touch-manipulation cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-black stroke-none" />
                    <span>Start</span>
                  </button>
                </div>

                {/* Variation Switcher for 2x/week days */}
                {day.hasVariations && (
                  <div className="mt-3.5 pt-3 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between mb-1.5 px-0.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Session Variation:
                      </span>
                      <span className="text-[10px] font-bold text-[#eed891]">
                        Continuous Weight Overload
                      </span>
                    </div>
                    <div className="flex rounded-xl bg-black/60 p-1 border border-white/10 gap-1">
                      <button
                        type="button"
                        onClick={() => handleSelectDayVariant(day.id, 'session1')}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 touch-manipulation cursor-pointer ${
                          activeVariant === 'session1'
                            ? 'bg-[#d4b26f] text-black shadow font-black'
                            : 'text-zinc-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <span>{day.session1Label || 'Session 1 (Sunday)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectDayVariant(day.id, 'session2')}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 touch-manipulation cursor-pointer ${
                          activeVariant === 'session2'
                            ? 'bg-[#d4b26f] text-black shadow font-black'
                            : 'text-zinc-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <span>{day.session2Label || 'Session 2 (Wednesday)'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Exercises preview */}
                <div className="mt-3.5 border-t border-white/[0.04] pt-2.5">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="text-zinc-400 font-medium">
                      {day.hasVariations
                        ? `Included (${activeVariant === 'session1' ? (day.session1Label || 'Session 1') : (day.session2Label || 'Session 2')}):`
                        : 'Included exercises:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedDayId(isExpanded ? null : day.id)}
                      className="flex min-h-[36px] items-center gap-1 text-[#eed891] font-bold touch-manipulation cursor-pointer"
                    >
                      <span>{isExpanded ? 'Done Ordering' : 'View & Order'}</span>
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  </div>

                  {!isExpanded && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {visibleExercises.slice(0, 5).map((ex) => (
                        <span
                          key={ex.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#181820] border border-white/[0.05] px-2.5 py-1 text-xs text-zinc-200 font-medium"
                        >
                          <span>{ex.name}</span>
                          {day.hasVariations && ex.variant && ex.variant !== 'both' && (
                            <span className="text-[10px] text-[#eed891] font-bold">
                              ({ex.variant === 'session1' ? 'S1' : 'S2'})
                            </span>
                          )}
                        </span>
                      ))}
                      {visibleExercises.length > 5 && (
                        <span className="rounded-lg bg-[#181820]/60 px-2.5 py-1 text-xs text-zinc-400 font-medium">
                          +{visibleExercises.length - 5} more
                        </span>
                      )}
                    </div>
                  )}

                  {isExpanded && (() => {
                    const activeExpandedFilter = expandedFilter[day.id] || 'all';
                    const isViewingDisabled = activeExpandedFilter === 'disabled';
                    const orderedExercises = isViewingDisabled
                      ? disabledExercises
                      : day.hasVariations && activeExpandedFilter !== 'all'
                      ? allEnabledExercises.filter((ex) => !ex.variant || ex.variant === 'both' || ex.variant === activeExpandedFilter)
                      : allEnabledExercises;

                    const s1Short = getShortVariationLabel(day.session1Label, 'session1', day.session2Label);
                    const s2Short = getShortVariationLabel(day.session2Label, 'session2', day.session1Label);

                    return (
                      <div className="mt-2.5 space-y-2 animate-in fade-in">
                        {/* Per-day Subfilter bar: Active variations + this day's Disabled category */}
                        <div className="flex items-center justify-between pb-2 mb-1.5 border-b border-white/[0.08] flex-wrap gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            Filter Exercise List:
                          </span>
                          <div className="flex flex-wrap rounded-xl bg-black/70 p-1 border border-white/10 gap-1">
                            <button
                              type="button"
                              onClick={() => setExpandedFilter((prev) => ({ ...prev, [day.id]: 'all' }))}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                activeExpandedFilter === 'all'
                                  ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                                  : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {day.hasVariations ? `All (${allEnabledExercises.length})` : `Active (${allEnabledExercises.length})`}
                            </button>
                            {day.hasVariations && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setExpandedFilter((prev) => ({ ...prev, [day.id]: 'session1' }))}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                    activeExpandedFilter === 'session1'
                                      ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                                      : 'text-zinc-400 hover:text-white'
                                  }`}
                                >
                                  {s1Short} ({allEnabledExercises.filter((e) => !e.variant || e.variant === 'both' || e.variant === 'session1').length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExpandedFilter((prev) => ({ ...prev, [day.id]: 'session2' }))}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                    activeExpandedFilter === 'session2'
                                      ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                                      : 'text-zinc-400 hover:text-white'
                                  }`}
                                >
                                  {s2Short} ({allEnabledExercises.filter((e) => !e.variant || e.variant === 'both' || e.variant === 'session2').length})
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedFilter((prev) => ({ ...prev, [day.id]: 'disabled' }))}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                activeExpandedFilter === 'disabled'
                                  ? 'bg-zinc-200 text-black font-black shadow-xs'
                                  : disabledExercises.length > 0
                                  ? 'text-zinc-300 hover:text-white bg-zinc-900/80'
                                  : 'text-zinc-500 hover:text-zinc-300'
                              }`}
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Disabled ({disabledExercises.length})</span>
                            </button>
                          </div>
                        </div>

                        {isViewingDisabled ? (
                          disabledExercises.length > 0 ? (
                            <div className="space-y-2">
                              <p className="text-[11px] text-zinc-400 px-0.5">
                                Paused exercises for <span className="text-zinc-200 font-semibold">{day.title}</span>. Your weights, reps, sets, and cues are safely preserved — re-enable anytime to pick up right where you stopped.
                              </p>
                              {disabledExercises.map((ex) => {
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
                                    className="rounded-xl bg-[#15151d] px-3 py-2.5 text-sm border border-zinc-800 space-y-2"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-semibold text-zinc-200">{ex.name}</span>
                                          {day.hasVariations && (
                                            <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-400">
                                              Was: {savedVarLabel}
                                            </span>
                                          )}
                                        </div>
                                        <span className="font-mono text-xs text-[#eed891]/90 block mt-1">
                                          {formatExerciseSavedSnapshot(ex, settings.weightUnit)}
                                        </span>
                                        {ex.cues && (
                                          <span className="text-[11px] text-zinc-400 block truncate mt-0.5">
                                            📌 {ex.cues}
                                          </span>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleSetExerciseDisabled(day.id, ex.id, false)}
                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#d4b26f] px-3 py-1.5 text-xs font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer"
                                        title={`Re-enable ${ex.name} with saved weights and reps`}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5 stroke-[2.5]" />
                                        <span>Enable</span>
                                      </button>
                                    </div>

                                    {day.hasVariations && (
                                      <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-white/[0.05]">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                                          Enable Into:
                                        </span>
                                        <div className="inline-flex flex-wrap rounded-lg bg-black/70 p-0.5 border border-white/10 gap-0.5">
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseDisabled(day.id, ex.id, false, 'session1')}
                                            className="px-2 py-0.5 rounded text-[10px] font-bold text-sky-300 hover:bg-sky-500/20 transition cursor-pointer"
                                          >
                                            {s1Short} Only
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseDisabled(day.id, ex.id, false, 'both')}
                                            className="px-2 py-0.5 rounded text-[10px] font-bold text-[#eed891] hover:bg-[#d4b26f]/20 transition cursor-pointer"
                                          >
                                            Both Days
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseDisabled(day.id, ex.id, false, 'session2')}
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
                          ) : (
                            <div className="rounded-xl border border-dashed border-zinc-800 bg-black/25 px-4 py-5 text-center">
                              <p className="text-xs font-medium text-zinc-400">
                                No disabled exercises for <span className="text-zinc-200 font-semibold">{day.title}</span>.
                              </p>
                              <p className="text-[11px] text-zinc-500 mt-1">
                                Choose &ldquo;Disable&rdquo; on any exercise in this day to pause it without losing your weights, reps, or form cues.
                              </p>
                            </div>
                          )
                        ) : orderedExercises.length > 0 ? (
                          orderedExercises.map((ex, vIdx) => (
                            <div
                              key={ex.id}
                              className="flex items-center justify-between gap-2.5 rounded-xl bg-[#181820]/90 px-3 py-2.5 text-sm border border-white/[0.06]"
                            >
                              <div className="min-w-0 flex-1">
                                {editingExerciseId === ex.id ? (
                                  <div className="flex items-center gap-1.5 w-full">
                                    <input
                                      type="text"
                                      value={renameExerciseName}
                                      onChange={(e) => setRenameExerciseName(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleSaveRenameExercise(day.id, ex.id);
                                        } else if (e.key === 'Escape') {
                                          setEditingExerciseId(null);
                                        }
                                      }}
                                      autoFocus
                                      className="flex-1 min-w-0 rounded-lg border border-[#d4b26f] bg-zinc-950 px-2.5 py-1 text-xs sm:text-sm font-semibold text-white focus:outline-none"
                                      placeholder="Exercise name..."
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveRenameExercise(day.id, ex.id)}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#d4b26f] text-black hover:bg-[#e2c487] transition cursor-pointer shrink-0"
                                      title="Save exercise name"
                                      aria-label="Save exercise name"
                                    >
                                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingExerciseId(null)}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800 text-zinc-400 hover:text-white transition cursor-pointer shrink-0"
                                      title="Cancel"
                                      aria-label="Cancel rename"
                                    >
                                      <X className="w-3.5 h-3.5 stroke-[2.5]" />
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex items-center gap-1.5 group/ex">
                                      <span
                                        onClick={() => handleStartRenameExercise(ex.id, ex.name)}
                                        className="font-semibold text-zinc-100 truncate cursor-pointer hover:text-[#eed891] transition"
                                        title="Click to rename exercise"
                                      >
                                        {vIdx + 1}. {ex.name}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleStartRenameExercise(ex.id, ex.name)}
                                        className="p-1 rounded text-zinc-500 hover:text-[#eed891] opacity-60 group-hover/ex:opacity-100 transition cursor-pointer"
                                        title="Rename exercise"
                                        aria-label={`Rename ${ex.name}`}
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                    </div>

                                    {/* Dedicated 4-Way Day Assignment Buttons (Session 1 Only / Both Days / Session 2 Only / Disable) */}
                                    {day.hasVariations ? (
                                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                          Assigned To:
                                        </span>
                                        <div className="inline-flex flex-wrap rounded-lg bg-black/80 p-0.5 border border-white/10 gap-0.5">
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseVariant(day.id, ex.id, 'session1')}
                                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                              ex.variant === 'session1'
                                                ? 'bg-sky-500 text-black font-black shadow-xs'
                                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                                            }`}
                                            title={`Assigned exclusively to ${day.session1Label || 'Session 1'}`}
                                          >
                                            {s1Short} Only
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseVariant(day.id, ex.id, 'both')}
                                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                              !ex.variant || ex.variant === 'both'
                                                ? 'bg-[#d4b26f] text-black font-black shadow-xs'
                                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                                            }`}
                                            title="Shared across both sessions (Weights overload continuously)"
                                          >
                                            Both Days
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseVariant(day.id, ex.id, 'session2')}
                                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                              ex.variant === 'session2'
                                                ? 'bg-indigo-400 text-black font-black shadow-xs'
                                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                                            }`}
                                            title={`Assigned exclusively to ${day.session2Label || 'Session 2'}`}
                                          >
                                            {s2Short} Only
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleSetExerciseDisabled(day.id, ex.id, true)}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
                                            title={`Move ${ex.name} to ${day.title} Disabled list (keeps all weights & reps)`}
                                          >
                                            <EyeOff className="w-2.5 h-2.5" />
                                            <span>Disable</span>
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => handleSetExerciseDisabled(day.id, ex.id, true)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/60 px-2 py-0.5 text-[10px] font-bold text-zinc-400 hover:text-rose-300 hover:border-rose-500/30 hover:bg-rose-500/10 transition cursor-pointer"
                                          title={`Move ${ex.name} to ${day.title} Disabled list (keeps all weights & reps)`}
                                        >
                                          <EyeOff className="w-2.5 h-2.5" />
                                          <span>Disable</span>
                                        </button>
                                      </div>
                                    )}

                                    <span className="font-mono text-xs text-zinc-400 block mt-1">
                                      {formatExerciseSavedSnapshot(ex, settings.weightUnit)}
                                    </span>
                                    {ex.cues && (
                                      <span className="text-[11px] text-[#eed891]/90 block truncate mt-0.5 font-medium">
                                        📌 {ex.cues}
                                      </span>
                                    )}
                                    {ex.warning && (
                                      <span className="text-[11px] text-amber-300 font-bold block truncate mt-0.5">
                                        ⚠️ Caution: {ex.warning}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>

                              {orderedExercises.length > 1 && editingExerciseId !== ex.id && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={vIdx === 0}
                                    onClick={() => handleMoveExerciseInDay(day.id, ex.id, 'up', day.hasVariations && activeExpandedFilter !== 'all' ? activeExpandedFilter : undefined)}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#121217] text-zinc-300 hover:text-[#d4b26f] disabled:opacity-25 disabled:pointer-events-none active:scale-90 transition touch-manipulation cursor-pointer"
                                    title="Move up"
                                  >
                                    <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={vIdx === orderedExercises.length - 1}
                                    onClick={() => handleMoveExerciseInDay(day.id, ex.id, 'down', day.hasVariations && activeExpandedFilter !== 'all' ? activeExpandedFilter : undefined)}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#121217] text-zinc-300 hover:text-[#d4b26f] disabled:opacity-25 disabled:pointer-events-none active:scale-90 transition touch-manipulation cursor-pointer"
                                    title="Move down"
                                  >
                                    <ArrowDown className="w-4 h-4 stroke-[2.5]" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))
                        ) : (
                          <div className="rounded-xl border border-dashed border-zinc-800 bg-black/25 px-4 py-5 text-center">
                            <p className="text-xs font-medium text-zinc-400">
                              No active exercises in this view.
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Program Switcher Modal */}
      {isProgramPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white max-h-[85vh] overflow-y-auto no-scrollbar">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-white">Training Splits</h3>
                <p className="text-[11px] text-zinc-400">Switch, duplicate, or create new gym splits</p>
              </div>
              <button
                onClick={() => setIsProgramPickerOpen(false)}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="mt-3.5 space-y-2.5">
              {systems.map((s) => {
                const totalEx = s.days.reduce((acc, d) => acc + getAllEnabledExercisesForDay(d).length, 0);
                return (
                  <div
                    key={s.id}
                    className={`rounded-xl p-3 border transition-all ${
                      s.isCurrent
                        ? 'bg-[#d4b26f]/15 border-[#d4b26f]/50 shadow-sm'
                        : 'bg-zinc-900/60 border-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        onClick={() => handleSelectSystem(s.id)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white">{s.name}</span>
                          {s.isCurrent && (
                            <span className="rounded bg-[#d4b26f] px-1.5 py-0.2 font-mono text-[10px] font-black uppercase text-black">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
                          <span>{s.days.length} Days</span>
                          <span>•</span>
                          <span>{totalEx} Exercises</span>
                          {s.description && (
                            <>
                              <span>•</span>
                              <span className="truncate max-w-[150px]">{s.description}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDuplicateSystem(s.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#181822] text-zinc-300 hover:text-[#eed891] hover:border-[#d4b26f]/40 transition cursor-pointer"
                          title="Duplicate split (make copy to test)"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        {systems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSystem(s.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#181822] text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 transition cursor-pointer"
                            title="Delete this split"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {!s.isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleSelectSystem(s.id)}
                            className="flex h-8 px-2.5 items-center justify-center rounded-lg bg-[#d4b26f] text-black text-xs font-bold hover:bg-[#e2c487] transition cursor-pointer ml-1"
                          >
                            Switch
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setIsProgramPickerOpen(false);
                  setIsCreateSplitOpen(true);
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#d4b26f] py-2.5 text-xs font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>+ Create New Split</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit System Modal - Keyed to currentSystem.id so it never retains stale split state */}
      <SystemEditorModal
        key={currentSystem.id}
        isOpen={isSystemEditorOpen}
        onClose={() => setIsSystemEditorOpen(false)}
        system={currentSystem}
        onSaveSystem={(updated) => {
          const next = systems.map((s) => (s.id === updated.id ? updated : s));
          onUpdateSystems(next);
        }}
        onDeleteSystem={systems.length > 1 ? handleDeleteSystem : undefined}
      />

      {/* Create Split Modal */}
      <CreateSplitModal
        isOpen={isCreateSplitOpen}
        onClose={() => setIsCreateSplitOpen(false)}
        onCreateSplit={handleCreateNewSystem}
      />
    </div>
  );
};
