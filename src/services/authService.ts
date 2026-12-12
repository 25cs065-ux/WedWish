import {
  signInAnonymously,
  signInWithCustomToken,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import { VALIDATION_RULES, type UserProfile } from '../types/wedwish';

const pendingProfileSyncs = new Map<string, Promise<UserProfile>>();

function assertFirebaseReady(): void {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error('Firebase is not configured yet. Please check your environment settings.');
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  assertFirebaseReady();
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function syncCoupleUserProfile(user: User): Promise<UserProfile> {
  assertFirebaseReady();
  if (user.isAnonymous) {
    return Promise.reject(new Error('Couple accounts require Google Sign-In.'));
  }

  // Deduplicate concurrent calls (e.g. signInWithPopup + onAuthStateChanged firing together).
  const inFlight = pendingProfileSyncs.get(user.uid);
  if (inFlight) {
    return inFlight;
  }

  const syncPromise = (async (): Promise<UserProfile> => {
    // Ensure the verified Firebase ID token is ready before issuing Firestore operations.
    await user.getIdToken();

    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const displayName = (
      user.displayName?.trim() ||
      user.email?.split('@')[0]?.trim() ||
      'Couple Member'
    ).slice(0, VALIDATION_RULES.DISPLAY_NAME_MAX);
    const email = (user.email || '').trim().slice(0, 254);
    const photoURL = (user.photoURL || '').trim().slice(0, 1000);

    if (email.length < 3) {
      throw new Error('Your Google account must have a verified email address to sign in.');
    }

    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    if (!snap.exists()) {
      const now = serverTimestamp();
      try {
        await setDoc(userRef, {
          uid: user.uid,
          displayName,
          email,
          photoURL,
          weddingIds: [] as string[],
          role: 'couple' as const,
          createdAt: now,
          updatedAt: now,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }

      return {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        weddingIds: [],
        role: 'couple' as const,
      };
    }

    const existing = snap.data() as UserProfile;
    const nameChanged = existing.displayName !== displayName;
    const photoChanged = (existing.photoURL || '') !== photoURL;

    if (nameChanged || photoChanged) {
      try {
        await updateDoc(userRef, {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }

    return {
      ...existing,
      displayName,
      photoURL,
    };
  })();

  pendingProfileSyncs.set(user.uid, syncPromise);
  syncPromise.finally(() => {
    if (pendingProfileSyncs.get(user.uid) === syncPromise) {
      pendingProfileSyncs.delete(user.uid);
    }
  });

  return syncPromise;
}

export async function signInCoupleWithGoogle(): Promise<{ user: User; profile: UserProfile }> {
  assertFirebaseReady();
  const credential = await signInWithPopup(auth, googleProvider);
  await credential.user.getIdToken(true);
  const profile = await syncCoupleUserProfile(credential.user);
  return { user: credential.user, profile };
}

export async function signInGuestAnonymously(): Promise<User> {
  assertFirebaseReady();
  try {
    const credential = await signInAnonymously(auth);
    if (import.meta.env.DEV) {
      console.info('[WedWish Auth] Anonymous sign-in succeeded:', {
        projectId: auth.app.options.projectId,
        uid: credential.user.uid,
        isAnonymous: credential.user.isAnonymous,
      });
    }
    return credential.user;
  } catch (error) {
    const firebaseErr = error as { code?: string; message?: string } | null;
    const code = firebaseErr?.code || 'unknown';
    const message = firebaseErr?.message || (error instanceof Error ? error.message : String(error));
    console.error('[WedWish Auth] Anonymous sign-in failed:', {
      projectId: auth.app.options.projectId,
      code,
      message,
      error,
    });
    const surfaced = new Error(
      `Anonymous sign-in failed (${code}): ${message} [project: ${auth.app.options.projectId}]`,
    ) as Error & { code?: string };
    surfaced.code = code;
    throw surfaced;
  }
}

export async function signOutCurrentUser(): Promise<void> {
  assertFirebaseReady();
  await firebaseSignOut(auth);
}

export async function signInWithDemoCustomToken(customToken: string): Promise<User> {
  assertFirebaseReady();
  const credential = await signInWithCustomToken(auth, customToken);
  await credential.user.getIdToken(true);
  return credential.user;
}

