import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  activateDemoCoupleSession,
  activateDemoSampleGuestSession,
  fetchDemoCoupleToken,
  fetchDemoSampleGuestToken,
  fetchDemoSessionMe,
  logoutDemoSession,
} from '../lib/api';
import { auth, getFriendlyErrorMessage, isFirebaseConfigured } from '../lib/firebase';
import {
  fetchUserProfile,
  signInCoupleWithGoogle,
  signInGuestAnonymously,
  signInWithDemoCustomToken,
  signOutCurrentUser,
  syncCoupleUserProfile,
} from '../services/authService';
import {
  DEMO_COUPLE_CLAIM_KEY,
  DEMO_COUPLE_UID,
  DEMO_ROLE_CLAIM_KEY,
  DEMO_SAMPLE_GUEST_UID,
  DEMO_WEDDING_ID,
  type DemoRole,
  type UserProfile,
} from '../types/wedwish';

interface DemoClaimState {
  demoWedding: string | null;
  demoRole: DemoRole | null;
}

const DEMO_COUPLE_FALLBACK_PROFILE: UserProfile = {
  uid: DEMO_COUPLE_UID,
  displayName: 'Ananya Desai & Karan Joshi (Demo)',
  email: 'demo.couple@wedwish.example',
  photoURL: '',
  weddingIds: [DEMO_WEDDING_ID],
  role: 'couple',
  isDemo: true,
};

async function readDemoClaims(firebaseUser: User | null): Promise<DemoClaimState> {
  if (!firebaseUser) {
    return { demoWedding: null, demoRole: null };
  }
  try {
    const tokenResult = await firebaseUser.getIdTokenResult();
    const rawWedding = tokenResult.claims[DEMO_COUPLE_CLAIM_KEY];
    const rawRole = tokenResult.claims[DEMO_ROLE_CLAIM_KEY];
    if (
      rawWedding === DEMO_WEDDING_ID &&
      (rawRole === 'couple' || rawRole === 'guest')
    ) {
      return { demoWedding: rawWedding, demoRole: rawRole };
    }
  } catch {
    // Non-fatal fallback
  }
  return { demoWedding: null, demoRole: null };
}

interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  isCoupleUser: boolean;
  demoWedding: string | null;
  demoRole: DemoRole | null;
  isDemoCouple: boolean;
  isDemoGuest: boolean;
  signInWithGoogle: () => Promise<UserProfile>;
  signInAsDemoCouple: () => Promise<UserProfile>;
  signInAsDemoSampleGuest: () => Promise<User>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [demoWedding, setDemoWedding] = useState<string | null>(null);
  const [demoRole, setDemoRole] = useState<DemoRole | null>(null);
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

      if (!nextUser) {
        setUser(null);
        setUserProfile(null);
        setDemoWedding(null);
        setDemoRole(null);
        setAuthReady(true);
        return;
      }

      if (nextUser.isAnonymous) {
        // Check whether this anonymous Firebase UID holds a server-verified WW-DEMO-2027 session
        try {
          const idToken = await nextUser.getIdToken();
          const serverDemo = await fetchDemoSessionMe(idToken);
          if (!cancelled && serverDemo.active && serverDemo.weddingId === DEMO_WEDDING_ID) {
            if (serverDemo.role === 'couple') {
              setUser(nextUser);
              setUserProfile(DEMO_COUPLE_FALLBACK_PROFILE);
              setDemoWedding(DEMO_WEDDING_ID);
              setDemoRole('couple');
              setAuthError(null);
              setAuthReady(true);
              return;
            }
            if (serverDemo.role === 'guest') {
              setUser(nextUser);
              setUserProfile(null);
              setDemoWedding(DEMO_WEDDING_ID);
              setDemoRole('guest');
              setAuthError(null);
              setAuthReady(true);
              return;
            }
          }
        } catch {
          // Non-fatal: treat as standard anonymous guest
        }
        if (!cancelled) {
          setUser(nextUser);
          setUserProfile(null);
          setDemoWedding(null);
          setDemoRole(null);
          setAuthReady(true);
        }
        return;
      }

      const claims = await readDemoClaims(nextUser);
      if (cancelled) return;

      // Isolated demo couple custom-token session (strictly WW-DEMO-2027)
      if (
        claims.demoWedding === DEMO_WEDDING_ID &&
        claims.demoRole === 'couple' &&
        nextUser.uid === DEMO_COUPLE_UID
      ) {
        let profile: UserProfile = DEMO_COUPLE_FALLBACK_PROFILE;
        try {
          const fetched = await fetchUserProfile(nextUser.uid);
          if (fetched) profile = fetched;
        } catch {
          // Use fallback demo couple profile if client read fails transiently
        }
        if (!cancelled) {
          setUser(nextUser);
          setUserProfile(profile);
          setDemoWedding(DEMO_WEDDING_ID);
          setDemoRole('couple');
          setAuthError(null);
          setAuthReady(true);
        }
        return;
      }

      // Isolated demo sample guest custom-token session (Neha Kulkarni in WW-DEMO-2027)
      if (
        claims.demoWedding === DEMO_WEDDING_ID &&
        claims.demoRole === 'guest' &&
        nextUser.uid === DEMO_SAMPLE_GUEST_UID
      ) {
        if (!cancelled) {
          setUser(nextUser);
          setUserProfile(null);
          setDemoWedding(DEMO_WEDDING_ID);
          setDemoRole('guest');
          setAuthError(null);
          setAuthReady(true);
        }
        return;
      }

      // Standard real couple Google Sign-In flow
      try {
        await nextUser.getIdToken();
        const synced = await syncCoupleUserProfile(nextUser);
        if (!cancelled) {
          setUser(nextUser);
          setUserProfile(synced);
          setDemoWedding(null);
          setDemoRole(null);
          setAuthError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setUser(nextUser);
          setUserProfile(null);
          setDemoWedding(null);
          setDemoRole(null);
          setAuthError(getFriendlyErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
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
      await logoutDemoSession();
      const { user: signedInUser, profile } = await signInCoupleWithGoogle();
      setUser(signedInUser);
      setUserProfile(profile);
      setDemoWedding(null);
      setDemoRole(null);
      return profile;
    } catch (err) {
      const message = getFriendlyErrorMessage(err, 'Google Sign-In failed. Please try again.');
      setAuthError(message);
      throw new Error(message);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInAsDemoCouple = useCallback(async (): Promise<UserProfile> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const tokenResponse = await fetchDemoCoupleToken();
      let signedInUser: User;

      if (tokenResponse.mode !== 'anonymous_session' && tokenResponse.customToken) {
        signedInUser = await signInWithDemoCustomToken(tokenResponse.customToken);
      } else {
        // Verified anonymous Firebase session fallback when signBlob IAM is unavailable
        if (auth?.currentUser && !auth.currentUser.isAnonymous) {
          await signOutCurrentUser();
        }
        signedInUser = auth?.currentUser?.isAnonymous
          ? auth.currentUser
          : await signInGuestAnonymously();
        const idToken = await signedInUser.getIdToken(true);
        await activateDemoCoupleSession(idToken);
      }

      let profile: UserProfile = DEMO_COUPLE_FALLBACK_PROFILE;
      if (!signedInUser.isAnonymous) {
        try {
          const fetched = await fetchUserProfile(signedInUser.uid);
          if (fetched) profile = fetched;
        } catch {
          // Fallback profile is fine; Dashboard loads WW-DEMO-2027 directly
        }
      }

      setUser(signedInUser);
      setUserProfile(profile);
      setDemoWedding(DEMO_WEDDING_ID);
      setDemoRole('couple');
      return profile;
    } catch (err) {
      const message = getFriendlyErrorMessage(
        err,
        'Unable to open the demo couple dashboard right now. Please try again.',
      );
      setAuthError(message);
      throw new Error(message);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInAsDemoSampleGuest = useCallback(async (): Promise<User> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const tokenResponse = await fetchDemoSampleGuestToken();
      let signedInUser: User;

      if (tokenResponse.mode !== 'anonymous_session' && tokenResponse.customToken) {
        signedInUser = await signInWithDemoCustomToken(tokenResponse.customToken);
      } else {
        // Verified anonymous Firebase session fallback when signBlob IAM is unavailable
        if (auth?.currentUser && !auth.currentUser.isAnonymous) {
          await signOutCurrentUser();
        }
        signedInUser = auth?.currentUser?.isAnonymous
          ? auth.currentUser
          : await signInGuestAnonymously();
        const idToken = await signedInUser.getIdToken(true);
        await activateDemoSampleGuestSession(idToken);
      }

      setUser(signedInUser);
      setUserProfile(null);
      setDemoWedding(DEMO_WEDDING_ID);
      setDemoRole('guest');
      return signedInUser;
    } catch (err) {
      const message = getFriendlyErrorMessage(
        err,
        'Unable to sign in as Neha Kulkarni right now. You can still continue with your own name.',
      );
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
      await logoutDemoSession();
      await signOutCurrentUser();
      setUser(null);
      setUserProfile(null);
      setDemoWedding(null);
      setDemoRole(null);
    } catch (err) {
      const message = getFriendlyErrorMessage(err, 'Could not sign out.');
      setAuthError(message);
      throw new Error(message);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    if (demoRole === 'couple') {
      setUserProfile(DEMO_COUPLE_FALLBACK_PROFILE);
      return DEMO_COUPLE_FALLBACK_PROFILE;
    }
    if (!auth?.currentUser || auth.currentUser.isAnonymous || demoRole === 'guest') {
      setUserProfile(null);
      return null;
    }
    const fresh = await fetchUserProfile(auth.currentUser.uid);
    if (fresh) {
      setUserProfile(fresh);
      return fresh;
    }
    setUserProfile(null);
    return null;
  }, [demoRole]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const isDemoCouple = Boolean(
    user && demoWedding === DEMO_WEDDING_ID && demoRole === 'couple',
  );
  const isDemoGuest = Boolean(
    user && demoWedding === DEMO_WEDDING_ID && demoRole === 'guest',
  );
  const isCoupleUser = Boolean(
    (user && !user.isAnonymous && !isDemoGuest) || isDemoCouple,
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        authReady,
        authBusy,
        authError,
        isCoupleUser,
        demoWedding,
        demoRole,
        isDemoCouple,
        isDemoGuest,
        signInWithGoogle,
        signInAsDemoCouple,
        signInAsDemoSampleGuest,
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
