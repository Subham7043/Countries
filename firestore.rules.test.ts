/**
 * Security Rule Invariant Verification Suite (Dirty Dozen Adversarial Checks)
 * Documents and validates the 12 adversarial payloads against the Firestore ruleset.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  guardRule: string;
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoof',
    collectionPath: 'groups/grp_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: 'isVerified() mandates request.auth.token.email_verified == true',
    payload: { id: 'grp_1', name: 'Test Group', adminUid: 'user_unverified' },
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Contribution',
    collectionPath: 'groups/grp_1/contributions/cyc_1_user_2',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardRule: "affectedKeys().hasOnly(['status', 'transactionRefId', 'paymentDate', 'rejectionReason', 'updatedAt'])",
    payload: { status: 'submitted', transactionRefId: 'UPI123456', verifiedByUid: 'user_2' },
  },
  {
    id: 3,
    name: 'Self-Confirm Payment Bypass',
    collectionPath: 'groups/grp_1/contributions/cyc_1_user_2',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardRule: "Member branch strictly requires incoming().status == 'submitted'",
    payload: { status: 'paid', transactionRefId: 'UPI123456' },
  },
  {
    id: 4,
    name: 'Role Escalation on Join',
    collectionPath: 'groups/grp_1/members/user_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: "Join branch requires incoming().role == 'member'",
    payload: { uid: 'user_2', groupId: 'grp_1', role: 'admin', inviteCode: 'ABC123' },
  },
  {
    id: 5,
    name: 'PII Scrape on Private Subcollection',
    collectionPath: 'users/user_1/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    guardRule: 'isOwner(userId) restricts read to request.auth.uid == userId',
    payload: {},
  },
  {
    id: 6,
    name: 'Group Ledger Balance Tampering by Member',
    collectionPath: 'groups/grp_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardRule: 'Only isGroupAdmin(groupId) can modify availableBalance or totalCollected',
    payload: { availableBalance: 99999 },
  },
  {
    id: 7,
    name: 'Orphaned Group Without Admin Member Doc',
    collectionPath: 'groups/grp_orphan',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: 'existsAfter(/databases/$(database)/documents/groups/$(groupId)/members/$(request.auth.uid))',
    payload: { id: 'grp_orphan', name: 'Orphan', adminUid: 'user_1', memberCount: 1 },
  },
  {
    id: 8,
    name: 'Path Variable ID Poisoning',
    collectionPath: 'groups/bad!id$with*illegal',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: "isValidId(id) enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128",
    payload: { id: 'bad!id$with*illegal' },
  },
  {
    id: 9,
    name: 'Bill Auto-Approve Bypass by Member',
    collectionPath: 'groups/grp_1/bills/bill_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: "Bill create enforces incoming().status == 'pending_approval' && incoming().approvedByUid == ''",
    payload: { id: 'bill_1', status: 'approved', approvedByUid: 'user_2' },
  },
  {
    id: 10,
    name: 'Audit Log Erasure',
    collectionPath: 'groups/grp_1/auditLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    guardRule: 'allow delete: if false;',
    payload: {},
  },
  {
    id: 11,
    name: 'Group or Invite List Scraping',
    collectionPath: 'groupInvites',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    guardRule: 'allow list: if false;',
    payload: {},
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery',
    collectionPath: 'groups/grp_1/cycles/cyc_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: 'incoming().createdAt == request.time',
    payload: { id: 'cyc_1', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 13,
    name: 'Tampered Payment Request Amount',
    collectionPath: 'groups/grp_1/payment_requests/pay_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardRule: 'get(/groups/$(groupId)/contributions/$(contributionId)).data.amount == incoming().amount',
    payload: { id: 'pay_1', contributionId: 'cyc_1_user_2', amount: 1, paymentStatus: 'payment_initiated' },
  },
  {
    id: 14,
    name: 'Unauthorized Payment Verification by Member',
    collectionPath: 'groups/grp_1/payment_requests/pay_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardRule: "isGroupAdmin(groupId) && existing().paymentStatus != 'verified'",
    payload: { paymentStatus: 'verified', verifiedBy: 'user_2' },
  },
];
