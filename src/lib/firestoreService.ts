import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isValidUpiId, toUtrIndexKey, validateUtrReference } from './upi';
import {
  AppNotification,
  AuditLog,
  Bill,
  BillSplitItem,
  Contribution,
  ContributionCycle,
  generateId,
  generateInviteCode,
  GroupData,
  GroupMember,
  GroupPaymentSettings,
  LedgerTransaction,
  PaymentRequest,
  Settlement,
  UserMembership,
  UserPrivate,
  UserPublic,
} from '../types/friendly';

function clamp(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

export async function upsertUserProfile(params: {
  uid: string;
  fullName: string;
  email: string;
  mobileNumber?: string;
  studentId?: string;
  photoUrl?: string;
}): Promise<void> {
  const pubRef = doc(db, 'users', params.uid);
  const privRef = doc(db, 'users', params.uid, 'private', 'info');

  try {
    const existingPub = await getDoc(pubRef);
    const existingPriv = await getDoc(privRef);
    const batch = writeBatch(db);

    if (!existingPub.exists()) {
      batch.set(pubRef, {
        uid: params.uid,
        fullName: clamp(params.fullName || 'Friend', 80),
        studentId: clamp(params.studentId, 40),
        photoUrl: clamp(params.photoUrl, 500),
        upiId: '',
        qrImageUrl: '',
        activeGroupId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (params.fullName) updates.fullName = clamp(params.fullName, 80);
      if (params.studentId !== undefined && params.studentId !== '') {
        updates.studentId = clamp(params.studentId, 40);
      }
      if (params.photoUrl) updates.photoUrl = clamp(params.photoUrl, 500);
      batch.update(pubRef, updates);
    }

    if (!existingPriv.exists()) {
      batch.set(privRef, {
        uid: params.uid,
        email: clamp(params.email, 120),
        mobileNumber: clamp(params.mobileNumber, 24),
        updatedAt: serverTimestamp(),
      });
    } else {
      const privUpdates: Record<string, unknown> = {
        email: clamp(params.email, 120),
        updatedAt: serverTimestamp(),
      };
      if (params.mobileNumber !== undefined && params.mobileNumber !== '') {
        privUpdates.mobileNumber = clamp(params.mobileNumber, 24);
      }
      batch.update(privRef, privUpdates);
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateMyProfile(params: {
  uid: string;
  activeGroupId?: string;
  fullName: string;
  studentId: string;
  photoUrl: string;
  upiId: string;
  qrImageUrl: string;
  email: string;
  mobileNumber: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.uid), {
      fullName: clamp(params.fullName, 80),
      studentId: clamp(params.studentId, 40),
      photoUrl: clamp(params.photoUrl, 500),
      upiId: clamp(params.upiId, 80),
      qrImageUrl: clamp(params.qrImageUrl, 500),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', params.uid, 'private', 'info'), {
      email: clamp(params.email, 120),
      mobileNumber: clamp(params.mobileNumber, 24),
      updatedAt: serverTimestamp(),
    });
    if (params.activeGroupId) {
      batch.update(doc(db, 'groups', params.activeGroupId, 'members', params.uid), {
        fullName: clamp(params.fullName, 80),
        studentId: clamp(params.studentId, 40),
        photoUrl: clamp(params.photoUrl, 500),
        upiId: clamp(params.upiId, 80),
        qrImageUrl: clamp(params.qrImageUrl, 500),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function fetchUserProfile(uid: string): Promise<{
  publicProfile: UserPublic | null;
  privateProfile: UserPrivate | null;
  memberships: UserMembership[];
}> {
  try {
    const [pubSnap, privSnap, memSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'users', uid, 'private', 'info')),
      getDocs(query(collection(db, 'users', uid, 'memberships'), limit(10))),
    ]);
    return {
      publicProfile: pubSnap.exists() ? (pubSnap.data() as UserPublic) : null,
      privateProfile: privSnap.exists() ? (privSnap.data() as UserPrivate) : null,
      memberships: memSnap.docs.map((d) => d.data() as UserMembership),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function switchActiveGroup(uid: string, groupId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeGroupId: groupId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createFriendsGroup(params: {
  uid: string;
  userProfile: UserPublic;
  groupName: string;
  imageUrl?: string;
  contributionAmount?: number;
  lowBalanceThreshold?: number;
}): Promise<string> {
  const groupId = generateId('grp');
  const inviteCode = generateInviteCode();
  const groupImage =
    clamp(params.imageUrl, 500) || '/src/assets/images/friendly_group_emblem_1796557149011.jpg';

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'groups', groupId), {
      id: groupId,
      name: clamp(params.groupName, 80),
      inviteCode,
      imageUrl: groupImage,
      adminUid: params.uid,
      recipientUid: params.uid,
      recipientName: clamp(params.userProfile.fullName, 80),
      recipientUpiId: clamp(params.userProfile.upiId, 80),
      recipientQrUrl: clamp(params.userProfile.qrImageUrl, 500),
      contributionAmount: params.contributionAmount ?? 50,
      lowBalanceThreshold: params.lowBalanceThreshold ?? 200,
      memberCount: 1,
      totalCollected: 0,
      totalSpent: 0,
      availableBalance: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', groupId, 'members', params.uid), {
      uid: params.uid,
      groupId,
      fullName: clamp(params.userProfile.fullName, 80),
      studentId: clamp(params.userProfile.studentId, 40),
      photoUrl: clamp(params.userProfile.photoUrl, 500),
      upiId: clamp(params.userProfile.upiId, 80),
      qrImageUrl: clamp(params.userProfile.qrImageUrl, 500),
      role: 'admin',
      status: 'active',
      inviteCode,
      totalContributed: 0,
      totalPersonalPaid: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groupInvites', inviteCode), {
      inviteCode,
      groupId,
      groupName: clamp(params.groupName, 80),
      adminUid: params.uid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', params.uid, 'memberships', groupId), {
      groupId,
      groupName: clamp(params.groupName, 80),
      role: 'admin',
      joinedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', groupId, 'group_payment_settings', 'default'), {
      id: 'default',
      groupId,
      receiverUid: params.uid,
      receiverName: clamp(params.userProfile.fullName, 80),
      receiverUpiId: clamp(params.userProfile.upiId, 80),
      groupName: clamp(params.groupName, 80),
      paymentDescription: 'FRIENDLY_CONTRIBUTION',
      defaultContributionAmount: params.contributionAmount ?? 50,
      accountStatus: 'active',
      updatedByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', params.uid), {
      activeGroupId: groupId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const logId = generateId('log');
    await setDoc(doc(db, 'groups', groupId, 'auditLogs', logId), {
      id: logId,
      groupId,
      actorUid: params.uid,
      actorName: clamp(params.userProfile.fullName, 80),
      action: 'GROUP_CREATED',
      targetId: groupId,
      details: `Created private group "${clamp(params.groupName, 80)}" with invite code ${inviteCode}.`,
      createdAt: serverTimestamp(),
    });

    return groupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${groupId}`);
  }
}

export async function joinGroupByInviteCode(params: {
  uid: string;
  userProfile: UserPublic;
  inviteCode: string;
}): Promise<string> {
  const code = params.inviteCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6 || code.length > 16) {
    throw new Error('Please enter a valid 6–16 character invitation code.');
  }

  let inviteData: { groupId: string; groupName: string } | null = null;
  try {
    const inviteSnap = await getDoc(doc(db, 'groupInvites', code));
    if (!inviteSnap.exists()) {
      throw new Error('Invitation code not found. Double-check with your group admin.');
    }
    inviteData = inviteSnap.data() as { groupId: string; groupName: string };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Invitation code not found')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `groupInvites/${code}`);
  }

  const groupId = inviteData.groupId;

  // Check if user is already a member of this group
  const existingMemSnap = await getDoc(doc(db, 'users', params.uid, 'memberships', groupId));
  if (existingMemSnap.exists()) {
    await switchActiveGroup(params.uid, groupId);
    return groupId;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', groupId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', groupId, 'members', params.uid), {
      uid: params.uid,
      groupId,
      fullName: clamp(params.userProfile.fullName, 80),
      studentId: clamp(params.userProfile.studentId, 40),
      photoUrl: clamp(params.userProfile.photoUrl, 500),
      upiId: clamp(params.userProfile.upiId, 80),
      qrImageUrl: clamp(params.userProfile.qrImageUrl, 500),
      role: 'member',
      status: 'active',
      inviteCode: code,
      totalContributed: 0,
      totalPersonalPaid: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', params.uid, 'memberships', groupId), {
      groupId,
      groupName: clamp(inviteData.groupName, 80),
      role: 'member',
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', params.uid), {
      activeGroupId: groupId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const logId = generateId('log');
    await setDoc(doc(db, 'groups', groupId, 'auditLogs', logId), {
      id: logId,
      groupId,
      actorUid: params.uid,
      actorName: clamp(params.userProfile.fullName, 80),
      action: 'MEMBER_JOINED',
      targetId: params.uid,
      details: `${clamp(params.userProfile.fullName, 80)} joined the group using invite code ${code}.`,
      createdAt: serverTimestamp(),
    });

    return groupId;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('permission')) {
      throw new Error('Unable to join group. The group may already have reached the 6-member limit.');
    }
    handleFirestoreError(err, OperationType.WRITE, `groups/${groupId}/members/${params.uid}`);
  }
}

export async function addManualFriendSlot(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  fullName: string;
  studentId?: string;
  upiId?: string;
  currentMemberCount: number;
}): Promise<void> {
  if (params.currentMemberCount >= 6) {
    throw new Error('Groups support a maximum of 6 friends.');
  }
  const memberUid = generateId('friend');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.groupId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', params.groupId, 'members', memberUid), {
      uid: memberUid,
      groupId: params.groupId,
      fullName: clamp(params.fullName, 80),
      studentId: clamp(params.studentId, 40),
      photoUrl: '',
      upiId: clamp(params.upiId, 80),
      qrImageUrl: '',
      role: 'member',
      status: 'active',
      inviteCode: '',
      totalContributed: 0,
      totalPersonalPaid: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.adminUid,
      actorName: clamp(params.adminName, 80),
      action: 'MEMBER_ADDED',
      targetId: memberUid,
      details: `Added ${clamp(params.fullName, 80)} to the group roster.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${params.groupId}/members/${memberUid}`);
  }
}

export async function removeGroupMember(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  member: GroupMember;
}): Promise<void> {
  if (params.member.uid === params.adminUid) {
    throw new Error('Group admin cannot remove themselves.');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.groupId, 'members', params.member.uid), {
      status: 'removed',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', params.groupId), {
      memberCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.adminUid,
      actorName: clamp(params.adminName, 80),
      action: 'MEMBER_REMOVED',
      targetId: params.member.uid,
      details: `Removed ${params.member.fullName} from active group members.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${params.groupId}/members/${params.member.uid}`);
  }
}

export async function createContributionCycle(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  title: string;
  description: string;
  dueDate: string;
  amountPerMember: number;
  activeMembers: GroupMember[];
}): Promise<void> {
  const cycleId = generateId('cyc');
  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'groups', params.groupId, 'cycles', cycleId), {
      id: cycleId,
      groupId: params.groupId,
      title: clamp(params.title, 100),
      description: clamp(params.description, 300),
      amountPerMember: params.amountPerMember,
      dueDate: clamp(params.dueDate, 20),
      createdByUid: params.adminUid,
      createdByName: clamp(params.adminName, 80),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const member of params.activeMembers) {
      const contribId = `${cycleId}_${member.uid}`;
      batch.set(doc(db, 'groups', params.groupId, 'contributions', contribId), {
        id: contribId,
        groupId: params.groupId,
        cycleId,
        cycleTitle: clamp(params.title, 100),
        memberUid: member.uid,
        memberName: clamp(member.fullName, 80),
        amount: params.amountPerMember,
        status: 'pending',
        transactionRefId: '',
        paymentDate: '',
        verifiedByUid: '',
        verifiedByName: '',
        rejectionReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const notifId = generateId('notif');
    batch.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
      id: notifId,
      groupId: params.groupId,
      targetUid: 'all',
      type: 'cycle_created',
      title: `New ₹${params.amountPerMember} Contribution Cycle`,
      message: `${clamp(params.title, 100)} is due by ${params.dueDate}. Scan the group recipient QR and submit your UPI reference ID.`,
      readBy: [params.adminUid],
      createdByUid: params.adminUid,
      createdAt: serverTimestamp(),
    });

    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.adminUid,
      actorName: clamp(params.adminName, 80),
      action: 'CYCLE_CREATED',
      targetId: cycleId,
      details: `Created cycle "${clamp(params.title, 100)}" (₹${params.amountPerMember} per member across ${params.activeMembers.length} members).`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${params.groupId}/cycles/${cycleId}`);
  }
}

export async function submitContributionProof(params: {
  groupId: string;
  contribution: Contribution;
  transactionRefId: string;
  paymentDate: string;
}): Promise<void> {
  const refId = clamp(params.transactionRefId, 80);
  if (refId.length < 3) {
    throw new Error('Please enter a valid UPI Transaction Reference ID (at least 3 characters).');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.groupId, 'contributions', params.contribution.id), {
      status: 'submitted',
      transactionRefId: refId,
      paymentDate: clamp(params.paymentDate, 30),
      rejectionReason: '',
      updatedAt: serverTimestamp(),
    });

    const txId = `tx_${params.contribution.id}`;
    batch.set(doc(db, 'groups', params.groupId, 'transactions', txId), {
      id: txId,
      groupId: params.groupId,
      type: 'contribution',
      paymentMode: 'upi_contribution',
      amount: params.contribution.amount,
      description: `${params.contribution.cycleTitle} — Contribution`,
      referenceId: refId,
      memberUid: params.contribution.memberUid,
      memberName: params.contribution.memberName,
      verificationStatus: 'pending',
      verifiedByUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifId = generateId('notif');
    batch.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
      id: notifId,
      groupId: params.groupId,
      targetUid: 'admin',
      type: 'pending_contribution',
      title: 'Contribution Verification Needed',
      message: `${params.contribution.memberName} submitted ₹${params.contribution.amount} for "${params.contribution.cycleTitle}" (Ref: ${refId}).`,
      readBy: [params.contribution.memberUid],
      createdByUid: params.contribution.memberUid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/contributions/${params.contribution.id}`,
    );
  }
}

export async function verifyContribution(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  contribution: Contribution;
  approve: boolean;
  rejectionReason?: string;
}): Promise<void> {
  const txId = `tx_${params.contribution.id}`;
  try {
    const existingTx = await getDoc(doc(db, 'groups', params.groupId, 'transactions', txId));
    const batch = writeBatch(db);

    if (params.approve) {
      batch.update(doc(db, 'groups', params.groupId, 'contributions', params.contribution.id), {
        status: 'paid',
        verifiedByUid: params.adminUid,
        verifiedByName: clamp(params.adminName, 80),
        rejectionReason: '',
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'groups', params.groupId), {
        totalCollected: increment(params.contribution.amount),
        availableBalance: increment(params.contribution.amount),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'groups', params.groupId, 'members', params.contribution.memberUid), {
        totalContributed: increment(params.contribution.amount),
        updatedAt: serverTimestamp(),
      });

      if (existingTx.exists() && existingTx.data().verificationStatus === 'pending') {
        batch.update(doc(db, 'groups', params.groupId, 'transactions', txId), {
          verificationStatus: 'verified',
          verifiedByUid: params.adminUid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const freshTxId = generateId('tx');
        batch.set(doc(db, 'groups', params.groupId, 'transactions', freshTxId), {
          id: freshTxId,
          groupId: params.groupId,
          type: 'contribution',
          paymentMode: 'upi_contribution',
          amount: params.contribution.amount,
          description: `${params.contribution.cycleTitle} — Contribution`,
          referenceId: params.contribution.transactionRefId || 'ADMIN_CONFIRMED',
          memberUid: params.contribution.memberUid,
          memberName: params.contribution.memberName,
          verificationStatus: 'verified',
          verifiedByUid: params.adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const notifId = generateId('notif');
      batch.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
        id: notifId,
        groupId: params.groupId,
        targetUid: params.contribution.memberUid,
        type: 'contribution_confirmed',
        title: 'Contribution Confirmed',
        message: `Your ₹${params.contribution.amount} contribution for "${params.contribution.cycleTitle}" was verified by ${params.adminName}.`,
        readBy: [params.adminUid],
        createdByUid: params.adminUid,
        createdAt: serverTimestamp(),
      });

      const logId = generateId('log');
      batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
        id: logId,
        groupId: params.groupId,
        actorUid: params.adminUid,
        actorName: clamp(params.adminName, 80),
        action: 'CONTRIBUTION_APPROVED',
        targetId: params.contribution.id,
        details: `Verified ₹${params.contribution.amount} from ${params.contribution.memberName} (${params.contribution.cycleTitle}).`,
        createdAt: serverTimestamp(),
      });
    } else {
      const reason = clamp(params.rejectionReason || 'Transaction reference could not be verified.', 200);
      batch.update(doc(db, 'groups', params.groupId, 'contributions', params.contribution.id), {
        status: 'rejected',
        verifiedByUid: params.adminUid,
        verifiedByName: clamp(params.adminName, 80),
        rejectionReason: reason,
        updatedAt: serverTimestamp(),
      });

      if (existingTx.exists() && existingTx.data().verificationStatus === 'pending') {
        batch.update(doc(db, 'groups', params.groupId, 'transactions', txId), {
          verificationStatus: 'rejected',
          verifiedByUid: params.adminUid,
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateId('log');
      batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
        id: logId,
        groupId: params.groupId,
        actorUid: params.adminUid,
        actorName: clamp(params.adminName, 80),
        action: 'CONTRIBUTION_REJECTED',
        targetId: params.contribution.id,
        details: `Rejected contribution proof from ${params.contribution.memberName}: ${reason}`,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/contributions/${params.contribution.id}`,
    );
  }
}

export async function updateGroupSettings(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  name: string;
  imageUrl: string;
  recipientUid: string;
  recipientName: string;
  recipientUpiId: string;
  recipientQrUrl: string;
  contributionAmount: number;
  lowBalanceThreshold: number;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.groupId), {
      name: clamp(params.name, 80),
      imageUrl: clamp(params.imageUrl, 500),
      recipientUid: clamp(params.recipientUid, 128),
      recipientName: clamp(params.recipientName, 80),
      recipientUpiId: clamp(params.recipientUpiId, 80),
      recipientQrUrl: clamp(params.recipientQrUrl, 500),
      contributionAmount: params.contributionAmount,
      lowBalanceThreshold: params.lowBalanceThreshold,
      updatedAt: serverTimestamp(),
    });
    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.adminUid,
      actorName: clamp(params.adminName, 80),
      action: 'GROUP_SETTINGS_UPDATED',
      targetId: params.groupId,
      details: `Updated group settings / fund recipient (${clamp(params.recipientName, 80)}, UPI: ${clamp(params.recipientUpiId, 80) || 'not set'}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${params.groupId}`);
  }
}

export async function submitBill(params: {
  groupId: string;
  submittedByUid: string;
  submittedByName: string;
  merchantName: string;
  description: string;
  billDate: string;
  totalAmount: number;
  taxAmount: number;
  fileUrl: string;
  fileType: 'image' | 'pdf' | 'manual';
  paymentMode: 'group_fund' | 'personal_paid';
  paidByUid: string;
  paidByName: string;
  splitType: 'equal' | 'unequal';
  activeMemberCount: number;
  perPersonShare: number;
  splits: BillSplitItem[];
  extractedItems: string[];
}): Promise<string> {
  const billId = generateId('bill');
  const txId = `tx_${billId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', params.groupId, 'bills', billId), {
      id: billId,
      groupId: params.groupId,
      submittedByUid: params.submittedByUid,
      submittedByName: clamp(params.submittedByName, 80),
      merchantName: clamp(params.merchantName, 100),
      description: clamp(params.description, 240),
      billDate: clamp(params.billDate, 20),
      totalAmount: params.totalAmount,
      taxAmount: params.taxAmount,
      fileUrl: clamp(params.fileUrl, 500),
      fileType: params.fileType,
      paymentMode: params.paymentMode,
      paidByUid: params.paidByUid,
      paidByName: clamp(params.paidByName, 80),
      splitType: params.splitType,
      activeMemberCount: params.activeMemberCount,
      perPersonShare: params.perPersonShare,
      splits: params.splits.slice(0, 6),
      extractedItems: params.extractedItems.slice(0, 25).map((i) => clamp(i, 120)),
      status: 'pending_approval',
      approvedByUid: '',
      approvedByName: '',
      rejectionReason: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', params.groupId, 'transactions', txId), {
      id: txId,
      groupId: params.groupId,
      type: 'expense',
      paymentMode: params.paymentMode,
      amount: params.totalAmount,
      description: `${clamp(params.merchantName, 80)} — ${clamp(params.description, 140)}`,
      referenceId: billId,
      memberUid: params.submittedByUid,
      memberName: clamp(params.submittedByName, 80),
      verificationStatus: 'pending',
      verifiedByUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifId = generateId('notif');
    batch.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
      id: notifId,
      groupId: params.groupId,
      targetUid: 'all',
      type: 'bill_uploaded',
      title: 'New Bill Uploaded for Review',
      message: `${clamp(params.submittedByName, 80)} uploaded ₹${params.totalAmount} at ${clamp(params.merchantName, 80)} (₹${params.perPersonShare}/person across ${params.activeMemberCount} friends).`,
      readBy: [params.submittedByUid],
      createdByUid: params.submittedByUid,
      createdAt: serverTimestamp(),
    });

    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.submittedByUid,
      actorName: clamp(params.submittedByName, 80),
      action: 'BILL_SUBMITTED',
      targetId: billId,
      details: `Submitted ${params.paymentMode === 'group_fund' ? 'Group Fund' : 'Personal Paid'} bill of ₹${params.totalAmount} (${clamp(params.merchantName, 80)}).`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return billId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${params.groupId}/bills/${billId}`);
  }
}

export async function reviewBill(params: {
  group: GroupData;
  adminUid: string;
  adminName: string;
  bill: Bill;
  approve: boolean;
  rejectionReason?: string;
}): Promise<void> {
  const txId = `tx_${params.bill.id}`;
  try {
    const existingTx = await getDoc(doc(db, 'groups', params.group.id, 'transactions', txId));
    const batch = writeBatch(db);

    if (params.approve) {
      batch.update(doc(db, 'groups', params.group.id, 'bills', params.bill.id), {
        status: 'approved',
        approvedByUid: params.adminUid,
        approvedByName: clamp(params.adminName, 80),
        rejectionReason: '',
        updatedAt: serverTimestamp(),
      });

      if (existingTx.exists() && existingTx.data().verificationStatus === 'pending') {
        batch.update(doc(db, 'groups', params.group.id, 'transactions', txId), {
          verificationStatus: 'verified',
          verifiedByUid: params.adminUid,
          updatedAt: serverTimestamp(),
        });
      }

      if (params.bill.paymentMode === 'group_fund') {
        batch.update(doc(db, 'groups', params.group.id), {
          totalSpent: increment(params.bill.totalAmount),
          availableBalance: increment(-params.bill.totalAmount),
          updatedAt: serverTimestamp(),
        });

        const projectedBalance = params.group.availableBalance - params.bill.totalAmount;
        if (projectedBalance <= params.group.lowBalanceThreshold) {
          const lowNotifId = generateId('notif');
          batch.set(doc(db, 'groups', params.group.id, 'notifications', lowNotifId), {
            id: lowNotifId,
            groupId: params.group.id,
            targetUid: 'all',
            type: 'low_balance',
            title: 'Low Group Fund Balance Alert',
            message: `Available group balance is now ₹${projectedBalance.toFixed(2)}, below the ₹${params.group.lowBalanceThreshold} threshold.`,
            readBy: [params.adminUid],
            createdByUid: params.adminUid,
            createdAt: serverTimestamp(),
          });
        }
      } else {
        batch.update(doc(db, 'groups', params.group.id, 'members', params.bill.paidByUid), {
          totalPersonalPaid: increment(params.bill.totalAmount),
          updatedAt: serverTimestamp(),
        });

        for (const split of params.bill.splits) {
          if (split.uid !== params.bill.paidByUid && split.shareAmount > 0) {
            const settlementId = `${params.bill.id}_${split.uid}`;
            batch.set(doc(db, 'groups', params.group.id, 'settlements', settlementId), {
              id: settlementId,
              groupId: params.group.id,
              billId: params.bill.id,
              billDescription: clamp(`${params.bill.merchantName}: ${params.bill.description}`, 200),
              fromUid: split.uid,
              fromName: clamp(split.name, 80),
              toUid: params.bill.paidByUid,
              toName: clamp(params.bill.paidByName, 80),
              amount: split.shareAmount,
              status: 'owed',
              transactionRefId: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      const notifId = generateId('notif');
      batch.set(doc(db, 'groups', params.group.id, 'notifications', notifId), {
        id: notifId,
        groupId: params.group.id,
        targetUid: 'all',
        type: params.bill.paymentMode === 'group_fund' ? 'expense_approved' : 'bill_split',
        title:
          params.bill.paymentMode === 'group_fund'
            ? 'Group Fund Expense Approved'
            : 'Personal Bill Split Active',
        message:
          params.bill.paymentMode === 'group_fund'
            ? `₹${params.bill.totalAmount} for "${params.bill.merchantName}" was approved and deducted from the group fund.`
            : `₹${params.bill.totalAmount} paid by ${params.bill.paidByName} is split at ₹${params.bill.perPersonShare}/friend.`,
        readBy: [params.adminUid],
        createdByUid: params.adminUid,
        createdAt: serverTimestamp(),
      });

      const logId = generateId('log');
      batch.set(doc(db, 'groups', params.group.id, 'auditLogs', logId), {
        id: logId,
        groupId: params.group.id,
        actorUid: params.adminUid,
        actorName: clamp(params.adminName, 80),
        action: 'BILL_APPROVED',
        targetId: params.bill.id,
        details: `Approved ₹${params.bill.totalAmount} (${params.bill.paymentMode}) bill from ${params.bill.merchantName}.`,
        createdAt: serverTimestamp(),
      });
    } else {
      const reason = clamp(params.rejectionReason || 'Bill details did not match receipt.', 200);
      batch.update(doc(db, 'groups', params.group.id, 'bills', params.bill.id), {
        status: 'rejected',
        approvedByUid: params.adminUid,
        approvedByName: clamp(params.adminName, 80),
        rejectionReason: reason,
        updatedAt: serverTimestamp(),
      });

      if (existingTx.exists() && existingTx.data().verificationStatus === 'pending') {
        batch.update(doc(db, 'groups', params.group.id, 'transactions', txId), {
          verificationStatus: 'rejected',
          verifiedByUid: params.adminUid,
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateId('log');
      batch.set(doc(db, 'groups', params.group.id, 'auditLogs', logId), {
        id: logId,
        groupId: params.group.id,
        actorUid: params.adminUid,
        actorName: clamp(params.adminName, 80),
        action: 'BILL_REJECTED',
        targetId: params.bill.id,
        details: `Rejected bill ${params.bill.merchantName} (₹${params.bill.totalAmount}): ${reason}`,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${params.group.id}/bills/${params.bill.id}`);
  }
}

export async function markSettlementPaid(params: {
  groupId: string;
  settlement: Settlement;
  transactionRefId: string;
}): Promise<void> {
  const refId = clamp(params.transactionRefId, 80);
  if (refId.length < 3) {
    throw new Error('Enter a valid UPI reference ID (minimum 3 characters).');
  }
  try {
    await updateDoc(doc(db, 'groups', params.groupId, 'settlements', params.settlement.id), {
      status: 'marked_paid',
      transactionRefId: refId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/settlements/${params.settlement.id}`,
    );
  }
}

export async function confirmSettlement(params: {
  groupId: string;
  actorUid: string;
  actorName: string;
  settlement: Settlement;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.groupId, 'settlements', params.settlement.id), {
      status: 'settled',
      updatedAt: serverTimestamp(),
    });
    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.actorUid,
      actorName: clamp(params.actorName, 80),
      action: 'SETTLEMENT_CONFIRMED',
      targetId: params.settlement.id,
      details: `Confirmed ₹${params.settlement.amount} reimbursement from ${params.settlement.fromName} to ${params.settlement.toName}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/settlements/${params.settlement.id}`,
    );
  }
}

export async function markNotificationRead(params: {
  groupId: string;
  notification: AppNotification;
  uid: string;
}): Promise<void> {
  if (params.notification.readBy.includes(params.uid)) return;
  const nextRead = [...params.notification.readBy, params.uid].slice(0, 6);
  try {
    await updateDoc(doc(db, 'groups', params.groupId, 'notifications', params.notification.id), {
      readBy: nextRead,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/notifications/${params.notification.id}`,
    );
  }
}

export async function leaveGroup(uid: string, groupId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'memberships', groupId));
    await updateDoc(doc(db, 'users', uid), {
      activeGroupId: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/memberships/${groupId}`);
  }
}

export async function fetchGroupAuditLogs(groupId: string): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'groups', groupId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `groups/${groupId}/auditLogs`);
  }
}

export async function saveGroupPaymentSettings(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  receiverUid: string;
  receiverName: string;
  receiverUpiId: string;
  groupName: string;
  paymentDescription: string;
  defaultContributionAmount: number;
  accountStatus: 'active' | 'paused';
}): Promise<void> {
  const cleanUpi = clamp(params.receiverUpiId, 80);
  if (cleanUpi && !isValidUpiId(cleanUpi)) {
    throw new Error('Enter a valid UPI ID (e.g. treasurer@okicici or 9876543210@ybl).');
  }
  if (params.accountStatus === 'active' && !cleanUpi) {
    throw new Error('Receiver UPI ID is required when Payment Account Status is Active.');
  }

  const settingRef = doc(db, 'groups', params.groupId, 'group_payment_settings', 'default');
  try {
    const existingSnap = await getDoc(settingRef);
    const batch = writeBatch(db);

    if (!existingSnap.exists()) {
      batch.set(settingRef, {
        id: 'default',
        groupId: params.groupId,
        receiverUid: clamp(params.receiverUid || params.adminUid, 128),
        receiverName: clamp(params.receiverName || params.adminName, 80),
        receiverUpiId: cleanUpi,
        groupName: clamp(params.groupName, 80),
        paymentDescription: clamp(params.paymentDescription || 'FRIENDLY_CONTRIBUTION', 120),
        defaultContributionAmount: Math.max(1, Number(params.defaultContributionAmount) || 50),
        accountStatus: params.accountStatus,
        updatedByUid: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(settingRef, {
        receiverUid: clamp(params.receiverUid || params.adminUid, 128),
        receiverName: clamp(params.receiverName || params.adminName, 80),
        receiverUpiId: cleanUpi,
        groupName: clamp(params.groupName, 80),
        paymentDescription: clamp(params.paymentDescription || 'FRIENDLY_CONTRIBUTION', 120),
        defaultContributionAmount: Math.max(1, Number(params.defaultContributionAmount) || 50),
        accountStatus: params.accountStatus,
        updatedByUid: params.adminUid,
        updatedAt: serverTimestamp(),
      });
    }

    // Sync group root document so all group screens share the exact receiver details
    batch.update(doc(db, 'groups', params.groupId), {
      name: clamp(params.groupName, 80),
      recipientUid: clamp(params.receiverUid || params.adminUid, 128),
      recipientName: clamp(params.receiverName || params.adminName, 80),
      recipientUpiId: cleanUpi,
      contributionAmount: Math.max(1, Number(params.defaultContributionAmount) || 50),
      updatedAt: serverTimestamp(),
    });

    const logId = generateId('log');
    batch.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
      id: logId,
      groupId: params.groupId,
      actorUid: params.adminUid,
      actorName: clamp(params.adminName, 80),
      action: 'PAYMENT_SETTINGS_UPDATED',
      targetId: 'default',
      details: `Updated UPI payment settings: ${clamp(params.receiverName, 80)} (${cleanUpi || 'unset'}), ₹${params.defaultContributionAmount}, status: ${params.accountStatus}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `groups/${params.groupId}/group_payment_settings/default`,
    );
  }
}

export async function fetchGroupPaymentSettings(groupId: string): Promise<GroupPaymentSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'groups', groupId, 'group_payment_settings', 'default'));
    return snap.exists() ? (snap.data() as GroupPaymentSettings) : null;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `groups/${groupId}/group_payment_settings/default`,
    );
  }
}

export async function initiateUpiPaymentRequest(params: {
  groupId: string;
  memberId: string;
  memberName: string;
  studentId: string;
  targetType: 'contribution' | 'settlement';
  contributionId: string;
  cycleTitle: string;
  amount: number;
  receiverUid: string;
  receiverName: string;
  receiverUpiId: string;
  upiUri: string;
}): Promise<string> {
  const paymentId = generateId('pay');
  const payRef = doc(db, 'groups', params.groupId, 'payment_requests', paymentId);

  try {
    const batch = writeBatch(db);
    batch.set(payRef, {
      id: paymentId,
      groupId: params.groupId,
      memberId: params.memberId,
      memberName: clamp(params.memberName, 80),
      studentId: clamp(params.studentId, 40),
      targetType: params.targetType,
      contributionId: params.contributionId,
      cycleTitle: clamp(params.cycleTitle, 200),
      amount: params.amount,
      receiverUid: clamp(params.receiverUid, 128),
      receiverName: clamp(params.receiverName, 80),
      receiverUpiId: clamp(params.receiverUpiId, 80),
      upiUri: clamp(params.upiUri, 500),
      utrReference: '',
      screenshotUrl: '',
      paymentDate: '',
      paymentStatus: 'payment_initiated',
      verifiedAt: '',
      verifiedBy: '',
      verifiedByName: '',
      rejectionReason: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.targetType === 'contribution') {
      const contribRef = doc(db, 'groups', params.groupId, 'contributions', params.contributionId);
      const contribSnap = await getDoc(contribRef);
      if (contribSnap.exists()) {
        const currentStatus = (contribSnap.data() as Contribution).status;
        if (['pending', 'rejected', 'failed'].includes(currentStatus)) {
          batch.update(contribRef, {
            status: 'payment_initiated',
            transactionRefId: '',
            paymentDate: '',
            rejectionReason: '',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    await batch.commit();
    return paymentId;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `groups/${params.groupId}/payment_requests/${paymentId}`,
    );
  }
}

export async function submitUpiPaymentConfirmation(params: {
  groupId: string;
  existingPaymentId?: string;
  memberId: string;
  memberName: string;
  studentId: string;
  targetType: 'contribution' | 'settlement';
  contributionId: string;
  cycleTitle: string;
  amount: number;
  receiverUid: string;
  receiverName: string;
  receiverUpiId: string;
  upiUri: string;
  utrReference: string;
  screenshotUrl?: string;
  paymentDate: string;
}): Promise<string> {
  const utrCheck = validateUtrReference(params.utrReference);
  if (!utrCheck.valid) {
    throw new Error(utrCheck.error || 'Invalid UTR reference.');
  }

  const utrKey = toUtrIndexKey(utrCheck.cleaned);
  const paymentId = params.existingPaymentId || generateId('pay');
  const payRef = doc(db, 'groups', params.groupId, 'payment_requests', paymentId);
  const utrRef = doc(db, 'groups', params.groupId, 'utr_index', utrKey);
  const targetRef =
    params.targetType === 'contribution'
      ? doc(db, 'groups', params.groupId, 'contributions', params.contributionId)
      : doc(db, 'groups', params.groupId, 'settlements', params.contributionId);
  const txId =
    params.targetType === 'contribution' ? `tx_${params.contributionId}` : `tx_${paymentId}`;
  const txRef = doc(db, 'groups', params.groupId, 'transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [utrSnap, paySnap, targetSnap, existingTxSnap] = await Promise.all([
        tx.get(utrRef),
        tx.get(payRef),
        tx.get(targetRef),
        tx.get(txRef),
      ]);

      if (utrSnap.exists()) {
        throw new Error(
          `UTR ${utrCheck.cleaned} has already been submitted in this group. Duplicate UTR submissions are blocked.`,
        );
      }

      if (!targetSnap.exists()) {
        throw new Error('Target contribution or settlement record could not be found.');
      }

      const targetData = targetSnap.data() as {
        status?: string;
        amount?: number;
        memberUid?: string;
        fromUid?: string;
      };
      const authoritativeAmount = Number(targetData.amount || 0);
      if (authoritativeAmount <= 0) {
        throw new Error('Invalid payment amount on record.');
      }

      if (params.targetType === 'contribution' && targetData.status === 'paid') {
        throw new Error('This contribution is already verified and paid.');
      }
      if (params.targetType === 'settlement' && targetData.status === 'settled') {
        throw new Error('This bill settlement is already settled.');
      }

      if (paySnap.exists()) {
        const payData = paySnap.data() as PaymentRequest;
        if (payData.paymentStatus === 'verified') {
          throw new Error('This payment request is already verified.');
        }
        tx.update(payRef, {
          paymentStatus: 'awaiting_verification',
          utrReference: utrCheck.cleaned,
          screenshotUrl: clamp(params.screenshotUrl, 500),
          paymentDate: clamp(params.paymentDate, 30),
          rejectionReason: '',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(payRef, {
          id: paymentId,
          groupId: params.groupId,
          memberId: params.memberId,
          memberName: clamp(params.memberName, 80),
          studentId: clamp(params.studentId, 40),
          targetType: params.targetType,
          contributionId: params.contributionId,
          cycleTitle: clamp(params.cycleTitle, 200),
          amount: authoritativeAmount,
          receiverUid: clamp(params.receiverUid, 128),
          receiverName: clamp(params.receiverName, 80),
          receiverUpiId: clamp(params.receiverUpiId, 80),
          upiUri: clamp(params.upiUri, 500),
          utrReference: utrCheck.cleaned,
          screenshotUrl: clamp(params.screenshotUrl, 500),
          paymentDate: clamp(params.paymentDate, 30),
          paymentStatus: 'awaiting_verification',
          verifiedAt: '',
          verifiedBy: '',
          verifiedByName: '',
          rejectionReason: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(utrRef, {
        utrKey,
        paymentId,
        memberId: params.memberId,
        amount: authoritativeAmount,
        createdAt: serverTimestamp(),
      });

      if (params.targetType === 'contribution') {
        tx.update(targetRef, {
          status: 'awaiting_verification',
          transactionRefId: utrCheck.cleaned,
          paymentDate: clamp(params.paymentDate, 30),
          rejectionReason: '',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(targetRef, {
          status: 'marked_paid',
          transactionRefId: utrCheck.cleaned,
          updatedAt: serverTimestamp(),
        });
      }

      if (!existingTxSnap.exists()) {
        tx.set(txRef, {
          id: txId,
          groupId: params.groupId,
          type: params.targetType === 'contribution' ? 'contribution' : 'refund',
          paymentMode: params.targetType === 'contribution' ? 'upi_contribution' : 'personal_paid',
          amount: authoritativeAmount,
          description: clamp(
            params.targetType === 'contribution'
              ? `${params.cycleTitle} — UPI Contribution`
              : `${params.cycleTitle} — Split Reimbursement`,
            240,
          ),
          referenceId: utrCheck.cleaned,
          memberUid: params.memberId,
          memberName: clamp(params.memberName, 80),
          verificationStatus: 'pending',
          verifiedByUid: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const notifId = generateId('notif');
      tx.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
        id: notifId,
        groupId: params.groupId,
        targetUid: 'admin',
        type: 'payment_submitted',
        title: 'UPI Payment Verification Needed',
        message: `${clamp(params.memberName, 80)} submitted ₹${authoritativeAmount} for "${clamp(params.cycleTitle, 100)}" (UTR: ${utrCheck.cleaned}).`,
        readBy: [params.memberId],
        createdByUid: params.memberId,
        createdAt: serverTimestamp(),
      });

      const logId = generateId('log');
      tx.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
        id: logId,
        groupId: params.groupId,
        actorUid: params.memberId,
        actorName: clamp(params.memberName, 80),
        action: 'UPI_PAYMENT_SUBMITTED',
        targetId: paymentId,
        details: `Submitted UTR ${utrCheck.cleaned} for ₹${authoritativeAmount} (${clamp(params.cycleTitle, 120)}) to ${clamp(params.receiverUpiId, 80)}.`,
        createdAt: serverTimestamp(),
      });
    });

    return paymentId;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already been submitted')) {
      throw err;
    }
    if (err instanceof Error && err.message.includes('already verified')) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `groups/${params.groupId}/payment_requests/${paymentId}`,
    );
  }
}

export async function verifyUpiPaymentRequest(params: {
  groupId: string;
  adminUid: string;
  adminName: string;
  paymentRequest: PaymentRequest;
  approve: boolean;
  rejectionReason?: string;
}): Promise<void> {
  const payRef = doc(db, 'groups', params.groupId, 'payment_requests', params.paymentRequest.id);
  const isContribution = params.paymentRequest.targetType === 'contribution';
  const targetRef = isContribution
    ? doc(db, 'groups', params.groupId, 'contributions', params.paymentRequest.contributionId)
    : doc(db, 'groups', params.groupId, 'settlements', params.paymentRequest.contributionId);
  const groupRef = doc(db, 'groups', params.groupId);
  const memberRef = doc(db, 'groups', params.groupId, 'members', params.paymentRequest.memberId);
  const txId = isContribution
    ? `tx_${params.paymentRequest.contributionId}`
    : `tx_${params.paymentRequest.id}`;
  const txRef = doc(db, 'groups', params.groupId, 'transactions', txId);

  if (!params.approve && !clamp(params.rejectionReason, 200)) {
    throw new Error('Please provide a reason before rejecting this payment.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const [paySnap, targetSnap, existingTxSnap] = await Promise.all([
        tx.get(payRef),
        tx.get(targetRef),
        tx.get(txRef),
      ]);

      if (!paySnap.exists()) {
        throw new Error('Payment request no longer exists.');
      }

      const freshPay = paySnap.data() as PaymentRequest;
      if (freshPay.paymentStatus === 'verified') {
        throw new Error('Duplicate approval blocked: this payment has already been verified.');
      }

      const nowIso = new Date().toISOString();

      if (params.approve) {
        if (targetSnap.exists()) {
          const tData = targetSnap.data() as { status?: string };
          if (isContribution && tData.status === 'paid') {
            throw new Error('Duplicate approval blocked: this contribution is already Paid.');
          }
          if (!isContribution && tData.status === 'settled') {
            throw new Error('Duplicate approval blocked: this settlement is already Settled.');
          }
        }

        tx.update(payRef, {
          paymentStatus: 'verified',
          verifiedAt: nowIso,
          verifiedBy: params.adminUid,
          verifiedByName: clamp(params.adminName, 80),
          rejectionReason: '',
          updatedAt: serverTimestamp(),
        });

        if (isContribution) {
          if (targetSnap.exists()) {
            tx.update(targetRef, {
              status: 'paid',
              verifiedByUid: params.adminUid,
              verifiedByName: clamp(params.adminName, 80),
              rejectionReason: '',
              updatedAt: serverTimestamp(),
            });
          }

          tx.update(groupRef, {
            totalCollected: increment(freshPay.amount),
            availableBalance: increment(freshPay.amount),
            updatedAt: serverTimestamp(),
          });

          tx.update(memberRef, {
            totalContributed: increment(freshPay.amount),
            updatedAt: serverTimestamp(),
          });
        } else if (targetSnap.exists()) {
          tx.update(targetRef, {
            status: 'settled',
            updatedAt: serverTimestamp(),
          });
        }

        if (existingTxSnap.exists()) {
          if (existingTxSnap.data().verificationStatus !== 'verified') {
            tx.update(txRef, {
              verificationStatus: 'verified',
              verifiedByUid: params.adminUid,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          tx.set(txRef, {
            id: txId,
            groupId: params.groupId,
            type: isContribution ? 'contribution' : 'refund',
            paymentMode: isContribution ? 'upi_contribution' : 'personal_paid',
            amount: freshPay.amount,
            description: clamp(
              isContribution
                ? `${freshPay.cycleTitle} — UPI Contribution`
                : `${freshPay.cycleTitle} — Split Reimbursement`,
              240,
            ),
            referenceId: freshPay.utrReference || freshPay.id,
            memberUid: freshPay.memberId,
            memberName: freshPay.memberName,
            verificationStatus: 'verified',
            verifiedByUid: params.adminUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const notifId = generateId('notif');
        tx.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
          id: notifId,
          groupId: params.groupId,
          targetUid: freshPay.memberId,
          type: 'contribution_confirmed',
          title: 'UPI Payment Approved',
          message: `Your ₹${freshPay.amount} payment (UTR: ${freshPay.utrReference || 'verified'}) for "${clamp(freshPay.cycleTitle, 80)}" was verified by ${clamp(params.adminName, 60)}.`,
          readBy: [params.adminUid],
          createdByUid: params.adminUid,
          createdAt: serverTimestamp(),
        });

        const logId = generateId('log');
        tx.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
          id: logId,
          groupId: params.groupId,
          actorUid: params.adminUid,
          actorName: clamp(params.adminName, 80),
          action: 'PAYMENT_APPROVED',
          targetId: freshPay.id,
          details: `Verified ₹${freshPay.amount} from ${freshPay.memberName} (UTR: ${freshPay.utrReference}) for ${freshPay.cycleTitle}.`,
          createdAt: serverTimestamp(),
        });
      } else {
        const reason = clamp(params.rejectionReason, 200);
        tx.update(payRef, {
          paymentStatus: 'rejected',
          verifiedAt: nowIso,
          verifiedBy: params.adminUid,
          verifiedByName: clamp(params.adminName, 80),
          rejectionReason: reason,
          updatedAt: serverTimestamp(),
        });

        if (isContribution && targetSnap.exists()) {
          // Keep the contribution pending so member can retry with a valid UTR
          tx.update(targetRef, {
            status: 'pending',
            verifiedByUid: params.adminUid,
            verifiedByName: clamp(params.adminName, 80),
            rejectionReason: reason,
            updatedAt: serverTimestamp(),
          });
        } else if (!isContribution && targetSnap.exists()) {
          tx.update(targetRef, {
            status: 'owed',
            updatedAt: serverTimestamp(),
          });
        }

        if (existingTxSnap.exists() && existingTxSnap.data().verificationStatus === 'pending') {
          tx.update(txRef, {
            verificationStatus: 'rejected',
            verifiedByUid: params.adminUid,
            updatedAt: serverTimestamp(),
          });
        }

        const notifId = generateId('notif');
        tx.set(doc(db, 'groups', params.groupId, 'notifications', notifId), {
          id: notifId,
          groupId: params.groupId,
          targetUid: freshPay.memberId,
          type: 'payment_rejected',
          title: 'Payment Rejected — Retry Required',
          message: `Your ₹${freshPay.amount} payment (UTR: ${freshPay.utrReference || 'N/A'}) was rejected: ${reason}`,
          readBy: [params.adminUid],
          createdByUid: params.adminUid,
          createdAt: serverTimestamp(),
        });

        const logId = generateId('log');
        tx.set(doc(db, 'groups', params.groupId, 'auditLogs', logId), {
          id: logId,
          groupId: params.groupId,
          actorUid: params.adminUid,
          actorName: clamp(params.adminName, 80),
          action: 'PAYMENT_REJECTED',
          targetId: freshPay.id,
          details: `Rejected payment ${freshPay.id} from ${freshPay.memberName}: ${reason}`,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Duplicate approval blocked')) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/payment_requests/${params.paymentRequest.id}`,
    );
  }
}

export async function markUpiPaymentFailed(params: {
  groupId: string;
  paymentId: string;
  targetType: 'contribution' | 'settlement';
  contributionId: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.groupId, 'payment_requests', params.paymentId), {
      paymentStatus: 'failed',
      updatedAt: serverTimestamp(),
    });
    if (params.targetType === 'contribution') {
      batch.update(doc(db, 'groups', params.groupId, 'contributions', params.contributionId), {
        status: 'failed',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `groups/${params.groupId}/payment_requests/${params.paymentId}`,
    );
  }
}
