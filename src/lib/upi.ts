import { PaymentStatus } from '../types/friendly';

export interface UpiPaymentParams {
  receiverUpiId: string;
  receiverName: string;
  amount: number;
  description?: string;
}

const UPI_VPA_REGEX = /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z0-9]{2,64}$/;
const UTR_REGEX = /^[A-Za-z0-9\-_]{6,40}$/;

export function isValidUpiId(upiId: string): boolean {
  return UPI_VPA_REGEX.test((upiId || '').trim());
}

/**
 * Builds a standard NPCI UPI deep link using URLSearchParams with RFC-3986
 * percent-encoding (%20 for spaces so GPay, PhonePe, Paytm, and BHIM parse cleanly).
 */
export function buildUpiPaymentUri(params: UpiPaymentParams): string {
  const pa = (params.receiverUpiId || '').trim();
  if (!isValidUpiId(pa)) {
    throw new Error('Receiver UPI ID is missing or invalid. Ask the recipient/admin to configure a valid UPI ID.');
  }

  const numericAmount = Number(params.amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error('Payment amount must be greater than ₹0.');
  }

  const pn = (params.receiverName || 'Group Treasurer').trim().slice(0, 60);
  const tn = (params.description || 'FRIENDLY_CONTRIBUTION').trim().slice(0, 80);

  const search = new URLSearchParams({
    pa,
    pn,
    am: numericAmount.toFixed(2),
    cu: 'INR',
    tn,
  });

  return `upi://pay?${search.toString().replace(/\+/g, '%20')}`;
}

export function validateUtrReference(utr: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = (utr || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) {
    return { valid: false, cleaned: '', error: 'Enter the 12-digit UPI UTR / Transaction Reference ID.' };
  }
  if (!UTR_REGEX.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'UTR / Reference ID must be 6–40 letters or digits (no spaces or special symbols).',
    };
  }
  return { valid: true, cleaned };
}

export function toUtrIndexKey(utr: string): string {
  const cleaned = utr.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return `UTR_${cleaned}`.slice(0, 80);
}

export function isMobileUpiCapableDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
}

export function getPaymentStatusLabel(
  status: PaymentStatus | 'submitted' | 'paid' | string,
): string {
  switch (status) {
    case 'verified':
    case 'paid':
      return 'Verified / Paid';
    case 'awaiting_verification':
    case 'submitted':
      return 'Awaiting Verification';
    case 'payment_initiated':
      return 'Payment Initiated';
    case 'failed':
      return 'Failed';
    case 'rejected':
      return 'Rejected';
    case 'pending':
    default:
      return 'Pending';
  }
}

export function getPaymentStatusBadgeClasses(
  status: PaymentStatus | 'submitted' | 'paid' | string,
): string {
  switch (status) {
    case 'verified':
    case 'paid':
      return 'text-emerald-700';
    case 'awaiting_verification':
    case 'submitted':
      return 'text-blue-700';
    case 'payment_initiated':
      return 'text-indigo-700';
    case 'failed':
    case 'rejected':
      return 'text-red-700';
    case 'pending':
    default:
      return 'text-amber-700';
  }
}
