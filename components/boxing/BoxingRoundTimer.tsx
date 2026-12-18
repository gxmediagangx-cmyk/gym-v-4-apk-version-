'use client';

import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Bell,
  Plus,
  Minus,
  ChevronDown,
  ChevronUp,
  Check,
  Timer,
  Flame,
  GripVertical,
  LocateFixed,
} from 'lucide-react';
import { soundManager } from '@/lib/sound';
import {
  computePhaseEndTimestamp,
  computeRemainingSecondsFromEnd,
  detectWorkAudioCue,
} from '@/lib/boxing-helpers';
import { useMounted } from '@/hooks/use-mounted';
import { useDraggablePill } from '@/hooks/use-draggable-pill';

const BOXING_TIMER_STORAGE_KEY = 'osama_boxing_timer_state_v1';

interface PersistedBoxingTimerState {
  roundDuration: number;
  restDuration: number;
  totalRounds: number;
  currentRound: number;
  phase: 'work' | 'rest' | 'done';
  secondsLeft: number;
  endTimestamp: number | null;
  isRunning: boolean;
  isMinimized: boolean;
  isHidden?: boolean;
  activeDrillId?: string;
  activeLabel: string;
  activeCombo?: string;
  activeRoundCombos?: Record<number, string>;
  activeRoundDurations?: Record<number, number>;
  activeRoundRests?: Record<number, number>;
}

export interface ActiveBoxingTimerConfig {
  id: string;
  drillId?: string;
  drillName: string;
  comboOrCues?: string;
  roundCombos?: Record<number, string>;
  roundDurations?: Record<number, number>;
  roundRests?: Record<number, number>;
  totalRounds: number;
  startRound: number;
  roundSeconds: number;
  restSeconds: number;
  initialPhase?: 'work' | 'rest';
}

export interface LiveBoxingTimerState {
  isRunning: boolean;
  drillId?: string;
  drillName: string;
  currentRound: number;
  totalRounds: number;
  phase: 'work' | 'rest' | 'done';
  secondsLeft: number;
  roundDuration: number;
  restDuration: number;
}

interface BoxingRoundTimerProps {
  soundEnabled: boolean;
  audioCuesEnabled?: boolean;
  activeConfig?: ActiveBoxingTimerConfig | null;
  forceOpenTrigger?: number;
  defaultRoundSeconds?: number;
  defaultRestSeconds?: number;
  onRoundComplete?: (drillId: string | undefined, roundNumber: number) => void;
  onSaveDefaults?: (roundSec: number, restSec: number) => void;
  onToggleAudioCues?: (val: boolean) => void;
  onStateChange?: (state: LiveBoxingTimerState) => void;
  externalCommand?: {
    id: string;
    action: 'togglePlay' | 'skipPhase' | 'adjustSeconds' | 'stop' | 'reset' | 'updateDurations';
    delta?: number;
    roundSeconds?: number;
    restSeconds?: number;
    changedField?: 'roundDurationSeconds' | 'restSeconds';
  } | null;
}

const ROUND_PRESETS = [
  { label: '1:30', seconds: 90 },
  { label: '2:00', seconds: 120 },
  { label: '3:00', seconds: 180 },
  { label: '4:00', seconds: 240 },
  { label: '5:00', seconds: 300 },
];

const REST_PRESETS = [30, 45, 60, 90, 120];

export const BoxingRoundTimer: React.FC<BoxingRoundTimerProps> = ({
  soundEnabled,
  audioCuesEnabled = true,
  activeConfig,
  forceOpenTrigger,
  defaultRoundSeconds = 180,
  defaultRestSeconds = 60,
  onRoundComplete,
  onSaveDefaults,
  onToggleAudioCues,
  onStateChange,
  externalCommand,
}) => {
  const mounted = useMounted();
  const [roundDuration, setRoundDuration] = useState(defaultRoundSeconds);
  const [restDuration, setRestDuration] = useState(defaultRestSeconds);
  const [totalRounds, setTotalRounds] = useState(3);
  const [currentRound, setCurrentRound] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest' | 'done'>('work');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [endTimestamp, setEndTimestamp] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isMinimized, setIsMinimized] = useState(true);
  const [isHidden, setIsHidden] = useState(false);
  const [hydratedFromStorage, setHydratedFromStorage] = useState(false);
  const [activeDrillId, setActiveDrillId] = useState<string | undefined>(undefined);
  const [activeLabel, setActiveLabel] = useState<string>('Boxing Round Timer');
  const [activeCombo, setActiveCombo] = useState<string | undefined>(undefined);
  const [activeRoundCombos, setActiveRoundCombos] = useState<Record<number, string>>({});
  const [activeRoundDurations, setActiveRoundDurations] = useState<Record<number, number>>({});
  const [activeRoundRests, setActiveRoundRests] = useState<Record<number, number>>({});
  const [prevConfigId, setPrevConfigId] = useState<string | null>(null);
  const [prevForceOpen, setPrevForceOpen] = useState<number | undefined>(undefined);
  const [prevCmdId, setPrevCmdId] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const {
    bindPillElement,
    containerStyle: pillContainerStyle,
    isDragging: isPillDragging,
    hasCustomPosition: hasCustomPillPosition,
    resetPosition: resetPillPosition,
    shouldSuppressClick: shouldSuppressPillClick,
    dragHandlers: pillDragHandlers,
  } = useDraggablePill('osama_boxing_timer_pill_pos_v1', 88);

  // Restore active/paused boxing timer seamlessly across offline mobile refreshes
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(BOXING_TIMER_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as Partial<PersistedBoxingTimerState>;
          if (typeof saved.roundDuration === 'number') setRoundDuration(saved.roundDuration);
          if (typeof saved.restDuration === 'number') setRestDuration(saved.restDuration);
          if (typeof saved.totalRounds === 'number') setTotalRounds(saved.totalRounds);
          if (typeof saved.currentRound === 'number') setCurrentRound(saved.currentRound);
          if (typeof saved.isMinimized === 'boolean') setIsMinimized(saved.isMinimized);
          if (typeof saved.activeDrillId === 'string') setActiveDrillId(saved.activeDrillId);
          if (typeof saved.activeLabel === 'string') setActiveLabel(saved.activeLabel);
          if (typeof saved.activeCombo === 'string') setActiveCombo(saved.activeCombo);
          if (saved.activeRoundCombos) setActiveRoundCombos(saved.activeRoundCombos);
          if (saved.activeRoundDurations) setActiveRoundDurations(saved.activeRoundDurations);
          if (saved.activeRoundRests) setActiveRoundRests(saved.activeRoundRests);

          const savedPhase = saved.phase || 'work';
          if (saved.isRunning && typeof saved.endTimestamp === 'number') {
            const remaining = computeRemainingSecondsFromEnd(saved.endTimestamp);
            if (remaining > 0) {
              setPhase(savedPhase);
              setSecondsLeft(remaining);
              setEndTimestamp(saved.endTimestamp);
              setIsRunning(true);
              setIsHidden(false);
            } else {
              // Phase expired while app was closed: advance cleanly without losing state
              const savedRound = saved.currentRound ?? 1;
              const savedTotal = saved.totalRounds ?? 3;
              const savedRest = saved.activeRoundRests?.[savedRound] ?? saved.restDuration ?? 60;
              if (savedPhase === 'work' && savedRound < savedTotal) {
                setPhase('rest');
                setSecondsLeft(savedRest);
                setEndTimestamp(null);
                setIsRunning(false);
                setIsHidden(false);
              } else {
                setPhase('done');
                setSecondsLeft(0);
                setEndTimestamp(null);
                setIsRunning(false);
                setIsHidden(false);
              }
            }
          } else {
            setPhase(savedPhase);
            if (typeof saved.secondsLeft === 'number') setSecondsLeft(saved.secondsLeft);
            setEndTimestamp(null);
            setIsRunning(false);
            setIsHidden(false);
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

  // Persist boxing timer changes so refresh never drops running round/rest countdown
  useEffect(() => {
    if (!hydratedFromStorage || typeof window === 'undefined') return;
    try {
      const snapshot: PersistedBoxingTimerState = {
        roundDuration,
        restDuration,
        totalRounds,
        currentRound,
        phase,
        secondsLeft,
        endTimestamp,
        isRunning,
        isMinimized,
        isHidden,
        activeDrillId,
        activeLabel,
        activeCombo,
        activeRoundCombos,
        activeRoundDurations,
        activeRoundRests,
      };
      localStorage.setItem(BOXING_TIMER_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage write errors
    }
  }, [
    hydratedFromStorage,
    roundDuration,
    restDuration,
    totalRounds,
    currentRound,
    phase,
    secondsLeft,
    endTimestamp,
    isRunning,
    isMinimized,
    isHidden,
    activeDrillId,
    activeLabel,
    activeCombo,
    activeRoundCombos,
    activeRoundDurations,
    activeRoundRests,
  ]);

  // Keep latest values & callbacks in refs so the interval is NEVER reset by parent re-renders
  const onRoundCompleteRef = React.useRef(onRoundComplete);
  const onStateChangeRef = React.useRef(onStateChange);
  const stateRef = React.useRef({
    phase,
    currentRound,
    totalRounds,
    secondsLeft,
    roundDuration,
    restDuration,
    soundEnabled,
    audioCuesEnabled,
    activeDrillId,
    roundDurations: activeRoundDurations,
    roundRests: activeRoundRests,
  });

  useEffect(() => {
    onRoundCompleteRef.current = onRoundComplete;
  }, [onRoundComplete]);

  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);

  useEffect(() => {
    stateRef.current = {
      phase,
      currentRound,
      totalRounds,
      secondsLeft,
      roundDuration,
      restDuration,
      soundEnabled,
      audioCuesEnabled,
      activeDrillId,
      roundDurations: activeRoundDurations,
      roundRests: activeRoundRests,
    };
  }, [
    phase,
    currentRound,
    totalRounds,
    secondsLeft,
    roundDuration,
    restDuration,
    soundEnabled,
    audioCuesEnabled,
    activeDrillId,
    activeRoundDurations,
    activeRoundRests,
  ]);

  const prevDefaultRoundSecondsRef = React.useRef(defaultRoundSeconds);
  const prevDefaultRestSecondsRef = React.useRef(defaultRestSeconds);

  // Sync defaults when workout changes safely via useEffect
  useEffect(() => {
    if (prevDefaultRoundSecondsRef.current !== defaultRoundSeconds) {
      prevDefaultRoundSecondsRef.current = defaultRoundSeconds;
      setRoundDuration(defaultRoundSeconds);
    }
  }, [defaultRoundSeconds]);

  useEffect(() => {
    if (prevDefaultRestSecondsRef.current !== defaultRestSeconds) {
      prevDefaultRestSecondsRef.current = defaultRestSeconds;
      setRestDuration(defaultRestSeconds);
    }
  }, [defaultRestSeconds]);

  // Broadcast live timer state so the active BoxingDrillCard can render an inline live timer right on the card!
  useEffect(() => {
    onStateChangeRef.current?.({
      isRunning,
      drillId: activeDrillId,
      drillName: activeLabel,
      currentRound,
      totalRounds,
      phase,
      secondsLeft,
      roundDuration,
      restDuration,
    });
  }, [
    isRunning,
    activeDrillId,
    activeLabel,
    currentRound,
    totalRounds,
    phase,
    secondsLeft,
    roundDuration,
    restDuration,
  ]);

  // Sync when user starts a round or rest timer from a specific drill card
  useEffect(() => {
    if (!activeConfig || activeConfig.id === prevConfigId) return;
    const t = setTimeout(() => {
      const startPhase = activeConfig.initialPhase || 'work';
      const initialSecs =
        startPhase === 'rest' ? activeConfig.restSeconds : activeConfig.roundSeconds;

      setPrevConfigId(activeConfig.id);
      setActiveDrillId(activeConfig.drillId);
      setActiveLabel(activeConfig.drillName);
      setActiveCombo(activeConfig.comboOrCues);
      setActiveRoundCombos(activeConfig.roundCombos || {});
      setActiveRoundDurations(activeConfig.roundDurations || {});
      setActiveRoundRests(activeConfig.roundRests || {});
      setTotalRounds(activeConfig.totalRounds);
      setCurrentRound(activeConfig.startRound);
      setRoundDuration(activeConfig.roundSeconds);
      setRestDuration(activeConfig.restSeconds);
      setPhase(startPhase);
      setSecondsLeft(initialSecs);
      setEndTimestamp(computePhaseEndTimestamp(initialSecs));
      setIsRunning(true);
      setIsHidden(false);
      // Keep minimized if launched from a drill card (drill card shows inline clock + compact pill shows HUD)
      setIsMinimized(true);

      if (soundEnabled) {
        if (startPhase === 'work') {
          soundManager.playBoxingBell();
        } else {
          soundManager.playClickPop();
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [activeConfig, prevConfigId, soundEnabled]);

  // Handle force open from the top sticky "Timer" button
  useEffect(() => {
    if (forceOpenTrigger && forceOpenTrigger !== prevForceOpen) {
      const t = setTimeout(() => {
        setPrevForceOpen(forceOpenTrigger);
        setIsHidden(false);
        setIsMinimized(false);
        if (!isRunning && secondsLeft === 0) {
          setPhase('work');
          setSecondsLeft(roundDuration || 180);
          setEndTimestamp(null);
        }
      }, 0);
      return () => clearTimeout(t);
    }
  }, [forceOpenTrigger, prevForceOpen, isRunning, secondsLeft, roundDuration]);

  // Prevent background page scrolling when the expanded timer menu is open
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

  // Handle external commands from the inline drill card timer controls
  useEffect(() => {
    if (!externalCommand || externalCommand.id === prevCmdId) return;
    const t = setTimeout(() => {
      setPrevCmdId(externalCommand.id);
      const st = stateRef.current;
      if (externalCommand.action === 'togglePlay') {
        setIsHidden(false);
        setIsRunning((prev) => {
          const nextRunning = !prev;
          setEndTimestamp(
            nextRunning ? computePhaseEndTimestamp(st.secondsLeft) : null
          );
          return nextRunning;
        });
        soundManager.playClickPop();
      } else if (externalCommand.action === 'adjustSeconds') {
        setIsHidden(false);
        const delta = externalCommand.delta || 0;
        const nextSecs = Math.max(5, st.secondsLeft + delta);
        setSecondsLeft(nextSecs);
        setEndTimestamp((prevEnd) =>
          prevEnd !== null ? computePhaseEndTimestamp(nextSecs) : null
        );
        soundManager.playClickPop();
      } else if (externalCommand.action === 'stop') {
        setIsRunning(false);
        setEndTimestamp(null);
        setSecondsLeft(0);
        setActiveDrillId(undefined);
        setIsHidden(false);
        soundManager.playClickPop();
      } else if (externalCommand.action === 'reset') {
        setIsHidden(false);
        setIsRunning(false);
        setEndTimestamp(null);
        setPhase('work');
        setSecondsLeft(st.roundDuration);
        soundManager.playClickPop();
      } else if (externalCommand.action === 'updateDurations') {
        const nextRound = externalCommand.roundSeconds ?? st.roundDuration;
        const nextRest = externalCommand.restSeconds ?? st.restDuration;
        setRoundDuration(nextRound);
        setRestDuration(nextRest);
        if (externalCommand.changedField === 'restSeconds' && st.phase === 'rest') {
          setSecondsLeft(nextRest);
          setEndTimestamp((prevEnd) =>
            prevEnd !== null ? computePhaseEndTimestamp(nextRest) : null
          );
        } else if (
          externalCommand.changedField === 'roundDurationSeconds' &&
          st.phase === 'work'
        ) {
          setSecondsLeft(nextRound);
          setEndTimestamp((prevEnd) =>
            prevEnd !== null ? computePhaseEndTimestamp(nextRound) : null
          );
        }
      } else if (externalCommand.action === 'skipPhase') {
        setIsHidden(false);
        soundManager.playClickPop();
        if (st.phase === 'work') {
          onRoundCompleteRef.current?.(st.activeDrillId, st.currentRound);
          if (st.currentRound < st.totalRounds) {
            const nextRest = st.roundRests[st.currentRound] ?? st.restDuration;
            setRestDuration(nextRest);
            setPhase('rest');
            setSecondsLeft(nextRest);
            setEndTimestamp((prevEnd) =>
              prevEnd !== null ? computePhaseEndTimestamp(nextRest) : null
            );
          } else {
            setPhase('done');
            setSecondsLeft(0);
            setEndTimestamp(null);
            setIsRunning(false);
          }
        } else if (st.phase === 'rest') {
          const nextRound = Math.min(st.totalRounds, st.currentRound + 1);
          const nextWork = st.roundDurations[nextRound] ?? st.roundDuration;
          setCurrentRound(nextRound);
          setRoundDuration(nextWork);
          setPhase('work');
          setSecondsLeft(nextWork);
          setEndTimestamp((prevEnd) =>
            prevEnd !== null ? computePhaseEndTimestamp(nextWork) : null
          );
          if (st.soundEnabled) {
            soundManager.playBoxingBell();
          }
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [externalCommand, prevCmdId]);

  // Wall-clock countdown engine — stays accurate across phone screen lock & background tabs
  useEffect(() => {
    if (!isRunning || endTimestamp === null) return;

    const targetMs = endTimestamp;
    let prevSecs = computeRemainingSecondsFromEnd(targetMs);
    let completed = false;

    const syncCountdown = () => {
      if (completed) return;
      const st = stateRef.current;
      const remaining = computeRemainingSecondsFromEnd(targetMs);

      const cue = detectWorkAudioCue({
        prevSeconds: prevSecs,
        nextSeconds: remaining,
        roundDuration: st.roundDuration,
        phase: st.phase,
        soundEnabled: st.soundEnabled,
        audioCuesEnabled: st.audioCuesEnabled,
      });

      if (cue === 'halfway') {
        soundManager.playBoxingCueTone('halfway');
      } else if (cue === 'sprint') {
        soundManager.playBoxingCueTone('sprint');
      } else if (cue === 'clapper') {
        soundManager.playTenSecondClapper();
      }

      if (remaining <= 0) {
        completed = true;
        if (st.phase === 'work') {
          if (st.soundEnabled) {
            soundManager.playBoxingBell();
          }
          onRoundCompleteRef.current?.(st.activeDrillId, st.currentRound);

          if (st.currentRound < st.totalRounds) {
            const nextRest = st.roundRests[st.currentRound] ?? st.restDuration;
            const nextEnd = computePhaseEndTimestamp(nextRest);
            setRestDuration(nextRest);
            setPhase('rest');
            setSecondsLeft(nextRest);
            setEndTimestamp(nextEnd);
          } else {
            setPhase('done');
            setIsRunning(false);
            setSecondsLeft(0);
            setEndTimestamp(null);
          }
        } else if (st.phase === 'rest') {
          if (st.soundEnabled) {
            soundManager.playBoxingBell();
          }
          const nextRound = st.currentRound + 1;
          const nextWork = st.roundDurations[nextRound] ?? st.roundDuration;
          const nextEnd = computePhaseEndTimestamp(nextWork);
          setCurrentRound(nextRound);
          setRoundDuration(nextWork);
          setPhase('work');
          setSecondsLeft(nextWork);
          setEndTimestamp(nextEnd);
        }
      } else if (remaining !== prevSecs) {
        prevSecs = remaining;
        setSecondsLeft(remaining);
      }
    };

    const interval = setInterval(syncCountdown, 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncCountdown();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRunning, endTimestamp]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const selectRoundDuration = (secs: number) => {
    const valid = Math.max(15, secs);
    setRoundDuration(valid);
    setPhase('work');
    setSecondsLeft(valid);
    setEndTimestamp(computePhaseEndTimestamp(valid));
    setIsRunning(true);
    setIsHidden(false);
    onSaveDefaults?.(valid, restDuration);
    soundManager.playClickPop();
  };

  const selectRestDuration = (secs: number) => {
    const valid = Math.max(10, secs);
    setRestDuration(valid);
    setPhase('rest');
    setSecondsLeft(valid);
    setEndTimestamp(computePhaseEndTimestamp(valid));
    setIsRunning(true);
    setIsHidden(false);
    onSaveDefaults?.(roundDuration, valid);
    soundManager.playClickPop();
  };

  const handleTogglePlay = () => {
    setIsHidden(false);
    if (phase === 'done' || secondsLeft === 0) {
      const startSecs = activeRoundDurations[1] ?? roundDuration;
      setCurrentRound(1);
      setRoundDuration(startSecs);
      setPhase('work');
      setSecondsLeft(startSecs);
      setEndTimestamp(computePhaseEndTimestamp(startSecs));
      setIsRunning(true);
      if (soundEnabled) soundManager.playBoxingBell();
      return;
    }

    if (!isRunning && secondsLeft === roundDuration && phase === 'work') {
      if (soundEnabled) soundManager.playBoxingBell();
    } else {
      soundManager.playClickPop();
    }
    const nextRunning = !isRunning;
    setEndTimestamp(nextRunning ? computePhaseEndTimestamp(secondsLeft) : null);
    setIsRunning(nextRunning);
  };

  const handleReset = () => {
    const resetSecs = activeRoundDurations[1] ?? roundDuration;
    setIsHidden(false);
    setIsRunning(false);
    setEndTimestamp(null);
    setPhase('work');
    setCurrentRound(1);
    setRoundDuration(resetSecs);
    setSecondsLeft(resetSecs);
    soundManager.playClickPop();
  };

  const handleSkipPhase = () => {
    setIsHidden(false);
    soundManager.playClickPop();
    if (phase === 'work') {
      onRoundComplete?.(activeDrillId, currentRound);
      if (currentRound < totalRounds) {
        const nextRest = activeRoundRests[currentRound] ?? restDuration;
        setRestDuration(nextRest);
        setPhase('rest');
        setSecondsLeft(nextRest);
        setEndTimestamp(isRunning ? computePhaseEndTimestamp(nextRest) : null);
      } else {
        setPhase('done');
        setSecondsLeft(0);
        setEndTimestamp(null);
        setIsRunning(false);
      }
    } else if (phase === 'rest') {
      const nextRound = Math.min(totalRounds, currentRound + 1);
      const nextWork = activeRoundDurations[nextRound] ?? roundDuration;
      setCurrentRound(nextRound);
      setRoundDuration(nextWork);
      setPhase('work');
      setSecondsLeft(nextWork);
      setEndTimestamp(isRunning ? computePhaseEndTimestamp(nextWork) : null);
      if (isRunning && soundEnabled) {
        soundManager.playBoxingBell();
      }
    }
  };

  const handleSaveSettingsButton = () => {
    onSaveDefaults?.(roundDuration, restDuration);
    if (phase === 'rest') {
      setSecondsLeft(restDuration);
      setEndTimestamp(isRunning ? computePhaseEndTimestamp(restDuration) : null);
    } else {
      setPhase('work');
      setSecondsLeft(roundDuration);
      setEndTimestamp(isRunning ? computePhaseEndTimestamp(roundDuration) : null);
    }
    setSavedBanner(true);
    soundManager.playClickPop();
    setTimeout(() => setSavedBanner(false), 1800);
  };

  if (!mounted) return null;

  // Hide completely only when unstarted & idle
  if (isMinimized && (isHidden || (!isRunning && secondsLeft === 0))) {
    return null;
  }

  const isFinalTenSeconds = phase === 'work' && secondsLeft <= 10 && secondsLeft > 0;
  const currentTarget = phase === 'work' ? roundDuration : restDuration;
  const progressPercent =
    currentTarget > 0 ? Math.min(100, ((currentTarget - secondsLeft) / currentTarget) * 100) : 0;

  if (isMinimized) {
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
            isFinalTenSeconds
              ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse ring-2 ring-amber-400/30'
              : phase === 'rest'
              ? 'border-emerald-400/60 bg-[#101815]/95 text-emerald-200 ring-1 ring-emerald-500/25'
              : 'border-[#d4b26f]/50 bg-[#14141a]/95 text-white ring-1 ring-[#d4b26f]/20'
          }`}
          title="Drag to move anywhere · Tap to open boxing timer"
        >
          <GripVertical className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <div className="relative flex items-center justify-center shrink-0">
            <Timer
              className={`w-4 h-4 ${
                isFinalTenSeconds
                  ? 'text-amber-300'
                  : phase === 'rest'
                  ? 'text-emerald-400'
                  : 'text-[#d4b26f]'
              }`}
            />
            {isRunning && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    phase === 'rest' ? 'bg-emerald-400' : 'bg-[#d4b26f]'
                  }`}
                />
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    phase === 'rest' ? 'bg-emerald-400' : 'bg-[#d4b26f]'
                  }`}
                />
              </span>
            )}
          </div>
          <span className="font-mono text-xs font-bold tracking-wider">
            {formatTime(secondsLeft)}
          </span>
          <span className="font-mono text-[10px] font-bold text-zinc-400">
            {phase === 'rest' ? 'REST' : `R${currentRound}/${totalRounds}`}
          </span>
          <ChevronUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </div>
      </div>
    );
  }

  // EXPANDED FIGHT TIMER MODAL - Black background backdrop with focused modal console
  return (
    <div
      onClick={() => setIsMinimized(true)}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 sm:bg-black/85 backdrop-blur-md p-3 sm:p-4 pb-[max(16px,env(safe-area-inset-bottom))] animate-in fade-in duration-200 touch-manipulation"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[430px] sm:max-w-lg overflow-hidden rounded-3xl border border-white/20 bg-[#121218] shadow-[0_30px_90px_rgba(0,0,0,0.98)] text-white flex flex-col max-h-[85vh] sm:max-h-[88vh]"
      >
        {/* Top Progress Bar */}
        <div className="h-1.5 w-full bg-zinc-900 shrink-0 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              isFinalTenSeconds
                ? 'bg-amber-400'
                : phase === 'rest'
                ? 'bg-emerald-400'
                : 'bg-gradient-to-r from-[#d4b26f] to-[#eed891]'
            }`}
            style={{ width: phase === 'done' ? '100%' : `${progressPercent}%` }}
          />
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto overscroll-contain no-scrollbar">
          {/* Header */}
          <div className="flex items-center justify-between text-xs pb-2 border-b border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  phase === 'rest'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-[#d4b26f]/15 text-[#d4b26f]'
                }`}
              >
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span
                  className={`font-black uppercase tracking-wider text-xs block ${
                    phase === 'rest' ? 'text-emerald-400' : 'text-[#d4b26f]'
                  }`}
                >
                  {phase === 'done'
                    ? 'ALL ROUNDS COMPLETE'
                    : isFinalTenSeconds
                    ? 'FINAL 10 SECONDS · PUNCH OUT!'
                    : phase === 'rest'
                    ? `CORNER REST · NEXT: ROUND ${currentRound + 1}`
                    : `ROUND ${currentRound} OF ${totalRounds} · WORK`}
                </span>
                <span className="text-zinc-300 text-xs font-semibold truncate block">
                  {activeLabel}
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

          {/* Active Combo Banner with Large High-Contrast Font for Boxing Training */}
          {(activeRoundCombos[currentRound] || activeCombo) && (
            <div className="rounded-2xl border-2 border-[#d4b26f]/50 bg-black/80 px-4 py-3 text-center shadow-lg">
              <div className="flex items-center justify-center gap-1.5 font-black uppercase text-xs sm:text-sm tracking-wider text-[#eed891] mb-1">
                <Flame className="w-4 h-4 text-[#d4b26f] fill-current" />
                <span>Round {currentRound} Focus Combo</span>
              </div>
              <div className="font-mono text-xl sm:text-2xl md:text-3xl font-black text-amber-200 tracking-wider leading-snug break-words whitespace-pre-line">
                {activeRoundCombos[currentRound] || activeCombo}
              </div>
            </div>
          )}

          {/* Main Countdown Display + Controls (Stacked cleanly so buttons never collide) */}
          <div className="bg-[#0c0c10] p-3.5 rounded-2xl border border-white/[0.06] space-y-3">
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(5, secondsLeft - 15);
                  setSecondsLeft(next);
                  if (isRunning) setEndTimestamp(computePhaseEndTimestamp(next));
                  soundManager.playClickPop();
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#17171f] text-zinc-200 hover:text-white active:scale-90 transition cursor-pointer"
                title="-15 seconds"
              >
                <Minus className="w-4 h-4 stroke-[2.5]" />
              </button>

              <div className="min-w-[115px] text-center">
                <div
                  className={`font-mono text-3xl sm:text-4xl font-black tracking-tight ${
                    isFinalTenSeconds
                      ? 'text-amber-300 animate-pulse'
                      : phase === 'rest'
                      ? 'text-emerald-300'
                      : 'text-white'
                  }`}
                >
                  {formatTime(secondsLeft)}
                </div>
                <div className="text-[11px] font-mono text-zinc-400">
                  {phase === 'rest' ? 'Corner Rest' : `Round ${currentRound}/${totalRounds}`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = secondsLeft + 15;
                  setSecondsLeft(next);
                  if (isRunning) setEndTimestamp(computePhaseEndTimestamp(next));
                  soundManager.playClickPop();
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#17171f] text-zinc-200 hover:text-white active:scale-90 transition cursor-pointer"
                title="+15 seconds"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#17171f] text-xs font-bold text-zinc-300 hover:text-white active:scale-95 transition cursor-pointer"
                title="Reset Timer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={handleSkipPhase}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#17171f] text-xs font-bold text-[#eed891] hover:text-white active:scale-95 transition cursor-pointer"
                title={phase === 'work' ? 'Switch to Corner Rest' : 'Start Next Round'}
              >
                <SkipForward className="w-3.5 h-3.5 text-[#d4b26f]" />
                <span>{phase === 'work' ? 'Rest' : 'Next'}</span>
              </button>

              <button
                type="button"
                onClick={handleTogglePlay}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl font-black text-xs uppercase tracking-wider transition active:scale-95 cursor-pointer ${
                  isRunning
                    ? 'bg-[#1f1f2a] text-[#eed891] border border-[#d4b26f]/40'
                    : 'bg-[#d4b26f] text-black hover:bg-[#e2c487]'
                }`}
              >
                {isRunning ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Instant Phase Switcher: Work Round vs Corner Rest */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setPhase('work');
                setSecondsLeft(roundDuration);
                setEndTimestamp(isRunning ? computePhaseEndTimestamp(roundDuration) : null);
                soundManager.playClickPop();
              }}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                phase === 'work'
                  ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891]'
                  : 'border-white/10 bg-[#16161f] text-zinc-400 hover:text-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Round Clock ({formatTime(roundDuration)})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPhase('rest');
                setSecondsLeft(restDuration);
                setEndTimestamp(isRunning ? computePhaseEndTimestamp(restDuration) : null);
                soundManager.playClickPop();
              }}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                phase === 'rest'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                  : 'border-white/10 bg-[#16161f] text-zinc-400 hover:text-white'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Corner Rest ({restDuration}s)</span>
            </button>
          </div>

          {/* Unified Customize Boxing Intervals Menu (Same clean design as Gym RestTimer) */}
          <div className="rounded-xl border border-[#d4b26f]/30 bg-[#16161f] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-black uppercase tracking-wider text-[#d4b26f]">
                Customize Boxing Timer
              </div>
              {savedBanner && (
                <span className="flex items-center gap-1 text-xs font-bold text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  Updated!
                </span>
              )}
            </div>

            {/* Round Duration Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-200">Round Duration</span>
                <span className="font-mono font-bold text-[#eed891]">
                  {formatTime(roundDuration)}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {ROUND_PRESETS.map((preset) => (
                  <button
                    key={`round-${preset.seconds}`}
                    type="button"
                    onClick={() => selectRoundDuration(preset.seconds)}
                    className={`rounded-lg py-2 font-mono text-xs font-bold transition cursor-pointer ${
                      roundDuration === preset.seconds && phase === 'work'
                        ? 'bg-[#d4b26f] text-black font-black shadow-sm'
                        : roundDuration === preset.seconds
                        ? 'border border-[#d4b26f]/60 bg-[#d4b26f]/15 text-[#eed891]'
                        : 'border border-white/10 bg-zinc-900 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Corner Rest Duration Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-200">Corner Rest (Between Rounds)</span>
                <span className="font-mono font-bold text-emerald-300">{restDuration}s</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {REST_PRESETS.map((sec) => (
                  <button
                    key={`rest-${sec}`}
                    type="button"
                    onClick={() => selectRestDuration(sec)}
                    className={`rounded-lg py-2 font-mono text-xs font-bold transition cursor-pointer ${
                      restDuration === sec && phase === 'rest'
                        ? 'bg-emerald-400 text-black font-black shadow-sm'
                        : restDuration === sec
                        ? 'border border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                        : 'border border-white/10 bg-zinc-900 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            {/* Halfway & 15s Sprint Audio Cues Toggle */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <div>
                <div className="text-xs font-semibold text-zinc-200">
                  Halfway &amp; 15s Sprint Cues
                </div>
                <div className="text-[10px] text-zinc-400">
                  Subtle tone at midpoint and 15s push
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={audioCuesEnabled}
                onClick={() => {
                  const nextVal = !audioCuesEnabled;
                  onToggleAudioCues?.(nextVal);
                  soundManager.playClickPop();
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 ${
                  audioCuesEnabled
                    ? 'border-[#d4b26f] bg-[#d4b26f]'
                    : 'border-white/15 bg-zinc-900'
                }`}
                aria-label="Toggle boxing halfway and sprint audio cues"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-200 ${
                    audioCuesEnabled ? 'translate-x-5 bg-black shadow-sm' : 'translate-x-1 bg-zinc-400'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveSettingsButton}
              className="w-full rounded-xl bg-[#d4b26f] py-2.5 text-xs font-black uppercase tracking-wider text-black hover:bg-[#e2c487] active:scale-[0.99] transition shadow-md cursor-pointer"
            >
              Save Boxing Timer Defaults
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
