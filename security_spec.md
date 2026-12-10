# Security Specification & Payload-First Verification

## 1. Data Invariants
1. **Strict Account Isolation**: Every user document and subcollection under `/users/{userId}/...` belongs exclusively to `userId` (`request.auth != null && request.auth.uid == userId`). No user can read, list, create, update, or delete another user's workouts, logs, meals, routines, or settings.
2. **Ownership Integrity**: Every subcollection document must declare `ownerId == request.auth.uid` on create and keep `ownerId` immutable (`incoming().ownerId == existing().ownerId`) on update.
3. **Path & Size Hardening**: All document IDs (`userId`, `systemId`, `workoutId`, `routineId`, `logId`, `walkId`, `date`) must satisfy `isValidId()` (`^[a-zA-Z0-9_-]+$`, max 128 chars). Every string and array enforces strict `.size()` bounds.
4. **Temporal Integrity**: `createdAt` must equal `request.time` on `create` and remain immutable on `update`; `updatedAt` must equal `request.time` on both `create` and `update`.
5. **No Shadow Fields**: Every collection uses `keys().hasAll(...)` + `keys().hasOnly(...)` during validation and `affectedKeys().hasOnly(...)` during updates to block ghost/unrecognized keys.
6. **Per-Document Scalability**: Logs (`workoutLogs`, `boxingLogs`, `nutritionLogs`, `routineLogs`, `walkingSessions`) and plans (`workoutSystems`, `mealSystems`, `boxingWorkouts`, `dailyRoutines`, `dailyStates`) are split into individual documents rather than monolithic array blobs.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/List**: Anonymous `get` or `list` on `/users/userA/workoutLogs` -> `PERMISSION_DENIED`.
2. **Cross-Tenant Read**: User B (`uid: userB`) reading `/users/userA/settings/main` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Write**: User B creating `/users/userA/workoutLogs/log-1` -> `PERMISSION_DENIED`.
4. **OwnerId Spoofing on Create**: User A creating `/users/userA/workoutLogs/log-1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
5. **OwnerId Mutation on Update**: User A updating `/users/userA/workoutLogs/log-1` to change `ownerId` to `"userB"` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User A creating `/users/userA/settings/main` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Update Shadow Field Injection**: User A updating `/users/userA/settings/main` adding `extraField: "hack"` -> `PERMISSION_DENIED`.
8. **ID Poisoning Attack**: User A creating `/users/userA/workoutLogs/../../../etc/passwd` or 300-char doc ID -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: User A creating `/users/userA/workoutLogs/log-1` with a forged past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immortal `createdAt` Mutation**: User A updating `/users/userA/workoutLogs/log-1` and attempting to overwrite `createdAt` -> `PERMISSION_DENIED`.
11. **Value Type Poisoning**: User A creating `/users/userA/settings/main` with `weightUnit: "stone"` or `restTimerDefaultSeconds: "ninety"` -> `PERMISSION_DENIED`.
12. **Array Size Exhaustion**: User A creating `/users/userA/workoutLogs/log-1` with > 50 exercises or > 5000 char `userNotes` -> `PERMISSION_DENIED`.
