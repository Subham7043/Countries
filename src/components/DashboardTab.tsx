import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Receipt,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  Contribution,
  ContributionCycle,
  formatINR,
  formatTimestamp,
  GroupData,
  GroupMember,
  GroupPaymentSettings,
  LedgerTransaction,
  NavTab,
  PaymentRequest,
  UserPublic,
} from '../types/friendly';
import { ContributionStatusCard } from './upi/ContributionStatusCard';
import { UPIPaymentModal, UpiPaymentTarget } from './upi/UPIPaymentModal';

interface DashboardTabProps {
  group: GroupData;
  paymentSettings: GroupPaymentSettings | null;
  members: GroupMember[];
  cycles: ContributionCycle[];
  contributions: Contribution[];
  paymentRequests: PaymentRequest[];
  transactions: LedgerTransaction[];
  currentUser: UserPublic;
  isAdmin: boolean;
  onNavigate: (tab: NavTab) => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  group,
  paymentSettings,
  members,
  cycles,
  contributions,
  paymentRequests,
  transactions,
  currentUser,
  isAdmin,
  onNavigate,
}) => {
  const [hoveredMember, setHoveredMember] = useState<string | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [upiTarget, setUpiTarget] = useState<UpiPaymentTarget | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);

  const awaitingVerificationCount = useMemo(
    () => paymentRequests.filter((p) => p.paymentStatus === 'awaiting_verification').length,
    [paymentRequests],
  );

  const pendingContributionsTotal = useMemo(
    () =>
      contributions
        .filter((c) => c.status !== 'paid')
        .reduce((sum, c) => sum + c.amount, 0),
    [contributions],
  );

  const memberChartData = useMemo(() => {
    const maxVal = Math.max(
      100,
      ...activeMembers.map((m) => m.totalContributed),
    );
    return activeMembers.map((m) => ({
      uid: m.uid,
      name: m.fullName.split(' ')[0],
      fullName: m.fullName,
      amount: m.totalContributed,
      pct: Math.round((m.totalContributed / maxVal) * 100),
    }));
  }, [activeMembers]);

  const monthlyExpenses = useMemo(() => {
    const map = new Map<string, number>();
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      map.set(label, 0);
    }
    transactions.forEach((tx) => {
      if (tx.type === 'expense' && tx.verificationStatus === 'verified' && tx.createdAt) {
        const d = tx.createdAt.toDate();
        const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        if (map.has(label)) {
          map.set(label, (map.get(label) || 0) + tx.amount);
        }
      }
    });
    const entries = Array.from(map.entries()).map(([month, amount]) => ({ month, amount }));
    const maxVal = Math.max(100, ...entries.map((e) => e.amount));
    return entries.map((e) => ({
      ...e,
      pct: Math.round((e.amount / maxVal) * 100),
    }));
  }, [transactions]);

  const isLowBalance = group.availableBalance <= group.lowBalanceThreshold;
  const recentTx = transactions.slice(0, 6);

  return (
    <div className="space-y-6">
      {isLowBalance && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">Low Group Fund Balance</p>
              <p className="text-xs text-amber-800">
                Available balance ({formatINR(group.availableBalance)}) is at or below the {formatINR(group.lowBalanceThreshold)} threshold.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('contributions')}
            className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            View Contributions
          </button>
        </div>
      )}

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0F1E3D] text-white rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-blue-200 font-medium">Total Group Balance</span>
            <Wallet className="w-4 h-4 text-blue-300" />
          </div>
          <p className="text-3xl font-bold font-mono-num mt-3">{formatINR(group.availableBalance)}</p>
          <p className="text-xs text-slate-300 mt-2">Verified ledger balance</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">Total Contributions</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono-num mt-3">{formatINR(group.totalCollected)}</p>
          <p className="text-xs text-slate-500 mt-2">{activeMembers.length} active contributors</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">Total Expenses</span>
            <ArrowUpRight className="w-4 h-4 text-blue-700" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono-num mt-3">{formatINR(group.totalSpent)}</p>
          <p className="text-xs text-slate-500 mt-2">Approved fund outflows</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">Pending Payments</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-700 font-mono-num mt-3">
            {formatINR(pendingContributionsTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            <button
              type="button"
              onClick={() => onNavigate('contributions')}
              className="text-blue-700 font-medium hover:underline cursor-pointer"
            >
              Review pending dues
            </button>
          </p>
        </div>
      </div>

      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {toastMsg}
        </div>
      )}

      {isAdmin && awaitingVerificationCount > 0 && (
        <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <p className="text-sm font-bold text-slate-900">
                {awaitingVerificationCount} UPI Payment{awaitingVerificationCount > 1 ? 's' : ''} Awaiting Verification
              </p>
              <p className="text-xs text-slate-600">
                Review UTR numbers and payment screenshots before updating the group ledger.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('contributions')}
            className="px-4 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            Verify Payments
          </button>
        </div>
      )}

      {/* Contribution Status & Direct UPI Pay Card */}
      <ContributionStatusCard
        group={group}
        paymentSettings={paymentSettings}
        cycles={cycles}
        contributions={contributions}
        currentUserUid={currentUser.uid}
        onPayContribution={(contrib) =>
          setUpiTarget({
            groupId: group.id,
            memberId: currentUser.uid,
            memberName: currentUser.fullName,
            studentId: currentUser.studentId,
            targetType: 'contribution',
            contributionId: contrib.id,
            cycleTitle: contrib.cycleTitle,
            amount: contrib.amount,
            receiverUid: paymentSettings?.receiverUid || group.recipientUid || group.adminUid,
            receiverName: paymentSettings?.receiverName || group.recipientName || 'Group Treasurer',
            receiverUpiId: paymentSettings?.receiverUpiId || group.recipientUpiId,
            fallbackQrUrl: group.recipientQrUrl,
            paymentDescription: paymentSettings?.paymentDescription || 'FRIENDLY_CONTRIBUTION',
            accountStatus: paymentSettings?.accountStatus || 'active',
          })
        }
      />

      {/* Interactive Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Member-wise Contribution Chart */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-base font-bold text-slate-900">Member-wise Contributions</h3>
              <p className="text-xs text-slate-500">Total verified ₹50 cycles paid per friend</p>
            </div>
          </div>
          {memberChartData.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No active members yet.</p>
          ) : (
            <div className="space-y-3.5">
              {memberChartData.map((item) => (
                <div
                  key={item.uid}
                  onMouseEnter={() => setHoveredMember(item.uid)}
                  onMouseLeave={() => setHoveredMember(null)}
                  className="space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{item.fullName}</span>
                    <span className="font-mono-num font-bold text-slate-900">{formatINR(item.amount)}</span>
                  </div>
                  <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        hoveredMember === item.uid ? 'bg-blue-600' : 'bg-[#0F1E3D]'
                      }`}
                      style={{ width: `${Math.max(item.amount > 0 ? 6 : 0, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Monthly Expense Chart */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-base font-bold text-slate-900">Monthly Expense Trend</h3>
              <p className="text-xs text-slate-500">Approved expenses across the last 6 months</p>
            </div>
          </div>
          <div className="h-48 flex items-end justify-between gap-3 pt-4 border-b border-slate-200 pb-2">
            {monthlyExpenses.map((bar) => (
              <div
                key={bar.month}
                onMouseEnter={() => setHoveredMonth(bar.month)}
                onMouseLeave={() => setHoveredMonth(null)}
                className="flex-1 flex flex-col items-center justify-end h-full group"
              >
                <span
                  className={`text-[11px] font-mono-num mb-1.5 transition-opacity ${
                    hoveredMonth === bar.month || bar.amount > 0 ? 'opacity-100 text-slate-800 font-semibold' : 'opacity-0'
                  }`}
                >
                  {formatINR(bar.amount)}
                </span>
                <div className="w-full max-w-[44px] flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      hoveredMonth === bar.month ? 'bg-blue-600' : 'bg-[#0F1E3D]'
                    }`}
                    style={{ height: `${Math.max(bar.amount > 0 ? 10 : 4, bar.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 pt-2">
            {monthlyExpenses.map((bar) => (
              <div key={bar.month} className="flex-1 text-center text-[11px] text-slate-500 font-mono-num">
                {bar.month}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Ledger Transactions + Quick Actions */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Recent Group Ledger Activity</h3>
            <p className="text-xs text-slate-500">
              Ledger-based tracking of verified UPI contributions and approved bills.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('split')}
              className="px-3.5 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              Split a Bill
            </button>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Full Ledger
            </button>
          </div>
        </div>

        {recentTx.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No ledger transactions yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Create a ₹50 contribution cycle or upload your first bill to start tracking.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTx.map((tx) => (
              <div key={tx.id} className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{tx.description}</p>
                  <p className="text-xs text-slate-500">
                    {tx.memberName} · {formatTimestamp(tx.createdAt)} ·{' '}
                    <span className="capitalize">{tx.verificationStatus}</span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-sm font-bold font-mono-num ${
                      tx.type === 'contribution' || tx.type === 'refund'
                        ? 'text-emerald-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {tx.type === 'contribution' || tx.type === 'refund' ? '+' : '-'}
                    {formatINR(tx.amount)}
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono-num">{tx.referenceId || tx.id}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {upiTarget && (
        <UPIPaymentModal
          target={upiTarget}
          onClose={() => setUpiTarget(null)}
          onSuccessMessage={(msg) => setToastMsg(msg)}
        />
      )}
    </div>
  );
};
