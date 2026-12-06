import React, { useState } from 'react';
import { ArrowRight, KeyRound, Plus, Users, Upload, LogOut } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { uploadAssetFile } from '../lib/api';
import { createFriendsGroup, joinGroupByInviteCode } from '../lib/firestoreService';
import { UserPublic } from '../types/friendly';

interface GroupOnboardingProps {
  userProfile: UserPublic;
  onGroupReady: (groupId: string) => void;
}

export const GroupOnboarding: React.FC<GroupOnboardingProps> = ({ userProfile, onGroupReady }) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [groupName, setGroupName] = useState('');
  const [contributionAmount, setContributionAmount] = useState('50');
  const [lowThreshold, setLowThreshold] = useState('200');
  const [groupImageUrl, setGroupImageUrl] = useState('/src/assets/images/friendly_group_emblem_1796557149011.jpg');
  const [inviteCode, setInviteCode] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGroupImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadAssetFile(file);
      setGroupImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload group image.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2) {
      setError('Please enter a group name (at least 2 characters).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const groupId = await createFriendsGroup({
        uid: userProfile.uid,
        userProfile,
        groupName: groupName.trim(),
        imageUrl: groupImageUrl,
        contributionAmount: Math.max(10, Number(contributionAmount) || 50),
        lowBalanceThreshold: Math.max(0, Number(lowThreshold) || 200),
      });
      onGroupReady(groupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const groupId = await joinGroupByInviteCode({
        uid: userProfile.uid,
        userProfile,
        inviteCode,
      });
      onGroupReady(groupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join group.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/friendly_group_emblem_1796557149011.jpg"
              alt="FRIENDLY"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover"
            />
            <div>
              <h1 className="text-lg font-bold text-slate-900">Hi, {userProfile.fullName}</h1>
              <p className="text-xs text-slate-500">Set up or join your private friends group (4–6 friends)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-6">
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'create' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Create Private Group
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'join' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Join with Invite Code
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
        )}

        {tab === 'create' ? (
          <form onSubmit={handleCreateGroup} className="space-y-4">
            <div className="flex items-center gap-4">
              <img
                src={groupImageUrl}
                alt="Group emblem"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-xl object-cover border border-slate-200"
              />
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Uploading...' : 'Change Group Photo'}
                  <input type="file" accept="image/*" onChange={handleGroupImageUpload} className="hidden" />
                </label>
                <p className="text-[11px] text-slate-500 mt-1">Default geometric emblem pre-selected</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Group Name</label>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Semester 6 Squad Fund"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fixed Cycle Amount (₹)</label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={contributionAmount}
                  onChange={(e) => setContributionAmount(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Low Balance Alert (₹)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={lowThreshold}
                  onChange={(e) => setLowThreshold(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || uploading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Users className="w-4 h-4" />
              {loading ? 'Creating group...' : 'Create Group & Get Invite Code'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoinGroup} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Group Invitation Code</label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g. FRD7K92M"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl font-mono-num uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <p className="text-xs text-slate-500 mt-1.5">
                Ask your group admin for the 8-character invite code shown in their Friends or Settings tab.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span>{loading ? 'Joining...' : 'Join Friends Group'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
