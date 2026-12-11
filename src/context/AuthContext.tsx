import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, getFriendlyErrorMessage, isFirebaseConfigured } from '../lib/firebase';
import {
  fetchUserProfile,
  signInCoupleWithGoogle,
  signOutCurrentUser,
  syncCoupleUserProfile,
} from '../services/authService';
import type { UserProfile } from '../types/wedwish';

interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  isCoupleUser: boolean;
  signInWithGoogle: () => Promise<UserProfile>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }

    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (cancelled) return;
      setUser(nextUser);

      if (nextUser && !nextUser.isAnonymous) {
        try {
          const existing = await fetchUserProfile(nextUser.uid);
          if (!cancelled) {
            if (existing) {
              setUserProfile(existing);
            } else {
              const synced = await syncCoupleUserProfile(nextUser);
              if (!cancelled) {
                setUserProfile(synced);
              }
            }
          }
        } catch (err) {
          if (!cancelled) {
            setAuthError(getFriendlyErrorMessage(err));
          }
        }
      } else {
        setUserProfile(null);
      }

      if (!cancelled) {
        setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<UserProfile> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const { user: signedInUser, profile } = await signInCoupleWithGoogle();
      setUser(signedInUser);
      setUserProfile(profile);
      return profile;
    } catch (err) {
      const message = getFriendlyErrorMessage(err, 'Google Sign-In failed. Please try again.');
      setAuthError(message);
      throw new Error(message);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutCurrentUser();
      setUser(null);
      setUserProfile(null);
    } catch (err) {
      const message = getFriendlyErrorMessage(err, 'Could not sign out.');
      setAuthError(message);
      throw new Error(message);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    if (!auth?.currentUser || auth.currentUser.isAnonymous) {
      setUserProfile(null);
      return null;
    }
    const fresh = await fetchUserProfile(auth.currentUser.uid);
    setUserProfile(fresh);
    return fresh;
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const isCoupleUser = Boolean(user && !user.isAnonymous);

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        authReady,
        authBusy,
        authError,
        isCoupleUser,
        signInWithGoogle,
        signOut,
        refreshProfile,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
