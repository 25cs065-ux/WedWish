import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';

interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

function buildFirebaseConfig(): FirebaseRuntimeConfig {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;

  if (envApiKey && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '(default)',
    };
  }

  return {
    apiKey: appletConfig.apiKey,
    authDomain: appletConfig.authDomain,
    projectId: appletConfig.projectId,
    storageBucket: appletConfig.storageBucket,
    messagingSenderId: appletConfig.messagingSenderId,
    appId: appletConfig.appId,
    firestoreDatabaseId: appletConfig.firestoreDatabaseId,
  };
}

const runtimeConfig = buildFirebaseConfig();

export const isFirebaseConfigured = Boolean(
  runtimeConfig.apiKey &&
    runtimeConfig.projectId &&
    runtimeConfig.projectId !== 'remixed-project-id' &&
    runtimeConfig.firestoreDatabaseId !== 'remixed-firestore-database-id',
);

export const firebaseProjectId = runtimeConfig.projectId;
export const firestoreDatabaseId = runtimeConfig.firestoreDatabaseId || '(default)';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = initializeApp(runtimeConfig);
  authInstance = getAuth(appInstance);
  dbInstance =
    runtimeConfig.firestoreDatabaseId && runtimeConfig.firestoreDatabaseId !== '(default)'
      ? getFirestore(appInstance, runtimeConfig.firestoreDatabaseId)
      : getFirestore(appInstance);
}

export const firebaseApp = appInstance as FirebaseApp;
export const auth = authInstance as Auth;
export const db = dbInstance as Firestore;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getFriendlyErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!(error instanceof Error)) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string') {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily database quota has been reached. Quota resets at midnight Pacific time.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'You do not have permission to perform this action. Please sign in with the right account.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }

  const msg = error.message;
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing. Please try again.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Your browser blocked the sign-in popup. Please allow popups for WedWish and try again.';
  }
  if (msg.includes('auth/admin-restricted-operation') || msg.includes('auth/operation-not-allowed')) {
    return 'Anonymous guest sign-in is not yet enabled in Firebase Authentication. Please enable the Anonymous provider in your Firebase Console.';
  }
  if (msg.includes('auth/network-request-failed')) {
    return 'Network error while connecting to Firebase. Check your connection and try again.';
  }

  return msg || fallback;
}

// Startup connectivity validation (single one-time check).
async function testConnection(): Promise<void> {
  if (!isFirebaseConfigured || !dbInstance) {
    return;
  }
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
