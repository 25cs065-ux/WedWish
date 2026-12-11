import {
  signInAnonymously,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import { VALIDATION_RULES, type UserProfile } from '../types/wedwish';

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

export async function syncCoupleUserProfile(user: User): Promise<UserProfile> {
  assertFirebaseReady();
  if (user.isAnonymous) {
    throw new Error('Couple accounts require Google Sign-In.');
  }
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Couple Member')
    .trim()
    .slice(0, VALIDATION_RULES.DISPLAY_NAME_MAX);
  const email = (user.email || '').trim().slice(0, 254);
  const photoURL = (user.photoURL || '').trim().slice(0, 1000);

  let existing: UserProfile | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      existing = snap.data() as UserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existing) {
    const newProfile = {
      uid: user.uid,
      displayName,
      email,
      photoURL,
      weddingIds: [] as string[],
      role: 'couple' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, newProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return {
      uid: user.uid,
      displayName,
      email,
      photoURL,
      weddingIds: [],
      role: 'couple',
    };
  }

  // Skip no-op writes for Firestore quota efficiency.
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
}

export async function signInCoupleWithGoogle(): Promise<{ user: User; profile: UserProfile }> {
  assertFirebaseReady();
  const credential = await signInWithPopup(auth, googleProvider);
  const profile = await syncCoupleUserProfile(credential.user);
  return { user: credential.user, profile };
}

export async function signInGuestAnonymously(): Promise<User> {
  assertFirebaseReady();
  const credential = await signInAnonymously(auth);
  return credential.user;
}

export async function signOutCurrentUser(): Promise<void> {
  assertFirebaseReady();
  await firebaseSignOut(auth);
}
