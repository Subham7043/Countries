import React, { useState } from 'react';
import { QrCode, Copy, Check, Upload, Trash2, ShieldCheck, Save } from 'lucide-react';
import { uploadAssetFile } from '../lib/api';
import { updateGroupSettings, updateMyProfile } from '../lib/firestoreService';
import { buildUpiPaymentUri, isValidUpiId } from '../lib/upi';
import {
  GroupData,
  GroupMember,
  GroupPaymentSettings,
  UserPrivate,
  UserPublic,
} from '../types/friendly';
import { GroupPaymentSettingsCard } from './upi/GroupPaymentSettingsCard';
import { UPIQRCode } from './upi/UPIQRCode';

interface QrPaymentsTabProps {
  group: GroupData;
  paymentSettings: GroupPaymentSettings | null;
  members: GroupMember[];
  currentUser: UserPublic;
  privateUser: UserPrivate | null;
  isAdmin: boolean;
}

export const QrPaymentsTab: React.FC<QrPaymentsTabProps> = ({
  group,
  paymentSettings,
  members,
  currentUser,
  privateUser,
  isAdmin,
}) => {
  const [myUpiId, setMyUpiId] = useState(currentUser.upiId || '');
  const [myQrUrl, setMyQrUrl] = useState(currentUser.qrImageUrl || '');
  const [uploadingPersonal, setUploadingPersonal] = useState(false);
  const [savingPersonal, setSavingPersonal] = useState(false);

  const [recipientUid, setRecipientUid] = useState(group.recipientUid || group.adminUid);
  const [recipientName, setRecipientName] = useState(group.recipientName || '');
  const [recipientUpiId, setRecipientUpiId] = useState(group.recipientUpiId || '');
  const [recipientQrUrl, setRecipientQrUrl] = useState(group.recipientQrUrl || '');
  const [uploadingGroupQr, setUploadingGroupQr] = useState(false);
  const [savingGroupQr, setSavingGroupQr] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeMembers = members.filter((m) => m.status === 'active');

  const copyText = async (text: string, key: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handlePersonalQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPersonal(true);
    setError(null);
    try {
      const url = await uploadAssetFile(file);
      setMyQrUrl(url);
      setMessage('QR preview updated. Click Save Personal UPI to persist it.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload QR image.');
    } finally {
      setUploadingPersonal(false);
    }
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPersonal(true);
    setError(null);
    setMessage(null);
    try {
      await updateMyProfile({
        uid: currentUser.uid,
        activeGroupId: group.id,
        fullName: currentUser.fullName,
        studentId: currentUser.studentId,
        photoUrl: currentUser.photoUrl,
        upiId: myUpiId.trim(),
        qrImageUrl: myQrUrl,
        email: privateUser?.email || '',
        mobileNumber: privateUser?.mobileNumber || '',
      });
      setMessage('Your personal UPI ID and QR code have been saved securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save personal UPI settings.');
    } finally {
      setSavingPersonal(false);
    }
  };

  const handleSelectRecipientMember = (uid: string) => {
    setRecipientUid(uid);
    const chosen = activeMembers.find((m) => m.uid === uid);
    if (chosen) {
      setRecipientName(chosen.fullName);
      if (chosen.upiId) setRecipientUpiId(chosen.upiId);
      if (chosen.qrImageUrl) setRecipientQrUrl(chosen.qrImageUrl);
    }
  };

  const handleGroupQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingGroupQr(true);
    setError(null);
    try {
      const url = await uploadAssetFile(file);
      setRecipientQrUrl(url);
      setMessage('Group recipient QR uploaded. Click Save Group QR to publish to members.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload group QR.');
    } finally {
      setUploadingGroupQr(false);
    }
  };

  const handleSaveGroupQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingGroupQr(true);
    setError(null);
    setMessage(null);
    try {
      await updateGroupSettings({
        groupId: group.id,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        name: group.name,
        imageUrl: group.imageUrl,
        recipientUid,
        recipientName: recipientName.trim() || currentUser.fullName,
        recipientUpiId: recipientUpiId.trim(),
        recipientQrUrl,
        contributionAmount: group.contributionAmount,
        lowBalanceThreshold: group.lowBalanceThreshold,
      });
      setMessage('Centralized group recipient QR updated for all group members.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update group QR.');
    } finally {
      setSavingGroupQr(false);
    }
  };

  const liveGroupUpi = paymentSettings?.receiverUpiId || group.recipientUpiId;
  const liveGroupName = paymentSettings?.receiverName || group.recipientName || 'Group Admin';
  const liveGroupAmount =
    paymentSettings?.defaultContributionAmount || group.contributionAmount || 50;
  let liveGroupUpiUri = '';
  if (isValidUpiId(liveGroupUpi)) {
    try {
      liveGroupUpiUri = buildUpiPaymentUri({
        receiverUpiId: liveGroupUpi,
        receiverName: liveGroupName,
        amount: liveGroupAmount,
        description: paymentSettings?.paymentDescription || 'FRIENDLY_CONTRIBUTION',
      });
    } catch {
      liveGroupUpiUri = '';
    }
  }

  return (
    <div className="space-y-6">
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{message}</div>
      )}

      {/* Group Payment Account Settings */}
      <GroupPaymentSettingsCard
        group={group}
        paymentSettings={paymentSettings}
        members={members}
        currentUserUid={currentUser.uid}
        currentUserName={currentUser.fullName}
        isAdmin={isAdmin}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Centralized Group Fund QR */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Group Fund Payment QR</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scan this designated recipient QR when contributing ₹{liveGroupAmount} to the common group fund.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
          </div>

          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center">
            {recipientQrUrl ? (
              <img
                src={recipientQrUrl}
                alt="Group Fund Recipient UPI QR"
                referrerPolicy="no-referrer"
                className="w-52 h-52 object-contain rounded-xl bg-white p-2 border border-slate-200"
              />
            ) : liveGroupUpiUri ? (
              <UPIQRCode
                upiUri={liveGroupUpiUri}
                receiverName={liveGroupName}
                receiverUpiId={liveGroupUpi}
                amount={liveGroupAmount}
              />
            ) : (
              <div className="w-52 h-52 rounded-xl bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-slate-400">
                <QrCode className="w-10 h-10 mb-2" />
                <p className="text-xs">No Group QR uploaded yet</p>
              </div>
            )}

            <div className="mt-4 space-y-1">
              <p className="text-sm font-bold text-slate-900">
                Recipient: {group.recipientName || recipientName || 'Group Admin'}
              </p>
              <div className="flex items-center justify-center gap-2">
                <span className="text-xs font-mono-num text-slate-600">
                  {group.recipientUpiId || 'UPI ID not configured'}
                </span>
                {group.recipientUpiId && (
                  <button
                    type="button"
                    onClick={() => copyText(group.recipientUpiId, 'group')}
                    className="text-blue-700 hover:text-blue-900 cursor-pointer"
                    title="Copy UPI ID"
                  >
                    {copiedKey === 'group' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>
          </div>

          {isAdmin && (
            <form onSubmit={handleSaveGroupQr} className="space-y-3 pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-800">Admin Recipient Configuration</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Designated Member</label>
                  <select
                    value={recipientUid}
                    onChange={(e) => handleSelectRecipientMember(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                  >
                    {activeMembers.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Group Recipient UPI ID</label>
                  <input
                    type="text"
                    value={recipientUpiId}
                    onChange={(e) => setRecipientUpiId(e.target.value)}
                    placeholder="treasurer@okicici"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <label className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingGroupQr ? 'Uploading...' : 'Upload Group QR'}</span>
                    <input type="file" accept="image/*" onChange={handleGroupQrUpload} className="hidden" />
                  </label>
                  {recipientQrUrl && (
                    <button
                      type="button"
                      onClick={() => setRecipientQrUrl('')}
                      className="px-2.5 py-2 rounded-xl border border-red-200 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={savingGroupQr || uploadingGroupQr}
                  className="px-4 py-2 rounded-xl bg-[#0F1E3D] text-white text-xs font-semibold hover:bg-[#162B54] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingGroupQr ? 'Saving...' : 'Save Group QR'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Personal Member QR Code */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">My Personal UPI QR Code</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Private to your group members so friends can reimburse you when you pay a bill personally.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center">
            {myQrUrl ? (
              <img
                src={myQrUrl}
                alt="My Personal UPI QR"
                referrerPolicy="no-referrer"
                className="w-52 h-52 object-contain rounded-xl bg-white p-2 border border-slate-200"
              />
            ) : (
              <div className="w-52 h-52 rounded-xl bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-slate-400">
                <QrCode className="w-10 h-10 mb-2" />
                <p className="text-xs">Upload your UPI QR image</p>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingPersonal ? 'Uploading...' : myQrUrl ? 'Replace QR' : 'Upload QR'}</span>
                <input type="file" accept="image/*" onChange={handlePersonalQrUpload} className="hidden" />
              </label>
              {myQrUrl && (
                <button
                  type="button"
                  onClick={() => setMyQrUrl('')}
                  className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSavePersonal} className="space-y-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">My UPI ID</label>
              <input
                type="text"
                value={myUpiId}
                onChange={(e) => setMyUpiId(e.target.value)}
                placeholder="yourname@okaxis"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={savingPersonal || uploadingPersonal}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {savingPersonal ? 'Saving...' : 'Save Personal UPI & QR'}
            </button>
          </form>
        </div>
      </div>

      {/* Group Members Quick UPI Directory */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <h3 className="text-base font-bold text-slate-900 mb-4">Group Members UPI Directory</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeMembers.map((m) => (
            <div key={m.uid} className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{m.fullName}</p>
                <p className="text-xs font-mono-num text-slate-500 truncate mt-0.5">
                  {m.upiId || 'No UPI ID saved'}
                </p>
              </div>
              {m.upiId && (
                <button
                  type="button"
                  onClick={() => copyText(m.upiId, m.uid)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  {copiedKey === m.uid ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
