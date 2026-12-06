import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Plus,
  Send,
  XCircle,
  AlertCircle,
  QrCode,
} from 'lucide-react';
import {
  createContributionCycle,
  submitContributionProof,
  verifyContribution,
} from '../lib/firestoreService';
import {
  Contribution,
  ContributionCycle,
  formatINR,
  GroupData,
  GroupMember,
  GroupPaymentSettings,
  PaymentRequest,
  UserPublic,
} from '../types/friendly';
import { getPaymentStatusBadgeClasses, getPaymentStatusLabel } from '../lib/upi';
import { ContributionStatusCard } from './upi/ContributionStatusCard';
import { PaymentVerificationDashboard } from './upi/PaymentVerificationDashboard';
import { UPIPaymentButton } from './upi/UPIPaymentButton';
import { UPIPaymentModal, UpiPaymentTarget } from './upi/UPIPaymentModal';

interface ContributionsTabProps {
  group: GroupData;
  paymentSettings: GroupPaymentSettings | null;
  members: GroupMember[];
  cycles: ContributionCycle[];
  contributions: Contribution[];
  paymentRequests: PaymentRequest[];
  currentUser: UserPublic;
  isAdmin: boolean;
  onNavigateToQr: () => void;
}

export const ContributionsTab: React.FC<ContributionsTabProps> = ({
  group,
  paymentSettings,
  members,
  cycles,
  contributions,
  paymentRequests,
  currentUser,
  isAdmin,
  onNavigateToQr,
}) => {
  const [showNewCycle, setShowNewCycle] = useState(false);
  const [cycleTitle, setCycleTitle] = useState('');
  const [cycleDesc, setCycleDesc] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [selectedCycleFilter, setSelectedCycleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'awaiting_verification' | 'paid' | 'rejected'
  >('all');

  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [refInput, setRefInput] = useState('');
  const [payDateInput, setPayDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [upiTarget, setUpiTarget] = useState<UpiPaymentTarget | null>(null);

  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);

  const stats = useMemo(() => {
    const expected = contributions.reduce((acc, c) => acc + c.amount, 0);
    const paid = contributions.filter((c) => c.status === 'paid').reduce((acc, c) => acc + c.amount, 0);
    const pending = contributions
      .filter((c) => c.status !== 'paid')
      .reduce((acc, c) => acc + c.amount, 0);
    const awaitingCount = contributions.filter(
      (c) => c.status === 'submitted' || c.status === 'awaiting_verification',
    ).length;
    return { expected, paid, pending, awaitingCount };
  }, [contributions]);

  const filteredContributions = useMemo(() => {
    return contributions.filter((c) => {
      if (selectedCycleFilter !== 'all' && c.cycleId !== selectedCycleFilter) return false;
      if (statusFilter === 'awaiting_verification') {
        return c.status === 'awaiting_verification' || c.status === 'submitted';
      }
      if (statusFilter === 'pending') {
        return c.status === 'pending' || c.status === 'payment_initiated' || c.status === 'failed';
      }
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      return true;
    });
  }, [contributions, selectedCycleFilter, statusFilter]);

  const openUpiPayForContribution = (c: Contribution) => {
    setUpiTarget({
      groupId: group.id,
      memberId: currentUser.uid,
      memberName: currentUser.fullName,
      studentId: currentUser.studentId,
      targetType: 'contribution',
      contributionId: c.id,
      cycleTitle: c.cycleTitle,
      amount: c.amount,
      receiverUid: paymentSettings?.receiverUid || group.recipientUid || group.adminUid,
      receiverName: paymentSettings?.receiverName || group.recipientName || 'Group Treasurer',
      receiverUpiId: paymentSettings?.receiverUpiId || group.recipientUpiId,
      fallbackQrUrl: group.recipientQrUrl,
      paymentDescription: paymentSettings?.paymentDescription || 'FRIENDLY_CONTRIBUTION',
      accountStatus: paymentSettings?.accountStatus || 'active',
    });
  };

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cycleTitle.trim() || activeMembers.length === 0) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await createContributionCycle({
        groupId: group.id,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        title: cycleTitle.trim(),
        description: cycleDesc.trim(),
        dueDate,
        amountPerMember: group.contributionAmount || 50,
        activeMembers,
      });
      setCycleTitle('');
      setCycleDesc('');
      setShowNewCycle(false);
      setSuccessMsg(`Created contribution cycle for ${activeMembers.length} active members.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create cycle.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProof = async (contrib: Contribution) => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await submitContributionProof({
        groupId: group.id,
        contribution: contrib,
        transactionRefId: refInput,
        paymentDate: payDateInput,
      });
      setSubmittingId(null);
      setRefInput('');
      setSuccessMsg('UPI Reference submitted! Awaiting admin verification before marking as Paid.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit payment reference.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (contrib: Contribution, approve: boolean) => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await verifyContribution({
        groupId: group.id,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        contribution: contrib,
        approve,
        rejectionReason: rejectReason,
      });
      setRejectingId(null);
      setRejectReason('');
      setSuccessMsg(
        approve
          ? `Confirmed ${formatINR(contrib.amount)} from ${contrib.memberName}. Group balance updated.`
          : `Returned ${contrib.memberName}'s submission for correction.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Total Expected</p>
          <p className="text-2xl font-bold text-slate-900 font-mono-num mt-1">{formatINR(stats.expected)}</p>
          <p className="text-xs text-slate-500 mt-1">{cycles.length} contribution cycles</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Total Collected</p>
          <p className="text-2xl font-bold text-emerald-700 font-mono-num mt-1">{formatINR(group.totalCollected)}</p>
          <p className="text-xs text-slate-500 mt-1">Admin-verified payments</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Pending Contributions</p>
          <p className="text-2xl font-bold text-amber-700 font-mono-num mt-1">{formatINR(stats.pending)}</p>
          <p className="text-xs text-slate-500 mt-1">{stats.awaitingCount} awaiting verification</p>
        </div>
        <div className="bg-[#0F1E3D] text-white rounded-2xl p-5">
          <p className="text-xs text-slate-300">Available Group Fund</p>
          <p className="text-2xl font-bold font-mono-num mt-1">{formatINR(group.availableBalance)}</p>
          <p className="text-xs text-blue-200 mt-1">Fixed rate: {formatINR(group.contributionAmount)} / cycle</p>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCycleFilter}
            onChange={(e) => setSelectedCycleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
          >
            <option value="all">All Subject Cycles</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({formatINR(c.amountPerMember)})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Pending' },
                { id: 'awaiting_verification', label: 'Verify Queue' },
                { id: 'paid', label: 'Paid' },
                { id: 'rejected', label: 'Rejected' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNavigateToQr}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-blue-700" />
            View Group QR
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowNewCycle(!showNewCycle)}
              className="px-4 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New ₹{group.contributionAmount} Cycle
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {successMsg}
        </div>
      )}

      {/* Create Cycle Form */}
      {showNewCycle && isAdmin && (
        <form onSubmit={handleCreateCycle} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Create Contribution Cycle</h3>
            <p className="text-xs text-slate-500">
              Assigns a fixed {formatINR(group.contributionAmount)} contribution to all {activeMembers.length} active members.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject / Cycle Name</label>
              <input
                type="text"
                required
                value={cycleTitle}
                onChange={(e) => setCycleTitle(e.target.value)}
                placeholder="e.g. Data Structures Lab Fund"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes (Optional)</label>
              <input
                type="text"
                value={cycleDesc}
                onChange={(e) => setCycleDesc(e.target.value)}
                placeholder="Printouts & lab supplies"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewCycle(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-[#0F1E3D] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Assigning...' : `Assign ₹${group.contributionAmount} to All Members`}
            </button>
          </div>
        </form>
      )}

      {/* Active Cycle Member Status & Direct UPI Pay */}
      <ContributionStatusCard
        group={group}
        paymentSettings={paymentSettings}
        cycles={cycles}
        contributions={contributions}
        currentUserUid={currentUser.uid}
        onPayContribution={openUpiPayForContribution}
      />

      {/* Contribution Verification Notice */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-2xl px-4 py-3 flex items-start gap-3 text-xs text-slate-700">
        <AlertCircle className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <p>
          Payments are never auto-marked as Paid. Click Pay Now to launch your UPI app (or scan the desktop QR), submit your UTR Reference ID &amp; optional screenshot, and wait for the group admin to verify and credit the ledger.
        </p>
      </div>

      {/* Contributions Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredContributions.length === 0 ? (
          <div className="p-10 text-center">
            <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">No contributions match your filter</p>
            <p className="text-xs text-slate-500 mt-1">
              {isAdmin ? 'Create a ₹50 contribution cycle to assign dues to your group.' : 'Your admin has not created a cycle yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Subject / Cycle</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">UPI Ref ID</th>
                  <th className="py-3 px-4">Payment Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredContributions.map((c) => {
                  const isOwn = c.memberUid === currentUser.uid;
                  const canPayDirectly =
                    isOwn && ['pending', 'payment_initiated', 'rejected', 'failed'].includes(c.status);
                  const canVerify = isAdmin && c.status !== 'paid';
                  const isPaid = c.status === 'paid';
                  const isRejectedOrFailed = c.status === 'rejected' || c.status === 'failed';
                  const isAwaiting = c.status === 'submitted' || c.status === 'awaiting_verification';

                  return (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-medium text-slate-900">{c.cycleTitle}</td>
                        <td className="py-3 px-4 text-slate-700">
                          {c.memberName}
                          {isOwn && <span className="text-xs text-blue-700 ml-1">(You)</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                          {formatINR(c.amount)}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                          {c.transactionRefId || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                          {c.paymentDate || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span
                            className={`inline-flex items-center gap-1 ${getPaymentStatusBadgeClasses(c.status)}`}
                            title={c.rejectionReason || undefined}
                          >
                            {isPaid ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : isRejectedOrFailed ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : (
                              <Clock className="w-3.5 h-3.5" />
                            )}
                            <span>{getPaymentStatusLabel(c.status)}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {canPayDirectly && (
                              <>
                                <UPIPaymentButton
                                  amount={c.amount}
                                  compact
                                  onClick={() => openUpiPayForContribution(c)}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubmittingId(submittingId === c.id ? null : c.id);
                                    setRefInput(c.transactionRefId || '');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Enter UTR
                                </button>
                              </>
                            )}
                            {canVerify && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleVerify(c, true)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Confirm Paid
                                </button>
                                {isAwaiting && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setRejectingId(rejectingId === c.id ? null : c.id)}
                                    className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    Reject
                                  </button>
                                )}
                              </>
                            )}
                            {!canPayDirectly && !canVerify && (
                              <span className="text-xs text-slate-400">
                                {c.verifiedByName ? `Verified by ${c.verifiedByName}` : '—'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>

                      {submittingId === c.id && (
                        <tr className="bg-slate-50">
                          <td colSpan={7} className="p-4">
                            <div className="flex flex-col md:flex-row md:items-end gap-3">
                              <div className="flex-1">
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  UPI Transaction / UTR Reference ID (Paying to {group.recipientUpiId || group.recipientName})
                                </label>
                                <input
                                  type="text"
                                  value={refInput}
                                  onChange={(e) => setRefInput(e.target.value)}
                                  placeholder="e.g. 432198765432"
                                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl font-mono-num"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date</label>
                                <input
                                  type="date"
                                  value={payDateInput}
                                  onChange={(e) => setPayDateInput(e.target.value)}
                                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl font-mono-num"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSubmittingId(null)}
                                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSubmitProof(c)}
                                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  Send for Verification
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}

                      {rejectingId === c.id && (
                        <tr className="bg-red-50/40">
                          <td colSpan={7} className="p-4">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                              <input
                                type="text"
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Reason for rejection (e.g. UTR mismatch)"
                                className="flex-1 px-3 py-2 text-sm bg-white border border-red-200 rounded-xl"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setRejectingId(null)}
                                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleVerify(c, false)}
                                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirm Reject
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Payment Verification Dashboard */}
      {(isAdmin || paymentRequests.length > 0) && (
        <PaymentVerificationDashboard
          groupId={group.id}
          adminUid={currentUser.uid}
          adminName={currentUser.fullName}
          paymentRequests={paymentRequests}
          isAdmin={isAdmin}
        />
      )}

      {upiTarget && (
        <UPIPaymentModal
          target={upiTarget}
          onClose={() => setUpiTarget(null)}
          onSuccessMessage={(msg) => setSuccessMsg(msg)}
        />
      )}
    </div>
  );
};
