import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Image as ImageIcon, Send, Upload, X } from 'lucide-react';
import { uploadAssetFile } from '../../lib/api';
import { markUpiPaymentFailed, submitUpiPaymentConfirmation } from '../../lib/firestoreService';
import { formatINR } from '../../types/friendly';

interface PaymentConfirmationProps {
  groupId: string;
  existingPaymentId?: string;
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
  initialUtr?: string;
  onSubmitted: (paymentId: string) => void;
  onMarkedFailed?: () => void;
  onBack?: () => void;
}

export const PaymentConfirmation: React.FC<PaymentConfirmationProps> = ({
  groupId,
  existingPaymentId,
  memberId,
  memberName,
  studentId,
  targetType,
  contributionId,
  cycleTitle,
  amount,
  receiverUid,
  receiverName,
  receiverUpiId,
  upiUri,
  initialUtr = '',
  onSubmitted,
  onMarkedFailed,
  onBack,
}) => {
  const [utr, setUtr] = useState(initialUtr);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadAssetFile(file);
      setScreenshotUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload screenshot.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const paymentId = await submitUpiPaymentConfirmation({
        groupId,
        existingPaymentId,
        memberId,
        memberName,
        studentId,
        targetType,
        contributionId,
        cycleTitle,
        amount,
        receiverUid,
        receiverName,
        receiverUpiId,
        upiUri,
        utrReference: utr,
        screenshotUrl,
        paymentDate,
      });
      onSubmitted(paymentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReportFailed = async () => {
    if (!existingPaymentId) {
      onMarkedFailed?.();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await markUpiPaymentFailed({
        groupId,
        paymentId: existingPaymentId,
        targetType,
        contributionId,
      });
      onMarkedFailed?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update payment status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p>
          Submit your UPI Reference / UTR ID after completing the transfer. Payment remains{' '}
          <span className="font-semibold">Awaiting Verification</span> until the group admin confirms receipt.
        </p>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
        <div>
          <p className="text-slate-500">Amount Paid</p>
          <p className="text-base font-bold font-mono-num text-slate-900 mt-0.5">{formatINR(amount)}</p>
        </div>
        <div>
          <p className="text-slate-500">Receiver UPI ID</p>
          <p className="font-mono-num font-semibold text-slate-900 truncate mt-0.5">
            {receiverUpiId || receiverName}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Transaction Reference / UTR ID
          </label>
          <input
            type="text"
            required
            value={utr}
            onChange={(e) => setUtr(e.target.value)}
            placeholder="e.g. 432198765432"
            className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date</label>
          <input
            type="date"
            required
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Payment Screenshot (Optional)
        </label>
        {screenshotUrl ? (
          <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />
              <a
                href={screenshotUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-blue-700 underline truncate"
              >
                Payment screenshot uploaded
              </a>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            </div>
            <button
              type="button"
              onClick={() => setScreenshotUrl('')}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Remove screenshot"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <label className="w-full py-2.5 px-3.5 rounded-xl border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 text-xs font-medium text-slate-700 flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4 text-blue-700" />
            <span>{uploading ? 'Uploading screenshot...' : 'UPLOAD PAYMENT SCREENSHOT'}</span>
            <input type="file" accept="image/*" onChange={handleScreenshotUpload} className="hidden" />
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={handleReportFailed}
            className="px-3 py-2 rounded-xl border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Payment Failed
          </button>
        </div>

        <button
          type="submit"
          disabled={submitting || uploading}
          className="px-4 py-2.5 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{submitting ? 'Submitting...' : 'SUBMIT FOR VERIFICATION'}</span>
        </button>
      </div>
    </form>
  );
};
