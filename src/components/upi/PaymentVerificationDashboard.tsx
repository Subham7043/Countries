import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { verifyUpiPaymentRequest } from '../../lib/firestoreService';
import { getPaymentStatusBadgeClasses, getPaymentStatusLabel } from '../../lib/upi';
import { formatINR, formatTimestamp, PaymentRequest } from '../../types/friendly';

interface PaymentVerificationDashboardProps {
  groupId: string;
  adminUid: string;
  adminName: string;
  paymentRequests: PaymentRequest[];
  isAdmin: boolean;
  onVerifiedRefresh?: () => Promise<void> | void;
}

export const PaymentVerificationDashboard: React.FC<PaymentVerificationDashboardProps> = ({
  groupId,
  adminUid,
  adminName,
  paymentRequests,
  isAdmin,
  onVerifiedRefresh,
}) => {
  const [filter, setFilter] = useState<'awaiting_verification' | 'all' | 'verified' | 'rejected'>(
    'awaiting_verification',
  );
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const filteredRequests = useMemo(() => {
    return paymentRequests.filter((p) => {
      if (filter === 'all') return true;
      if (filter === 'awaiting_verification') {
        return p.paymentStatus === 'awaiting_verification' || p.paymentStatus === 'payment_initiated';
      }
      return p.paymentStatus === filter;
    });
  }, [paymentRequests, filter]);

  const awaitingCount = useMemo(
    () => paymentRequests.filter((p) => p.paymentStatus === 'awaiting_verification').length,
    [paymentRequests],
  );

  const handleAction = async (req: PaymentRequest, approve: boolean) => {
    if (!isAdmin) return;
    setError(null);
    setMessage(null);
    setBusyId(req.id);
    try {
      await verifyUpiPaymentRequest({
        groupId,
        adminUid,
        adminName,
        paymentRequest: req,
        approve,
        rejectionReason: approve ? '' : rejectReason,
      });
      setRejectingId(null);
      setRejectReason('');
      setMessage(
        approve
          ? `Approved ${formatINR(req.amount)} from ${req.memberName} (UTR: ${req.utrReference}). Ledger & balance updated.`
          : `Rejected payment from ${req.memberName}. Contribution remains pending.`,
      );
      if (onVerifiedRefresh) {
        await onVerifiedRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process payment verification.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h3 className="text-base font-bold text-slate-900">Admin Payment Verification Dashboard</h3>
            <p className="text-xs text-slate-500">
              Review submitted UTR numbers and screenshots before crediting the group fund ledger ({awaitingCount} awaiting review).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
          {(
            [
              { id: 'awaiting_verification', label: 'Awaiting' },
              { id: 'all', label: 'All' },
              { id: 'verified', label: 'Verified' },
              { id: 'rejected', label: 'Rejected' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mx-6 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {message}
        </div>
      )}

      {filteredRequests.length === 0 ? (
        <div className="p-10 text-center">
          <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">No UPI payment requests in this view</p>
          <p className="text-xs text-slate-500 mt-1">
            Submitted UTR confirmations from members will appear here for verification.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredRequests.map((req) => {
            const canVerify = isAdmin && req.paymentStatus !== 'verified';
            const isBusy = busyId === req.id;

            return (
              <div key={req.id} className="p-5 space-y-3 hover:bg-slate-50/60 transition-colors">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1 text-xs">
                    <div>
                      <p className="text-slate-500">Student &amp; Member ID</p>
                      <p className="text-sm font-bold text-slate-900 mt-0.5">{req.memberName}</p>
                      <p className="font-mono-num text-[11px] text-slate-500">
                        {req.studentId || req.memberId}
                      </p>
                    </div>

                    <div>
                      <p className="text-slate-500">Contribution / Split</p>
                      <p className="font-semibold text-slate-900 mt-0.5 truncate">{req.cycleTitle}</p>
                      <p className="font-mono-num text-[11px] text-slate-500">
                        {req.paymentDate || formatTimestamp(req.createdAt)}
                      </p>
                    </div>

                    <div>
                      <p className="text-slate-500">Amount &amp; UTR Ref</p>
                      <p className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                        {formatINR(req.amount)}
                      </p>
                      <p className="font-mono-num text-[11px] text-slate-700">
                        UTR: {req.utrReference || 'Not submitted yet'}
                      </p>
                    </div>

                    <div>
                      <p className="text-slate-500">Status &amp; Proof</p>
                      <p className={`text-xs font-bold mt-0.5 ${getPaymentStatusBadgeClasses(req.paymentStatus)}`}>
                        {getPaymentStatusLabel(req.paymentStatus)}
                      </p>
                      {req.screenshotUrl ? (
                        <a
                          href={req.screenshotUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline mt-0.5"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>View Screenshot</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <p className="text-[11px] text-slate-400 mt-0.5">No screenshot attached</p>
                      )}
                    </div>
                  </div>

                  {/* Admin Approve / Reject Actions */}
                  {canVerify && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(req, true)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>APPROVE PAYMENT</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(rejectingId === req.id ? null : req.id);
                          setRejectReason('');
                        }}
                        className="px-3.5 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>REJECT PAYMENT</span>
                      </button>
                    </div>
                  )}
                </div>

                {req.rejectionReason && (
                  <p className="text-xs text-red-700">Rejection reason: {req.rejectionReason}</p>
                )}

                {rejectingId === req.id && (
                  <div className="p-3.5 rounded-xl bg-red-50/50 border border-red-200 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="text"
                      required
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Enter rejection reason (e.g. UTR not found in bank statement)"
                      className="flex-1 px-3 py-2 text-xs bg-white border border-red-200 rounded-xl"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !rejectReason.trim()}
                        onClick={() => handleAction(req, false)}
                        className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Confirm Rejection
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
