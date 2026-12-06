import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bell,
  Coins,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Receipt,
  Settings,
  UserCircle,
  Users,
  ArrowLeftRight,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { AdminSession } from './lib/api';
import {
  fetchUserProfile,
  markNotificationRead,
  upsertUserProfile,
} from './lib/firestoreService';
import {
  AppNotification,
  Bill,
  Contribution,
  ContributionCycle,
  formatTimestamp,
  GroupData,
  GroupMember,
  GroupPaymentSettings,
  LedgerTransaction,
  NavTab,
  PaymentRequest,
  Settlement,
  UserMembership,
  UserPrivate,
  UserPublic,
} from './types/friendly';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { AdminConsole } from './components/AdminConsole';
import { AdminLoginPanel } from './components/AdminLoginPanel';
import { GroupOnboarding } from './components/GroupOnboarding';
import { DashboardTab } from './components/DashboardTab';
import { FriendsTab } from './components/FriendsTab';
import { ContributionsTab } from './components/ContributionsTab';
import { QrPaymentsTab } from './components/QrPaymentsTab';
import { SplitBillTab } from './components/SplitBillTab';
import { TransactionsTab } from './components/TransactionsTab';
import { ProfileTab } from './components/ProfileTab';
import { SettingsTab } from './components/SettingsTab';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'contributions', label: 'Contributions', icon: Coins },
  { id: 'qr', label: 'QR Payments', icon: QrCode },
  { id: 'split', label: 'Split a Bill', icon: Receipt },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'profile', label: 'Profile', icon: UserCircle },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function FriendlyApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const [userPublic, setUserPublic] = useState<UserPublic | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [memberships, setMemberships] = useState<UserMembership[]>([]);

  const [group, setGroup] = useState<GroupData | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [cycles, setCycles] = useState<ContributionCycle[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<GroupPaymentSettings | null>(null);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedProfileUid, setSelectedProfileUid] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);
  const [viewMode, setViewMode] = useState<'member' | 'admin'>('member');
  const [showAdminAuthModal, setShowAdminAuthModal] = useState(false);

  const syncVerifiedUser = async (user: User) => {
    setLoadingProfile(true);
    try {
      const pendingRaw = sessionStorage.getItem('friendly_pending_reg');
      let pending: { fullName?: string; mobileNumber?: string; studentId?: string; email?: string } | null = null;
      if (pendingRaw) {
        try {
          pending = JSON.parse(pendingRaw);
        } catch {
          pending = null;
        }
      }

      const existing = await fetchUserProfile(user.uid);
      if (!existing.publicProfile) {
        await upsertUserProfile({
          uid: user.uid,
          fullName: pending?.fullName || user.displayName || user.email?.split('@')[0] || 'Friend',
          email: pending?.email || user.email || '',
          mobileNumber: pending?.mobileNumber || '',
          studentId: pending?.studentId || '',
          photoUrl: user.photoURL || '',
        });
        sessionStorage.removeItem('friendly_pending_reg');
      }
      const fresh = await fetchUserProfile(user.uid);
      setUserPublic(fresh.publicProfile);
      setUserPrivate(fresh.privateProfile);
      setMemberships(fresh.memberships);
      setSelectedProfileUid(user.uid);
    } finally {
      setLoadingProfile(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        void syncVerifiedUser(user);
      } else {
        setUserPublic(null);
        setUserPrivate(null);
        setMemberships([]);
        setGroup(null);
      }
    });
    return unsub;
  }, []);

  const uid = authUser?.emailVerified ? authUser.uid : '';
  const activeGroupId = userPublic?.activeGroupId || '';

  // Listen to own user profile & memberships when authenticated
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setUserPublic(snap.data() as UserPublic);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`),
    );

    const unsubPriv = onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        if (snap.exists()) {
          setUserPrivate(snap.data() as UserPrivate);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`),
    );

    const unsubMemberships = onSnapshot(
      query(collection(db, 'users', uid, 'memberships'), limit(10)),
      (snap) => {
        setMemberships(snap.docs.map((d) => d.data() as UserMembership));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/memberships`),
    );

    return () => {
      unsubUser();
      unsubPriv();
      unsubMemberships();
    };
  }, [authReady, uid]);

  // Listen to active group and all subcollections when activeGroupId is set
  useEffect(() => {
    if (!authReady || !uid || !activeGroupId) {
      setGroup(null);
      setMembers([]);
      setCycles([]);
      setContributions([]);
      setBills([]);
      setTransactions([]);
      setSettlements([]);
      setNotifications([]);
      setPaymentSettings(null);
      setPaymentRequests([]);
      return;
    }

    const unsubGroup = onSnapshot(
      doc(db, 'groups', activeGroupId),
      (snap) => {
        setGroup(snap.exists() ? (snap.data() as GroupData) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `groups/${activeGroupId}`),
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'members'), limit(10)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as GroupMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/members`),
    );

    const unsubCycles = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'cycles'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setCycles(snap.docs.map((d) => d.data() as ContributionCycle));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/cycles`),
    );

    const unsubContribs = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'contributions'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setContributions(snap.docs.map((d) => d.data() as Contribution));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/contributions`),
    );

    const unsubBills = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'bills'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setBills(snap.docs.map((d) => d.data() as Bill));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/bills`),
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'transactions'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setTransactions(snap.docs.map((d) => d.data() as LedgerTransaction));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/transactions`),
    );

    const unsubSettlements = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'settlements'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => {
        setSettlements(snap.docs.map((d) => d.data() as Settlement));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/settlements`),
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'notifications'), orderBy('createdAt', 'desc'), limit(25)),
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as AppNotification));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/notifications`),
    );

    const unsubPaySettings = onSnapshot(
      doc(db, 'groups', activeGroupId, 'group_payment_settings', 'default'),
      (snap) => {
        setPaymentSettings(snap.exists() ? (snap.data() as GroupPaymentSettings) : null);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.GET,
          `groups/${activeGroupId}/group_payment_settings/default`,
        ),
    );

    const unsubPayRequests = onSnapshot(
      query(collection(db, 'groups', activeGroupId, 'payment_requests'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => {
        setPaymentRequests(snap.docs.map((d) => d.data() as PaymentRequest));
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/payment_requests`),
    );

    return () => {
      unsubGroup();
      unsubMembers();
      unsubCycles();
      unsubContribs();
      unsubBills();
      unsubTx();
      unsubSettlements();
      unsubNotifs();
      unsubPaySettings();
      unsubPayRequests();
    };
  }, [authReady, uid, activeGroupId]);

  const isAdmin = useMemo(() => Boolean(group && uid && group.adminUid === uid), [group, uid]);

  const visibleNotifications = useMemo(() => {
    if (!uid) return [];
    return notifications.filter(
      (n) =>
        n.targetUid === 'all' ||
        n.targetUid === uid ||
        (n.targetUid === 'admin' && isAdmin),
    );
  }, [notifications, uid, isAdmin]);

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.readBy.includes(uid)).length,
    [visibleNotifications, uid],
  );

  if (!authReady || loadingProfile) {
    return (
      <div className="min-h-screen bg-[#0B162C] flex items-center justify-center">
        <div className="text-center text-white space-y-3">
          <div className="w-10 h-10 border-2 border-blue-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-300">Loading FRIENDLY...</p>
        </div>
      </div>
    );
  }

  if (viewMode === 'admin' && (adminSession || (authUser?.emailVerified && authUser.email === 'sharmajisubham65@gmail.com'))) {
    return (
      <AdminConsole
        adminSession={adminSession}
        firebaseUser={authUser}
        onExitToMemberApp={authUser?.emailVerified ? () => setViewMode('member') : undefined}
        onAdminLoggedOut={() => {
          setAdminSession(null);
          setViewMode('member');
        }}
      />
    );
  }

  if (!authUser || !authUser.emailVerified) {
    return (
      <AuthScreen
        pendingVerificationUser={authUser && !authUser.emailVerified ? authUser : null}
        onVerifiedRefresh={async () => {
          if (auth.currentUser) {
            await auth.currentUser.reload();
            await auth.currentUser.getIdToken(true);
            if (auth.currentUser.emailVerified) {
              setAuthUser(auth.currentUser);
              await syncVerifiedUser(auth.currentUser);
            }
          }
        }}
        onAuthComplete={async () => {
          if (auth.currentUser && auth.currentUser.emailVerified) {
            await syncVerifiedUser(auth.currentUser);
          }
        }}
        onAdminAuthenticated={(session) => {
          setAdminSession(session);
          setViewMode('admin');
        }}
      />
    );
  }

  if (!userPublic) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Preparing your FRIENDLY profile...</p>
      </div>
    );
  }

  if (!userPublic.activeGroupId || showGroupModal) {
    return (
      <div className="relative">
        {showGroupModal && userPublic.activeGroupId && (
          <div className="bg-[#0F1E3D] text-white px-6 py-3 flex items-center justify-between">
            <span className="text-xs font-medium">Create or join another friends group</span>
            <button
              type="button"
              onClick={() => setShowGroupModal(false)}
              className="text-xs font-semibold text-blue-200 hover:text-white cursor-pointer"
            >
              Back to current group
            </button>
          </div>
        )}
        <GroupOnboarding
          userProfile={userPublic}
          onGroupReady={() => {
            setShowGroupModal(false);
            setActiveTab('dashboard');
          }}
        />
      </div>
    );
  }

  if (!group) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#0F1E3D] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-500">Syncing group ledger...</p>
        </div>
      </div>
    );
  }

  const currentTabTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex w-[260px] bg-[#0B162C] text-white flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div>
          <div className="px-6 py-5 border-b border-white/10 flex items-center gap-3">
            <img
              src="/src/assets/images/friendly_group_emblem_1796557149011.jpg"
              alt="FRIENDLY"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-white/15"
            />
            <div className="min-w-0">
              <p className="font-display text-base font-bold tracking-tight truncate">FRIENDLY</p>
              <p className="text-[11px] text-blue-200 truncate">{group.name}</p>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center gap-3 px-2">
            <div className="w-8 h-8 rounded-lg bg-blue-600/30 text-blue-200 font-bold text-xs flex items-center justify-center shrink-0">
              {userPublic.fullName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{userPublic.fullName}</p>
              <p className="text-[11px] text-slate-400">{isAdmin ? 'Group Admin' : 'Member'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (adminSession || authUser.email === 'sharmajisubham65@gmail.com') {
                setViewMode('admin');
              } else {
                setShowAdminAuthModal(true);
              }
            }}
            className="w-full px-3 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-xs font-semibold text-blue-100 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Admin Portal
          </button>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 hover:text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                {currentTabTitle}
              </h1>
              <p className="text-xs text-slate-500 truncate hidden sm:block">
                {group.name} · {members.filter((m) => m.status === 'active').length} active friends
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Functional Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notifications"
                className="relative p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center font-mono-num">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Group Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {visibleNotifications.length === 0 ? (
                      <p className="p-5 text-xs text-slate-500 text-center">You are all caught up.</p>
                    ) : (
                      visibleNotifications.map((n) => {
                        const isRead = n.readBy.includes(uid);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => markNotificationRead({ groupId: group.id, notification: n, uid })}
                            className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors cursor-pointer ${
                              isRead ? 'opacity-70' : 'bg-blue-50/40'
                            }`}
                          >
                            <p className="text-xs font-bold text-slate-900">{n.title}</p>
                            <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                            <p className="text-[11px] text-slate-400 mt-1">{formatTimestamp(n.createdAt)}</p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('split')}
              className="px-3.5 py-2 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Split a Bill
            </button>
          </div>
        </header>

        {/* Active Section Viewport */}
        <main key={group.id} className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardTab
              group={group}
              paymentSettings={paymentSettings}
              members={members}
              cycles={cycles}
              contributions={contributions}
              paymentRequests={paymentRequests}
              transactions={transactions}
              currentUser={userPublic}
              isAdmin={isAdmin}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'friends' && (
            <FriendsTab
              group={group}
              members={members}
              currentUser={userPublic}
              isAdmin={isAdmin}
              onSelectMemberProfile={(memberUid) => {
                setSelectedProfileUid(memberUid);
                setActiveTab('profile');
              }}
            />
          )}
          {activeTab === 'contributions' && (
            <ContributionsTab
              group={group}
              paymentSettings={paymentSettings}
              members={members}
              cycles={cycles}
              contributions={contributions}
              paymentRequests={paymentRequests}
              currentUser={userPublic}
              isAdmin={isAdmin}
              onNavigateToQr={() => setActiveTab('qr')}
            />
          )}
          {activeTab === 'qr' && (
            <QrPaymentsTab
              group={group}
              paymentSettings={paymentSettings}
              members={members}
              currentUser={userPublic}
              privateUser={userPrivate}
              isAdmin={isAdmin}
            />
          )}
          {activeTab === 'split' && (
            <SplitBillTab
              group={group}
              members={members}
              bills={bills}
              settlements={settlements}
              currentUser={userPublic}
              isAdmin={isAdmin}
            />
          )}
          {activeTab === 'transactions' && (
            <TransactionsTab
              group={group}
              transactions={transactions}
              paymentRequests={paymentRequests}
            />
          )}
          {activeTab === 'profile' && (
            <ProfileTab
              group={group}
              members={members}
              selectedMemberUid={selectedProfileUid || userPublic.uid}
              onSelectMemberUid={setSelectedProfileUid}
              currentUser={userPublic}
              privateUser={userPrivate}
              contributions={contributions}
              transactions={transactions}
              settlements={settlements}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsTab
              group={group}
              paymentSettings={paymentSettings}
              members={members}
              currentUser={userPublic}
              memberships={memberships}
              isAdmin={isAdmin}
              onOpenNewGroupModal={() => setShowGroupModal(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-2 py-1.5 flex items-center justify-around z-30">
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'contributions', label: 'Cycles', icon: Coins },
            { id: 'split', label: 'Split', icon: Receipt },
            { id: 'transactions', label: 'Ledger', icon: ArrowLeftRight },
            { id: 'friends', label: 'Friends', icon: Users },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#0F1E3D] font-bold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 flex">
          <div className="w-72 bg-[#0B162C] text-white h-full p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <span className="font-display text-lg font-bold">FRIENDLY</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-slate-300 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="mt-4 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                        active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (adminSession || authUser.email === 'sharmajisubham65@gmail.com') {
                    setViewMode('admin');
                  } else {
                    setShowAdminAuthModal(true);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-xs font-semibold text-blue-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Admin Portal
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full py-2.5 rounded-xl bg-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Admin Portal Authentication Modal */}
      {showAdminAuthModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#0B162C] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-blue-300" />
                <div>
                  <h2 className="font-display text-sm font-bold">FRIENDLY Admin Access</h2>
                  <p className="text-[11px] text-slate-300">Authenticate to open the Admin Console</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminAuthModal(false)}
                aria-label="Close admin login modal"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <AdminLoginPanel
                onAdminAuthenticated={(session) => {
                  setAdminSession(session);
                  setShowAdminAuthModal(false);
                  setViewMode('admin');
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FriendlyApp />
    </ErrorBoundary>
  );
}
