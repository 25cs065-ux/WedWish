import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { prepareWeddingOnServer } from '../lib/api';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import {
  VALIDATION_RULES,
  type CreateWeddingInput,
  type GuestRecord,
  type UserProfile,
  type Wedding,
} from '../types/wedwish';

function assertDbReady(): void {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase Firestore is not configured yet.');
  }
}

export function validateWeddingFormInput(input: CreateWeddingInput): string | null {
  const p1 = input.partner1Name.trim();
  const p2 = input.partner2Name.trim();
  const date = input.weddingDate.trim();
  const upi = (input.upiId || '').trim();

  if (p1.length < VALIDATION_RULES.NAME_MIN || p1.length > VALIDATION_RULES.NAME_MAX) {
    return 'Please enter Partner 1 name (1–80 characters).';
  }
  if (p2.length < VALIDATION_RULES.NAME_MIN || p2.length > VALIDATION_RULES.NAME_MAX) {
    return 'Please enter Partner 2 name (1–80 characters).';
  }
  if (!VALIDATION_RULES.DATE_PATTERN.test(date)) {
    return 'Please select a valid wedding date.';
  }
  if (upi.length > VALIDATION_RULES.UPI_MAX || !VALIDATION_RULES.UPI_PATTERN.test(upi)) {
    return 'Please enter a valid UPI ID (for example, name@okhdfcbank) or leave it blank.';
  }
  return null;
}

export async function getWeddingById(weddingId: string): Promise<Wedding | null> {
  assertDbReady();
  const path = `weddings/${weddingId}`;
  try {
    const snap = await getDoc(doc(db, 'weddings', weddingId));
    if (!snap.exists()) return null;
    return snap.data() as Wedding;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getUserWeddings(uid: string): Promise<Wedding[]> {
  assertDbReady();
  const path = 'weddings';
  try {
    const weddingsCollection = collection(db, path);
    const createdQuery = query(weddingsCollection, where('createdBy', '==', uid), limit(10));
    const partnerQuery = query(weddingsCollection, where('partnerUid', '==', uid), limit(10));

    const [createdSnap, partnerSnap] = await Promise.all([
      getDocs(createdQuery),
      getDocs(partnerQuery),
    ]);

    const byId = new Map<string, Wedding>();
    for (const docSnap of createdSnap.docs) {
      const data = docSnap.data() as Wedding;
      byId.set(data.weddingId || docSnap.id, data);
    }
    for (const docSnap of partnerSnap.docs) {
      const data = docSnap.data() as Wedding;
      byId.set(data.weddingId || docSnap.id, data);
    }

    return Array.from(byId.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createWeddingSpace(
  user: User,
  profile: UserProfile | null,
  input: CreateWeddingInput,
): Promise<Wedding> {
  assertDbReady();
  if (user.isAnonymous) {
    throw new Error('Please sign in with Google to create a wedding space.');
  }

  const validationError = validateWeddingFormInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  // Prevent accidental duplicate wedding creation for the same account.
  const existingWeddings = await getUserWeddings(user.uid);
  const existingActive = existingWeddings.find((w) => w.status === 'active');
  if (existingActive) {
    throw new Error(
      `You already have an active wedding space (${existingActive.partner1Name} & ${existingActive.partner2Name}).`,
    );
  }

  // Validate inputs and generate collision-resistant IDs on the Node.js backend.
  const prepared = await prepareWeddingOnServer({
    partner1Name: input.partner1Name.trim(),
    partner2Name: input.partner2Name.trim(),
    weddingDate: input.weddingDate.trim(),
    upiId: (input.upiId || '').trim(),
  });

  const creatorDisplayName = (user.displayName || prepared.partner1Name)
    .trim()
    .slice(0, VALIDATION_RULES.DISPLAY_NAME_MAX);

  const batch = writeBatch(db);
  const weddingRef = doc(db, 'weddings', prepared.weddingId);
  const directoryByIdRef = doc(db, 'weddingDirectory', prepared.weddingId);
  const directoryByCodeRef = doc(db, 'weddingDirectory', prepared.invitationCode);
  const userRef = doc(db, 'users', user.uid);

  const now = serverTimestamp();

  batch.set(weddingRef, {
    weddingId: prepared.weddingId,
    partner1Name: prepared.partner1Name,
    partner2Name: prepared.partner2Name,
    weddingDate: prepared.weddingDate,
    invitationCode: prepared.invitationCode,
    upiId: prepared.upiId,
    createdBy: user.uid,
    partnerUid: '',
    memberIds: [user.uid],
    partner1DisplayName: creatorDisplayName,
    settings: {
      hideReservedGifts: true,
    },
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });

  const directoryBase = {
    weddingId: prepared.weddingId,
    invitationCode: prepared.invitationCode,
    partner1Name: prepared.partner1Name,
    partner2Name: prepared.partner2Name,
    weddingDate: prepared.weddingDate,
    createdBy: user.uid,
    status: 'active',
    createdAt: now,
  };

  batch.set(directoryByIdRef, {
    ...directoryBase,
    lookupKey: prepared.weddingId,
  });

  if (prepared.invitationCode !== prepared.weddingId) {
    batch.set(directoryByCodeRef, {
      ...directoryBase,
      lookupKey: prepared.invitationCode,
    });
  }

  const currentWeddingIds = Array.isArray(profile?.weddingIds) ? profile.weddingIds : [];
  const nextWeddingIds = Array.from(new Set([...currentWeddingIds, prepared.weddingId])).slice(
    0,
    VALIDATION_RULES.MAX_USER_WEDDINGS,
  );

  batch.update(userRef, {
    weddingIds: nextWeddingIds,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `weddings/${prepared.weddingId}`);
  }

  return {
    weddingId: prepared.weddingId,
    partner1Name: prepared.partner1Name,
    partner2Name: prepared.partner2Name,
    weddingDate: prepared.weddingDate,
    invitationCode: prepared.invitationCode,
    upiId: prepared.upiId,
    createdBy: user.uid,
    partnerUid: '',
    memberIds: [user.uid],
    partner1DisplayName: creatorDisplayName,
    settings: {
      hideReservedGifts: true,
    },
    status: 'active',
  };
}

export async function updateWeddingUpiId(weddingId: string, rawUpiId: string): Promise<void> {
  assertDbReady();
  const upiId = rawUpiId.trim();
  if (upiId.length > VALIDATION_RULES.UPI_MAX || !VALIDATION_RULES.UPI_PATTERN.test(upiId)) {
    throw new Error('Please enter a valid UPI ID (for example, couple@okicici) or leave it blank.');
  }

  const path = `weddings/${weddingId}`;
  try {
    await updateDoc(doc(db, 'weddings', weddingId), {
      upiId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToWedding(
  weddingId: string,
  onData: (wedding: Wedding | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  assertDbReady();
  const path = `weddings/${weddingId}`;
  return onSnapshot(
    doc(db, 'weddings', weddingId),
    (snapshot) => {
      onData(snapshot.exists() ? (snapshot.data() as Wedding) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToWeddingGuests(
  weddingId: string,
  onData: (guests: GuestRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  assertDbReady();
  const path = `weddings/${weddingId}/guests`;
  const guestsQuery = query(
    collection(db, 'weddings', weddingId, 'guests'),
    orderBy('joinedAt', 'desc'),
    limit(150),
  );

  return onSnapshot(
    guestsQuery,
    (snapshot) => {
      const records = snapshot.docs.map((docSnap) => docSnap.data() as GuestRecord);
      onData(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}
