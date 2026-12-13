import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createPhase2Router } from './server/phase2Routes.ts';
import { createAdminFirestoreStore } from './server/phase2Service.ts';
import { createPhase4Router } from './server/phase4Routes.ts';
import { createAdvancedAiRouter } from './server/advancedAiRoutes.ts';
import {
  createDemoRouter,
  isValidDemoCoupleClaims,
  isValidDemoGuestClaims,
  resolveDemoSession,
} from './server/demoRoutes.ts';
import { ensureDemoWeddingSeeded } from './server/demoSeedService.ts';
import {
  DEMO_COUPLE_CLAIM_KEY,
  DEMO_ROLE_CLAIM_KEY,
  DEMO_WEDDING_ID,
} from './src/types/wedwish.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

interface RawServiceAccountJson extends ServiceAccount {
  project_id?: string;
  private_key?: string;
  client_email?: string;
}

function parseServiceAccountFromEnv(raw?: string): RawServiceAccountJson | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;
  if (
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  try {
    const parsed = JSON.parse(cleaned) as RawServiceAccountJson;
    if (!parsed || typeof parsed !== 'object') {
      console.warn('[WedWish Admin] FIREBASE_SERVICE_ACCOUNT is not a JSON object.');
      return null;
    }
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    const hasPrivateKey =
      typeof parsed.private_key === 'string' && parsed.private_key.includes('PRIVATE KEY');
    const hasClientEmail =
      typeof parsed.client_email === 'string' && parsed.client_email.includes('@');
    if (!hasPrivateKey || !hasClientEmail) {
      console.warn(
        '[WedWish Admin] FIREBASE_SERVICE_ACCOUNT is missing private_key or client_email.',
      );
      return null;
    }
    return parsed;
  } catch (err) {
    console.warn(
      '[WedWish Admin] Failed to parse FIREBASE_SERVICE_ACCOUNT JSON:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

function loadFirebaseAdminConfig(serviceAccount: RawServiceAccountJson | null): {
  projectId: string | null;
  firestoreDatabaseId: string | null;
} {
  const envProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    serviceAccount?.project_id?.trim() ||
    null;

  const envDbId =
    process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    null;

  return {
    projectId: envProjectId,
    firestoreDatabaseId: envDbId && envDbId !== '(default)' ? envDbId : null,
  };
}

function sanitizeServiceAccountEmail(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!cleaned) return undefined;
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleaned)) {
    console.warn(
      '[WedWish Admin] Ignoring invalid FIREBASE_SERVICE_ACCOUNT_ID format; expected a service account email address.',
    );
    return undefined;
  }
  return cleaned;
}

const serviceAccount = parseServiceAccountFromEnv(process.env.FIREBASE_SERVICE_ACCOUNT);
const { projectId: firebaseProjectId, firestoreDatabaseId } =
  loadFirebaseAdminConfig(serviceAccount);
const configuredServiceAccountId = sanitizeServiceAccountEmail(
  process.env.FIREBASE_SERVICE_ACCOUNT_ID,
);
const adminApp = firebaseProjectId
  ? getApps().length > 0
    ? getApp()
    : initializeApp({
        ...(serviceAccount ? { credential: cert(serviceAccount) } : {}),
        projectId: firebaseProjectId,
        ...(!serviceAccount && configuredServiceAccountId
          ? { serviceAccountId: configuredServiceAccountId }
          : {}),
      })
  : null;
const adminDb = adminApp
  ? firestoreDatabaseId
    ? getFirestore(adminApp, firestoreDatabaseId)
    : getFirestore(adminApp)
  : null;
const phase2Store = adminDb ? createAdminFirestoreStore(adminDb) : null;

interface AuthenticatedRequest extends Request {
  decodedToken?: DecodedIdToken;
}

function hasDemoClaims(decoded?: DecodedIdToken): boolean {
  if (!decoded) return false;
  const record = decoded as Record<string, unknown>;
  return record[DEMO_COUPLE_CLAIM_KEY] !== undefined || record[DEMO_ROLE_CLAIM_KEY] !== undefined;
}

function extractRequestedWeddingId(req: Request): string | null {
  const paramId = typeof req.params?.weddingId === 'string' ? req.params.weddingId.trim() : '';
  if (paramId) return paramId;
  const body = req.body as { weddingId?: unknown } | undefined;
  if (body && typeof body.weddingId === 'string' && body.weddingId.trim()) {
    return body.weddingId.trim();
  }
  const queryId = typeof req.query?.weddingId === 'string' ? req.query.weddingId.trim() : '';
  if (queryId) return queryId;
  return null;
}

async function requireAuthenticatedFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!adminApp) {
    res.status(503).json({
      error: 'Firebase project is not configured on the server.',
      code: 'FIREBASE_UNCONFIGURED',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Missing Authorization Bearer token.',
      code: 'UNAUTHENTICATED',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({
      error: 'Empty Authorization Bearer token.',
      code: 'UNAUTHENTICATED',
    });
    return;
  }

  try {
    let decoded = await getAuth(adminApp).verifyIdToken(idToken);

    // If this is an anonymous Firebase session without custom claims, check whether
    // the server registered an isolated WW-DEMO-2027 demo session for this UID.
    if (
      !hasDemoClaims(decoded) &&
      decoded.firebase?.sign_in_provider === 'anonymous' &&
      phase2Store
    ) {
      const demoSession = await resolveDemoSession(phase2Store, decoded.uid);
      if (demoSession) {
        decoded = {
          ...decoded,
          uid: demoSession.effectiveUid,
          [DEMO_COUPLE_CLAIM_KEY]: DEMO_WEDDING_ID,
          [DEMO_ROLE_CLAIM_KEY]: demoSession.role,
        } as DecodedIdToken;
      }
    }

    // Strict demo isolation: custom demo tokens and server-backed demo sessions are restricted exclusively to WW-DEMO-2027.
    if (hasDemoClaims(decoded)) {
      if (!isValidDemoCoupleClaims(decoded) && !isValidDemoGuestClaims(decoded)) {
        res.status(403).json({
          error: 'Invalid demo session claims.',
          code: 'INVALID_DEMO_TOKEN',
        });
        return;
      }
      const requestedWeddingId = extractRequestedWeddingId(req);
      if (requestedWeddingId && requestedWeddingId.toUpperCase() !== DEMO_WEDDING_ID) {
        res.status(403).json({
          error: `Demo sessions are strictly isolated to ${DEMO_WEDDING_ID} and cannot access other weddings.`,
          code: 'DEMO_WEDDING_ISOLATION',
        });
        return;
      }
    }

    req.decodedToken = decoded;
    next();
  } catch (err) {
    const firebaseErr = err as { code?: string; message?: string } | null;
    const code = firebaseErr?.code || 'auth/invalid-id-token';
    const message = firebaseErr?.message || (err instanceof Error ? err.message : 'Invalid authentication token.');
    console.error('[WedWish Admin] verifyIdToken failed:', {
      expectedProjectId: firebaseProjectId,
      code,
      message,
    });
    res.status(401).json({
      error: `Authentication verification failed (${code}): ${message} [backend project: ${firebaseProjectId}]`,
      code,
    });
  }
}

async function requireVerifiedFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await requireAuthenticatedFirebaseUser(req, res, () => {
      if (hasDemoClaims(req.decodedToken)) {
        res.status(403).json({
          error: 'Demo sessions cannot perform this action. Please sign in with a Google account.',
          code: 'DEMO_ACTION_NOT_ALLOWED',
        });
        return;
      }
      if (!req.decodedToken?.email_verified) {
        res.status(403).json({
          error: 'A verified Google account is required for this operation.',
          code: 'EMAIL_NOT_VERIFIED',
        });
        return;
      }
      next();
    });
  } catch (err) {
    next(err);
  }
}

async function requireCoupleOrDemoCoupleUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await requireAuthenticatedFirebaseUser(req, res, () => {
      const decoded = req.decodedToken;
      if (isValidDemoCoupleClaims(decoded)) {
        const requestedWeddingId = extractRequestedWeddingId(req);
        if (requestedWeddingId && requestedWeddingId.toUpperCase() !== DEMO_WEDDING_ID) {
          res.status(403).json({
            error: `Demo couple sessions are strictly isolated to ${DEMO_WEDDING_ID}.`,
            code: 'DEMO_WEDDING_ISOLATION',
          });
          return;
        }
        next();
        return;
      }

      if (hasDemoClaims(decoded)) {
        res.status(403).json({
          error: 'Only couple members can perform this action.',
          code: 'COUPLE_ROLE_REQUIRED',
        });
        return;
      }

      if (!decoded?.email_verified) {
        res.status(403).json({
          error: 'A verified Google account is required for this operation.',
          code: 'EMAIL_NOT_VERIFIED',
        });
        return;
      }
      next();
    });
  } catch (err) {
    next(err);
  }
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UPI_PATTERN = /^(|[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32})$/;
const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

function sanitizeCodeSegment(raw: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  return cleaned || 'COUPLE';
}

function generateWeddingId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `WW-${suffix}`;
}

function generateInvitationCode(partner1Name: string, partner2Name: string): string {
  const p1 = sanitizeCodeSegment(partner1Name.split(/\s+/)[0] || partner1Name);
  const p2 = sanitizeCodeSegment(partner2Name.split(/\s+/)[0] || partner2Name);
  const digits = String(crypto.randomInt(1000, 9999));
  return `${p1}-${p2}-${digits}`;
}

function resolvePublicAppUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim() || process.env.VITE_PUBLIC_APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim() : req.protocol;
  const host = req.get('host');
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return '';
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  // JSON body parser registered BEFORE all API routes (128 KB handles bulk confirmations safely).
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      firebaseConfigured: Boolean(firebaseProjectId),
      firebaseProjectId,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config', (req: Request, res: Response) => {
    res.json({
      publicAppUrl: resolvePublicAppUrl(req),
      firebaseConfigured: Boolean(firebaseProjectId),
      firebaseProjectId,
    });
  });

  // Server-side validation & collision-resistant ID generation for wedding creation.
  app.post('/api/weddings/prepare', requireVerifiedFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      partner1Name?: unknown;
      partner2Name?: unknown;
      weddingDate?: unknown;
      upiId?: unknown;
    };

    const partner1Name = typeof body.partner1Name === 'string' ? body.partner1Name.trim() : '';
    const partner2Name = typeof body.partner2Name === 'string' ? body.partner2Name.trim() : '';
    const weddingDate = typeof body.weddingDate === 'string' ? body.weddingDate.trim() : '';
    const upiId = typeof body.upiId === 'string' ? body.upiId.trim() : '';

    if (partner1Name.length < 1 || partner1Name.length > 80) {
      res.status(400).json({ error: 'Partner 1 name must be between 1 and 80 characters.' });
      return;
    }
    if (partner2Name.length < 1 || partner2Name.length > 80) {
      res.status(400).json({ error: 'Partner 2 name must be between 1 and 80 characters.' });
      return;
    }
    if (!DATE_PATTERN.test(weddingDate)) {
      res.status(400).json({ error: 'Wedding date must be in YYYY-MM-DD format.' });
      return;
    }
    if (upiId.length > 100 || !UPI_PATTERN.test(upiId)) {
      res.status(400).json({ error: 'UPI ID must look like name@bank (or be left empty).' });
      return;
    }

    const weddingId = generateWeddingId();
    const invitationCode = generateInvitationCode(partner1Name, partner2Name);

    res.json({
      weddingId,
      invitationCode,
      partner1Name,
      partner2Name,
      weddingDate,
      upiId,
      createdBy: req.decodedToken?.uid,
    });
  });

  // Server-side CSPRNG token minting for partner invitations.
  app.post('/api/invitations/prepare', requireVerifiedFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      weddingId?: unknown;
      partner1Name?: unknown;
      partner2Name?: unknown;
      weddingDate?: unknown;
    };

    const weddingId = typeof body.weddingId === 'string' ? body.weddingId.trim() : '';
    const partner1Name = typeof body.partner1Name === 'string' ? body.partner1Name.trim() : '';
    const partner2Name = typeof body.partner2Name === 'string' ? body.partner2Name.trim() : '';
    const weddingDate = typeof body.weddingDate === 'string' ? body.weddingDate.trim() : '';

    if (!weddingId || weddingId.length < 4 || weddingId.length > 64 || !ID_PATTERN.test(weddingId)) {
      res.status(400).json({ error: 'Invalid Wedding ID.' });
      return;
    }
    if (partner1Name.length < 1 || partner1Name.length > 80 || partner2Name.length < 1 || partner2Name.length > 80) {
      res.status(400).json({ error: 'Invalid partner names.' });
      return;
    }
    if (!DATE_PATTERN.test(weddingDate)) {
      res.status(400).json({ error: 'Invalid wedding date.' });
      return;
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;

    res.json({
      invitationId: token,
      token,
      weddingId,
      invitedBy: req.decodedToken?.uid,
      expiresAtMs,
    });
  });

  // Server-side verification before a partner accepts an invitation token.
  app.post(
    '/api/invitations/verify-acceptance',
    requireVerifiedFirebaseUser,
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        token?: unknown;
        invitedBy?: unknown;
        expiresAtMs?: unknown;
      };

      const token = typeof body.token === 'string' ? body.token.trim() : '';
      const invitedBy = typeof body.invitedBy === 'string' ? body.invitedBy.trim() : '';
      const expiresAtMs = typeof body.expiresAtMs === 'number' ? body.expiresAtMs : 0;
      const callerUid = req.decodedToken?.uid;

      if (!token || token.length < 16 || token.length > 128 || !ID_PATTERN.test(token)) {
        res.status(400).json({ error: 'Invalid invitation token format.' });
        return;
      }
      if (!invitedBy || !callerUid) {
        res.status(400).json({ error: 'Missing invitation ownership details.' });
        return;
      }
      if (callerUid === invitedBy) {
        res.status(400).json({
          error: 'You created this invitation. Please share this link with your partner so they can sign in with their own Google account.',
        });
        return;
      }
      if (!expiresAtMs || expiresAtMs <= Date.now()) {
        res.status(410).json({ error: 'This partner invitation has expired. Ask your partner to generate a fresh link.' });
        return;
      }

      res.json({
        verified: true,
        acceptedBy: callerUid,
      });
    },
  );

  // Server-side verification of anonymous (or signed-in) guest Firebase ID token.
  app.post(
    '/api/guests/verify',
    requireAuthenticatedFirebaseUser,
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        weddingId?: unknown;
        guestName?: unknown;
      };

      const weddingId = typeof body.weddingId === 'string' ? body.weddingId.trim() : '';
      const guestName = typeof body.guestName === 'string' ? body.guestName.trim() : '';
      const decoded = req.decodedToken;

      if (!weddingId || weddingId.length < 4 || weddingId.length > 64 || !ID_PATTERN.test(weddingId)) {
        res.status(400).json({ error: 'Invalid Wedding ID.' });
        return;
      }
      if (guestName.length < 2 || guestName.length > 80) {
        res.status(400).json({ error: 'Guest name must be between 2 and 80 characters.' });
        return;
      }
      if (!decoded?.uid) {
        res.status(401).json({ error: 'Unable to verify guest identity.' });
        return;
      }

      res.json({
        verified: true,
        uid: decoded.uid,
        isAnonymous: decoded.firebase?.sign_in_provider === 'anonymous',
        projectId: firebaseProjectId,
      });
    },
  );

  // Built-in Demo Wedding: Status, Isolated Custom Token Issuance & Protected Reset
  app.use(
    createDemoRouter({
      adminApp,
      store: phase2Store,
      firebaseProjectId,
      requireAuthenticatedFirebaseUser,
    }),
  );

  // Phase 2 & 3: Wishlist, Atomic Gift Reservations, Cancellations, Guest Suggestions, AI Conflict Detection & Surprise Mode
  app.use(
    createPhase2Router({
      store: phase2Store,
      firebaseProjectId,
      requireVerifiedFirebaseUser: requireCoupleOrDemoCoupleUser,
      requireAuthenticatedFirebaseUser,
    }),
  );

  // Phase 4 & Chandlo Book: Shagun Contributions, Dream Funds, Bulk Confirmation, Unified Dashboard, Read-Only Chandlo Book & PDF/CSV Exports
  app.use(
    createPhase4Router({
      store: phase2Store,
      firebaseProjectId,
      requireVerifiedFirebaseUser: requireCoupleOrDemoCoupleUser,
      requireAuthenticatedFirebaseUser,
    }),
  );

  // Advanced AI Features: Shagun Reciprocity Intelligence, Gift Fairness & Privacy Guardian, and AI Group Gift Coordinator
  app.use(
    createAdvancedAiRouter({
      store: phase2Store,
      firebaseProjectId,
      requireVerifiedFirebaseUser: requireCoupleOrDemoCoupleUser,
      requireAuthenticatedFirebaseUser,
    }),
  );

  // JSON-only 404 handler for unknown /api/* paths (never fall through to HTML SPA fallback).
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      code: 'API_NOT_FOUND',
    });
  });

  // Global error middleware: guarantees JSON { error, code } for all API errors
  // including body-too-large (413) and invalid JSON (400).
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    if (res.headersSent) {
      next(err);
      return;
    }

    const expressErr = err as {
      type?: string;
      status?: number;
      statusCode?: number;
      name?: string;
      code?: string;
      message?: string;
    } | null;

    if (
      expressErr?.type === 'entity.too.large' ||
      expressErr?.name === 'PayloadTooLargeError' ||
      expressErr?.status === 413 ||
      expressErr?.statusCode === 413
    ) {
      console.error('[WedWish API] Payload too large:', {
        method: req.method,
        path: req.path,
        type: expressErr?.type ?? expressErr?.name,
      });
      res.status(413).json({
        error: 'Request payload is too large.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }

    if (expressErr?.type === 'entity.parse.failed' || expressErr?.status === 400) {
      res.status(400).json({
        error: 'Invalid JSON request body.',
        code: 'INVALID_JSON',
      });
      return;
    }

    const status =
      typeof expressErr?.status === 'number' && expressErr.status >= 400 && expressErr.status < 600
        ? expressErr.status
        : typeof expressErr?.statusCode === 'number' &&
            expressErr.statusCode >= 400 &&
            expressErr.statusCode < 600
          ? expressErr.statusCode
          : 500;

    console.error('[WedWish API] Unhandled server error:', {
      method: req.method,
      path: req.path,
      status,
      name: expressErr?.name,
      message: expressErr?.message || (err instanceof Error ? err.message : String(err)),
    });

    res.status(status).json({
      error: status >= 500 ? 'Unexpected server error. Please try again.' : expressErr?.message || 'Request failed.',
      code: typeof expressErr?.code === 'string' && expressErr.code ? expressErr.code : 'INTERNAL_ERROR',
    });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `WedWish server running on http://0.0.0.0:${PORT} (Firebase Admin project: ${firebaseProjectId || 'unconfigured'})`,
    );
    // Idempotent, non-blocking startup auto-seed for WW-DEMO-2027.
    void ensureDemoWeddingSeeded(phase2Store);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WedWish server:', err);
  process.exit(1);
});
