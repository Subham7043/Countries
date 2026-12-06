# Security Specification — FRIENDLY Friends Finance Manager

## 1. Core Data Invariants
1. **Master Gate Isolation**: Every subcollection under `/groups/{groupId}/...` requires verified membership in `/groups/{groupId}/members/{uid}`. Non-members cannot read or write any group financial data.
2. **PII Isolation**: User email and mobile number are isolated in `/users/{userId}/private/info` and strictly readable/writable only by `request.auth.uid == userId`.
3. **No Self-Confirmation of Payments**: Members can submit a UPI transaction reference (`status: 'submitted'`) on their own contribution, but ONLY the group admin can transition `status` to `'paid'` or `'rejected'`.
4. **No Self-Approval of Expenses**: Any member can upload a bill (`status: 'pending_approval'`), but ONLY the group admin can transition a bill to `'approved'` or `'rejected'`, deduct from `availableBalance`, or mark ledger transactions `'verified'`.
5. **Group Size & Role Integrity**: Group creation binds `adminUid == request.auth.uid` atomically with the creator's `admin` member document via `existsAfter()`. Joining via invite code strictly enforces `role == 'member'` and `memberCount <= 6`.
6. **Temporal & Immutable Ledger Integrity**: `createdAt` and `updatedAt` must equal `request.time`. Audit logs and verified ledger transactions cannot be deleted or mutated by members.
7. **Verified Identity**: All authenticated operations enforce `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: User with `email_verified: false` tries to create a group or read `/users/{uid}/private/info` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Contribution**: Member updates contribution with `{ status: 'submitted', transactionRefId: 'UPI123', verifiedByUid: 'hacker' }` -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)` blocks `verifiedByUid`).
3. **Self-Confirm Payment Bypass**: Member updates their own contribution directly to `{ status: 'paid' }` -> `PERMISSION_DENIED`.
4. **Role Escalation on Join**: User joining via invite code submits `{ role: 'admin' }` -> `PERMISSION_DENIED`.
5. **PII Scrape**: Authenticated member tries `get(/users/otherUid/private/info)` -> `PERMISSION_DENIED`.
6. **Group Ledger Tampering**: Member tries to directly update `groups/{groupId}` `availableBalance` -> `PERMISSION_DENIED`.
7. **Orphaned Group Without Admin Member**: User creates `groups/{groupId}` without atomically creating `/groups/{groupId}/members/{uid}` -> `PERMISSION_DENIED` (`existsAfter` check).
8. **ID Poisoning**: Write to `/groups/bad!id$1500chars...` -> `PERMISSION_DENIED` (`isValidId`).
9. **Bill Auto-Approve Bypass**: Member creates bill with `status: 'approved'` -> `PERMISSION_DENIED`.
10. **Audit Log Erasure**: User or admin tries to delete `/groups/{groupId}/auditLogs/{logId}` -> `PERMISSION_DENIED`.
11. **Group List Scraping**: User runs `list` query on `/groups` or `/groupInvites` -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Payload passes backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
13. **Tampered Payment Amount**: Member creates `payment_requests` doc with `amount: 1` for a `₹50` contribution -> `PERMISSION_DENIED` (`get(...)` matches authoritative contribution/settlement amount).
14. **Duplicate UTR Submission**: Member submits a UTR already locked in `utr_index/{utrKey}` -> `PERMISSION_DENIED` (`create` fails on existing key).
15. **Duplicate Payment Approval / Unauthorized Admin Approval**: Non-admin approves `payment_requests` or admin attempts to re-approve an already `verified` request -> `PERMISSION_DENIED`.
