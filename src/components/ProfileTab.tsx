import React, { useMemo, useState } from 'react';
import { QrCode, Save, Upload, Mail, Phone, IdCard } from 'lucide-react';
import { uploadAssetFile } from '../lib/api';
import { updateMyProfile } from '../lib/firestoreService';
import {
  Contribution,
  formatINR,
  formatTimestamp,
  GroupData,
  GroupMember,
  LedgerTransaction,
  Settlement,
  UserPrivate,
  UserPublic,
} from '../types/friendly';

interface ProfileTabProps {
  group: GroupData;
  members: GroupMember[];
  selectedMemberUid: string;
  onSelectMemberUid: (uid: string) => void;
  currentUser: UserPublic;
  privateUser: UserPrivate | null;
  contributions: Contribution[];
  transactions: LedgerTransaction[];
  settlements: Settlement[];
}

export const ProfileTab: React.FC<ProfileTabProps> = ({
  group,
  members,
  selectedMemberUid,
  onSelectMemberUid,
  currentUser,
  privateUser,
  contributions,
  transactions,
  settlements,
}) => {
  const activeMembers = members.filter((m) => m.status === 'active');
  const viewedMember =
    activeMembers.find((m) => m.uid === selectedMemberUid) ||
    activeMembers.find((m) => m.uid === currentUser.uid) ||
    activeMembers[0];

  const isOwnProfile = viewedMember?.uid === currentUser.uid;

  const [fullName, setFullName] = useState(currentUser.fullName);
  const [studentId, setStudentId] = useState(currentUser.studentId);
  const [mobileNumber, setMobileNumber] = useState(privateUser?.mobileNumber || '');
  const [upiId, setUpiId] = useState(currentUser.upiId);
  const [photoUrl, setPhotoUrl] = useState(currentUser.photoUrl);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const memberStats = useMemo(() => {
    if (!viewedMember) return { pendingDues: 0, personalOwed: 0, myTx: [] as LedgerTransaction[] };
    const pendingDues = contributions
      .filter((c) => c.memberUid === viewedMember.uid && c.status !== 'paid')
      .reduce((sum, c) => sum + c.amount, 0);
    const personalOwed = settlements
      .filter((s) => s.fromUid === viewedMember.uid && s.status !== 'settled')
      .reduce((sum, s) => sum + s.amount, 0);
    const myTx = transactions.filter((t) => t.memberUid === viewedMember.uid);
    return { pendingDues, personalOwed, myTx };
  }, [viewedMember, contributions, settlements, transactions]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadAssetFile(file);
      setPhotoUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload profile picture.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await updateMyProfile({
        uid: currentUser.uid,
        activeGroupId: group.id,
        fullName: fullName.trim() || currentUser.fullName,
        studentId: studentId.trim(),
        photoUrl,
        upiId: upiId.trim(),
        qrImageUrl: currentUser.qrImageUrl,
        email: privateUser?.email || '',
        mobileNumber: mobileNumber.trim(),
      });
      setMessage('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  if (!viewedMember) {
    return null;
  }

  const initials = viewedMember.fullName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6">
      {/* Friend Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {activeMembers.map((m) => (
          <button
            key={m.uid}
            type="button"
            onClick={() => onSelectMemberUid(m.uid)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              m.uid === viewedMember.uid
                ? 'bg-[#0F1E3D] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {m.fullName}
            {m.uid === currentUser.uid ? ' (You)' : ''}
          </button>
        ))}
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{message}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Summary & QR */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-4">
            {(isOwnProfile ? photoUrl : viewedMember.photoUrl) ? (
              <img
                src={isOwnProfile ? photoUrl : viewedMember.photoUrl}
                alt={viewedMember.fullName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover border border-slate-200"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#0F1E3D] text-white font-display font-bold text-lg flex items-center justify-center">
                {initials}
              </div>
            )}
            <div>
              <h2 className="text-xl font-bold text-slate-900">{viewedMember.fullName}</h2>
              <p className="text-xs text-slate-500">
                {viewedMember.role === 'admin' ? 'Group Admin' : 'Group Member'} · {group.name}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100 text-xs text-slate-700">
            {isOwnProfile && privateUser?.email && (
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-slate-400" />
                <span>{privateUser.email}</span>
              </div>
            )}
            {isOwnProfile && (
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-slate-400" />
                <span>{privateUser?.mobileNumber || 'No mobile number added'}</span>
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <IdCard className="w-4 h-4 text-slate-400" />
              <span>Student ID: {viewedMember.studentId || 'Not set'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <QrCode className="w-4 h-4 text-slate-400" />
              <span className="font-mono-num">UPI ID: {viewedMember.upiId || 'Not set'}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
            <div>
              <p className="text-[11px] text-slate-500">Contributed</p>
              <p className="text-sm font-bold font-mono-num text-emerald-700">
                {formatINR(viewedMember.totalContributed)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Personal Paid</p>
              <p className="text-sm font-bold font-mono-num text-slate-900">
                {formatINR(viewedMember.totalPersonalPaid)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Pending Dues</p>
              <p className="text-sm font-bold font-mono-num text-amber-700">
                {formatINR(memberStats.pendingDues + memberStats.personalOwed)}
              </p>
            </div>
          </div>

          {viewedMember.qrImageUrl && (
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-2">Personal UPI QR</p>
              <img
                src={viewedMember.qrImageUrl}
                alt={`${viewedMember.fullName} UPI QR`}
                referrerPolicy="no-referrer"
                className="w-40 h-40 object-contain rounded-xl border border-slate-200 p-2 bg-slate-50"
              />
            </div>
          )}
        </div>

        {/* Right: Edit Form (if self) + Member Transaction History */}
        <div className="lg:col-span-7 space-y-6">
          {isOwnProfile && (
            <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Edit My Profile</h3>
                <label className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Change Avatar'}</span>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Student ID / Roll No.</label>
                  <input
                    type="text"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Personal UPI ID</label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="name@okaxis"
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
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {viewedMember.fullName}&apos;s Transaction History
              </h3>
            </div>
            {memberStats.myTx.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No transactions recorded for this member yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {memberStats.myTx.map((tx) => (
                  <div key={tx.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{tx.description}</p>
                      <p className="text-xs text-slate-500">
                        {formatTimestamp(tx.createdAt)} · <span className="capitalize">{tx.verificationStatus}</span>
                      </p>
                    </div>
                    <span className="text-sm font-bold font-mono-num text-slate-900 shrink-0">
                      {formatINR(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
