import React, { useState } from 'react';
import { Copy, Check, UserPlus, UserMinus, Shield, Users, KeyRound } from 'lucide-react';
import { addManualFriendSlot, removeGroupMember } from '../lib/firestoreService';
import { formatINR, GroupData, GroupMember, UserPublic } from '../types/friendly';

interface FriendsTabProps {
  group: GroupData;
  members: GroupMember[];
  currentUser: UserPublic;
  isAdmin: boolean;
  onSelectMemberProfile: (uid: string) => void;
}

export const FriendsTab: React.FC<FriendsTabProps> = ({
  group,
  members,
  currentUser,
  isAdmin,
  onSelectMemberProfile,
}) => {
  const [copied, setCopied] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [friendName, setFriendName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [upiId, setUpiId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeMembers = members.filter((m) => m.status === 'active');

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(group.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await addManualFriendSlot({
        groupId: group.id,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        fullName: friendName.trim(),
        studentId: studentId.trim(),
        upiId: upiId.trim(),
        currentMemberCount: activeMembers.length,
      });
      setFriendName('');
      setStudentId('');
      setUpiId('');
      setShowAddForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add friend.');
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (member: GroupMember) => {
    setError(null);
    try {
      await removeGroupMember({
        groupId: group.id,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        member,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Group Banner Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img
            src={group.imageUrl || '/src/assets/images/friendly_group_emblem_1796557149011.jpg'}
            alt={group.name}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
          />
          <div>
            <h2 className="text-xl font-bold text-slate-900">{group.name}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
              <span>{activeMembers.length} of 6 active friends</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">ID: {group.id}</span>
              <span aria-hidden="true">·</span>
              <span>Cycle amount: {formatINR(group.contributionAmount)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
            <KeyRound className="w-4 h-4 text-[#0F1E3D]" />
            <div>
              <p className="text-[11px] text-slate-500">Invitation Code</p>
              <p className="text-sm font-bold font-mono-num tracking-wider text-slate-900">{group.inviteCode}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="ml-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {isAdmin && activeMembers.length < 6 && (
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="px-4 py-2.5 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Friend Slot</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      {showAddForm && isAdmin && (
        <form
          onSubmit={handleAddFriend}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Add Friend to Roster</h3>
              <p className="text-xs text-slate-500">
                Add a friend manually for splitting, or share invite code <span className="font-mono-num font-semibold">{group.inviteCode}</span> so they join with their own login.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="Friend Full Name"
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <input
              type="text"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="Roll No. (optional)"
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="UPI ID (optional)"
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#0F1E3D] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Adding...' : 'Save Friend'}
            </button>
          </div>
        </form>
      )}

      {/* Active Members Grid */}
      {activeMembers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <Users className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">No active members found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeMembers.map((member) => {
            const initials = member.fullName
              .split(' ')
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            const isSelf = member.uid === currentUser.uid;
            return (
              <div
                key={member.uid}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {member.photoUrl ? (
                      <img
                        src={member.photoUrl}
                        alt={member.fullName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#0F1E3D] text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{member.fullName}</h3>
                        {isSelf && <span className="text-[11px] font-medium text-blue-700">(You)</span>}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {member.role === 'admin' ? 'Group Admin' : 'Member'}
                        {member.studentId ? ` · ${member.studentId}` : ''}
                      </p>
                    </div>
                  </div>

                  {member.role === 'admin' && (
                    <Shield className="w-4 h-4 text-blue-700 shrink-0" aria-label="Group Admin" />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                  <div>
                    <p className="text-[11px] text-slate-500">Contributed</p>
                    <p className="text-sm font-bold text-slate-900 font-mono-num">
                      {formatINR(member.totalContributed)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Personal Paid</p>
                    <p className="text-sm font-bold text-slate-900 font-mono-num">
                      {formatINR(member.totalPersonalPaid)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectMemberProfile(member.uid)}
                    className="font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    View Profile
                  </button>
                  {isAdmin && member.uid !== currentUser.uid && (
                    <button
                      type="button"
                      onClick={() => handleRemove(member)}
                      className="text-red-600 hover:text-red-800 inline-flex items-center gap-1 font-medium cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
