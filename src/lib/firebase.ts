import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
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
  configSource: 'env' | 'applet-config';
}

function buildFirebaseConfig(): FirebaseRuntimeConfig {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();

  if (envApiKey && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
      appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() || '(default)',
      configSource: 'env',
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
    configSource: 'applet-config',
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
export const firebaseConfigSource = runtimeConfig.configSource;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length > 0 ? getApp() : initializeApp(runtimeConfig);
  authInstance = getAuth(appInstance);
  dbInstance =
    runtimeConfig.firestoreDatabaseId && runtimeConfig.firestoreDatabaseId !== '(default)'
      ? getFirestore(appInstance, runtimeConfig.firestoreDatabaseId)
      : getFirestore(appInstance);

  if (import.meta.env.DEV) {
    console.info('[WedWish Firebase] Active frontend configuration:', {
      projectId: appInstance.options.projectId,
      authDomain: appInstance.options.authDomain,
      firestoreDatabaseId,
      configSource: runtimeConfig.configSource,
      firebaseAppInstances: getApps().length,
    });
  }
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
  code?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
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
  const firebaseErr = error as { code?: string; message?: string } | null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    code: firebaseErr?.code,
    projectId: firebaseProjectId,
    firestoreDatabaseId,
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

export function getFriendlyErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (!(error instanceof Error)) {
    const unknownErr = error as { code?: string; message?: string } | null;
    if (unknownErr?.code || unknownErr?.message) {
      return unknownErr.code ? `${unknownErr.code}: ${unknownErr.message || fallback}` : String(unknownErr.message);
    }
    return fallback;
  }

  try {
    const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string') {
      const codePrefix = parsed.code ? `[${parsed.code}] ` : '';
      const pathSuffix = parsed.path ? ` (${parsed.operationType || 'op'} ${parsed.path})` : '';
      const projectSuffix = parsed.projectId ? ` [project: ${parsed.projectId}]` : '';
      return `${codePrefix}${parsed.error}${pathSuffix}${projectSuffix}`;
    }
  } catch {
    // Plain or FirebaseError message
  }

  const firebaseErr = error as Error & { code?: string };
  if (firebaseErr.code) {
    return `${firebaseErr.code}: ${firebaseErr.message}`;
  }

  return error.message || fallback;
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
