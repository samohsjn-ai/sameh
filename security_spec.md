# Security Specification — GOODIES EGYPT CHTURA IPM

## Data Invariants
1. Every document write requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
2. Only the bootstrapped owner email (`samoh.sjn@gmail.com`, verified) or a user holding `super_admin` in `/users/{uid}` may change user roles, delete master records, or overwrite system settings.
3. Newly registering users can only create their own `/users/{uid}` profile with role `auditor` (unless email matches the verified bootstrapped admin). Self-escalation to `super_admin` or `quality_manager` is strictly denied.
4. `incidents`, `capas`, `documents`, `evaluations`, `stations`, `maps`, `visits`, `pavlyTeam`, `qualityEngineers` enforce strict server timestamps (`createdAt == request.time`, `updatedAt == request.time`), immutable `createdByUid`/`reportedByUid`, explicit key allowlists, and bounded string/array sizes.
5. `auditLogs` are append-only: clients can create entries matching their own `actorUid == request.auth.uid`, never update or delete.
6. Closing an incident (`workflowStatus == 'closed'`) requires `verificationNotes` and is restricted to `super_admin` / `quality_manager` / `quality_engineer`.
7. Approving a controlled document (`reviewStatus == 'approved'`) or a Pavly team member is restricted to `super_admin` / `quality_manager`.
8. Uploaded file chunks in `/files/{fileId}/chunks/{chunkId}` enforce parent existence (`exists(/databases/$(database)/documents/files/$(fileId))`) and strict chunk size (`<= 750000` chars).

## Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/stations/st1`.
2. Unverified email user writing to `/incidents/inc1`.
3. Non-admin user creating `/users/{ownUid}` with `role: "super_admin"`.
4. Non-admin user updating another user's `/users/{otherUid}` role.
5. Creating `/stations/st1` with shadow ghost field `isHacked: true`.
6. Creating `/stations/{1500_char_id}` (ID poisoning).
7. Updating `/auditLogs/log1` or deleting `/auditLogs/log1` (immutable audit trail).
8. Auditor role attempting to create `/incidents/inc1` or delete `/documents/doc1`.
9. Contractor member attempting to approve `/documents/doc1` (`reviewStatus: "approved"`).
10. Incident creation with spoofed `reportedByUid != request.auth.uid`.
11. File chunk upload for a non-existent `/files/ghost/chunks/0`.
12. Creating `/documents/doc1` with `title` exceeding 200 characters or client-forged `createdAt` timestamp.
