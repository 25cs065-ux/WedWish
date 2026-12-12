import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { fetchDemoSessionMe, logoutDemoSession, verifyGuestSessionOnServer } from '../lib/api';
import { auth, db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import { signInGuestAnonymously, signOutCurrentUser } from './authService';
import {
  DEMO_COUPLE_CLAIM_KEY,
  normalizeLookupCode,
  VALIDATION_RULES,
  type GuestRecord,
  type WeddingDirectoryEntry,
} from '../types/wedwish';

function assertDbReady(): void {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase Firestore is not configured yet.');
  }
}

export async function lookupWeddingForGuest(rawCode: string): Promise<WeddingDirectoryEntry | null> {
  assertDbReady();
  const lookupKey = normalizeLookupCode(rawCode);
  if (
    lookupKey.length < VALIDATION_RULES.WEDDING_ID_MIN ||
    lookupKey.length > VALIDATION_RULES.WEDDING_ID_MAX ||
    !VALIDATION_RULES.ID_PATTERN.test(lookupKey)
  ) {
    return null;
  }

  const path = `weddingDirectory/${lookupKey}`;
  try {
    const snap = await getDoc(doc(db, 'weddingDirectory', lookupKey));
    if (!snap.exists()) {
      return null;
    }
    const data = snap.data() as WeddingDirectoryEntry;
    if (data.status !== 'active') {
      return null;
    }
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getExistingGuestRegistration(
  weddingId: string,
  uid: string,
): Promise<GuestRecord | null> {
  assertDbReady();
  const path = `weddings/${weddingId}/guests/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'weddings', weddingId, 'guests', uid));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as GuestRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinWeddingAsGuest(
  weddingId: string,
  rawGuestName: string,
): Promise<{ guest: GuestRecord; alreadyJoined: boolean }> {
  assertDbReady();
  const guestName = rawGuestName.trim();
  if (
    guestName.length < VALIDATION_RULES.GUEST_NAME_MIN ||
    guestName.length > VALIDATION_RULES.GUEST_NAME_MAX
  ) {
    throw new Error('Please enter your name (2–80 characters).');
  }

  if (import.meta.env.DEV) {
    console.info('[WedWish GuestJoin] Starting guest join:', {
      projectId: auth.app.options.projectId,
      weddingId,
      hasExistingAuthUser: Boolean(auth.currentUser),
      existingUserAnonymous: auth.currentUser?.isAnonymous ?? null,
    });
  }

  // If currently signed into any demo persona (custom-token OR server-backed anonymous demo session),
  // revoke and sign out first so "Continue with my name" creates a fresh, separate anonymous guest record.
  let activeUser = auth.currentUser;
  if (activeUser) {
    let isDemoActive = false;
    try {
      const tokenRes = await activeUser.getIdTokenResult();
      if (tokenRes.claims[DEMO_COUPLE_CLAIM_KEY] !== undefined) {
        isDemoActive = true;
      } else if (activeUser.isAnonymous) {
        const idToken = await activeUser.getIdToken();
        const serverSession = await fetchDemoSessionMe(idToken).catch(() => null);
        if (serverSession?.active) {
          isDemoActive = true;
        }
      }
    } catch {
      // Non-fatal
    }
    if (isDemoActive) {
      await logoutDemoSession();
      await signOutCurrentUser();
      activeUser = null;
    }
  }

  // Authenticate anonymously via Firebase signInAnonymously(auth) if no active session exists.
  if (!activeUser) {
    activeUser = await signInGuestAnonymously();
  }

  // Obtain fresh Firebase ID token and verify it on the backend with the matching Admin SDK project.
  const idToken = await activeUser.getIdToken();
  const verification = await verifyGuestSessionOnServer(idToken, {
    weddingId,
    guestName,
  });

  if (import.meta.env.DEV) {
    console.info('[WedWish GuestJoin] Backend ID token verified:', verification);
  }

  // Prevent duplicate entries for the same anonymous user & wedding.
  const existing = await getExistingGuestRegistration(weddingId, activeUser.uid);
  if (existing) {
    return { guest: existing, alreadyJoined: true };
  }

  const path = `weddings/${weddingId}/guests/${activeUser.uid}`;
  const guestPayload = {
    guestId: activeUser.uid,
    weddingId,
    guestName,
    anonymousUid: activeUser.uid,
    joinedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'weddings', weddingId, 'guests', activeUser.uid), guestPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    guest: {
      guestId: activeUser.uid,
      weddingId,
      guestName,
      anonymousUid: activeUser.uid,
    },
    alreadyJoined: false,
  };
}
