'use client';

import React, { useMemo, useState } from 'react';
import {
  Flame,
  TrendingUp,
  AlertTriangle,
  Award,
  Calendar,
  Dumbbell,
  Swords,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import type {
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  WalkingSession,
} from '@/lib/types';
import {
  computeExerciseStreakAnalytics,
  EXERCISE_STREAK_RESET_DAYS,
} from '@/lib/training-helpers';
import { formatReadableDateKey } from '@/lib/export-ai';
import { formatSafeNumber } from '@/lib/utils';
import { soundManager } from '@/lib/sound';

interface StreaksDashboardProps {
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  walkingSessions?: WalkingSession[];
  weightUnit: string;
}

export const StreaksDashboard: React.FC<StreaksDashboardProps> = ({
  workoutLogs,
  boxingLogs = [],
  nutritionLogs = [],
  routineLogs = [],
  walkingSessions = [],
  weightUnit,
}) => {
  const [weeksRange, setWeeksRange] = useState<8 | 12>(12);
  const [heatmapMode, setHeatmapMode] = useState<'exercise' | 'all'>('exercise');
  const [selectedWeekOffsetFromEnd, setSelectedWeekOffsetFromEnd] = useState<number>(0);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const analytics = useMemo(
    () =>
      computeExerciseStreakAnalytics({
        workoutLogs,
        boxingLogs,
        nutritionLogs,
        routineLogs,
        walkingSessions,
        weeksToShow: weeksRange,
      }),
    [workoutLogs, boxingLogs, nutritionLogs, routineLogs, walkingSessions, weeksRange]
  );

  const maxWeeklySessions = useMemo(
    () => Math.max(4, ...analytics.weeklySeries.map((w) => w.totalSessions)),
    [analytics.weeklySeries]
  );

  const selectedWeek = useMemo(() => {
    const idx = Math.max(
      0,
      Math.min(analytics.weeklySeries.length - 1, analytics.weeklySeries.length - 1 - selectedWeekOffsetFromEnd)
    );
    return analytics.weeklySeries[idx] || analytics.weeklySeries[analytics.weeklySeries.length - 1];
  }, [analytics.weeklySeries, selectedWeekOffsetFromEnd]);

  const effectiveSelectedDayKey = selectedDayKey || analytics.todayDateKey;
  const selectedDayCell = useMemo(
    () =>
      analytics.heatmapDays.find((d) => d.dateKey === effectiveSelectedDayKey) ||
      analytics.heatmapDays[analytics.heatmapDays.length - 1],
    [analytics.heatmapDays, effectiveSelectedDayKey]
  );

  // Organize heatmap days into columns of 7 days (oldest column on left -> today on bottom-right)
  const heatmapColumns = useMemo(() => {
    const cols: typeof analytics.heatmapDays[] = [];
    for (let i = 0; i < analytics.heatmapDays.length; i += 7) {
      cols.push(analytics.heatmapDays.slice(i, i + 7));
    }
    return cols;
  }, [analytics.heatmapDays]);

  // SVG trend line coordinates across weeklySeries centers (viewBox 0..360 x 0..110)
  const trendPolylinePoints = useMemo(() => {
    const total = analytics.weeklySeries.length;
    if (total === 0) return '';
    return analytics.weeklySeries
      .map((wk, idx) => {
        const x = ((idx + 0.5) / total) * 360;
        const normalized = wk.totalSessions / maxWeeklySessions;
        const y = 96 - normalized * 78;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [analytics.weeklySeries, maxWeeklySessions]);

  const inactiveDaysElapsed = analytics.daysSinceLastExercise;
  const progressDaysFilled =
    inactiveDaysElapsed === null
      ? 0
      : Math.min(EXERCISE_STREAK_RESET_DAYS, Math.max(0, inactiveDaysElapsed));

  return (
    <div className="space-y-4">
      {/* =================================================================== */}
      {/* HERO STREAK STATUS & 7-DAY EXERCISE INACTIVITY GUARD                 */}
      {/* =================================================================== */}
      <div className="rounded-3xl border border-[#d4b26f]/30 bg-[#121217] p-4 sm:p-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                analytics.isStreakActive
                  ? 'border-[#d4b26f]/40 bg-[#d4b26f]/15 text-[#eed891]'
                  : analytics.wasResetByInactivity
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-[#181820] text-zinc-400'
              }`}
            >
              {analytics.wasResetByInactivity ? (
                <RotateCcw className="h-5 w-5" />
              ) : (
                <Flame className="h-5 w-5 fill-current" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-zinc-400">
                Exercise Streak (Resets after 7 inactive days)
              </div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="font-mono text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {analytics.currentStreakWeeks}{' '}
                  <span className="text-base font-bold text-[#eed891]">
                    {analytics.currentStreakWeeks === 1 ? 'Week' : 'Weeks'}
                  </span>
                </span>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  · {analytics.currentRunDays}d run · {analytics.currentStreakSessions} sessions
                </span>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[11px] font-bold text-zinc-400">All-Time Best</div>
            <div className="font-mono text-sm font-black text-[#eed891] tabular-nums">
              {analytics.bestStreakWeeks}w ({analytics.bestStreakSessions}x)
            </div>
          </div>
        </div>

        {/* 7-Day Inactivity Countdown Meter */}
        <div className="rounded-2xl bg-[#181820] border border-white/[0.06] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold">
              {analytics.wasResetByInactivity ? (
                <>
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="text-amber-300">
                    Streak Reset ({inactiveDaysElapsed}d without exercise logs)
                  </span>
                </>
              ) : analytics.isStreakActive ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300">
                    {inactiveDaysElapsed === 0
                      ? 'Active today — 7-day timer refreshed'
                      : `${inactiveDaysElapsed}d since last session · ${analytics.daysUntilReset}d left before reset`}
                  </span>
                </>
              ) : (
                <>
                  <Flame className="h-4 w-4 text-zinc-400 shrink-0" />
                  <span className="text-zinc-300">Log a Gym or Boxing session to start</span>
                </>
              )}
            </div>
            <span className="font-mono text-[11px] font-bold text-zinc-400 tabular-nums shrink-0">
              {inactiveDaysElapsed === null
                ? '0 / 7d'
                : `${Math.min(inactiveDaysElapsed, 7)} / ${EXERCISE_STREAK_RESET_DAYS}d`}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5" aria-label="7-day inactivity reset threshold">
            {Array.from({ length: EXERCISE_STREAK_RESET_DAYS }).map((_, idx) => {
              const dayStep = idx + 1;
              const isElapsed = inactiveDaysElapsed !== null && dayStep <= progressDaysFilled;
              const isNearLimit =
                isElapsed && (analytics.wasResetByInactivity || progressDaysFilled >= 6);
              return (
                <div
                  key={dayStep}
                  className={`h-2 rounded-sm transition-colors ${
                    analytics.wasResetByInactivity
                      ? 'bg-amber-500/75'
                      : isNearLimit
                      ? 'bg-amber-400'
                      : isElapsed
                      ? 'bg-zinc-600'
                      : analytics.isStreakActive
                      ? 'bg-emerald-500/35'
                      : 'bg-zinc-800'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>
              Last workout:{' '}
              <span className="text-zinc-200 font-semibold">
                {analytics.lastExerciseDateKey
                  ? formatReadableDateKey(analytics.lastExerciseDateKey)
                  : 'None yet'}
              </span>
            </span>
            <span className="tabular-nums">
              {analytics.totalExerciseSessions} total sessions ({analytics.totalExerciseDays} days)
            </span>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* WEEKLY EXERCISE TREND GRAPH (GYM + BOXING + RESET GAPS)             */}
      {/* =================================================================== */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#121217] p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <TrendingUp className="h-4 w-4 text-[#d4b26f] shrink-0" />
            <h3 className="text-sm sm:text-base font-black text-white truncate">
              Weekly Workout Trend
            </h3>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-[#181820] p-1 border border-white/[0.06] shrink-0">
            {([8, 12] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  setWeeksRange(w);
                  setSelectedWeekOffsetFromEnd(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  weeksRange === w
                    ? 'bg-[#d4b26f] text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {w} Weeks
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Stacked Bar Chart with SVG Trend Overlay */}
        <div className="relative rounded-2xl bg-[#181820] border border-white/[0.05] p-3 pt-4">
          <div className="relative h-36 flex items-end gap-1.5">
            {/* SVG Trend Line Overlay */}
            <svg
              viewBox="0 0 360 110"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              {/* Horizontal reference line for 1+ session goal */}
              <line
                x1="0"
                y1={(96 - (1 / maxWeeklySessions) * 78).toFixed(1)}
                x2="360"
                y2={(96 - (1 / maxWeeklySessions) * 78).toFixed(1)}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              {trendPolylinePoints && (
                <polyline
                  fill="none"
                  stroke="#eed891"
                  strokeOpacity="0.45"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={trendPolylinePoints}
                />
              )}
            </svg>

            {analytics.weeklySeries.map((wk, idx) => {
              const offsetFromEnd = analytics.weeklySeries.length - 1 - idx;
              const isSelected = selectedWeek?.weekIndex === wk.weekIndex;
              const totalPct = Math.round((wk.totalSessions / maxWeeklySessions) * 100);
              const gymSharePct =
                wk.totalSessions > 0 ? Math.round((wk.gymCount / wk.totalSessions) * 100) : 0;
              const boxingSharePct = 100 - gymSharePct;

              return (
                <button
                  key={wk.startDateKey}
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    setSelectedWeekOffsetFromEnd(offsetFromEnd);
                  }}
                  className={`relative z-10 flex-1 h-full flex flex-col items-center justify-end gap-1 rounded-lg px-0.5 py-1 transition cursor-pointer ${
                    isSelected ? 'bg-white/[0.06] ring-1 ring-[#d4b26f]/50' : 'hover:bg-white/[0.03]'
                  }`}
                  title={`${wk.rangeLabel}: ${wk.gymCount} Gym · ${wk.boxingCount} Boxing`}
                >
                  <span className="font-mono text-[10px] font-bold text-zinc-300 tabular-nums">
                    {wk.totalSessions > 0 ? wk.totalSessions : '0'}
                  </span>
                  <div className="w-full max-w-[20px] h-24 flex flex-col justify-end rounded-md overflow-hidden bg-zinc-900/80 border border-white/[0.04]">
                    {wk.totalSessions > 0 ? (
                      <div
                        className="w-full flex flex-col justify-end overflow-hidden rounded-sm transition-all"
                        style={{ height: `${Math.max(10, totalPct)}%` }}
                      >
                        {wk.boxingCount > 0 && (
                          <div
                            className="w-full bg-emerald-400"
                            style={{ height: `${boxingSharePct}%` }}
                          />
                        )}
                        {wk.gymCount > 0 && (
                          <div
                            className="w-full bg-[#d4b26f]"
                            style={{ height: `${gymSharePct}%` }}
                          />
                        )}
                      </div>
                    ) : (
                      <div className="w-full h-1.5 bg-amber-500/45" title="0 sessions — Reset week" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* X-Axis Labels */}
          <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-mono text-zinc-500">
            {analytics.weeklySeries.map((wk, idx) => (
              <div key={wk.startDateKey} className="flex-1 text-center truncate tabular-nums">
                {idx === 0 || idx === analytics.weeklySeries.length - 1 || idx % 3 === 0
                  ? idx === analytics.weeklySeries.length - 1
                    ? 'Now'
                    : wk.startDateKey.slice(5).replace('-', '/')
                  : ''}
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#d4b26f]" />
                <span>Gym</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                <span>Boxing</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/60" />
                <span>0 Workouts (Reset)</span>
              </span>
            </div>
            <span className="text-zinc-500">Tap any bar</span>
          </div>
        </div>

        {/* Selected Week Breakdown */}
        {selectedWeek && (
          <div className="rounded-2xl bg-[#181820] border border-white/[0.06] p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-white">
                {selectedWeek.label} ({selectedWeek.rangeLabel})
              </div>
              <div className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                {selectedWeek.hasExercise ? (
                  <>
                    <span className="text-[#eed891] font-semibold">{selectedWeek.gymCount} Gym</span>
                    {' · '}
                    <span className="text-emerald-300 font-semibold">{selectedWeek.boxingCount} Boxing</span>
                    {' · '}
                    {selectedWeek.activeExerciseDays} active {selectedWeek.activeExerciseDays === 1 ? 'day' : 'days'}
                  </>
                ) : (
                  <span className="text-amber-300 font-semibold">
                    0 exercise logs — Streak reset this week
                  </span>
                )}
              </div>
            </div>

            {selectedWeek.hasExercise && (
              <div className="text-right font-mono text-xs text-zinc-300 tabular-nums">
                <div>{selectedWeek.totalMinutes} min</div>
                {selectedWeek.totalVolume > 0 && (
                  <div className="text-zinc-400">
                    {formatSafeNumber(selectedWeek.totalVolume)} {weightUnit}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* DAILY ACTIVITY CALENDAR HEATMAP (LAST 84 DAYS)                      */}
      {/* =================================================================== */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#121217] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#d4b26f] shrink-0" />
            <h3 className="text-sm sm:text-base font-black text-white">
              {weeksRange}-Week Consistency Map
            </h3>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-[#181820] p-1 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                setHeatmapMode('exercise');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                heatmapMode === 'exercise'
                  ? 'bg-[#d4b26f] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Exercises
            </button>
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                setHeatmapMode('all');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                heatmapMode === 'all'
                  ? 'bg-[#d4b26f] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              All Habits
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#181820] border border-white/[0.05] p-3 overflow-x-auto no-scrollbar">
          <div className="flex items-stretch gap-1.5 min-w-[290px]">
            {heatmapColumns.map((col, colIdx) => (
              <div key={colIdx} className="flex-1 flex flex-col gap-1.5">
                {col.map((cell) => {
                  const hasGym = cell.gymCount > 0;
                  const hasBoxing = cell.boxingCount > 0;
                  const hasHabitOnly =
                    heatmapMode === 'all' &&
                    !hasGym &&
                    !hasBoxing &&
                    (cell.walkCount > 0 || cell.routineCompleted || cell.nutritionLogged);

                  let cellClass = 'bg-zinc-900 border-white/[0.04]';
                  if (hasGym && hasBoxing) {
                    cellClass = 'bg-[#eed891] border-[#eed891]';
                  } else if (hasGym) {
                    cellClass = 'bg-[#d4b26f]/85 border-[#d4b26f]';
                  } else if (hasBoxing) {
                    cellClass = 'bg-emerald-400/85 border-emerald-400';
                  } else if (hasHabitOnly) {
                    cellClass = 'bg-sky-400/45 border-sky-400/50';
                  }

                  const isCellSelected = selectedDayCell?.dateKey === cell.dateKey;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        soundManager.playClickPop();
                        setSelectedDayKey(cell.dateKey);
                      }}
                      className={`w-full aspect-square rounded-[4px] border transition cursor-pointer ${cellClass} ${
                        isCellSelected
                          ? 'ring-2 ring-white scale-105'
                          : cell.isToday
                          ? 'ring-1 ring-[#eed891]/70'
                          : ''
                      }`}
                      title={`${cell.dateKey}: ${cell.gymCount} Gym, ${cell.boxingCount} Boxing`}
                      aria-label={`${cell.dateKey}: ${cell.exerciseCount} exercises`}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#d4b26f]" />
              <span>Gym</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
              <span>Boxing</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#eed891]" />
              <span>Gym + Boxing</span>
            </span>
            {heatmapMode === 'all' && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/60" />
                <span>Walk / Routine / Meal</span>
              </span>
            )}
          </div>
        </div>

        {/* Selected Day Details */}
        {selectedDayCell && (
          <div className="rounded-2xl bg-[#181820] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-white">
                {selectedDayCell.isToday ? 'Today · ' : ''}
                {formatReadableDateKey(selectedDayCell.dateKey)}
              </div>
              <div className="text-zinc-400 mt-0.5 truncate">
                {selectedDayCell.exerciseCount > 0 ? (
                  <>
                    {selectedDayCell.gymCount > 0 && `${selectedDayCell.gymCount} Gym `}
                    {selectedDayCell.gymCount > 0 && selectedDayCell.boxingCount > 0 && '· '}
                    {selectedDayCell.boxingCount > 0 && `${selectedDayCell.boxingCount} Boxing `}
                    · {selectedDayCell.totalMinutes} min
                  </>
                ) : selectedDayCell.walkCount > 0 ||
                  selectedDayCell.routineCompleted ||
                  selectedDayCell.nutritionLogged ? (
                  'Rest from lifting/boxing (walk, routine, or nutrition logged)'
                ) : (
                  'No sessions logged on this day'
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 font-mono text-zinc-300">
              {selectedDayCell.gymCount > 0 && <Dumbbell className="h-4 w-4 text-[#d4b26f]" />}
              {selectedDayCell.boxingCount > 0 && <Swords className="h-4 w-4 text-emerald-400" />}
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* STREAK RUN HISTORY (WHEN STREAKS GREW OR RESET AFTER 7D GAP)        */}
      {/* =================================================================== */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#121217] p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#d4b26f] shrink-0" />
            <h3 className="text-sm sm:text-base font-black text-white">Streak History</h3>
          </div>
          <span className="text-xs text-zinc-400 tabular-nums">
            {analytics.runs.length} {analytics.runs.length === 1 ? 'run' : 'runs'}
          </span>
        </div>

        {analytics.runs.length === 0 ? (
          <div className="rounded-2xl bg-[#181820] border border-white/[0.05] p-5 text-center text-xs text-zinc-400">
            Complete your first Gym or Boxing workout to start tracking your streaks and weekly graph.
          </div>
        ) : (
          <div className="space-y-2">
            {analytics.runs.map((run) => (
              <div
                key={`${run.startDateKey}-${run.endDateKey}`}
                className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                  run.isCurrent
                    ? 'border-[#d4b26f]/35 bg-[#d4b26f]/10'
                    : 'border-white/[0.05] bg-[#181820]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <span>
                      {run.weeksCount} {run.weeksCount === 1 ? 'Week' : 'Weeks'} ({run.spanDays}d)
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">
                      ·
                    </span>
                    <span className={run.isCurrent ? 'text-[#eed891]' : 'text-zinc-400'}>
                      {run.isCurrent ? 'Active Run' : 'Ended after 7d gap'}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5 truncate">
                    {formatReadableDateKey(run.startDateKey)} → {formatReadableDateKey(run.endDateKey)}
                  </div>
                </div>

                <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                  <div className="font-bold text-white">{run.sessionsCount} sessions</div>
                  <div className="text-zinc-400">
                    {run.gymCount}G · {run.boxingCount}B
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
