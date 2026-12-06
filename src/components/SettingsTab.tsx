import React, { useEffect, useState } from 'react';
import { Shield, Save, Plus, LogOut, History, Upload } from 'lucide-react';
import { uploadAssetFile } from '../lib/api';
import {
  fetchGroupAuditLogs,
  leaveGroup,
  switchActiveGroup,
  updateGroupSettings,
} from '../lib/firestoreService';
import {
  AuditLog,
  formatTimestamp,
  GroupData,
  GroupMember,
  GroupPaymentSettings,
  UserMembership,
  UserPublic,
} from '../types/friendly';
import { GroupPaymentSettingsCard } from './upi/GroupPaymentSettingsCard';

interface SettingsTabProps {
  group: GroupData;
  paymentSettings: GroupPaymentSettings | null;
  members: GroupMember[];
  currentUser: UserPublic;
  memberships: UserMembership[];
  isAdmin: boolean;
  onOpenNewGroupModal: () => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  group,
  paymentSettings,
  members,
  currentUser,
  memberships,
  isAdmin,
  onOpenNewGroupModal,
}) => {
  const [groupName, setGroupName] = useState(group.name);
  const [imageUrl, setImageUrl] = useState(group.imageUrl);
  const [contributionAmount, setContributionAmount] = useState(String(group.contributionAmount));
  const [lowBalanceThreshold, setLowBalanceThreshold] = useState(String(group.lowBalanceThreshold));
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoadingLogs(true);
    fetchGroupAuditLogs(group.id)
      .then((logs) => setAuditLogs(logs))
      .catch(() => setAuditLogs([]))
      .finally(() => setLoadingLogs(false));
  }, [group.id]);

  const handleGroupPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadAssetFile(file);
      setImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await updateGroupSettings({
        groupId: group.id,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        name: groupName.trim() || group.name,
        imageUrl,
        recipientUid: group.recipientUid,
        recipientName: group.recipientName,
        recipientUpiId: group.recipientUpiId,
        recipientQrUrl: group.recipientQrUrl,
        contributionAmount: Math.max(10, Number(contributionAmount) || 50),
        lowBalanceThreshold: Math.max(0, Number(lowBalanceThreshold) || 200),
      });
      setMessage('Group settings saved.');
      const freshLogs = await fetchGroupAuditLogs(group.id);
      setAuditLogs(freshLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save group settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{message}</div>
      )}

      {/* Group Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Your Friends Groups</h2>
            <p className="text-xs text-slate-500">Switch active group, create a new group, or join another via invite code.</p>
          </div>
          <button
            type="button"
            onClick={onOpenNewGroupModal}
            className="px-3.5 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create / Join Group
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {memberships.map((m) => {
            const isCurrent = m.groupId === group.id;
            return (
              <div
                key={m.groupId}
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                  isCurrent ? 'border-[#0F1E3D] bg-[#0F1E3D]/5' : 'border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{m.groupName}</p>
                  <p className="text-xs text-slate-500 capitalize">{m.role}</p>
                </div>
                {isCurrent ? (
                  <span className="text-xs font-semibold text-blue-700 shrink-0">Active</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchActiveGroup(currentUser.uid, m.groupId)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Switch
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {!isAdmin && (
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => leaveGroup(currentUser.uid, group.id)}
              className="text-xs text-red-600 hover:text-red-800 font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave {group.name}
            </button>
          </div>
        )}
      </div>

      {/* Designated Group UPI Payment Settings */}
      <GroupPaymentSettingsCard
        group={group}
        paymentSettings={paymentSettings}
        members={members}
        currentUserUid={currentUser.uid}
        currentUserName={currentUser.fullName}
        isAdmin={isAdmin}
      />

      {/* Admin Controls */}
      {isAdmin && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-700" />
            <h3 className="text-base font-bold text-slate-900">Admin Group Settings</h3>
          </div>

          <div className="flex items-center gap-4">
            <img
              src={imageUrl || '/src/assets/images/friendly_group_emblem_1796557149011.jpg'}
              alt={groupName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover border border-slate-200"
            />
            <label className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Update Group Emblem'}</span>
              <input type="file" accept="image/*" onChange={handleGroupPhoto} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Group Name</label>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fixed Cycle Amount (₹)</label>
              <input
                type="number"
                min="10"
                value={contributionAmount}
                onChange={(e) => setContributionAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Low Balance Alert (₹)</label>
              <input
                type="number"
                min="0"
                value={lowBalanceThreshold}
                onChange={(e) => setLowBalanceThreshold(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || uploading}
            className="px-4 py-2.5 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      )}

      {/* Immutable Financial Audit Log */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            <h3 className="text-base font-bold text-slate-900">Financial Audit Log</h3>
          </div>
          <span className="text-xs text-slate-500">Immutable record of all group modifications</span>
        </div>

        {loadingLogs ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading audit trail...</div>
        ) : auditLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No audit entries recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {auditLogs.map((log) => (
              <div key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {log.action.replace(/_/g, ' ')} · <span className="font-normal text-slate-600">{log.actorName}</span>
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{log.details}</p>
                </div>
                <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                  {formatTimestamp(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
