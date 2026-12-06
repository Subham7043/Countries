import React, { useEffect, useState } from 'react';
import { Check, Copy, Lock, Save, ShieldCheck } from 'lucide-react';
import { saveGroupPaymentSettings } from '../../lib/firestoreService';
import { formatINR, GroupData, GroupMember, GroupPaymentSettings } from '../../types/friendly';

interface GroupPaymentSettingsCardProps {
  group: GroupData;
  paymentSettings: GroupPaymentSettings | null;
  members: GroupMember[];
  currentUserUid: string;
  currentUserName: string;
  isAdmin: boolean;
}

export const GroupPaymentSettingsCard: React.FC<GroupPaymentSettingsCardProps> = ({
  group,
  paymentSettings,
  members,
  currentUserUid,
  currentUserName,
  isAdmin,
}) => {
  const activeMembers = members.filter((m) => m.status === 'active');

  const [receiverUid, setReceiverUid] = useState(
    paymentSettings?.receiverUid || group.recipientUid || group.adminUid,
  );
  const [receiverName, setReceiverName] = useState(
    paymentSettings?.receiverName || group.recipientName || '',
  );
  const [receiverUpiId, setReceiverUpiId] = useState(
    paymentSettings?.receiverUpiId || group.recipientUpiId || '',
  );
  const [groupName, setGroupName] = useState(paymentSettings?.groupName || group.name);
  const [paymentDescription, setPaymentDescription] = useState(
    paymentSettings?.paymentDescription || 'FRIENDLY_CONTRIBUTION',
  );
  const [defaultAmount, setDefaultAmount] = useState(
    String(paymentSettings?.defaultContributionAmount || group.contributionAmount || 50),
  );
  const [accountStatus, setAccountStatus] = useState<'active' | 'paused'>(
    paymentSettings?.accountStatus || 'active',
  );

  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setReceiverUid(paymentSettings?.receiverUid || group.recipientUid || group.adminUid);
    setReceiverName(paymentSettings?.receiverName || group.recipientName || '');
    setReceiverUpiId(paymentSettings?.receiverUpiId || group.recipientUpiId || '');
    setGroupName(paymentSettings?.groupName || group.name);
    setPaymentDescription(paymentSettings?.paymentDescription || 'FRIENDLY_CONTRIBUTION');
    setDefaultAmount(
      String(paymentSettings?.defaultContributionAmount || group.contributionAmount || 50),
    );
    setAccountStatus(paymentSettings?.accountStatus || 'active');
  }, [group, paymentSettings]);

  const handleSelectTreasurer = (uid: string) => {
    setReceiverUid(uid);
    const found = activeMembers.find((m) => m.uid === uid);
    if (found) {
      setReceiverName(found.fullName);
      if (found.upiId) setReceiverUpiId(found.upiId);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await saveGroupPaymentSettings({
        groupId: group.id,
        adminUid: currentUserUid,
        adminName: currentUserName,
        receiverUid,
        receiverName: receiverName.trim() || currentUserName,
        receiverUpiId: receiverUpiId.trim(),
        groupName: groupName.trim() || group.name,
        paymentDescription: paymentDescription.trim() || 'FRIENDLY_CONTRIBUTION',
        defaultContributionAmount: Math.max(1, Number(defaultAmount) || 50),
        accountStatus,
      });
      setMessage('Group Payment Account Settings saved and synced for all members.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment settings.');
    } finally {
      setSaving(false);
    }
  };

  const effectiveUpi = paymentSettings?.receiverUpiId || group.recipientUpiId;
  const effectiveName = paymentSettings?.receiverName || group.recipientName || 'Group Treasurer';
  const effectiveAmount =
    paymentSettings?.defaultContributionAmount || group.contributionAmount || 50;
  const effectiveStatus = paymentSettings?.accountStatus || 'active';

  const handleCopy = async () => {
    if (!effectiveUpi) return;
    await navigator.clipboard.writeText(effectiveUpi);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Group Payment Account Settings</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Designated Group Treasurer UPI destination used automatically by all members when clicking Pay Now.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          {isAdmin ? (
            <>
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <span>Admin Editable</span>
            </>
          ) : (
            <>
              <Lock className="w-4 h-4 text-slate-500" />
              <span>Admin Controlled</span>
            </>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{message}</div>
      )}

      {!isAdmin ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <div>
            <p className="text-slate-500">Receiver Name</p>
            <p className="text-sm font-bold text-slate-900 mt-0.5">{effectiveName}</p>
          </div>
          <div>
            <p className="text-slate-500">Receiver UPI ID</p>
            <div className="flex items-center gap-2 mt-0.5">
              <p className="text-sm font-bold font-mono-num text-slate-900">
                {effectiveUpi || 'Not configured yet'}
              </p>
              {effectiveUpi && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-blue-700 hover:text-blue-900 cursor-pointer"
                  aria-label="Copy group UPI ID"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>
          <div>
            <p className="text-slate-500">Contribution &amp; Status</p>
            <p className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
              {formatINR(effectiveAmount)} ·{' '}
              <span className={effectiveStatus === 'active' ? 'text-emerald-700' : 'text-amber-700'}>
                {effectiveStatus === 'active' ? 'Active' : 'Paused'}
              </span>
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Designated Treasurer (Member)
              </label>
              <select
                value={receiverUid}
                onChange={(e) => handleSelectTreasurer(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                {activeMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.fullName} {m.role === 'admin' ? '(Admin)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Receiver Name</label>
              <input
                type="text"
                required
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="Group Treasurer"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Receiver UPI ID</label>
              <input
                type="text"
                required={accountStatus === 'active'}
                value={receiverUpiId}
                onChange={(e) => setReceiverUpiId(e.target.value)}
                placeholder="treasurer@okicici"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Group Name</label>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Description</label>
              <input
                type="text"
                required
                value={paymentDescription}
                onChange={(e) => setPaymentDescription(e.target.value)}
                placeholder="FRIENDLY_CONTRIBUTION"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Default Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={defaultAmount}
                  onChange={(e) => setDefaultAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Status</label>
                <select
                  value={accountStatus}
                  onChange={(e) => setAccountStatus(e.target.value as 'active' | 'paused')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2.5 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Payment Settings'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
