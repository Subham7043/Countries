import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { getPaymentStatusBadgeClasses, getPaymentStatusLabel } from '../../lib/upi';
import {
  Contribution,
  ContributionCycle,
  formatINR,
  GroupData,
  GroupPaymentSettings,
} from '../../types/friendly';
import { UPIPaymentButton } from './UPIPaymentButton';

interface ContributionStatusCardProps {
  group: GroupData;
  paymentSettings: GroupPaymentSettings | null;
  cycles: ContributionCycle[];
  contributions: Contribution[];
  currentUserUid: string;
  onPayContribution: (contribution: Contribution) => void;
}

export const ContributionStatusCard: React.FC<ContributionStatusCardProps> = ({
  group,
  paymentSettings,
  cycles,
  contributions,
  currentUserUid,
  onPayContribution,
}) => {
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');

  const activeCycle = useMemo(() => {
    if (selectedCycleId) {
      const found = cycles.find((c) => c.id === selectedCycleId);
      if (found) return found;
    }
    return cycles.find((c) => c.status === 'active') || cycles[0] || null;
  }, [cycles, selectedCycleId]);

  const cycleContributions = useMemo(() => {
    if (!activeCycle) return [];
    return contributions.filter((c) => c.cycleId === activeCycle.id);
  }, [contributions, activeCycle]);

  const summary = useMemo(() => {
    const totalExpected = cycleContributions.reduce((sum, c) => sum + c.amount, 0);
    const totalVerified = cycleContributions
      .filter((c) => c.status === 'paid')
      .reduce((sum, c) => sum + c.amount, 0);
    const pendingAmount = Math.max(0, totalExpected - totalVerified);
    return { totalExpected, totalVerified, pendingAmount };
  }, [cycleContributions]);

  const myContribution = useMemo(
    () => cycleContributions.find((c) => c.memberUid === currentUserUid) || null,
    [cycleContributions, currentUserUid],
  );

  const canPayMine =
    myContribution !== null &&
    ['pending', 'payment_initiated', 'rejected', 'failed'].includes(myContribution.status);

  const receiverUpi = paymentSettings?.receiverUpiId || group.recipientUpiId;
  const receiverName = paymentSettings?.receiverName || group.recipientName || 'Group Treasurer';

  if (!activeCycle) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
        <p className="text-sm font-bold text-slate-900">
          Group Contribution: {formatINR(paymentSettings?.defaultContributionAmount || group.contributionAmount || 50)}
        </p>
        <p className="text-xs text-slate-500">
          No contribution cycle has been created yet. Once the group admin creates a cycle, member payment statuses and Direct UPI Pay will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-medium">
            Group Contribution: {formatINR(activeCycle.amountPerMember)} · Paying to {receiverName}{' '}
            {receiverUpi ? `(${receiverUpi})` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h3 className="text-lg font-bold text-slate-900">{activeCycle.title}</h3>
            {cycles.length > 1 && (
              <select
                value={activeCycle.id}
                onChange={(e) => setSelectedCycleId(e.target.value)}
                aria-label="Select contribution cycle"
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Display Pay Now button ONLY if current member has a pending contribution */}
        {myContribution && (
          <div className="flex items-center gap-3 shrink-0">
            {canPayMine ? (
              <UPIPaymentButton
                amount={myContribution.amount}
                onClick={() => onPayContribution(myContribution)}
              />
            ) : myContribution.status === 'paid' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Your ₹{myContribution.amount} is Paid
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                <Clock className="w-4 h-4" />
                Awaiting Verification ({myContribution.transactionRefId || 'UTR submitted'})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Member Status Grid */}
      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
        {cycleContributions.map((c) => {
          const isMe = c.memberUid === currentUserUid;
          const isPaid = c.status === 'paid';
          const isFailedOrRejected = c.status === 'rejected' || c.status === 'failed';
          const isAwaiting = c.status === 'awaiting_verification' || c.status === 'submitted';

          return (
            <div
              key={c.id}
              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {c.memberName}
                  {isMe && <span className="text-xs font-normal text-blue-700 ml-1.5">(You)</span>}
                </p>
                {c.transactionRefId && (
                  <p className="text-[11px] font-mono-num text-slate-500">
                    UTR: {c.transactionRefId}
                  </p>
                )}
                {c.rejectionReason && (
                  <p className="text-[11px] text-red-600">{c.rejectionReason}</p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono-num font-semibold text-slate-700">
                  {formatINR(c.amount)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${getPaymentStatusBadgeClasses(c.status)}`}
                >
                  {isPaid ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : isFailedOrRejected ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : isAwaiting ? (
                    <AlertCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  <span>{getPaymentStatusLabel(c.status)}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Expected / Verified / Pending Summary Strip */}
      <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-slate-500">Total Expected</p>
          <p className="text-base font-bold font-mono-num text-slate-900 mt-0.5">
            {formatINR(summary.totalExpected)}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
          <p className="text-emerald-800">Total Verified</p>
          <p className="text-base font-bold font-mono-num text-emerald-700 mt-0.5">
            {formatINR(summary.totalVerified)}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200">
          <p className="text-amber-800">Pending</p>
          <p className="text-base font-bold font-mono-num text-amber-700 mt-0.5">
            {formatINR(summary.pendingAmount)}
          </p>
        </div>
      </div>
    </div>
  );
};
