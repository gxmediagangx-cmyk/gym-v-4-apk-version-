import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateDailyReportText,
  generateGymReportText,
  generateNutritionReportText,
  generateRoutinesReportText,
  getTodayDateKey,
} from './export-ai.ts';
import type {
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  DailyRoutineItem,
  MealSystem,
  WalkingSession,
} from './types.ts';

test('generateDailyReportText includes Gym, Boxing (with warning & repsSummary), Nutrition, Water, Wake-Up Time, Sleep, Morning Weight, Walking, and Routines/HandGrip for today', () => {
  const today = getTodayDateKey();
  const workoutLogs: CompletedSessionLog[] = [
    {
      id: 'wlog-1',
      systemId: 'sys-1',
      systemName: 'Osama Split',
      dayId: 'day-1',
      dayTitle: 'Upper Power',
      completedAt: new Date().toISOString(),
      durationMinutes: 60,
      totalSetsCompleted: 3,
      totalRepsCompleted: 8,
      totalVolume: 3000,
      exercises: [
        {
          exerciseId: 'ex-1',
          exerciseName: 'Bench Press',
          category: 'chest',
          sets: [{ setNumber: 1, weight: 80, reps: 8, completed: true }],
          cues: 'Retract scapula',
        },
      ],
    },
  ];

  const boxingLogs: CompletedBoxingLog[] = [
    {
      id: 'blog-1',
      workoutId: 'boxing-speed-coordination',
      workoutName: 'Speed Boxing',
      mode: 'solo',
      completedAt: new Date().toISOString(),
      durationMinutes: 35,
      totalRoundsCompleted: 4,
      totalDrillsCompleted: 2,
      drills: [
        {
          drillId: 'd1',
          drillName: 'Jump Rope',
          category: 'warmup',
          mode: 'solo',
          roundsCompleted: 3,
          totalRounds: 3,
          roundDurationSeconds: 60,
          comboOrCues: 'Low jumps, elbows close',
        },
        {
          drillId: 'd2',
          drillName: 'Hanging Leg Raise',
          category: 'conditioning',
          mode: 'solo',
          trackingMode: 'reps',
          roundsCompleted: 2,
          totalRounds: 2,
          roundDurationSeconds: 60,
          repsSummary: '2 sets × 10 reps',
          warning: 'Do not swing',
        },
      ],
    },
  ];

  const nutritionLogs: CompletedNutritionLog[] = [
    {
      id: `nutr-${today}`,
      date: today,
      completedAt: new Date().toISOString(),
      systemId: 'meal-sys-1',
      systemName: 'Aesthetic Protocol',
      routineName: 'Morning Training Routine',
      wakeTime: '7:30 AM',
      sleepTime: '11:30 PM',
      morningWeight: 79.4,
      mealsCompletedCount: 1,
      totalMealsCount: 1,
      meals: [
        {
          mealId: 'm1',
          mealName: 'Breakfast',
          scheduledTime: '8:00 AM',
          completed: true,
          selectedOptionTitle: 'Eggs & Oats',
          foods: [{ foodId: 'f1', name: 'Eggs', portion: '4 whole', consumed: true }],
        },
      ],
      waterGlasses: 8,
      waterTarget: 8,
      supplements: [{ name: 'Creatine 5g', taken: true }],
    },
  ];

  const routineLogs: CompletedRoutineLog[] = [
    {
      id: 'rlog-1',
      date: today,
      completedAt: new Date().toISOString(),
      morningCompletedCount: 1,
      morningTotalCount: 1,
      nightCompletedCount: 0,
      nightTotalCount: 1,
      handGripReps: 1000,
      handGripTarget: 1000,
      totalSetsCompleted: 2,
      totalRepsCompleted: 1020,
      items: [
        {
          id: 'dr-1',
          title: 'Dead Hang',
          routineType: 'morning',
          category: 'stretching',
          trackingMode: 'time_reps',
          completed: true,
          cues: 'Relaxed lats',
        },
      ],
    },
  ];

  const walkingSessions: WalkingSession[] = [
    {
      id: 'walk-1',
      date: today,
      time: '07:30 PM',
      label: 'Evening Walk',
      steps: 8500,
      distanceKm: 6.2,
      durationMinutes: 65,
      notes: 'Evening walk',
    },
  ];

  const report = generateDailyReportText({
    dateKey: today,
    userName: 'Osama',
    unit: 'kg',
    workoutLogs,
    boxingLogs,
    nutritionLogs,
    routineLogs,
    walkingSessions,
  });

  assert.match(report, /\[DONE\] Gym Workout: Upper Power/);
  assert.match(report, /\[DONE\] Speed Boxing: Speed Boxing/);
  assert.match(report, /2\/2 sets · 2 sets × 10 reps/);
  assert.match(report, /\[⚠️ CAUTION: "Do not swing"\]/);
  assert.match(report, /\[ATE\] Breakfast \[8:00 AM\] \(Eggs & Oats\)/);
  assert.match(report, /Water: 8\/8 glasses \(2000 ml\) — Goal Hit!/);
  assert.match(report, /Walking \/ Cardio: 8,500 steps \(6\.2 km/);
  assert.match(report, /Morning Weight: 79\.4 kg/);
  assert.match(report, /Slept At \(Night Before\): 11:30 PM/);
  assert.match(report, /Wake-Up Time \(Today\): 7:30 AM/);
  assert.match(report, /Total Sleep Duration: 8h/);
  assert.match(report, /Hand Grip Reps: 🎯 Target achieved \(1,000 \/ 1,000 reps\)/);
  assert.match(report, /\[DONE\] Dead Hang/);
});

test('generateDailyReportText uses live routines and partial meal state for today even before saving logs', () => {
  const today = getTodayDateKey();
  const mealSys: MealSystem = {
    id: 'ms-1',
    name: 'Aesthetic Protocol',
    description: 'Test',
    isCurrent: true,
    targetCalories: 2400,
    targetProtein: 180,
    targetCarbs: 240,
    targetFats: 70,
    waterCount: 4,
    waterTarget: 8,
    wakeTime: '07:15',
    sleepTime: '23:15',
    meals: [
      {
        id: 'm1',
        name: 'Pre-Workout',
        scheduledTime: '09:00 AM',
        order: 1,
        consumed: false,
        foods: [
          { id: 'f1', name: 'Banana', portion: '1', calories: 100, protein: 1, carbs: 25, fats: 0, consumed: true },
          { id: 'f2', name: 'Whey', portion: '1 scoop', calories: 120, protein: 24, carbs: 2, fats: 1, consumed: false },
        ],
      },
    ],
    supplements: [{ id: 's1', name: 'Creatine 5g', taken: true }],
  };

  const routines: DailyRoutineItem[] = [
    {
      id: 'dr-m1',
      routineType: 'morning',
      title: 'Neck Stretch',
      category: 'stretching',
      trackingMode: 'time_reps',
      completed: true,
      order: 1,
    },
  ];

  const report = generateDailyReportText({
    dateKey: today,
    workoutLogs: [],
    boxingLogs: [],
    nutritionLogs: [],
    currentMealSystem: mealSys,
    routines,
    handGripReps: 450,
  });

  assert.match(report, /\[PARTIAL\] Pre-Workout/);
  assert.match(report, /Foods Eaten: Banana \(1\)/);
  assert.match(report, /Remaining: Whey \(1 scoop\)/);
  assert.match(report, /Water: 4\/8 glasses \(1000 ml\) \(4 glasses remaining today\)/);
  assert.match(report, /Wake-Up Time \(Today\): 7:15 AM/);
  assert.match(report, /Hand Grip Reps: ⚡ 450 \/ 1,000 reps \(550 remaining\)/);
  assert.match(report, /\[DONE\] Neck Stretch/);
});

test('past unlogged dates do not falsely print Water Goal Hit or leak today live routines/notes', () => {
  const pastDate = '2026-10-03';
  const currentMealSystem: MealSystem = {
    id: 'ms-1',
    name: 'Today Plan',
    description: 'Test',
    isCurrent: true,
    targetCalories: 2400,
    targetProtein: 180,
    targetCarbs: 240,
    targetFats: 70,
    waterCount: 7,
    waterTarget: 8,
    meals: [
      {
        id: 'm1',
        name: 'Breakfast',
        scheduledTime: '08:00 AM',
        order: 1,
        notes: 'Today note only',
        foods: [],
      },
    ],
  };

  const routines: DailyRoutineItem[] = [
    {
      id: 'dr-1',
      routineType: 'morning',
      title: 'Dead Hang',
      category: 'stretching',
      completed: true,
      order: 1,
    },
  ];

  const report = generateDailyReportText({
    dateKey: pastDate,
    workoutLogs: [],
    boxingLogs: [],
    nutritionLogs: [],
    currentMealSystem,
    routines,
    handGripReps: 700,
  });

  assert.doesNotMatch(report, /Goal Hit!/);
  assert.match(report, /Water: No hydration log saved for this date\./);
  assert.doesNotMatch(report, /700 \/ 1,000 reps/);
  assert.doesNotMatch(report, /Dead Hang/);

  const routinesOnlyPast = generateRoutinesReportText({
    dateKey: pastDate,
    routines,
    handGripReps: 700,
    routineLogs: [],
  });
  assert.match(routinesOnlyPast, /No saved daily routine log recorded/);
  assert.doesNotMatch(routinesOnlyPast, /700/);
});

test('generateGymReportText and generateNutritionReportText respect boxing warnings and unit formatting', () => {
  const today = getTodayDateKey();
  const gymText = generateGymReportText({
    dateKey: today,
    unit: 'lbs',
    workoutLogs: [],
    boxingLogs: [
      {
        id: 'bl-1',
        workoutId: 'boxing-speed-coordination',
        workoutName: 'Speed Boxing',
        mode: 'solo',
        completedAt: new Date().toISOString(),
        durationMinutes: 30,
        totalRoundsCompleted: 2,
        totalDrillsCompleted: 1,
        drills: [
          {
            drillId: 'd1',
            drillName: 'Kneeling Rope Cable Crunch',
            category: 'conditioning',
            mode: 'solo',
            roundsCompleted: 2,
            totalRounds: 2,
            roundDurationSeconds: 60,
            repsSummary: '2 sets × 12 reps @ 20lbs',
            warning: 'Hips steady',
          },
        ],
      },
    ],
  });

  assert.match(gymText, /2\/2 sets · 2 sets × 12 reps @ 20lbs/);
  assert.match(gymText, /\[⚠️ CAUTION: "Hips steady"\]/);

  const nutritionText = generateNutritionReportText({
    dateKey: today,
    unit: 'lbs',
    nutritionLogs: [
      {
        id: 'nl-1',
        date: today,
        completedAt: new Date().toISOString(),
        systemId: 'ms-1',
        systemName: 'Cut',
        wakeTime: '06:45',
        sleepTime: '22:45',
        morningWeight: 175,
        mealsCompletedCount: 0,
        totalMealsCount: 0,
        meals: [],
        waterGlasses: 8,
        waterTarget: 8,
        supplements: [],
      },
    ],
  });

  assert.match(nutritionText, /Morning Weight: 175 lbs/);
  assert.match(nutritionText, /Wake-Up Time \(Today\): 6:45 AM/);
  assert.match(nutritionText, /Slept At \(Night Before\): 10:45 PM/);
});

test('generateDailyReportText uses today weeklySchedule for unlogged planned routine and does not leak today plan to past dates', () => {
  const today = getTodayDateKey();
  const pastDate = '2026-10-03';
  const todayDow = new Date().getDay();
  const dayDefs = [
    { dayKey: 'sun' as const, dayLabel: 'Sun' },
    { dayKey: 'mon' as const, dayLabel: 'Mon' },
    { dayKey: 'tue' as const, dayLabel: 'Tue' },
    { dayKey: 'wed' as const, dayLabel: 'Wed' },
    { dayKey: 'thu' as const, dayLabel: 'Thu' },
    { dayKey: 'fri' as const, dayLabel: 'Fri' },
    { dayKey: 'sat' as const, dayLabel: 'Sat' },
  ];
  const slots = dayDefs.map(({ dayKey, dayLabel }, idx) => ({
    dayKey,
    dayLabel,
    tag: idx === todayDow ? 'Legs' : 'Rest',
    color: (idx === todayDow ? 'amber' : 'zinc') as 'amber' | 'zinc',
    linkedDayId: idx === todayDow ? 'day-legs' : undefined,
  }));

  const workoutSystems = [
    {
      id: 'sys-1',
      name: 'Osama Split',
      description: 'Test',
      isCurrent: true,
      createdAt: '2026-10-01',
      weeklySchedule: slots,
      days: [
        {
          id: 'day-chest',
          title: 'Chest & Back',
          order: 1,
          exercises: [
            {
              id: 'ex-1',
              name: 'Flat Bench',
              category: 'chest' as const,
              targetSets: 3,
              targetReps: 10,
              defaultWeight: 60,
              notes: 'Should not show on Legs day or past unlogged day',
              sets: [],
            },
          ],
        },
        {
          id: 'day-legs',
          title: 'Legs & Abs',
          order: 2,
          exercises: [
            {
              id: 'ex-2',
              name: 'Squats on Rack',
              category: 'legs' as const,
              targetSets: 3,
              targetReps: 8,
              defaultWeight: 80,
              sets: [],
            },
          ],
        },
      ],
    },
  ];

  const todayReport = generateDailyReportText({
    dateKey: today,
    workoutLogs: [],
    boxingLogs: [],
    nutritionLogs: [],
    workoutSystems,
  });
  assert.match(todayReport, /Planned Routine \(Legs & Abs\)/);
  assert.match(todayReport, /Squats on Rack/);

  const pastReport = generateDailyReportText({
    dateKey: pastDate,
    workoutLogs: [],
    boxingLogs: [],
    nutritionLogs: [],
    workoutSystems,
  });
  assert.doesNotMatch(pastReport, /Planned Routine/);
  assert.doesNotMatch(pastReport, /Should not show/);
});

