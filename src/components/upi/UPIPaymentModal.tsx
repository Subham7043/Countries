import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildUpiPaymentUri,
  isMobileUpiCapableDevice,
  isValidUpiId,
} from '../../lib/upi';
import { initiateUpiPaymentRequest } from '../../lib/firestoreService';
import { formatINR } from '../../types/friendly';
import { PaymentConfirmation } from './PaymentConfirmation';
import { UPIQRCode } from './UPIQRCode';

export interface UpiPaymentTarget {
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
  fallbackQrUrl?: string;
  paymentDescription?: string;
  accountStatus?: 'active' | 'paused';
}

interface UPIPaymentModalProps {
  target: UpiPaymentTarget;
  onClose: () => void;
  onSuccessMessage?: (msg: string) => void;
}

export const UPIPaymentModal: React.FC<UPIPaymentModalProps> = ({
  target,
  onClose,
  onSuccessMessage,
}) => {
  const isMobile = useMemo(() => isMobileUpiCapableDevice(), []);
  const hasValidUpi = isValidUpiId(target.receiverUpiId);
  const isPaused = target.accountStatus === 'paused';

  const [step, setStep] = useState<'pay' | 'confirm' | 'submitted'>('pay');
  const [showQr, setShowQr] = useState<boolean>(() => !isMobile);
  const [copied, setCopied] = useState(false);
  const [paymentId, setPaymentId] = useState<string | undefined>(undefined);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const upiUri = useMemo(() => {
    if (!hasValidUpi) return '';
    try {
      return buildUpiPaymentUri({
        receiverUpiId: target.receiverUpiId,
        receiverName: target.receiverName,
        amount: target.amount,
        description: target.paymentDescription || target.cycleTitle || 'FRIENDLY_CONTRIBUTION',
      });
    } catch {
      return '';
    }
  }, [hasValidUpi, target]);

  const handleCopyUpiId = async () => {
    if (!target.receiverUpiId) return;
    await navigator.clipboard.writeText(target.receiverUpiId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handlePayNowClick = () => {
    setLaunchError(null);
    if (isPaused) {
      setLaunchError('Group payment collection is currently paused by the group admin.');
      return;
    }
    if (!upiUri) {
      setLaunchError('No valid Receiver UPI ID configured yet. Ask the recipient/admin to save their UPI ID.');
      return;
    }

    // Launch UPI app synchronously inside user click event so mobile browsers don't block the intent
    if (isMobile) {
      const link = document.createElement('a');
      link.href = upiUri;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      setShowQr(true);
    }

    // Record Payment Initiated status in Firestore asynchronously (never marks payment as Paid)
    void initiateUpiPaymentRequest({
      groupId: target.groupId,
      memberId: target.memberId,
      memberName: target.memberName,
      studentId: target.studentId,
      targetType: target.targetType,
      contributionId: target.contributionId,
      cycleTitle: target.cycleTitle,
      amount: target.amount,
      receiverUid: target.receiverUid,
      receiverName: target.receiverName,
      receiverUpiId: target.receiverUpiId,
      upiUri,
    })
      .then((id) => {
        setPaymentId(id);
      })
      .catch((err) => {
        setLaunchError(err instanceof Error ? err.message : 'Unable to log payment initiation.');
      });

    if (isMobile) {
      // Show UTR confirmation screen when user returns from their UPI app
      setStep('confirm');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Top Navy Header */}
        <div className="px-5 py-4 bg-[#0B162C] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-300" />
            <div>
              <h2 className="font-display text-sm font-bold tracking-wide">FRIENDLY PAYMENT</h2>
              <p className="text-[11px] text-blue-200 truncate max-w-[280px]">{target.cycleTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {step === 'submitted' ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Submitted for Admin Verification</h3>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  Your UTR reference has been recorded with status{' '}
                  <span className="font-semibold text-blue-700">Awaiting Verification</span>. Your balance updates once the group admin approves it.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : step === 'confirm' ? (
            <PaymentConfirmation
              groupId={target.groupId}
              existingPaymentId={paymentId}
              memberId={target.memberId}
              memberName={target.memberName}
              studentId={target.studentId}
              targetType={target.targetType}
              contributionId={target.contributionId}
              cycleTitle={target.cycleTitle}
              amount={target.amount}
              receiverUid={target.receiverUid}
              receiverName={target.receiverName}
              receiverUpiId={target.receiverUpiId}
              upiUri={upiUri}
              onBack={() => setStep('pay')}
              onMarkedFailed={() => {
                onSuccessMessage?.('Payment marked Failed. You can retry whenever ready.');
                onClose();
              }}
              onSubmitted={() => {
                setStep('submitted');
                onSuccessMessage?.('Payment details submitted! Status is now Awaiting Verification.');
              }}
            />
          ) : (
            <>
              {/* Payment Summary Card */}
              <div className="p-4 rounded-2xl bg-[#0F1E3D] text-white space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-blue-200">
                      {target.targetType === 'contribution' ? 'Contribution Amount' : 'Reimbursement Share'}
                    </p>
                    <p className="text-3xl font-bold font-mono-num mt-0.5">
                      ₹{Number(target.amount).toFixed(2)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-blue-200">Paying To</p>
                    <p className="text-sm font-bold text-white">{target.receiverName}</p>
                    <p className="text-xs font-mono-num text-blue-200 mt-0.5">
                      {target.receiverUpiId || 'UPI ID not configured'}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-slate-300 border-t border-white/10 pt-2">
                  Google Pay · PhonePe · Paytm · BHIM · All UPI Apps
                </p>
              </div>

              {launchError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {launchError}
                </div>
              )}

              {!hasValidUpi && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  Receiver has not configured a valid UPI ID yet. Ask the group admin or payer to save their UPI ID in QR Payments.
                </div>
              )}

              {/* Primary Direct UPI Pay & Actions */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={!hasValidUpi || isPaused}
                  onClick={handlePayNowClick}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold tracking-wide transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>PAY {formatINR(target.amount)} NOW</span>
                  {isMobile && <ExternalLink className="w-3.5 h-3.5" />}
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowQr(!showQr)}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-4 h-4 text-blue-700" />
                    <span>{showQr ? 'HIDE QR CODE' : 'SHOW QR CODE'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!target.receiverUpiId}
                    onClick={handleCopyUpiId}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-blue-700" />}
                    <span>{copied ? 'UPI ID COPIED' : 'COPY UPI ID'}</span>
                  </button>
                </div>
              </div>

              {/* Dynamic QR Code for Desktop or Fallback */}
              {showQr && (
                <UPIQRCode
                  upiUri={upiUri}
                  receiverName={target.receiverName}
                  receiverUpiId={target.receiverUpiId}
                  amount={target.amount}
                  fallbackQrImageUrl={target.fallbackQrUrl}
                />
              )}

              {/* Explicit Post-Payment Confirmation Step */}
              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500">
                  Already paid using UPI app or QR? Submit your UTR ID for verification.
                </p>
                <button
                  type="button"
                  onClick={() => setStep('confirm')}
                  className="px-4 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  I Have Paid · Enter UTR
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
