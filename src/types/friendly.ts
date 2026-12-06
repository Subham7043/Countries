import type { Timestamp } from 'firebase/firestore';

export type NavTab =
  | 'dashboard'
  | 'friends'
  | 'contributions'
  | 'qr'
  | 'split'
  | 'transactions'
  | 'profile'
  | 'settings';

export interface UserPublic {
  uid: string;
  fullName: string;
  studentId: string;
  photoUrl: string;
  upiId: string;
  qrImageUrl: string;
  activeGroupId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  mobileNumber: string;
  updatedAt?: Timestamp;
}

export interface UserMembership {
  groupId: string;
  groupName: string;
  role: 'admin' | 'member';
  joinedAt?: Timestamp;
}

export interface GroupData {
  id: string;
  name: string;
  inviteCode: string;
  imageUrl: string;
  adminUid: string;
  recipientUid: string;
  recipientName: string;
  recipientUpiId: string;
  recipientQrUrl: string;
  contributionAmount: number;
  lowBalanceThreshold: number;
  memberCount: number;
  totalCollected: number;
  totalSpent: number;
  availableBalance: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GroupMember {
  uid: string;
  groupId: string;
  fullName: string;
  studentId: string;
  photoUrl: string;
  upiId: string;
  qrImageUrl: string;
  role: 'admin' | 'member';
  status: 'active' | 'removed';
  inviteCode: string;
  totalContributed: number;
  totalPersonalPaid: number;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ContributionCycle {
  id: string;
  groupId: string;
  title: string;
  description: string;
  amountPerMember: number;
  dueDate: string;
  createdByUid: string;
  createdByName: string;
  status: 'active' | 'closed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PaymentStatus =
  | 'pending'
  | 'payment_initiated'
  | 'awaiting_verification'
  | 'verified'
  | 'failed'
  | 'rejected';

export interface GroupPaymentSettings {
  id: string;
  groupId: string;
  receiverUid: string;
  receiverName: string;
  receiverUpiId: string;
  groupName: string;
  paymentDescription: string;
  defaultContributionAmount: number;
  accountStatus: 'active' | 'paused';
  updatedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PaymentRequest {
  id: string;
  groupId: string;
  memberId: string;
  memberName: string;
  studentId: string;
  targetType: 'contribution' | 'settlement';
  contributionId: string;
  cycleTitle: string;
  amount: number;
  receiverUid: string;
  receiverName: string;
  receiverUpiId: string;
  upiUri: string;
  utrReference: string;
  screenshotUrl: string;
  paymentDate: string;
  paymentStatus: PaymentStatus;
  verifiedAt: string;
  verifiedBy: string;
  verifiedByName: string;
  rejectionReason: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Contribution {
  id: string;
  groupId: string;
  cycleId: string;
  cycleTitle: string;
  memberUid: string;
  memberName: string;
  amount: number;
  status:
    | 'pending'
    | 'payment_initiated'
    | 'submitted'
    | 'awaiting_verification'
    | 'paid'
    | 'rejected'
    | 'failed';
  transactionRefId: string;
  paymentDate: string;
  verifiedByUid: string;
  verifiedByName: string;
  rejectionReason: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BillSplitItem {
  uid: string;
  name: string;
  shareAmount: number;
}

export interface Bill {
  id: string;
  groupId: string;
  submittedByUid: string;
  submittedByName: string;
  merchantName: string;
  description: string;
  billDate: string;
  totalAmount: number;
  taxAmount: number;
  fileUrl: string;
  fileType: 'image' | 'pdf' | 'manual';
  paymentMode: 'group_fund' | 'personal_paid';
  paidByUid: string;
  paidByName: string;
  splitType: 'equal' | 'unequal';
  activeMemberCount: number;
  perPersonShare: number;
  splits: BillSplitItem[];
  extractedItems: string[];
  status: 'pending_approval' | 'approved' | 'rejected';
  approvedByUid: string;
  approvedByName: string;
  rejectionReason: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LedgerTransaction {
  id: string;
  groupId: string;
  type: 'contribution' | 'expense' | 'refund';
  paymentMode: 'group_fund' | 'personal_paid' | 'upi_contribution';
  amount: number;
  description: string;
  referenceId: string;
  memberUid: string;
  memberName: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  verifiedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Settlement {
  id: string;
  groupId: string;
  billId: string;
  billDescription: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  amount: number;
  status: 'owed' | 'marked_paid' | 'settled';
  transactionRefId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  groupId: string;
  targetUid: string;
  type:
    | 'cycle_created'
    | 'pending_contribution'
    | 'contribution_confirmed'
    | 'payment_submitted'
    | 'payment_rejected'
    | 'bill_uploaded'
    | 'bill_split'
    | 'expense_approved'
    | 'low_balance';
  title: string;
  message: string;
  readBy: string[];
  createdByUid: string;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  groupId: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetId: string;
  details: string;
  createdAt?: Timestamp;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Splits a total amount equally in paise across active members so the sum
 * of individual shares always equals totalAmount exactly (zero rounding drift).
 */
export function computeEqualSplits(
  totalAmount: number,
  members: Array<{ uid: string; fullName: string }>,
): { perPersonShare: number; splits: BillSplitItem[] } {
  const count = members.length;
  if (count === 0 || totalAmount <= 0) {
    return { perPersonShare: 0, splits: [] };
  }
  const totalPaise = Math.round(totalAmount * 100);
  const basePaise = Math.floor(totalPaise / count);
  const remainderPaise = totalPaise - basePaise * count;

  const splits = members.map((m, idx) => {
    const sharePaise = basePaise + (idx < remainderPaise ? 1 : 0);
    return {
      uid: m.uid,
      name: m.fullName,
      shareAmount: sharePaise / 100,
    };
  });

  return {
    perPersonShare: roundCurrency(totalAmount / count),
    splits,
  };
}

export function formatTimestamp(ts?: Timestamp): string {
  if (!ts) return 'Just now';
  try {
    return ts.toDate().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recent';
  }
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'FRD';
  for (let i = 0; i < 5; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
