import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, Search } from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  formatINR,
  formatTimestamp,
  GroupData,
  LedgerTransaction,
  PaymentRequest,
} from '../types/friendly';

interface TransactionsTabProps {
  group: GroupData;
  transactions: LedgerTransaction[];
  paymentRequests?: PaymentRequest[];
}

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  group,
  transactions,
  paymentRequests = [],
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'contribution' | 'expense' | 'refund'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'pending' | 'rejected'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (statusFilter !== 'all' && tx.verificationStatus !== statusFilter) return false;
      if (
        q &&
        !tx.description.toLowerCase().includes(q) &&
        !tx.memberName.toLowerCase().includes(q) &&
        !tx.id.toLowerCase().includes(q) &&
        !tx.referenceId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [transactions, search, typeFilter, statusFilter]);

  const exportCSV = () => {
    const headers = [
      'Transaction ID',
      'Date & Time',
      'Description',
      'Type',
      'Payment Mode',
      'Amount (INR)',
      'Submitted By',
      'Reference ID',
      'Verification Status',
    ];
    const rows = filtered.map((tx) => [
      tx.id,
      formatTimestamp(tx.createdAt),
      `"${tx.description.replace(/"/g, '""')}"`,
      tx.type,
      tx.paymentMode,
      tx.amount.toFixed(2),
      `"${tx.memberName.replace(/"/g, '""')}"`,
      tx.referenceId || '',
      tx.verificationStatus,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${group.name.replace(/[^a-zA-Z0-9]/g, '_')}_ledger.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`FRIENDLY — ${group.name} Financial Ledger`, 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Available Balance: INR ${group.availableBalance.toFixed(2)}  |  Collected: INR ${group.totalCollected.toFixed(2)}  |  Spent: INR ${group.totalSpent.toFixed(2)}`,
      14,
      26,
    );

    let y = 36;
    doc.setFontSize(9);
    doc.text('Date | Member | Type | Amount | Status | Description', 14, y);
    y += 6;

    filtered.slice(0, 45).forEach((tx) => {
      if (y > 280) {
        doc.addPage();
        y = 18;
      }
      const line = `${formatTimestamp(tx.createdAt).slice(0, 12)} | ${tx.memberName.slice(0, 14)} | ${tx.type} | INR ${tx.amount.toFixed(2)} | ${tx.verificationStatus} | ${tx.description.slice(0, 34)}`;
      doc.text(line, 14, y);
      y += 6;
    });

    doc.save(`${group.name.replace(/[^a-zA-Z0-9]/g, '_')}_statement.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, friend, or Ref ID..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="all">All Types</option>
            <option value="contribution">Contribution</option>
            <option value="expense">Expense</option>
            <option value="refund">Refund</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCSV}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={exportPDF}
            className="px-3.5 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No ledger transactions match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Transaction ID</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Submitted By</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((tx) => {
                  const linkedReq = paymentRequests.find(
                    (pr) =>
                      `tx_${pr.id}` === tx.id ||
                      (Boolean(pr.utrReference) && pr.utrReference === tx.referenceId),
                  );
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-500">{tx.id}</td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                        {formatTimestamp(tx.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{tx.description}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {tx.referenceId && (
                            <p className="text-[11px] font-mono-num text-slate-500">Ref: {tx.referenceId}</p>
                          )}
                          {linkedReq?.screenshotUrl && (
                            <a
                              href={linkedReq.screenshotUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                            >
                              <span>Screenshot</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize text-slate-700">{tx.type}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">{tx.memberName}</td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-bold ${
                        tx.type === 'contribution' || tx.type === 'refund' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.type === 'contribution' || tx.type === 'refund' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium capitalize">
                      <span
                        className={
                          tx.verificationStatus === 'verified'
                            ? 'text-emerald-700'
                            : tx.verificationStatus === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {tx.verificationStatus}
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
