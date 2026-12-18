'use client';

import React, { useEffect, useState } from 'react';
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Minus,
  ChevronUp,
  ChevronDown,
  GripVertical,
  LocateFixed,
} from 'lucide-react';
import { soundManager } from '@/lib/sound';
import { useMounted } from '@/hooks/use-mounted';
import { useDraggablePill } from '@/hooks/use-draggable-pill';

const REST_TIMER_STORAGE_KEY = 'osama_rest_timer_state_v1';

interface PersistedRestTimerState {
  totalSeconds: number;
  secondsLeft: number;
  isRunning: boolean;
  endTimestamp: number | null;
  isMinimized: boolean;
  isHidden?: boolean;
  timerLabel: string;
  hasCompletedRecently: boolean;
  setsRestVal: number;
  exercisesRestVal: number;
}

interface RestTimerProps {
  initialSeconds?: number;
  restBetweenSetsSeconds?: number;
  restBetweenExercisesSeconds?: number;
  soundEnabled?: boolean;
  startMinimized?: boolean;
  onToggleStartMinimized?: (val: boolean) => void;
  onTimerComplete?: () => void;
  triggerStart?: { id: string; seconds: number; label?: string } | null;
  forceOpenTrigger?: number; // timestamp to force open
}

function computeEndTimestamp(seconds: number): number {
  return Date.now() + seconds * 1000;
}

export const RestTimer: React.FC<RestTimerProps> = ({
  initialSeconds = 90,
  restBetweenSetsSeconds = 90,
  restBetweenExercisesSeconds = 150,
  soundEnabled = true,
  startMinimized = true,
  onToggleStartMinimized,
  onTimerComplete,
  triggerStart,
  forceOpenTrigger,
}) => {
  const mounted = useMounted();
  const [totalSeconds, setTotalSeconds] = useState(initialSeconds);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [endTimestamp, setEndTimestamp] = useState<number | null>(null);
  const [isMinimized, setIsMinimized] = useState(true);
  const [isHidden, setIsHidden] = useState(false);
  const [timerLabel, setTimerLabel] = useState<string>('Rest Interval');
  const [hasCompletedRecently, setHasCompletedRecently] = useState(false);
  const [prevTriggerId, setPrevTriggerId] = useState<string | null>(null);
  const [prevForceOpen, setPrevForceOpen] = useState<number | undefined>(undefined);
  const [setsRestVal, setSetsRestVal] = useState(restBetweenSetsSeconds);
  const [exercisesRestVal, setExercisesRestVal] = useState(restBetweenExercisesSeconds);
  const [hydratedFromStorage, setHydratedFromStorage] = useState(false);
  const {
    bindPillElement,
    containerStyle: pillContainerStyle,
    isDragging: isPillDragging,
    hasCustomPosition: hasCustomPillPosition,
    resetPosition: resetPillPosition,
    shouldSuppressClick: shouldSuppressPillClick,
    dragHandlers: pillDragHandlers,
  } = useDraggablePill('osama_rest_timer_pill_pos_v1', 88);

  const prevSetsRestRef = React.useRef(restBetweenSetsSeconds);
  const prevExercisesRestRef = React.useRef(restBetweenExercisesSeconds);
  const startMinimizedRef = React.useRef(startMinimized);

  useEffect(() => {
    startMinimizedRef.current = startMinimized;
  }, [startMinimized]);

  // Restore running/paused rest timer state seamlessly across mobile page refreshes
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(REST_TIMER_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as Partial<PersistedRestTimerState>;
          if (typeof saved.totalSeconds === 'number') setTotalSeconds(saved.totalSeconds);
          if (typeof saved.timerLabel === 'string') setTimerLabel(saved.timerLabel);
          if (typeof saved.setsRestVal === 'number') setSetsRestVal(saved.setsRestVal);
          if (typeof saved.exercisesRestVal === 'number') setExercisesRestVal(saved.exercisesRestVal);
          if (typeof saved.isMinimized === 'boolean') setIsMinimized(saved.isMinimized);

          if (saved.isRunning && typeof saved.endTimestamp === 'number') {
            const remaining = Math.max(0, Math.ceil((saved.endTimestamp - Date.now()) / 1000));
            if (remaining > 0) {
              setSecondsLeft(remaining);
              setEndTimestamp(saved.endTimestamp);
              setIsRunning(true);
              setIsHidden(false);
              setHasCompletedRecently(false);
            } else {
              setSecondsLeft(0);
              setEndTimestamp(null);
              setIsRunning(false);
              setIsHidden(false);
              setHasCompletedRecently(true);
            }
          } else {
            if (typeof saved.secondsLeft === 'number') setSecondsLeft(saved.secondsLeft);
            setEndTimestamp(null);
            setIsRunning(false);
            setIsHidden(false);
            setHasCompletedRecently(Boolean(saved.hasCompletedRecently));
          }
        }
      } catch {
        // Ignore storage restore errors
      } finally {
        setHydratedFromStorage(true);
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Persist timer state changes so offline refresh never drops countdown
  useEffect(() => {
    if (!hydratedFromStorage || typeof window === 'undefined') return;
    try {
      const snapshot: PersistedRestTimerState = {
        totalSeconds,
        secondsLeft,
        isRunning,
        endTimestamp,
        isMinimized,
        isHidden,
        timerLabel,
        hasCompletedRecently,
        setsRestVal,
        exercisesRestVal,
      };
      localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage errors
    }
  }, [
    hydratedFromStorage,
    totalSeconds,
    secondsLeft,
    isRunning,
    endTimestamp,
    isMinimized,
    isHidden,
    timerLabel,
    hasCompletedRecently,
    setsRestVal,
    exercisesRestVal,
  ]);

  // Keep local values synced if updated from Settings tab safely via useEffect
  useEffect(() => {
    if (prevSetsRestRef.current !== restBetweenSetsSeconds) {
      prevSetsRestRef.current = restBetweenSetsSeconds;
      setSetsRestVal(restBetweenSetsSeconds);
    }
  }, [restBetweenSetsSeconds]);

  useEffect(() => {
    if (prevExercisesRestRef.current !== restBetweenExercisesSeconds) {
      prevExercisesRestRef.current = restBetweenExercisesSeconds;
      setExercisesRestVal(restBetweenExercisesSeconds);
    }
  }, [restBetweenExercisesSeconds]);

  // Handle auto-trigger from completing a set or exercise
  useEffect(() => {
    if (!triggerStart || triggerStart.id === prevTriggerId || triggerStart.seconds <= 0) return;
    const timer = setTimeout(() => {
      setPrevTriggerId(triggerStart.id);
      setTotalSeconds(triggerStart.seconds);
      setSecondsLeft(triggerStart.seconds);
      setEndTimestamp(Date.now() + triggerStart.seconds * 1000);
      setTimerLabel(triggerStart.label || (triggerStart.seconds >= 120 ? 'Exercise Rest' : 'Set Rest'));
      setIsRunning(true);
      setIsHidden(false);
      setIsMinimized(Boolean(startMinimizedRef.current));
      setHasCompletedRecently(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [triggerStart, prevTriggerId]);

  // Handle external force open from Navbar or Workout bar
  useEffect(() => {
    if (forceOpenTrigger && forceOpenTrigger !== prevForceOpen) {
      const timer = setTimeout(() => {
        setPrevForceOpen(forceOpenTrigger);
        setIsHidden(false);
        setIsMinimized(false);
        if (!isRunning && secondsLeft === 0) {
          const target = restBetweenSetsSeconds || 90;
          setTotalSeconds(target);
          setSecondsLeft(target);
          setTimerLabel('Set Rest');
        }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [forceOpenTrigger, prevForceOpen, secondsLeft, isRunning, restBetweenSetsSeconds]);

  // Prevent background page scrolling when the expanded rest timer console is open
  useEffect(() => {
    if (!isMinimized) {
      const originalOverflow = document.body.style.overflow;
      const originalTouchAction = document.body.style.touchAction;
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';
      return () => {
        document.body.style.overflow = originalOverflow;
        document.body.style.touchAction = originalTouchAction;
      };
    }
  }, [isMinimized]);

  // Keep callbacks in refs so parent re-renders never reset the 1-second interval
  const onTimerCompleteRef = React.useRef(onTimerComplete);
  const soundEnabledRef = React.useRef(soundEnabled);

  useEffect(() => {
    onTimerCompleteRef.current = onTimerComplete;
  }, [onTimerComplete]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Countdown timer interval derived from wall-clock target timestamp (stays accurate on phone lock / tab switch)
  useEffect(() => {
    if (!isRunning || endTimestamp === null) return;

    const syncRemaining = () => {
      const remaining = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
      if (remaining <= 0) {
        setSecondsLeft(0);
        setEndTimestamp(null);
        setIsRunning(false);
        setHasCompletedRecently(true);
        if (soundEnabledRef.current) {
          soundManager.playTimerDoneChime();
        }
        onTimerCompleteRef.current?.();
      } else {
        setSecondsLeft((prev) => (prev !== remaining ? remaining : prev));
      }
    };

    const interval = setInterval(syncRemaining, 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncRemaining();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRunning, endTimestamp]);

  const selectSetRestDuration = (secs: number) => {
    const valid = Math.max(5, secs);
    setSetsRestVal(valid);
    setTotalSeconds(valid);
    setSecondsLeft(valid);
    setEndTimestamp(computeEndTimestamp(valid));
    setTimerLabel('Set Rest');
    setIsRunning(true);
    setIsHidden(false);
    setHasCompletedRecently(false);
    soundManager.playClickPop();
  };

  const selectExerciseRestDuration = (secs: number) => {
    const valid = Math.max(5, secs);
    setExercisesRestVal(valid);
    setTotalSeconds(valid);
    setSecondsLeft(valid);
    setEndTimestamp(computeEndTimestamp(valid));
    setTimerLabel('Exercise Rest');
    setIsRunning(true);
    setIsHidden(false);
    setHasCompletedRecently(false);
    soundManager.playClickPop();
  };

  const togglePause = () => {
    setIsHidden(false);
    if (secondsLeft === 0) {
      const nextSecs = totalSeconds || setsRestVal || 90;
      setTotalSeconds(nextSecs);
      setSecondsLeft(nextSecs);
      setEndTimestamp(Date.now() + nextSecs * 1000);
      setIsRunning(true);
      setHasCompletedRecently(false);
      soundManager.playClickPop();
    } else if (!isRunning) {
      setEndTimestamp(Date.now() + secondsLeft * 1000);
      setIsRunning(true);
      soundManager.playClickPop();
    } else {
      setEndTimestamp(null);
      setIsRunning(false);
      soundManager.playClickPop();
    }
  };

  const resetTimer = () => {
    const resetVal = totalSeconds || setsRestVal || 90;
    setIsHidden(false);
    setEndTimestamp(null);
    setIsRunning(false);
    setSecondsLeft(resetVal);
    setHasCompletedRecently(false);
    soundManager.playClickPop();
  };

  const adjustSeconds = (delta: number) => {
    const next = Math.max(5, (secondsLeft > 0 ? secondsLeft : totalSeconds) + delta);
    setIsHidden(false);
    if (isRunning) {
      setEndTimestamp(Date.now() + next * 1000);
    }
    setSecondsLeft(next);
    setTotalSeconds(next);
    soundManager.playClickPop();
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const progressPercent = totalSeconds > 0 ? ((totalSeconds - secondsLeft) / totalSeconds) * 100 : 0;

  if (!mounted) {
    return null;
  }

  // MINIMIZED FLOATING PILL (Only shown when timer is actively running or just completed)
  if (isMinimized) {
    if (isHidden || (!isRunning && !hasCompletedRecently)) {
      return null;
    }

    return (
      <div
        ref={bindPillElement}
        style={pillContainerStyle}
        className="z-40 select-none"
      >
        <div
          role="button"
          tabIndex={0}
          {...pillDragHandlers}
          onClick={() => {
            if (shouldSuppressPillClick()) return;
            setIsMinimized(false);
            setIsHidden(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsMinimized(false);
              setIsHidden(false);
            }
          }}
          className={`flex min-h-[46px] items-center gap-2 rounded-full border px-3.5 py-2.5 shadow-2xl backdrop-blur-2xl transition-shadow touch-none cursor-grab active:cursor-grabbing ${
            isPillDragging ? 'scale-105 ring-2 ring-[#eed891]/60' : 'active:scale-95'
          } ${
            hasCompletedRecently
              ? 'border-[#d4b26f] bg-[#d4b26f]/25 text-[#eed891] animate-pulse ring-2 ring-[#d4b26f]/30'
              : 'border-[#d4b26f]/50 bg-[#14141a]/95 text-white ring-1 ring-[#d4b26f]/20'
          }`}
          title="Drag to move anywhere · Tap to open rest timer"
        >
          <GripVertical className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <div className="relative flex items-center justify-center shrink-0">
            <Timer className="w-4 h-4 text-[#d4b26f]" />
            {isRunning && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#d4b26f] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#d4b26f]" />
              </span>
            )}
          </div>
          <span className="font-mono text-xs font-bold tracking-wider">
            {hasCompletedRecently ? 'READY!' : formatTime(secondsLeft)}
          </span>
          <ChevronUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </div>
      </div>
    );
  }

  // EXPANDED REST CONSOLE - Mobile Bottom Sheet with Backdrop
  return (
    <div
      onClick={() => setIsMinimized(true)}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/90 backdrop-blur-md p-3 pb-[max(16px,env(safe-area-inset-bottom))] animate-in fade-in touch-manipulation"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] overflow-hidden rounded-3xl border border-white/20 bg-[#121217] shadow-2xl max-h-[88dvh] flex flex-col"
      >
        {/* Progress Bar */}
        <div className="h-1.5 w-full bg-zinc-900 shrink-0">
          <div
            className="h-full bg-gradient-to-r from-[#d4b26f] to-[#eed891] transition-all duration-300"
            style={{ width: hasCompletedRecently ? '100%' : `${progressPercent}%` }}
          />
        </div>

        <div className="p-4 overflow-y-auto no-scrollbar space-y-3.5">
          {/* Header */}
          <div className="flex items-center justify-between text-xs pb-2 border-b border-white/[0.06] gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d4b26f]/15 text-[#d4b26f] shrink-0">
                <Timer className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-black uppercase tracking-wider text-[#d4b26f] block truncate">
                  {hasCompletedRecently
                    ? 'Rest Complete · Ready!'
                    : isRunning
                    ? `${timerLabel} · Running`
                    : `${timerLabel} · Paused`}
                </span>
                <span className="text-xs text-zinc-400 font-mono">
                  Target: {totalSeconds}s
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasCustomPillPosition && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    resetPillPosition();
                  }}
                  className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#1a1a24] px-2.5 py-1.5 text-xs font-bold text-zinc-300 hover:text-white active:scale-95 transition cursor-pointer"
                  title="Snap floating pill back to default corner"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-[#d4b26f]" />
                  <span>Reset Pos</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsHidden(false);
                  setIsMinimized(true);
                }}
                className="flex items-center gap-1 rounded-xl bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:text-white active:scale-95 transition cursor-pointer"
                title="Minimize to draggable floating pill"
              >
                <span>Pill</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Unified Top Rest Intervals Menu */}
          <div className="rounded-2xl border border-[#d4b26f]/30 bg-[#161622] p-3.5 text-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[#d4b26f]">
                Quick Rest Presets
              </span>
              <span className="text-[11px] text-zinc-400">Tap to start timer</span>
            </div>

            {/* Between Sets */}
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-200 mb-1.5">
                <span className="font-semibold">Between Sets</span>
                <span className="font-mono font-bold text-[#eed891]">{setsRestVal}s</span>
              </div>
              <div className="flex items-center gap-1.5">
                {[45, 60, 90, 120].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => selectSetRestDuration(s)}
                    className={`flex-1 rounded-xl py-2 font-mono text-xs font-bold transition active:scale-95 cursor-pointer ${
                      setsRestVal === s && timerLabel === 'Set Rest'
                        ? 'bg-[#d4b26f] text-black font-black shadow-sm'
                        : setsRestVal === s
                        ? 'border border-[#d4b26f]/50 bg-[#d4b26f]/20 text-[#eed891] font-black'
                        : 'bg-[#20202d] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {s}s
                  </button>
                ))}
                <input
                  type="number"
                  min="5"
                  max="600"
                  step="5"
                  value={setsRestVal}
                  onChange={(e) => {
                    const val = parseInt(e.target.value) || 60;
                    setSetsRestVal(val);
                    setTotalSeconds(val);
                    setSecondsLeft(val);
                    setTimerLabel('Set Rest');
                  }}
                  className="w-16 rounded-xl border border-white/10 bg-zinc-950 px-1.5 py-2 text-center font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none"
                />
              </div>
            </div>

            {/* Between Exercises */}
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-200 mb-1.5">
                <span className="font-semibold">Between Exercises</span>
                <span className="font-mono font-bold text-[#eed891]">{exercisesRestVal}s</span>
              </div>
              <div className="flex items-center gap-1.5">
                {[90, 120, 150, 180].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => selectExerciseRestDuration(s)}
                    className={`flex-1 rounded-xl py-2 font-mono text-xs font-bold transition active:scale-95 cursor-pointer ${
                      exercisesRestVal === s && timerLabel === 'Exercise Rest'
                        ? 'bg-[#d4b26f] text-black font-black shadow-sm'
                        : exercisesRestVal === s
                        ? 'border border-[#d4b26f]/50 bg-[#d4b26f]/20 text-[#eed891] font-black'
                        : 'bg-[#20202d] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {s}s
                  </button>
                ))}
                <input
                  type="number"
                  min="5"
                  max="600"
                  step="5"
                  value={exercisesRestVal}
                  onChange={(e) => {
                    const val = parseInt(e.target.value) || 120;
                    setExercisesRestVal(val);
                    setTotalSeconds(val);
                    setSecondsLeft(val);
                    setTimerLabel('Exercise Rest');
                  }}
                  className="w-16 rounded-xl border border-white/10 bg-zinc-950 px-1.5 py-2 text-center font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none"
                />
              </div>
            </div>

            {onToggleStartMinimized && (
              <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-zinc-200 block">
                    Compact Floating Pill Mode
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Stay as a compact floating pill when auto-started
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={startMinimized}
                  aria-label="Compact Floating Pill Mode"
                  onClick={() => {
                    onToggleStartMinimized(!startMinimized);
                    soundManager.playClickPop();
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 touch-manipulation ${
                    startMinimized
                      ? 'border-[#d4b26f] bg-[#d4b26f]'
                      : 'border-white/15 bg-zinc-900'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-200 ${
                      startMinimized
                        ? 'translate-x-5 bg-black shadow-sm'
                        : 'translate-x-1 bg-zinc-400'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>

          {/* Large Countdown Stepper Row with Big Comfortable Buttons */}
          <div className="my-1 flex items-center justify-center gap-4 py-1">
            {/* BIG MINUS BUTTON */}
            <button
              type="button"
              onClick={() => adjustSeconds(-15)}
              className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl border border-white/15 bg-[#1e1e28] text-white hover:bg-zinc-700 active:scale-90 transition shadow-md cursor-pointer"
              title="Decrease 15 seconds"
              aria-label="Decrease 15 seconds"
            >
              <Minus className="w-6 h-6 stroke-[3]" />
            </button>

            {/* Time Display */}
            <div className="flex flex-col items-center min-w-[130px]">
              <span className="font-mono text-5xl font-black tracking-tight text-white">
                {formatTime(secondsLeft > 0 ? secondsLeft : totalSeconds)}
              </span>
              <span className="text-xs font-mono text-zinc-400 mt-1">
                target: {totalSeconds}s
              </span>
            </div>

            {/* BIG PLUS BUTTON */}
            <button
              type="button"
              onClick={() => adjustSeconds(15)}
              className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl border border-white/15 bg-[#1e1e28] text-white hover:bg-zinc-700 active:scale-90 transition shadow-md cursor-pointer"
              title="Increase 15 seconds"
              aria-label="Increase 15 seconds"
            >
              <Plus className="w-6 h-6 stroke-[3]" />
            </button>
          </div>

          {/* Action Row: Start / Pause / Reset */}
          <div className="pt-2 flex items-center justify-between border-t border-white/[0.06]">
            <button
              type="button"
              onClick={resetTimer}
              className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#181822] px-4 py-2.5 text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-95 transition"
              title="Reset timer to 0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={togglePause}
              className={`flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md ${
                isRunning
                  ? 'border border-[#d4b26f]/40 bg-[#d4b26f]/15 text-[#eed891] hover:bg-[#d4b26f]/25'
                  : 'bg-[#d4b26f] text-black hover:bg-[#e2c487]'
              }`}
            >
              {isRunning ? (
                <>
                  <Pause className="w-4 h-4 stroke-[3]" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-black stroke-none" />
                  <span>{secondsLeft > 0 ? 'Resume' : 'Start'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
