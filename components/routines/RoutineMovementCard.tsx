'use client';

import React, { useState } from 'react';
import {
  Check,
  Bell,
  Plus,
  Minus,
  MoreHorizontal,
  Trash2,
  Edit3,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  ArrowDown,
  Flame,
  Timer,
  Hash,
  Dumbbell,
  Scale,
  FileText,
  Pencil,
  X,
  AlertTriangle,
  Star,
} from 'lucide-react';
import {
  DailyRoutineItem,
  DailyRoutineSet,
  DailyRoutineTrackingMode,
} from '@/lib/types';
import { soundManager } from '@/lib/sound';

interface RoutineMovementCardProps {
  item: DailyRoutineItem;
  itemIndex: number;
  totalItems?: number;
  weightUnit?: string;
  onUpdateItem: (updated: DailyRoutineItem) => void;
  onDeleteItem: (itemId: string) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onTriggerRestTimer?: (seconds: number) => void;
}

const CATEGORY_LABELS: Record<DailyRoutineItem['category'], string> = {
  stretching: 'STRETCHING / MOBILITY',
  abs: 'CONDITIONING / ABS',
  rope: 'CARDIO / JUMP ROPE',
  mobility: 'JOINT MOBILITY & HIP OPENERS',
  weight: 'WEIGHTED RESISTANCE',
  conditioning: 'CORE & CONDITIONING',
  other: 'DAILY HABIT & DRILL',
};

const TRACKING_MODE_TABS: {
  id: DailyRoutineTrackingMode;
  label: string;
  shortLabel: string;
  tooltip: string;
  icon: React.ElementType;
}[] = [
  {
    id: 'time',
    label: 'Time Only',
    shortLabel: '⏱️ Time',
    tooltip: 'Timed movement holds & stretches',
    icon: Timer,
  },
  {
    id: 'reps',
    label: 'Reps Only',
    shortLabel: '# Reps',
    tooltip: 'Repetitions per set (ideal for abs & bodyweight)',
    icon: Hash,
  },
  {
    id: 'weight_reps',
    label: 'Weight & Reps',
    shortLabel: '⚖️ Wt + Reps',
    tooltip: 'Target weight resistance and reps',
    icon: Dumbbell,
  },
  {
    id: 'weight',
    label: 'Weight Only',
    shortLabel: '⚖️ Weight',
    tooltip: 'Target resistance load per set',
    icon: Scale,
  },
];

export function ensureRoutineSets(item: DailyRoutineItem): DailyRoutineSet[] {
  if (item.sets && item.sets.length > 0) return item.sets;
  const count = item.targetSets || 3;
  const targetReps = item.targetReps || 15;
  const weight = item.weight || 0;
  const restSecs = item.restSeconds || 45;
  const durSecs = item.durationSeconds || (item.durationMinutes ? item.durationMinutes * 60 : 60);

  return Array.from({ length: count }, (_, i) => ({
    id: `set-${item.id}-${i + 1}`,
    setNumber: i + 1,
    durationSeconds: durSecs,
    restSeconds: restSecs,
    completed: item.completed,
    reps: targetReps,
    weight: weight,
    targetReps: targetReps,
    targetWeight: weight,
  }));
}

export const RoutineMovementCard: React.FC<RoutineMovementCardProps> = ({
  item,
  itemIndex,
  totalItems = 1,
  weightUnit = 'kg',
  onUpdateItem,
  onDeleteItem,
  onMoveUp,
  onMoveDown,
  onTriggerRestTimer,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [showMenu, setShowMenu] = useState(false);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesText, setNotesText] = useState(item.notes || '');

  // Inline edit state
  const [editTitle, setEditTitle] = useState(item.title);
  const [editCategory, setEditCategory] = useState<DailyRoutineItem['category']>(item.category);
  const [editCues, setEditCues] = useState(item.cues || '');
  const [editWarning, setEditWarning] = useState(item.warning || '');
  const [editRestSecs, setEditRestSecs] = useState(item.restSeconds || 45);
  const [editSetsCount, setEditSetsCount] = useState(item.targetSets || item.sets?.length || 3);
  const [editDefaultReps, setEditDefaultReps] = useState(item.targetReps || 15);
  const [editDefaultWeight, setEditDefaultWeight] = useState(item.weight || 0);
  const [editDurationSecs, setEditDurationSecs] = useState(
    item.durationSeconds || (item.durationMinutes ? item.durationMinutes * 60 : 60)
  );

  const rawTrackingMode = item.trackingMode;
  const trackingMode: DailyRoutineTrackingMode =
    rawTrackingMode === 'weight_reps'
      ? 'weight_reps'
      : rawTrackingMode === 'weight'
      ? 'weight'
      : rawTrackingMode === 'reps'
      ? 'reps'
      : rawTrackingMode === 'time'
      ? 'time'
      : item.weight && item.weight > 0
      ? 'weight_reps'
      : item.targetReps
      ? 'reps'
      : 'time';

  const sets = ensureRoutineSets(item);
  const completedSetsCount = sets.filter((s) => s.completed).length;
  const isAllDone = sets.length > 0 && sets.every((s) => s.completed);

  // Format MM:SS or seconds
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    if (m === 0) return `${s}s`;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // 1-Tap tracking mode switcher
  const handleSetTrackingMode = (newMode: DailyRoutineTrackingMode) => {
    soundManager.playClickPop();
    const isReps = newMode === 'reps' || newMode === 'weight_reps';
    const isWeight = newMode === 'weight' || newMode === 'weight_reps';

    const defReps = item.targetReps || (isReps ? 15 : undefined);
    const defWeight = item.weight || (isWeight ? 10 : undefined);

    const updatedSets = sets.map((s) => ({
      ...s,
      reps: isReps ? (s.reps ?? defReps ?? 15) : undefined,
      targetReps: isReps ? (s.targetReps ?? defReps ?? 15) : undefined,
      weight: isWeight ? (s.weight ?? defWeight ?? 10) : undefined,
      targetWeight: isWeight ? (s.targetWeight ?? defWeight ?? 10) : undefined,
    }));

    onUpdateItem({
      ...item,
      trackingMode: newMode,
      targetReps: defReps,
      weight: defWeight,
      sets: updatedSets,
    });
  };

  // Master check / uncheck all sets
  const handleToggleAllSets = () => {
    soundManager.playClickPop();
    const nextState = !isAllDone;
    const updatedSets = sets.map((s) => ({ ...s, completed: nextState }));
    onUpdateItem({
      ...item,
      completed: nextState,
      sets: updatedSets,
    });
  };

  // Toggle individual set
  const handleToggleSet = (setId: string) => {
    let toggledToCompleted = false;
    let toggledSetNumber = 1;

    const updatedSets = sets.map((s) => {
      if (s.id === setId) {
        const next = !s.completed;
        toggledToCompleted = next;
        toggledSetNumber = s.setNumber;
        if (next) soundManager.playClickPop();
        return { ...s, completed: next };
      }
      return s;
    });

    const allDone = updatedSets.every((s) => s.completed);
    onUpdateItem({
      ...item,
      completed: allDone,
      sets: updatedSets,
    });

    // Auto-trigger rest timer if more sets remain!
    if (toggledToCompleted && toggledSetNumber < sets.length) {
      const restSec = item.restSeconds || 45;
      onTriggerRestTimer?.(restSec);
    }
  };

  // Adjust reps for a single set
  const handleAdjustSetReps = (setId: string, delta: number) => {
    soundManager.playClickPop();
    const updatedSets = sets.map((s) => {
      if (s.id === setId) {
        const current = s.reps ?? item.targetReps ?? 15;
        const next = Math.max(1, current + delta);
        return { ...s, reps: next };
      }
      return s;
    });
    onUpdateItem({ ...item, sets: updatedSets });
  };

  // Adjust weight for a single set
  const handleAdjustSetWeight = (setId: string, delta: number) => {
    soundManager.playClickPop();
    const updatedSets = sets.map((s) => {
      if (s.id === setId) {
        const current = s.weight ?? item.weight ?? 0;
        const next = Math.max(0, parseFloat((current + delta).toFixed(1)));
        return { ...s, weight: next };
      }
      return s;
    });
    onUpdateItem({ ...item, sets: updatedSets });
  };

  // Adjust time duration for a single set
  const handleAdjustSetDuration = (setId: string, deltaSeconds: number) => {
    soundManager.playClickPop();
    const updatedSets = sets.map((s) => {
      if (s.id === setId) {
        const current = s.durationSeconds ?? item.durationSeconds ?? (item.durationMinutes ? item.durationMinutes * 60 : 60);
        const next = Math.max(10, current + deltaSeconds);
        return { ...s, durationSeconds: next };
      }
      return s;
    });
    onUpdateItem({ ...item, sets: updatedSets });
  };

  // Save edited details
  const openEditDetails = () => {
    soundManager.playClickPop();
    setEditTitle(item.title);
    setEditCategory(item.category);
    setEditCues(item.cues || '');
    setEditWarning(item.warning || '');
    setEditRestSecs(item.restSeconds || 45);
    setEditSetsCount(item.targetSets || sets.length || 3);
    setEditDefaultReps(item.targetReps || 15);
    setEditDefaultWeight(item.weight || 0);
    setEditDurationSecs(item.durationSeconds || (item.durationMinutes ? item.durationMinutes * 60 : 60));
    setIsEditingDetails(true);
    setShowMenu(false);
  };

  const handleSaveEditedDetails = () => {
    soundManager.playClickPop();
    const targetCount = Math.max(1, Math.min(20, editSetsCount));
    let nextSets = [...sets];

    if (nextSets.length < targetCount) {
      for (let i = nextSets.length; i < targetCount; i++) {
        nextSets.push({
          id: `${item.id}-set-${i + 1}`,
          setNumber: i + 1,
          durationSeconds: editDurationSecs,
          restSeconds: editRestSecs,
          completed: false,
          reps: editDefaultReps,
          weight: editDefaultWeight,
          targetReps: editDefaultReps,
          targetWeight: editDefaultWeight,
        });
      }
    } else if (nextSets.length > targetCount) {
      nextSets = nextSets.slice(0, targetCount);
    }

    const updatedSets = nextSets.map((s, index) => ({
      ...s,
      setNumber: index + 1,
      durationSeconds: editDurationSecs,
      restSeconds: editRestSecs,
      reps: s.reps ?? editDefaultReps,
      weight: s.weight ?? editDefaultWeight,
      targetReps: editDefaultReps,
      targetWeight: editDefaultWeight,
    }));

    onUpdateItem({
      ...item,
      title: editTitle.trim() || item.title,
      category: editCategory,
      targetSets: targetCount,
      targetReps: editDefaultReps,
      weight: editDefaultWeight,
      durationSeconds: editDurationSecs,
      durationMinutes: Math.ceil(editDurationSecs / 60),
      restSeconds: editRestSecs,
      cues: editCues.trim() || undefined,
      warning: editWarning.trim() || undefined,
      sets: updatedSets,
    });
    setIsEditingDetails(false);
  };

  const handleSaveNotes = () => {
    soundManager.playClickPop();
    const trimmed = notesText.trim();
    onUpdateItem({ ...item, notes: trimmed || undefined });
    setIsEditingNotes(false);
  };

  const handleClearNotes = () => {
    soundManager.playClickPop();
    setNotesText('');
    onUpdateItem({ ...item, notes: undefined });
    setIsEditingNotes(false);
  };

  // Generate dynamic cue fallback if none custom written
  const displayedCue =
    item.cues ||
    `${sets.length} Sets · ${
      trackingMode === 'time'
        ? `${formatTime(item.durationSeconds || 60)} Hold`
        : trackingMode === 'weight_reps'
        ? `${item.weight || 0}${weightUnit} × ${item.targetReps || 15} Reps`
        : trackingMode === 'weight'
        ? `${item.weight || 0}${weightUnit}`
        : `${item.targetReps || 15} Reps`
    } · Rest ${item.restSeconds || 45}s between sets`;

  return (
    <div
      className={`overflow-hidden rounded-2xl border transition-all duration-200 ${
        isAllDone
          ? 'border-[#d4b26f]/35 bg-[#121217]'
          : 'border-white/[0.08] bg-[#121217]'
      }`}
    >
      {/* Header Container */}
      <div className="p-3.5 pb-2.5">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {/* Exercise Index Badge (#1, #2, etc.) */}
            <span className="font-mono text-xs font-bold text-zinc-400 bg-[#181822] border border-white/10 px-2 py-0.5 rounded-md shrink-0 mt-1">
              #{itemIndex + 1}
            </span>

            {/* Master All-Sets Checkbox */}
            <button
              type="button"
              onClick={handleToggleAllSets}
              className={`flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border-2 transition-all active:scale-90 touch-manipulation cursor-pointer ${
                isAllDone
                  ? 'border-[#d4b26f] bg-[#d4b26f] text-black shadow-md'
                  : 'border-zinc-500 bg-zinc-950 text-transparent hover:border-[#d4b26f]'
              }`}
              title={isAllDone ? 'Mark movement incomplete' : 'Check off all sets'}
            >
              <Check
                className={`h-5 w-5 stroke-[3.5] transition-transform ${
                  isAllDone ? 'scale-100' : 'scale-0'
                }`}
              />
            </button>

            <div className="min-w-0 flex-1 pt-0.5">
              {/* Category & Tracking Mode Tag */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  {CATEGORY_LABELS[item.category] || item.category.toUpperCase()}
                </span>

                {/* Current Tracking Mode Badge */}
                <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-[#d4b26f]/15 text-[#eed891] border border-[#d4b26f]/30">
                  {trackingMode === 'reps' && <Hash className="w-3 h-3" />}
                  {trackingMode === 'weight_reps' && <Dumbbell className="w-3 h-3" />}
                  {trackingMode === 'weight' && <Scale className="w-3 h-3" />}
                  {trackingMode === 'time' && <Timer className="w-3 h-3" />}
                  <span>
                    {trackingMode === 'reps'
                      ? 'Reps'
                      : trackingMode === 'weight_reps'
                      ? 'Wt + Reps'
                      : trackingMode === 'weight'
                      ? 'Weight'
                      : 'Time'}
                  </span>
                </span>
              </div>

              {/* Title with Tap to Edit & Pencil Icon */}
              <div
                onClick={openEditDetails}
                className="group mt-1 flex items-center gap-2 cursor-pointer select-none"
                title="Tap to edit exercise name, sets, cues & warning"
              >
                <h3
                  className={`text-base sm:text-lg font-bold tracking-tight break-words leading-snug transition group-hover:text-[#eed891] ${
                    isAllDone ? 'text-zinc-400 line-through decoration-[#d4b26f]/70' : 'text-white'
                  }`}
                >
                  {item.title}
                </h3>
                <span className="flex items-center gap-1 text-[11px] font-bold text-zinc-400 group-hover:text-[#d4b26f] bg-white/[0.04] group-hover:bg-[#d4b26f]/15 border border-white/10 group-hover:border-[#d4b26f]/30 px-1.5 py-0.5 rounded-md transition shrink-0">
                  <Pencil className="w-2.5 h-2.5 text-[#d4b26f]" />
                  <span>Edit</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right Controls: 5-Min Core Star + Expand + Menu */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                onUpdateItem({ ...item, isEssential: !item.isEssential });
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer ${
                item.isEssential
                  ? 'bg-[#d4b26f]/15 text-[#d4b26f] border border-[#d4b26f]/30'
                  : 'text-zinc-500 hover:text-[#eed891] hover:bg-zinc-800'
              }`}
              title={
                item.isEssential
                  ? 'Pinned to 5-Min Core Quick Mode (Tap to unpin)'
                  : 'Pin to 5-Min Core Quick Mode'
              }
              aria-label={item.isEssential ? 'Unpin from 5-Min Core' : 'Pin to 5-Min Core'}
            >
              <Star className={`w-4 h-4 ${item.isEssential ? 'fill-[#d4b26f]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
              aria-label={isExpanded ? 'Collapse card' : 'Expand card'}
            >
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMenu(!showMenu)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
                aria-label="More options"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showMenu && (
                <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded-2xl border border-white/10 bg-[#181820] p-1.5 shadow-2xl text-xs">
                  <button
                    type="button"
                    onClick={openEditDetails}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-zinc-200 hover:bg-zinc-800 font-medium cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#d4b26f]" />
                    <span>Edit Exercise Details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteItem(item.id);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-rose-400 hover:bg-rose-500/10 font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Movement</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 🌟 1-TAP TRACKING MODE SELECTOR (Instant 1-tap pill selector like boxing) */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 border-t border-white/[0.05] pt-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 shrink-0">
            TRACK BY:
          </span>
          {TRACKING_MODE_TABS.map((tab) => {
            const isSelected = trackingMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSetTrackingMode(tab.id)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition active:scale-95 shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-[#d4b26f] text-black font-black shadow-sm'
                    : 'border border-white/10 bg-[#161622] text-zinc-300 hover:text-white hover:border-[#d4b26f]/40'
                }`}
                title={tab.tooltip}
              >
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Summary Row & Reorder Up/Down */}
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.04] pt-2">
          <div
            onClick={openEditDetails}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 hover:border-[#d4b26f]/50 bg-black/40 hover:bg-black/60 px-2.5 py-1 text-xs text-zinc-300 whitespace-nowrap min-w-0 flex-wrap cursor-pointer transition group/summary shadow-xs"
            title="Tap to edit sets, target reps & rest"
          >
            <Pencil className="w-3 h-3 text-[#d4b26f] opacity-80 group-hover/summary:opacity-100 shrink-0" />
            <span className="font-mono font-bold text-[#eed891] group-hover/summary:underline underline-offset-2">
              {completedSetsCount}/{sets.length} Sets
            </span>
            <span className="text-zinc-600">·</span>
            {trackingMode === 'reps' && (
              <span className="font-mono text-xs text-zinc-200">
                Target: {item.targetReps || sets[0]?.reps || 15} Reps · Rest {item.restSeconds || 45}s
              </span>
            )}
            {trackingMode === 'weight_reps' && (
              <span className="font-mono text-xs text-zinc-200">
                Target: {item.weight || sets[0]?.weight || 10}{weightUnit} ×{' '}
                {item.targetReps || sets[0]?.reps || 15} Reps
              </span>
            )}
            {trackingMode === 'weight' && (
              <span className="font-mono text-xs text-zinc-200">
                Target: {item.weight || sets[0]?.weight || 15}{weightUnit} · Rest {item.restSeconds || 45}s
              </span>
            )}
            {trackingMode === 'time' && (
              <span className="font-mono text-xs text-zinc-200">
                {formatTime(item.durationSeconds || (item.durationMinutes ? item.durationMinutes * 60 : 60))} Hold · Rest {item.restSeconds || 45}s
              </span>
            )}

            {/* Note Pill */}
            <span className="text-zinc-600 shrink-0">·</span>
            {item.notes ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setNotesText(item.notes || '');
                  setIsEditingNotes(!isEditingNotes);
                  soundManager.playClickPop();
                }}
                className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 border border-sky-500/35 px-1.5 py-0.5 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 transition cursor-pointer"
                title="Today's Session Note"
              >
                <FileText className="w-3 h-3 text-sky-400" />
                <span>Note</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setNotesText('');
                  setIsEditingNotes(true);
                  soundManager.playClickPop();
                }}
                className="inline-flex items-center gap-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 px-1.5 py-0.5 text-[11px] font-medium text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                title="Add today's note"
              >
                <FileText className="w-3 h-3 text-sky-400/70" />
                <span>+ Note</span>
              </button>
            )}
          </div>

          {/* Reorder Up/Down */}
          {totalItems > 1 && (
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#181822] p-0.5 shrink-0">
              <button
                type="button"
                disabled={itemIndex === 0}
                onClick={() => {
                  soundManager.playClickPop();
                  onMoveUp?.();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-[#d4b26f] disabled:opacity-25 disabled:pointer-events-none active:scale-90 transition touch-manipulation cursor-pointer"
                title="Move movement up"
                aria-label="Move movement up"
              >
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
              <button
                type="button"
                disabled={itemIndex === totalItems - 1}
                onClick={() => {
                  soundManager.playClickPop();
                  onMoveDown?.();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-[#d4b26f] disabled:opacity-25 disabled:pointer-events-none active:scale-90 transition touch-manipulation cursor-pointer"
                title="Move movement down"
                aria-label="Move movement down"
              >
                <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          )}
        </div>

        {/* Action Buttons Row: REST TIMER button */}
        <div className="mt-2 grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => {
              soundManager.playClickPop();
              onTriggerRestTimer?.(item.restSeconds || 45);
            }}
            className="flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-[#181824] px-3 text-xs font-black uppercase text-zinc-200 hover:border-[#d4b26f]/40 hover:text-[#eed891] active:scale-95 transition shadow-sm cursor-pointer"
            title="Start rest timer"
          >
            <Bell className="w-3.5 h-3.5 text-[#d4b26f] shrink-0" />
            <span>REST TIMER ({item.restSeconds || 45}S)</span>
          </button>
        </div>
      </div>

      {/* Prominent + Add Today's Exercise Note (Dashed Box) */}
      {!item.notes && !isEditingNotes && (
        <div className="mx-3.5 mb-2.5">
          <button
            type="button"
            onClick={() => {
              setNotesText('');
              setIsEditingNotes(true);
              soundManager.playClickPop();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-sky-500/35 bg-[#0c1622]/70 hover:bg-[#0c1622] hover:border-sky-400 px-3.5 py-2.5 text-xs text-sky-300 transition active:scale-[0.99] cursor-pointer group shadow-sm"
          >
            <span className="flex items-center gap-2 font-bold">
              <FileText className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" />
              <span>+ Add Today&apos;s Exercise Note</span>
            </span>
            <span className="text-[10px] font-mono text-zinc-400 bg-black/40 border border-white/5 px-2 py-0.5 rounded-md">
              Resets daily
            </span>
          </button>
        </div>
      )}

      {/* Today's Exercise Note Display (When present) */}
      {item.notes && !isEditingNotes && (
        <div
          onClick={() => {
            setNotesText(item.notes || '');
            setIsEditingNotes(true);
            soundManager.playClickPop();
          }}
          className="mx-3.5 mb-2.5 flex items-start justify-between gap-2 rounded-xl border border-sky-500/30 bg-[#0c1622] px-3 py-2 text-xs sm:text-sm text-zinc-200 hover:border-sky-500/50 transition cursor-pointer select-none group shadow-xs"
          title="Today's Routine Note (Tap to edit)"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                  Today&apos;s Exercise Note
                </span>
                <span className="text-[9px] font-bold text-sky-300 bg-sky-950/90 border border-sky-500/30 px-1 py-0.2 rounded">
                  Resets daily
                </span>
              </div>
              <p className="leading-snug break-words text-zinc-200 font-medium">
                {item.notes}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="p-1 rounded text-zinc-500 hover:text-sky-300 transition shrink-0 opacity-70 group-hover:opacity-100"
            title="Edit note"
            aria-label="Edit note"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Notes Editor */}
      {isEditingNotes && (
        <div className="mx-3.5 mb-3 rounded-xl border border-sky-500/40 bg-[#0c1622] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-sky-300">
            <span className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-sky-400" />
              <span>Today&apos;s Routine Movement Note</span>
            </span>
            {item.notes && (
              <button
                type="button"
                onClick={handleClearNotes}
                className="text-[11px] text-rose-400 hover:text-rose-300 hover:underline cursor-pointer"
              >
                Clear Note
              </button>
            )}
          </div>
          <textarea
            value={notesText}
            onChange={(e) => setNotesText(e.target.value)}
            onBlur={() => {
              const trimmed = notesText.trim();
              if (trimmed !== (item.notes || '')) {
                onUpdateItem({ ...item, notes: trimmed || undefined });
              }
            }}
            placeholder="e.g. Felt great depth in hips, hamstrings felt loose, good breathing pace..."
            className="w-full rounded-lg border border-sky-500/20 bg-zinc-950 p-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 focus:border-sky-400 focus:outline-none"
            rows={2}
            autoFocus
          />
          <div className="flex justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setIsEditingNotes(false)}
              className="px-2.5 py-1 text-xs sm:text-sm text-zinc-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveNotes}
              className="rounded-lg bg-sky-500 hover:bg-sky-400 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-black cursor-pointer shadow-sm"
            >
              Save Today&apos;s Note
            </button>
          </div>
        </div>
      )}

      {/* CAUTION WARNING BANNER (If present) */}
      {item.warning && !isEditingDetails && (
        <div
          onClick={openEditDetails}
          className="mx-3.5 mb-2.5 flex items-start justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200 cursor-pointer hover:border-amber-500/50 transition group"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-black text-amber-300 uppercase tracking-wide">⚠️ CAUTION: </span>
              <span className="break-words font-medium">{item.warning}</span>
            </div>
          </div>
          <span className="text-[11px] font-bold text-amber-400 group-hover:text-amber-200 underline shrink-0">
            Edit
          </span>
        </div>
      )}

      {/* Gold-Bordered FOCUS & FORM CUE Box */}
      {!isEditingDetails && (
        <div
          onClick={openEditDetails}
          className="mx-3.5 mb-2.5 cursor-pointer rounded-2xl border-2 border-[#d4b26f]/40 bg-black/75 p-3.5 sm:p-4 hover:border-[#d4b26f] transition group shadow-md"
          title="Tap to customize cues, timing, and form focus"
        >
          <div className="flex items-center justify-between text-xs sm:text-sm font-black uppercase tracking-wider text-[#d4b26f] mb-1.5">
            <span className="flex items-center gap-1.5 text-[#eed891]">
              <Flame className="w-4 h-4 text-[#d4b26f] fill-current" />
              FOCUS & FORM CUE
            </span>
            <span className="text-[11px] font-bold text-zinc-400 group-hover:text-[#eed891] bg-white/[0.05] border border-white/10 px-2 py-0.5 rounded-md flex items-center gap-1">
              <Pencil className="w-3 h-3 text-[#d4b26f]" />
              TAP TO EDIT
            </span>
          </div>
          <div className="font-mono text-lg sm:text-xl font-black text-amber-200 tracking-wide leading-relaxed break-words whitespace-pre-line drop-shadow-sm">
            {displayedCue}
          </div>
        </div>
      )}

      {/* Full Exercise Details Editor Modal/Panel */}
      {isEditingDetails && (
        <div className="mx-3.5 mb-3 rounded-2xl border-2 border-[#d4b26f]/60 bg-[#151520] p-3.5 space-y-3.5 shadow-xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-xs font-black uppercase tracking-wider text-[#d4b26f] flex items-center gap-1.5">
              <Edit3 className="w-3.5 h-3.5" />
              Edit Exercise Details
            </span>
            <button
              type="button"
              onClick={() => setIsEditingDetails(false)}
              className="p-1 text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
              Exercise Name
            </label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="e.g. Cat-Cow, Hanging Leg Raises..."
              className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none"
            />
          </div>

          {/* Category */}
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
              Category
            </label>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as DailyRoutineItem['category'])}
              className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-bold text-white focus:border-[#d4b26f] focus:outline-none"
            >
              <option value="stretching">Stretching / Flexibility</option>
              <option value="abs">Conditioning / Abs</option>
              <option value="rope">Cardio / Jump Rope</option>
              <option value="mobility">Joint Mobility & Hip Openers</option>
              <option value="weight">Weighted Resistance</option>
              <option value="conditioning">Core & Conditioning</option>
              <option value="other">Other Habit / Movement</option>
            </select>
          </div>

          {/* Sets Count & Rest */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                Number of Sets
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={editSetsCount}
                onChange={(e) => setEditSetsCount(parseInt(e.target.value) || 3)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-mono font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                Rest Between Sets (Sec)
              </label>
              <input
                type="number"
                min={10}
                max={300}
                value={editRestSecs}
                onChange={(e) => setEditRestSecs(parseInt(e.target.value) || 45)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-mono font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
            </div>
          </div>

          {/* Target Reps / Weight / Time */}
          {(trackingMode === 'reps' || trackingMode === 'weight_reps') && (
            <div>
              <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                Target Reps Per Set
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={editDefaultReps}
                onChange={(e) => setEditDefaultReps(parseInt(e.target.value) || 15)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-mono font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
            </div>
          )}

          {(trackingMode === 'weight' || trackingMode === 'weight_reps') && (
            <div>
              <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                Target Weight ({weightUnit})
              </label>
              <input
                type="number"
                min={0}
                max={500}
                step={0.5}
                value={editDefaultWeight}
                onChange={(e) => setEditDefaultWeight(parseFloat(e.target.value) || 0)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-mono font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
            </div>
          )}

          {trackingMode === 'time' && (
            <div>
              <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                Hold Duration (Seconds)
              </label>
              <input
                type="number"
                min={10}
                max={1800}
                value={editDurationSecs}
                onChange={(e) => setEditDurationSecs(parseInt(e.target.value) || 60)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-mono font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
            </div>
          )}

          {/* Form Cue */}
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-[#d4b26f]">
              Focus & Form Cue
            </label>
            <textarea
              value={editCues}
              onChange={(e) => setEditCues(e.target.value)}
              rows={2}
              placeholder="e.g. Primal deep squat hold with tall chest to open hips, ankles & lower back"
              className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 p-2.5 text-xs sm:text-sm font-mono text-white focus:border-[#d4b26f] focus:outline-none"
            />
          </div>

          {/* Caution Warning */}
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-amber-400 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              <span>Caution / Safety Warning (Optional)</span>
            </label>
            <input
              type="text"
              value={editWarning}
              onChange={(e) => setEditWarning(e.target.value)}
              placeholder="e.g. Don't round lower back, keep core braced and hips square"
              className="mt-1 w-full rounded-xl border border-amber-500/30 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsEditingDetails(false)}
              className="px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveEditedDetails}
              className="rounded-xl bg-[#d4b26f] hover:bg-[#e2c487] px-5 py-2 text-xs sm:text-sm font-black uppercase tracking-wide text-black cursor-pointer shadow-md active:scale-95 transition"
            >
              Save Exercise
            </button>
          </div>
        </div>
      )}

      {/* Expanded Sets Rows */}
      {isExpanded && (
        <div className="border-t border-white/[0.06] px-3.5 pt-2.5 pb-3 space-y-2.5">
          <div className="space-y-1.5">
            {sets.map((s) => (
              <div
                key={s.id}
                className={`overflow-hidden rounded-xl border p-2.5 transition ${
                  s.completed
                    ? 'border-[#d4b26f]/35 bg-[#d4b26f]/10'
                    : 'border-white/[0.07] bg-[#15151d]'
                }`}
              >
                {/* Set Header: S# badge, Rest timing, and Actions */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-7 px-2 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-black ${
                        s.completed
                          ? 'bg-[#d4b26f] text-black shadow-xs'
                          : 'bg-[#0e0e14] text-zinc-300 border border-white/10'
                      }`}
                    >
                      S{s.setNumber}
                    </span>

                    {trackingMode === 'time' && (
                      <span className="font-mono text-xs font-bold text-zinc-100">
                        {formatTime(s.durationSeconds || item.durationSeconds || 60)} Hold
                      </span>
                    )}

                    <span className="text-[10px] font-mono font-medium text-zinc-400 bg-white/[0.03] border border-white/5 px-1.5 py-0.5 rounded">
                      Rest {s.restSeconds || item.restSeconds || 45}s
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClickPop();
                        onTriggerRestTimer?.(s.restSeconds || item.restSeconds || 45);
                      }}
                      className="flex h-8 items-center gap-1 rounded-xl border border-white/10 bg-[#0e0e14] px-2 text-xs font-bold text-zinc-300 hover:border-[#d4b26f]/40 hover:text-white active:scale-95 transition cursor-pointer"
                      title="Start rest timer"
                    >
                      <Bell className="w-3 h-3 text-[#d4b26f]" />
                      <span className="hidden xs:inline">Rest</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSet(s.id)}
                      className={`flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-black uppercase transition active:scale-95 cursor-pointer ${
                        s.completed
                          ? 'border-[#d4b26f] bg-[#d4b26f] text-black shadow-sm'
                          : 'border-white/10 bg-[#1c1c26] text-zinc-200 hover:border-[#d4b26f]/40 hover:text-white'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Done</span>
                    </button>
                  </div>
                </div>

                {/* Steppers Row: Reps, Weight & Reps, Weight, Time */}
                <div className="mt-2.5 pt-0.5">
                  {/* Mode: REPS ONLY */}
                  {trackingMode === 'reps' && (
                    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0c0c12] p-1 shadow-inner max-w-[220px]">
                      <button
                        type="button"
                        onClick={() => handleAdjustSetReps(s.id, -1)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                        title="-1 Rep"
                      >
                        <Minus className="w-3 h-3 stroke-[3]" />
                      </button>
                      <div className="flex items-baseline justify-center font-mono px-3">
                        <span className="text-sm sm:text-base font-black text-white">{s.reps ?? item.targetReps ?? 15}</span>
                        <span className="text-[10px] font-bold text-zinc-400 ml-1">reps</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAdjustSetReps(s.id, 1)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                        title="+1 Rep"
                      >
                        <Plus className="w-3 h-3 stroke-[3]" />
                      </button>
                    </div>
                  )}

                  {/* Mode: WEIGHT & REPS */}
                  {trackingMode === 'weight_reps' && (
                    <div className="grid grid-cols-2 gap-2">
                      {/* Weight Stepper */}
                      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0c0c12] p-1 shadow-inner">
                        <button
                          type="button"
                          onClick={() => handleAdjustSetWeight(s.id, -2.5)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                          title="-2.5 kg"
                        >
                          <Minus className="w-3 h-3 stroke-[3]" />
                        </button>
                        <div className="flex items-baseline justify-center font-mono px-1 min-w-0">
                          <span className="text-sm sm:text-base font-black text-[#eed891]">{s.weight ?? item.weight ?? 10}</span>
                          <span className="text-[10px] text-zinc-400 font-bold ml-1">{weightUnit}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdjustSetWeight(s.id, 2.5)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                          title="+2.5 kg"
                        >
                          <Plus className="w-3 h-3 stroke-[3]" />
                        </button>
                      </div>

                      {/* Reps Stepper */}
                      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0c0c12] p-1 shadow-inner">
                        <button
                          type="button"
                          onClick={() => handleAdjustSetReps(s.id, -1)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                          title="-1 Rep"
                        >
                          <Minus className="w-3 h-3 stroke-[3]" />
                        </button>
                        <div className="flex items-baseline justify-center font-mono px-1 min-w-0">
                          <span className="text-sm sm:text-base font-black text-white">{s.reps ?? item.targetReps ?? 15}</span>
                          <span className="text-[10px] text-zinc-400 font-bold ml-1">reps</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdjustSetReps(s.id, 1)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                          title="+1 Rep"
                        >
                          <Plus className="w-3 h-3 stroke-[3]" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Mode: WEIGHT ONLY */}
                  {trackingMode === 'weight' && (
                    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0c0c12] p-1 shadow-inner max-w-[220px]">
                      <button
                        type="button"
                        onClick={() => handleAdjustSetWeight(s.id, -2.5)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                        title="-2.5 kg"
                      >
                        <Minus className="w-3 h-3 stroke-[3]" />
                      </button>
                      <div className="flex items-baseline justify-center font-mono px-3">
                        <span className="text-sm sm:text-base font-black text-[#eed891]">{s.weight ?? item.weight ?? 15}</span>
                        <span className="text-[10px] text-zinc-400 font-bold ml-1">{weightUnit}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAdjustSetWeight(s.id, 2.5)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                        title="+2.5 kg"
                      >
                        <Plus className="w-3 h-3 stroke-[3]" />
                      </button>
                    </div>
                  )}

                  {/* Mode: TIME ONLY */}
                  {trackingMode === 'time' && (
                    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0c0c12] p-1 shadow-inner max-w-[220px]">
                      <button
                        type="button"
                        onClick={() => handleAdjustSetDuration(s.id, -10)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                        title="-10 seconds"
                      >
                        <Minus className="w-3 h-3 stroke-[3]" />
                      </button>
                      <div className="flex items-baseline justify-center font-mono px-3">
                        <span className="text-sm sm:text-base font-black text-white">
                          {formatTime(s.durationSeconds || item.durationSeconds || 60)}
                        </span>
                        <span className="text-[10px] text-zinc-400 font-bold ml-1">hold</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAdjustSetDuration(s.id, 10)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-90 transition cursor-pointer"
                        title="+10 seconds"
                      >
                        <Plus className="w-3 h-3 stroke-[3]" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
