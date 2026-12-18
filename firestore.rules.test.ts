import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules includes default deny, ownership isolation, and all blueprint collections', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  // Global safety net & rules v2
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // Required primitives for Dirty Dozen protections
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isOwner\(userId\)/);
  assert.match(rules, /function hasCreatedTimestamps\(data\)/);
  assert.match(rules, /function hasUpdatedTimestamps\(\)/);

  // Verify every collection in firebase-blueprint.json has a matching rule block & validator
  const expectedMatchers = [
    'match /users/{userId}',
    'match /settings/{settingId}',
    'match /workoutSystems/{systemId}',
    'match /mealSystems/{systemId}',
    'match /boxingWorkouts/{workoutId}',
    'match /dailyRoutines/{routineId}',
    'match /dailyStates/{dateId}',
    'match /workoutLogs/{logId}',
    'match /boxingLogs/{logId}',
    'match /nutritionLogs/{dateId}',
    'match /routineLogs/{dateId}',
    'match /walkingSessions/{walkId}',
  ];

  assert.equal(Object.keys(blueprint.firestore).length, expectedMatchers.length);
  for (const matcher of expectedMatchers) {
    assert.ok(rules.includes(matcher), `Missing rule matcher: ${matcher}`);
  }

  // Verify list rules enforce ownerId and updates enforce affectedKeys().hasOnly()
  assert.match(rules, /allow list: if isOwner\(userId\) && existing\(\)\.ownerId == request\.auth\.uid;/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /'weeklySchedule'/);
  assert.match(rules, /'weeklySummary'/);
});
