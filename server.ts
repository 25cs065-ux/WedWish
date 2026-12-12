import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createPhase2Router } from './server/phase2Routes.ts';
import { createAdminFirestoreStore } from './server/phase2Service.ts';
import { createPhase4Router } from './server/phase4Routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Load projectId and firestoreDatabaseId for Firebase Admin SDK.
interface AppletFirebaseConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAdminConfig(): { projectId: string | null; firestoreDatabaseId: string | null } {
  const envProjectId = process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (envProjectId) {
    const envDbId = process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() || null;
    return {
      projectId: envProjectId,
      firestoreDatabaseId: envDbId && envDbId !== '(default)' ? envDbId : null,
    };
  }
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as AppletFirebaseConfig;
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        const dbId = parsed.firestoreDatabaseId?.trim() || null;
        return {
          projectId: parsed.projectId,
          firestoreDatabaseId: dbId && dbId !== '(default)' ? dbId : null,
        };
      }
    } catch {
      return { projectId: null, firestoreDatabaseId: null };
    }
  }
  return { projectId: null, firestoreDatabaseId: null };
}

const { projectId: firebaseProjectId, firestoreDatabaseId } = loadFirebaseAdminConfig();
const adminApp = firebaseProjectId
  ? getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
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

async function requireAuthenticatedFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!adminApp) {
    res.status(503).json({
      error: 'Firebase project is not configured on the server.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Empty Authorization Bearer token.' });
    return;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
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
    });
  }
}

async function requireVerifiedFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  await requireAuthenticatedFirebaseUser(req, res, () => {
    if (!req.decodedToken?.email_verified) {
      res.status(403).json({
        error: 'A verified Google account is required for this operation.',
      });
      return;
    }
    next();
  });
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
  const envUrl = process.env.APP_URL?.trim();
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
  app.use(express.json({ limit: '64kb' }));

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

  // Phase 2 & 3: Wishlist, Atomic Gift Reservations, Cancellations, Guest Suggestions, AI Conflict Detection & Surprise Mode
  app.use(
    createPhase2Router({
      store: phase2Store,
      firebaseProjectId,
      requireVerifiedFirebaseUser,
      requireAuthenticatedFirebaseUser,
    }),
  );

  // Phase 4: Shagun Contributions, Dream Funds, Unified Couple Dashboard & PDF Exports
  app.use(
    createPhase4Router({
      store: phase2Store,
      firebaseProjectId,
      requireVerifiedFirebaseUser,
      requireAuthenticatedFirebaseUser,
    }),
  );

  // Never fall through to HTML SPA fallback for unmatched /api/* endpoints.
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start WedWish server:', err);
  process.exit(1);
});
