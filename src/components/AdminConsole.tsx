import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
  ArrowLeft,
  FolderOpen,
} from 'lucide-react';
import { signInWithPopup, User } from 'firebase/auth';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdminOverviewResponse,
  AdminSession,
  deleteAdminUploadedFile,
  fetchAdminOverview,
  logoutAdminPortal,
} from '../lib/api';
import {
  fetchGroupAuditLogs,
  reviewBill,
  verifyContribution,
} from '../lib/firestoreService';
import {
  AuditLog,
  Bill,
  Contribution,
  formatINR,
  formatTimestamp,
  GroupData,
  GroupMember,
  PaymentRequest,
} from '../types/friendly';
import { PaymentVerificationDashboard } from './upi/PaymentVerificationDashboard';

interface AdminConsoleProps {
  adminSession: AdminSession | null;
  firebaseUser: User | null;
  onExitToMemberApp?: () => void;
  onAdminLoggedOut: () => void;
}

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  adminSession,
  firebaseUser,
  onExitToMemberApp,
  onAdminLoggedOut,
}) => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [groups, setGroups] = useState<GroupData[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [pendingContribs, setPendingContribs] = useState<Contribution[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [pendingBills, setPendingBills] = useState<Bill[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadServerOverview = async () => {
    if (!adminSession) return;
    setLoadingOverview(true);
    setError(null);
    try {
      const data = await fetchAdminOverview(adminSession.token);
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch server overview.');
    } finally {
      setLoadingOverview(false);
    }
  };

  const loadFirestoreGroups = async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    setLoadingGroups(true);
    setFirestoreError(null);
    try {
      const snap = await getDocs(query(collection(db, 'groups'), limit(25)));
      const list = snap.docs.map((d) => d.data() as GroupData);
      setGroups(list);
      if (list.length > 0 && !selectedGroupId) {
        setSelectedGroupId(list[0].id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission')) {
        setFirestoreError(
          'Your connected Google account does not have global Firestore System Admin access. Sign in with the primary admin Google account to inspect all groups.',
        );
      } else {
        handleFirestoreError(err, OperationType.LIST, 'groups');
      }
    } finally {
      setLoadingGroups(false);
    }
  };

  const loadSelectedGroupDetails = async (groupId: string) => {
    if (!groupId || !firebaseUser?.emailVerified) return;
    try {
      const [memSnap, contribSnap, payReqSnap, billSnap, logs] = await Promise.all([
        getDocs(query(collection(db, 'groups', groupId, 'members'), limit(10))),
        getDocs(query(collection(db, 'groups', groupId, 'contributions'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'groups', groupId, 'payment_requests'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'groups', groupId, 'bills'), orderBy('createdAt', 'desc'), limit(30))),
        fetchGroupAuditLogs(groupId),
      ]);
      setGroupMembers(memSnap.docs.map((d) => d.data() as GroupMember));
      setPendingContribs(
        contribSnap.docs
          .map((d) => d.data() as Contribution)
          .filter((c) => c.status !== 'paid'),
      );
      setPaymentRequests(payReqSnap.docs.map((d) => d.data() as PaymentRequest));
      setPendingBills(
        billSnap.docs
          .map((d) => d.data() as Bill)
          .filter((b) => b.status === 'pending_approval'),
      );
      setAuditLogs(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load selected group records.');
    }
  };

  useEffect(() => {
    void loadServerOverview();
  }, [adminSession?.token]);

  useEffect(() => {
    if (firebaseUser?.emailVerified) {
      void loadFirestoreGroups();
    }
  }, [firebaseUser?.uid, firebaseUser?.emailVerified]);

  useEffect(() => {
    if (selectedGroupId) {
      void loadSelectedGroupDetails(selectedGroupId);
    }
  }, [selectedGroupId]);

  const handleLogout = async () => {
    if (adminSession) {
      try {
        await logoutAdminPortal(adminSession.token);
      } catch {
        // Proceed with local memory session cleanup
      }
    }
    onAdminLoggedOut();
  };

  const handleDeleteFile = async (filename: string) => {
    if (!adminSession) return;
    setError(null);
    try {
      await deleteAdminUploadedFile(adminSession.token, filename);
      setActionMessage(`Deleted uploaded asset ${filename}.`);
      await loadServerOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete file.');
    }
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || null;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Admin Header */}
      <header className="bg-[#0B162C] text-white border-b border-white/10 px-6 py-4">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/friendly_group_emblem_1796557149011.jpg"
              alt="FRIENDLY Admin"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-white/15"
            />
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight">FRIENDLY Admin Console</h1>
              <p className="text-xs text-blue-200">
                {adminSession?.email || firebaseUser?.email || 'Administrator'}
                {adminSession ? ` · Session valid until ${new Date(adminSession.expiresAt).toLocaleTimeString()}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {onExitToMemberApp && (
              <button
                type="button"
                onClick={onExitToMemberApp}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Member Workspace
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out Admin
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto p-6 sm:p-8 space-y-6">
        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
        {actionMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {actionMessage}
          </div>
        )}

        {/* Server System Summary */}
        {adminSession && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <p className="text-xs text-slate-500">Admin Authentication Mode</p>
              <p className="text-base font-bold text-slate-900 mt-1">
                {overview?.authSource === 'env' ? 'Environment Secret (ADMIN_PASSCODE)' : 'Server Scrypt Claimed Hash'}
              </p>
              <p className="text-xs text-slate-500 mt-1">HMAC-SHA256 Bearer Session</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <p className="text-xs text-slate-500">Gemini Bill OCR Service</p>
              <p className="text-base font-bold text-slate-900 mt-1">
                {overview?.geminiConfigured ? 'Configured & Ready' : 'Not Configured'}
              </p>
              <p className="text-xs text-slate-500 mt-1">Server-side document parser</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Stored Receipts &amp; QRs</p>
                <p className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
                  {overview?.uploadedFiles.length ?? 0}
                </p>
              </div>
              <button
                type="button"
                onClick={loadServerOverview}
                disabled={loadingOverview}
                className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                title="Refresh server overview"
              >
                <RefreshCw className={`w-4 h-4 ${loadingOverview ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        )}

        {/* Live Firestore Group Oversight */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Firestore Group Financial Oversight</h2>
              <p className="text-xs text-slate-500">
                Inspect groups, confirm ₹50 UPI contributions, approve uploaded bills, and audit ledger changes.
              </p>
            </div>
            {!firebaseUser?.emailVerified ? (
              <button
                type="button"
                onClick={() => signInWithPopup(auth, googleProvider)}
                className="px-4 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Connect Firebase Admin Google Account
              </button>
            ) : (
              <button
                type="button"
                onClick={loadFirestoreGroups}
                disabled={loadingGroups}
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingGroups ? 'animate-spin' : ''}`} />
                Refresh Groups
              </button>
            )}
          </div>

          {firestoreError && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              {firestoreError}
            </div>
          )}

          {firebaseUser?.emailVerified && !firestoreError && (
            <>
              {groups.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl">
                  <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700">No groups found yet</p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-2">
                    {groups.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setSelectedGroupId(g.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          g.id === selectedGroupId
                            ? 'bg-[#0F1E3D] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {g.name} ({formatINR(g.availableBalance)})
                      </button>
                    ))}
                  </div>

                  {selectedGroup && (
                    <div className="space-y-5 pt-2 border-t border-slate-100">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                          <p className="text-[11px] text-slate-500">Invite Code</p>
                          <p className="text-sm font-bold font-mono-num text-slate-900">{selectedGroup.inviteCode}</p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                          <p className="text-[11px] text-slate-500">Available Fund</p>
                          <p className="text-sm font-bold font-mono-num text-slate-900">
                            {formatINR(selectedGroup.availableBalance)}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                          <p className="text-[11px] text-slate-500">Total Collected</p>
                          <p className="text-sm font-bold font-mono-num text-emerald-700">
                            {formatINR(selectedGroup.totalCollected)}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                          <p className="text-[11px] text-slate-500">Active Members</p>
                          <p className="text-sm font-bold font-mono-num text-slate-900">
                            {groupMembers.filter((m) => m.status === 'active').length} / 6
                          </p>
                        </div>
                      </div>

                      <PaymentVerificationDashboard
                        groupId={selectedGroup.id}
                        adminUid={firebaseUser.uid}
                        adminName={firebaseUser.displayName || firebaseUser.email || 'Admin'}
                        paymentRequests={paymentRequests}
                        isAdmin={true}
                        onVerifiedRefresh={async () => {
                          await loadFirestoreGroups();
                          await loadSelectedGroupDetails(selectedGroup.id);
                        }}
                      />

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        {/* Pending Contributions Queue */}
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900">Pending Contributions</span>
                            <span className="text-xs text-slate-500">{pendingContribs.length}</span>
                          </div>
                          {pendingContribs.length === 0 ? (
                            <p className="p-5 text-xs text-slate-500">All cycle contributions are confirmed.</p>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {pendingContribs.map((c) => (
                                <div key={c.id} className="p-3.5 flex items-center justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {c.memberName} · {c.cycleTitle}
                                    </p>
                                    <p className="text-[11px] text-slate-500 font-mono-num">
                                      {formatINR(c.amount)} · Ref: {c.transactionRefId || 'Not submitted'} · {c.status}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await verifyContribution({
                                          groupId: selectedGroup.id,
                                          adminUid: firebaseUser.uid,
                                          adminName: firebaseUser.displayName || firebaseUser.email || 'Admin',
                                          contribution: c,
                                          approve: true,
                                        });
                                        setActionMessage(`Verified ₹${c.amount} for ${c.memberName}.`);
                                        await loadFirestoreGroups();
                                        await loadSelectedGroupDetails(selectedGroup.id);
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await verifyContribution({
                                          groupId: selectedGroup.id,
                                          adminUid: firebaseUser.uid,
                                          adminName: firebaseUser.displayName || firebaseUser.email || 'Admin',
                                          contribution: c,
                                          approve: false,
                                        });
                                        setActionMessage(`Rejected submission for ${c.memberName}.`);
                                        await loadSelectedGroupDetails(selectedGroup.id);
                                      }}
                                      className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Pending Bills Queue */}
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900">Pending Bills</span>
                            <span className="text-xs text-slate-500">{pendingBills.length}</span>
                          </div>
                          {pendingBills.length === 0 ? (
                            <p className="p-5 text-xs text-slate-500">No bills awaiting approval.</p>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {pendingBills.map((b) => (
                                <div key={b.id} className="p-3.5 flex items-center justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {b.merchantName} ({formatINR(b.totalAmount)})
                                    </p>
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {b.description} · By {b.submittedByName}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await reviewBill({
                                          group: selectedGroup,
                                          adminUid: firebaseUser.uid,
                                          adminName: firebaseUser.displayName || firebaseUser.email || 'Admin',
                                          bill: b,
                                          approve: true,
                                        });
                                        setActionMessage(`Approved bill "${b.merchantName}".`);
                                        await loadFirestoreGroups();
                                        await loadSelectedGroupDetails(selectedGroup.id);
                                      }}
                                      className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                                      title="Approve bill"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await reviewBill({
                                          group: selectedGroup,
                                          adminUid: firebaseUser.uid,
                                          adminName: firebaseUser.displayName || firebaseUser.email || 'Admin',
                                          bill: b,
                                          approve: false,
                                        });
                                        setActionMessage(`Rejected bill "${b.merchantName}".`);
                                        await loadSelectedGroupDetails(selectedGroup.id);
                                      }}
                                      className="p-1.5 rounded-lg border border-red-200 text-red-700 cursor-pointer"
                                      title="Reject bill"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Group Members & Recent Audit Logs */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        <div className="border border-slate-200 rounded-xl p-4">
                          <div className="flex items-center gap-2 mb-3">
                            <Users className="w-4 h-4 text-slate-500" />
                            <h3 className="text-xs font-bold text-slate-900">Group Members</h3>
                          </div>
                          <div className="divide-y divide-slate-100 text-xs">
                            {groupMembers.map((m) => (
                              <div key={m.uid} className="py-2 flex items-center justify-between">
                                <span className="font-medium text-slate-800">
                                  {m.fullName} ({m.role} · {m.status})
                                </span>
                                <span className="font-mono-num text-slate-700">
                                  {formatINR(m.totalContributed)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="border border-slate-200 rounded-xl p-4">
                          <h3 className="text-xs font-bold text-slate-900 mb-3">Recent Audit Trail</h3>
                          <div className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto">
                            {auditLogs.slice(0, 8).map((log) => (
                              <div key={log.id} className="py-2">
                                <p className="font-semibold text-slate-800">
                                  {log.action.replace(/_/g, ' ')} · {log.actorName}
                                </p>
                                <p className="text-slate-500">
                                  {log.details} ({formatTimestamp(log.createdAt)})
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Uploaded Files Audit Table */}
        {adminSession && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-500" />
                <h2 className="text-base font-bold text-slate-900">Uploaded Receipts &amp; QR Media</h2>
              </div>
              <span className="text-xs text-slate-500">{overview?.uploadedFiles.length ?? 0} files</span>
            </div>
            {!overview || overview.uploadedFiles.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No uploaded files stored on server yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {overview.uploadedFiles.map((file) => (
                  <div key={file.filename} className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-num font-semibold text-blue-700 hover:underline truncate block"
                      >
                        {file.filename}
                      </a>
                      <p className="text-slate-500 font-mono-num">
                        {(file.sizeBytes / 1024).toFixed(1)} KB · {new Date(file.uploadedAt).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFile(file.filename)}
                      className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
