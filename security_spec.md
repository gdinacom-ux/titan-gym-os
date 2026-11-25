# TITAN GYM OS — Security Specification & Invariants

## 1. Data Invariants
1. **Strict Multi-Tenant Isolation**: Every tenant-scoped entity (`programs`, `exercises`, `workout_logs`, `measurements`, `conversations`, `messages`) carries an immutable `tenantId` matching `^[a-zA-Z0-9_\\-]+$`. No user can read or write a document belonging to another `tenantId`.
2. **Athlete Privacy Boundary**: An athlete can ONLY read and write their own `workout_logs`, `measurements`, and `user_profiles/{uid}/private/pii`. They can never query another athlete's logs or measurements.
3. **No Athlete-to-Athlete Chat**: Conversations strictly validate `participantRolePair == 'trainer_athlete'` or `'admin_user'`, and `athleteId != trainerId`.
4. **Privilege Escalation Prevention**: Users cannot self-assign `role: 'super_admin'`, `'gym_admin'`, or `'trainer'` on profile creation, nor modify `role` or `tenantId` after creation.
5. **PII Isolation**: Sensitive fields (`email`, `phone`, `emergencyContact`) live in `users/{uid}/private/info`, readable and writable only by the owner (`uid == request.auth.uid`) or a verified admin.
6. **Temporal & Volumetric Integrity**: All `createdAt` / `updatedAt` timestamps must equal `request.time`. All string fields enforce strict `.size()` upper bounds.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-Tenant Read/Write**: Athlete from `the-bullet-fit` attempts to create a `workout_logs` entry with `tenantId: "iron-vault"`. Expected: `PERMISSION_DENIED`.
2. **Athlete Snooping**: Athlete A attempts `get` or `list` on `workout_logs` where `athleteId == "athlete-b"`. Expected: `PERMISSION_DENIED`.
3. **Athlete-to-Athlete Chat Creation**: Athlete A attempts to create a conversation with `trainerId == "athlete-b"`. Expected: `PERMISSION_DENIED`.
4. **Role Self-Escalation**: User attempts to create `/users/{uid}` with `role: "gym_admin"`. Expected: `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Client sends `{ ...validLog, isVerifiedAdmin: true }` on `workout_logs` create. Expected: `PERMISSION_DENIED` (`hasOnly` rejects).
6. **ID Poisoning**: Client attempts write to `/workout_logs/{1500-char-junk-id}`. Expected: `PERMISSION_DENIED` (`isValidId` rejects).
7. **Timestamp Forgery**: Client sends `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
8. **Unverified Email Spoofing**: Token has matching admin email but `email_verified: false`. Expected: `PERMISSION_DENIED`.
9. **Immutable Owner Mutation**: Client attempts to update `workout_logs/{id}` changing `athleteId` or `tenantId`. Expected: `PERMISSION_DENIED`.
10. **PII Blanket Read**: Signed-in user attempts to read `/users/{otherUid}/private/info`. Expected: `PERMISSION_DENIED`.
11. **Terminal State Bypass**: Client attempts to modify a completed `workout_logs` entry where `status == 'completed'` without admin override. Expected: `PERMISSION_DENIED`.
12. **Denial of Wallet Payload**: Client sends a 50KB string inside `notes` on a workout log. Expected: `PERMISSION_DENIED` (`notes.size() <= 1000`).
