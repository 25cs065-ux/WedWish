import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { prepareInvitationOnServer, verifyInvitationAcceptanceOnServer } from '../lib/api';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import {
  VALIDATION_RULES,
  type PartnerInvitation,
  type UserProfile,
  type Wedding,
} from '../types/wedwish';

function assertDbReady(): void {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase Firestore is not configured yet.');
  }
}

export async function createPartnerInvitation(
  wedding: Wedding,
  inviter: User,
): Promise<PartnerInvitation> {
  assertDbReady();
  if (inviter.isAnonymous) {
    throw new Error('Only authenticated couple members can invite a partner.');
  }
  if (wedding.memberIds.length >= VALIDATION_RULES.MAX_WEDDING_MEMBERS) {
    throw new Error('Both partners are already connected to this wedding.');
  }

  const prepared = await prepareInvitationOnServer({
    weddingId: wedding.weddingId,
    partner1Name: wedding.partner1Name,
    partner2Name: wedding.partner2Name,
    weddingDate: wedding.weddingDate,
  });

  const invitedByName = (inviter.displayName || wedding.partner1Name)
    .trim()
    .slice(0, VALIDATION_RULES.DISPLAY_NAME_MAX);
  const expiresAt = Timestamp.fromMillis(prepared.expiresAtMs);
  const path = `partnerInvitations/${prepared.token}`;

  const payload = {
    invitationId: prepared.invitationId,
    weddingId: wedding.weddingId,
    partner1Name: wedding.partner1Name,
    partner2Name: wedding.partner2Name,
    weddingDate: wedding.weddingDate,
    invitedBy: inviter.uid,
    invitedByName,
    token: prepared.token,
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    expiresAt,
  };

  try {
    await setDoc(doc(db, 'partnerInvitations', prepared.token), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    invitationId: prepared.invitationId,
    weddingId: wedding.weddingId,
    partner1Name: wedding.partner1Name,
    partner2Name: wedding.partner2Name,
    weddingDate: wedding.weddingDate,
    invitedBy: inviter.uid,
    invitedByName,
    token: prepared.token,
    status: 'pending',
    expiresAt,
  };
}

export async function getWeddingInvitationsForCreator(
  weddingId: string,
  creatorUid: string,
): Promise<PartnerInvitation[]> {
  assertDbReady();
  const path = 'partnerInvitations';
  try {
    const q = query(
      collection(db, path),
      where('invitedBy', '==', creatorUid),
      limit(25),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((docSnap) => docSnap.data() as PartnerInvitation)
      .filter((inv) => inv.weddingId === weddingId)
      .sort((a, b) => {
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function revokePartnerInvitation(token: string): Promise<void> {
  assertDbReady();
  const path = `partnerInvitations/${token}`;
  try {
    await updateDoc(doc(db, 'partnerInvitations', token), {
      status: 'revoked',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getPartnerInvitationByToken(token: string): Promise<PartnerInvitation | null> {
  assertDbReady();
  const cleanToken = token.trim();
  if (
    cleanToken.length < VALIDATION_RULES.TOKEN_MIN ||
    cleanToken.length > VALIDATION_RULES.TOKEN_MAX ||
    !VALIDATION_RULES.ID_PATTERN.test(cleanToken)
  ) {
    return null;
  }

  const path = `partnerInvitations/${cleanToken}`;
  try {
    const snap = await getDoc(doc(db, 'partnerInvitations', cleanToken));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as PartnerInvitation;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function acceptPartnerInvitation(
  invitation: PartnerInvitation,
  acceptingUser: User,
  profile: UserProfile | null,
): Promise<string> {
  assertDbReady();
  if (acceptingUser.isAnonymous || !acceptingUser.emailVerified) {
    throw new Error('Please sign in with a verified Google account to accept this partner invitation.');
  }
  if (invitation.status !== 'pending') {
    throw new Error('This partner invitation has already been used or revoked.');
  }
  const expiresAtMs = invitation.expiresAt.toMillis();
  if (expiresAtMs <= Date.now()) {
    throw new Error('This partner invitation has expired. Ask your partner to create a new link.');
  }
  if (invitation.invitedBy === acceptingUser.uid) {
    throw new Error(
      'You are signed in as the partner who created this invitation. Please share this link with your partner.',
    );
  }

  // Server-side verification of Firebase ID token, expiry, and inviter separation.
  await verifyInvitationAcceptanceOnServer({
    token: invitation.token,
    invitedBy: invitation.invitedBy,
    expiresAtMs,
  });

  const now = serverTimestamp();
  const partner2DisplayName = (acceptingUser.displayName || invitation.partner2Name)
    .trim()
    .slice(0, VALIDATION_RULES.DISPLAY_NAME_MAX);

  const currentWeddingIds = Array.isArray(profile?.weddingIds) ? profile.weddingIds : [];
  const nextWeddingIds = Array.from(new Set([...currentWeddingIds, invitation.weddingId])).slice(
    0,
    VALIDATION_RULES.MAX_USER_WEDDINGS,
  );

  // Atomic batch enforces single-use token consumption & synchronized wedding membership.
  const batch = writeBatch(db);
  batch.update(doc(db, 'partnerInvitations', invitation.token), {
    status: 'accepted',
    acceptedBy: acceptingUser.uid,
    acceptedAt: now,
  });
  batch.update(doc(db, 'weddings', invitation.weddingId), {
    partnerUid: acceptingUser.uid,
    memberIds: [invitation.invitedBy, acceptingUser.uid],
    acceptedInvitationToken: invitation.token,
    partner2DisplayName,
    updatedAt: now,
  });
  batch.update(doc(db, 'users', acceptingUser.uid), {
    weddingIds: nextWeddingIds,
    role: 'partner',
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `partnerInvitations/${invitation.token}`);
  }

  return invitation.weddingId;
}
