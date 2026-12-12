import { Router, type Request, type Response } from 'express';
import type { App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import {
  DEMO_COUPLE_CLAIM_KEY,
  DEMO_COUPLE_UID,
  DEMO_INVITATION_CODE,
  DEMO_ROLE_CLAIM_KEY,
  DEMO_SAMPLE_GUEST_NAME,
  DEMO_SAMPLE_GUEST_UID,
  DEMO_WEDDING_ID,
  type DemoRole,
} from '../src/types/wedwish.ts';
import type { AuthenticatedRequest, AuthMiddleware } from './phase2Routes.ts';
import { Phase2Error, type Phase2Store } from './phase2Service.ts';
import {
  DEMO_SEED_VERSION,
  ensureDemoWeddingSeeded,
  seedDemoWedding,
  type DemoSeedSummary,
} from './demoSeedService.ts';

export interface DemoTokenIssuer {
  createCustomToken(uid: string, claims: Record<string, unknown>): Promise<string>;
}

export type RawIdTokenVerifier = (idToken: string) => Promise<DecodedIdToken>;

export interface DemoSessionRecord {
  uid: string;
  weddingId: typeof DEMO_WEDDING_ID;
  role: DemoRole;
  effectiveUid: string;
  isDemo: true;
  expiresAtMs: number;
}

const DEMO_SESSIONS_COLLECTION = `weddings/${DEMO_WEDDING_ID}/demoSessions`;
const DEMO_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEMO_SESSION_CACHE_TTL_MS = 30 * 1000; // 30 seconds

interface CachedDemoSession {
  session: DemoSessionRecord | null;
  cachedUntilMs: number;
}

const demoSessionCache = new Map<string, CachedDemoSession>();

export function clearDemoSessionCache(uid?: string): void {
  if (uid) {
    demoSessionCache.delete(uid);
  } else {
    demoSessionCache.clear();
  }
}

export async function registerDemoSession(
  store: Phase2Store,
  uid: string,
  role: DemoRole,
): Promise<DemoSessionRecord> {
  const effectiveUid = role === 'couple' ? DEMO_COUPLE_UID : DEMO_SAMPLE_GUEST_UID;
  const expiresAtMs = Date.now() + DEMO_SESSION_TTL_MS;
  const record: DemoSessionRecord = {
    uid,
    weddingId: DEMO_WEDDING_ID,
    role,
    effectiveUid,
    isDemo: true,
    expiresAtMs,
  };

  await store.setDoc(`${DEMO_SESSIONS_COLLECTION}/${uid}`, {
    ...record,
    createdAt: store.now(),
    updatedAt: store.now(),
  });

  demoSessionCache.set(uid, {
    session: record,
    cachedUntilMs: Date.now() + DEMO_SESSION_CACHE_TTL_MS,
  });

  return record;
}

export async function resolveDemoSession(
  store: Phase2Store | null,
  uid: string,
): Promise<DemoSessionRecord | null> {
  if (!store || !uid) return null;

  const nowMs = Date.now();
  const cached = demoSessionCache.get(uid);
  if (cached && cached.cachedUntilMs > nowMs) {
    if (cached.session && cached.session.expiresAtMs <= nowMs) {
      demoSessionCache.delete(uid);
      return null;
    }
    return cached.session;
  }

  try {
    const doc = await store.getDoc(`${DEMO_SESSIONS_COLLECTION}/${uid}`);
    if (
      !doc ||
      doc.weddingId !== DEMO_WEDDING_ID ||
      (doc.role !== 'couple' && doc.role !== 'guest') ||
      typeof doc.expiresAtMs !== 'number' ||
      doc.expiresAtMs <= nowMs
    ) {
      demoSessionCache.set(uid, {
        session: null,
        cachedUntilMs: nowMs + DEMO_SESSION_CACHE_TTL_MS,
      });
      return null;
    }

    const session: DemoSessionRecord = {
      uid,
      weddingId: DEMO_WEDDING_ID,
      role: doc.role,
      effectiveUid: doc.role === 'couple' ? DEMO_COUPLE_UID : DEMO_SAMPLE_GUEST_UID,
      isDemo: true,
      expiresAtMs: doc.expiresAtMs,
    };
    demoSessionCache.set(uid, {
      session,
      cachedUntilMs: nowMs + DEMO_SESSION_CACHE_TTL_MS,
    });
    return session;
  } catch {
    return null;
  }
}

export async function revokeDemoSession(
  store: Phase2Store | null,
  uid: string,
): Promise<void> {
  demoSessionCache.delete(uid);
  if (!store || !uid) return;
  try {
    await store.deleteDoc(`${DEMO_SESSIONS_COLLECTION}/${uid}`);
  } catch {
    // Ignore if already removed
  }
}

export interface DemoRateLimiterConfig {
  windowMs: number;
  maxRequests: number;
  cooldownMs?: number;
}

export interface DemoRateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export class InMemoryRateLimiter {
  private readonly timestampsByKey = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly cooldownMs: number;

  constructor(config: DemoRateLimiterConfig) {
    this.windowMs = config.windowMs;
    this.maxRequests = config.maxRequests;
    this.cooldownMs = config.cooldownMs ?? 0;
  }

  checkAndRecord(key: string, nowMs = Date.now()): DemoRateLimitResult {
    const existing = this.timestampsByKey.get(key) ?? [];
    const cutoff = nowMs - this.windowMs;
    const recent = existing.filter((ts) => ts > cutoff);

    if (this.cooldownMs > 0 && recent.length > 0) {
      const last = recent[recent.length - 1];
      const remainingCooldown = this.cooldownMs - (nowMs - last);
      if (remainingCooldown > 0) {
        this.timestampsByKey.set(key, recent);
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(remainingCooldown / 1000)),
        };
      }
    }

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0];
      const retryMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.timestampsByKey.set(key, recent);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(retryMs / 1000)),
      };
    }

    recent.push(nowMs);
    this.timestampsByKey.set(key, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export function isValidDemoCoupleClaims(decoded?: DecodedIdToken | Record<string, unknown>): boolean {
  if (!decoded) return false;
  const record = decoded as Record<string, unknown>;
  return (
    record[DEMO_COUPLE_CLAIM_KEY] === DEMO_WEDDING_ID &&
    record[DEMO_ROLE_CLAIM_KEY] === 'couple' &&
    record.uid === DEMO_COUPLE_UID
  );
}

export function isValidDemoGuestClaims(decoded?: DecodedIdToken | Record<string, unknown>): boolean {
  if (!decoded) return false;
  const record = decoded as Record<string, unknown>;
  return (
    record[DEMO_COUPLE_CLAIM_KEY] === DEMO_WEDDING_ID &&
    record[DEMO_ROLE_CLAIM_KEY] === 'guest' &&
    record.uid === DEMO_SAMPLE_GUEST_UID
  );
}

export function validateOptionalDemoWeddingParam(rawWeddingId: unknown): {
  valid: boolean;
  error?: string;
} {
  if (rawWeddingId === undefined || rawWeddingId === null || rawWeddingId === '') {
    return { valid: true };
  }
  if (typeof rawWeddingId !== 'string') {
    return { valid: false, error: 'Wedding ID must be a string.' };
  }
  const normalized = rawWeddingId.trim().toUpperCase();
  if (normalized !== DEMO_WEDDING_ID) {
    return {
      valid: false,
      error: `Demo operations are strictly restricted to the built-in demo wedding (${DEMO_WEDDING_ID}).`,
    };
  }
  return { valid: true };
}

export function isCustomTokenSigningUnavailableError(err: unknown): boolean {
  const firebaseErr = err as { code?: string | number; message?: string } | null;
  const code = String(firebaseErr?.code || '');
  const message = firebaseErr?.message || (err instanceof Error ? err.message : String(err));
  return (
    code === 'auth/insufficient-permission' ||
    code === 'auth/invalid-credential' ||
    code === 'app/unable-to-parse-response' ||
    code === 'app/invalid-credential' ||
    message.includes('iam.serviceAccounts.signBlob') ||
    message.includes("Permission 'iam.serviceAccounts.signBlob' denied") ||
    message.includes('Error while parsing response data') ||
    message.includes('Failed to determine service account') ||
    message.includes('create-custom-tokens')
  );
}

function getClientKey(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return String(ip).slice(0, 120);
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

function handleDemoRouteError(
  err: unknown,
  res: Response,
  firebaseProjectId: string | null,
): void {
  if (err instanceof Phase2Error) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  const firebaseErr = err as { code?: string | number; message?: string } | null;
  const code = String(firebaseErr?.code || '');
  const message = firebaseErr?.message || (err instanceof Error ? err.message : String(err));

  if (isCustomTokenSigningUnavailableError(err)) {
    console.warn('[WedWish Demo] Custom token signing unavailable:', {
      projectId: firebaseProjectId,
      code: code || 'SIGNING_UNAVAILABLE',
    });
    res.status(503).json({
      error:
        'Demo custom-token signing is unavailable in this environment. Guests can still join WW-DEMO-2027 using "Continue with my name".',
      code: 'DEMO_TOKEN_SIGNING_UNAVAILABLE',
    });
    return;
  }

  if (
    firebaseErr?.code === 7 ||
    code === 'permission-denied' ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('Missing or insufficient permissions')
  ) {
    console.error('[WedWish Demo] Firestore Admin permission denied:', {
      projectId: firebaseProjectId,
    });
    res.status(503).json({
      error: `Backend Firestore access is not yet authorized for Firebase project ${firebaseProjectId || '(unknown)'}.`,
      code: 'ADMIN_FIRESTORE_PERMISSION_DENIED',
    });
    return;
  }

  console.error('[WedWish Demo] Route error:', { code, message });
  res.status(500).json({
    error: 'Unable to complete the demo request right now. Please try again.',
    code: 'DEMO_INTERNAL_ERROR',
  });
}

export interface DemoRouterOptions {
  adminApp: App | null;
  tokenIssuer?: DemoTokenIssuer | null;
  verifyRawIdToken?: RawIdTokenVerifier | null;
  store: Phase2Store | null;
  firebaseProjectId: string | null;
  requireAuthenticatedFirebaseUser: AuthMiddleware;
  resetRateLimiter?: InMemoryRateLimiter;
  tokenRateLimiter?: InMemoryRateLimiter;
}

export function createDemoRouter({
  adminApp,
  tokenIssuer,
  verifyRawIdToken,
  store,
  firebaseProjectId,
  requireAuthenticatedFirebaseUser,
  resetRateLimiter,
  tokenRateLimiter,
}: DemoRouterOptions): Router {
  const router = Router();

  const effectiveTokenIssuer: DemoTokenIssuer | null =
    tokenIssuer ??
    (adminApp
      ? {
          createCustomToken: (uid, claims) => getAuth(adminApp).createCustomToken(uid, claims),
        }
      : null);

  const effectiveVerifyIdToken: RawIdTokenVerifier | null =
    verifyRawIdToken ??
    (adminApp ? (idToken: string) => getAuth(adminApp).verifyIdToken(idToken) : null);

  // Strict rate limit for destructive demo reset (max 5 resets / 10 min, 15s cooldown)
  const resetLimiter =
    resetRateLimiter ??
    new InMemoryRateLimiter({
      windowMs: 10 * 60 * 1000,
      maxRequests: 5,
      cooldownMs: 15 * 1000,
    });

  // Gentle abuse protection for custom demo token / session issuance (30/min per IP)
  const mintLimiter =
    tokenRateLimiter ??
    new InMemoryRateLimiter({
      windowMs: 60 * 1000,
      maxRequests: 30,
    });

  // Public read-only status metadata for the built-in demo wedding
  router.get('/api/demo/status', async (_req: Request, res: Response) => {
    let seeded = false;
    let seedVersion = 0;

    if (store) {
      try {
        const doc = await store.getDoc(`weddings/${DEMO_WEDDING_ID}`);
        if (doc && doc.isDemo === true) {
          seeded = true;
          seedVersion = typeof doc.demoSeedVersion === 'number' ? doc.demoSeedVersion : 0;
        }
      } catch {
        // Non-fatal: still return static demo metadata
      }
    }

    res.json({
      weddingId: DEMO_WEDDING_ID,
      invitationCode: DEMO_INVITATION_CODE,
      coupleLabel: 'Ananya Desai & Karan Joshi',
      weddingDate: '2027-02-14',
      location: 'Vadodara',
      sampleGuestName: DEMO_SAMPLE_GUEST_NAME,
      seeded,
      seedVersion,
      expectedSeedVersion: DEMO_SEED_VERSION,
    });
  });

  // Mint isolated Firebase custom token for the built-in demo couple dashboard,
  // or instruct the client to activate a server-verified anonymous demo session when signBlob IAM is unavailable.
  router.post('/api/demo/token/couple', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { weddingId?: unknown };
    const weddingCheck = validateOptionalDemoWeddingParam(body.weddingId);
    if (!weddingCheck.valid) {
      res.status(400).json({
        error: weddingCheck.error,
        code: 'INVALID_DEMO_WEDDING_ID',
      });
      return;
    }

    const rate = mintLimiter.checkAndRecord(`couple:${getClientKey(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: `Too many demo login attempts. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
        code: 'DEMO_TOKEN_RATE_LIMITED',
      });
      return;
    }

    if (!effectiveTokenIssuer) {
      res.status(503).json({
        error: 'Firebase Authentication is not configured on the server.',
        code: 'FIREBASE_UNCONFIGURED',
      });
      return;
    }

    try {
      // Ensure demo dataset exists before the couple dashboard opens (non-fatal if already seeded)
      if (store) {
        await ensureDemoWeddingSeeded(store);
      }

      try {
        const customToken = await effectiveTokenIssuer.createCustomToken(DEMO_COUPLE_UID, {
          [DEMO_COUPLE_CLAIM_KEY]: DEMO_WEDDING_ID,
          [DEMO_ROLE_CLAIM_KEY]: 'couple',
        });

        res.json({
          mode: 'custom_token',
          customToken,
          weddingId: DEMO_WEDDING_ID,
          role: 'couple',
          uid: DEMO_COUPLE_UID,
          displayName: 'Ananya Desai & Karan Joshi (Demo)',
        });
        return;
      } catch (signErr) {
        if (store && isCustomTokenSigningUnavailableError(signErr)) {
          console.warn(
            '[WedWish Demo] Custom token signing unavailable for demo couple; using verified anonymous demo session fallback.',
          );
          res.json({
            mode: 'anonymous_session',
            customToken: null,
            weddingId: DEMO_WEDDING_ID,
            role: 'couple',
            uid: DEMO_COUPLE_UID,
            displayName: 'Ananya Desai & Karan Joshi (Demo)',
          });
          return;
        }
        throw signErr;
      }
    } catch (err) {
      handleDemoRouteError(err, res, firebaseProjectId);
    }
  });

  // Mint isolated Firebase custom token for the pre-populated sample guest persona (Neha Kulkarni),
  // or fall back cleanly to a server-verified anonymous demo session when signBlob IAM is unavailable.
  router.post('/api/demo/token/guest', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { weddingId?: unknown; guestId?: unknown };
    const weddingCheck = validateOptionalDemoWeddingParam(body.weddingId);
    if (!weddingCheck.valid) {
      res.status(400).json({
        error: weddingCheck.error,
        code: 'INVALID_DEMO_WEDDING_ID',
      });
      return;
    }
    if (
      body.guestId !== undefined &&
      body.guestId !== null &&
      body.guestId !== '' &&
      body.guestId !== DEMO_SAMPLE_GUEST_UID
    ) {
      res.status(400).json({
        error: `Only the built-in sample guest persona (${DEMO_SAMPLE_GUEST_NAME}) can be signed into via demo guest token.`,
        code: 'INVALID_DEMO_GUEST_ID',
      });
      return;
    }

    const rate = mintLimiter.checkAndRecord(`guest:${getClientKey(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: `Too many demo login attempts. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
        code: 'DEMO_TOKEN_RATE_LIMITED',
      });
      return;
    }

    if (!effectiveTokenIssuer) {
      res.status(503).json({
        error: 'Firebase Authentication is not configured on the server.',
        code: 'FIREBASE_UNCONFIGURED',
      });
      return;
    }

    try {
      if (store) {
        await ensureDemoWeddingSeeded(store);
      }

      try {
        const customToken = await effectiveTokenIssuer.createCustomToken(DEMO_SAMPLE_GUEST_UID, {
          [DEMO_COUPLE_CLAIM_KEY]: DEMO_WEDDING_ID,
          [DEMO_ROLE_CLAIM_KEY]: 'guest',
        });

        res.json({
          mode: 'custom_token',
          customToken,
          weddingId: DEMO_WEDDING_ID,
          role: 'guest',
          uid: DEMO_SAMPLE_GUEST_UID,
          guestName: DEMO_SAMPLE_GUEST_NAME,
        });
        return;
      } catch (signErr) {
        if (store && isCustomTokenSigningUnavailableError(signErr)) {
          console.warn(
            '[WedWish Demo] Custom token signing unavailable for sample guest; using verified anonymous demo session fallback.',
          );
          res.json({
            mode: 'anonymous_session',
            customToken: null,
            weddingId: DEMO_WEDDING_ID,
            role: 'guest',
            uid: DEMO_SAMPLE_GUEST_UID,
            guestName: DEMO_SAMPLE_GUEST_NAME,
          });
          return;
        }
        throw signErr;
      }
    } catch (err) {
      handleDemoRouteError(err, res, firebaseProjectId);
    }
  });

  // Activate a server-verified anonymous demo session strictly scoped to WW-DEMO-2027.
  // Used automatically when Firebase custom-token signing (iam.serviceAccounts.signBlob) is unavailable.
  async function handleActivateAnonymousDemoSession(
    req: Request,
    res: Response,
    role: DemoRole,
  ): Promise<void> {
    const body = (req.body || {}) as { weddingId?: unknown };
    const weddingCheck = validateOptionalDemoWeddingParam(body.weddingId);
    if (!weddingCheck.valid) {
      res.status(400).json({
        error: weddingCheck.error,
        code: 'INVALID_DEMO_WEDDING_ID',
      });
      return;
    }

    const rate = mintLimiter.checkAndRecord(`session:${role}:${getClientKey(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: `Too many demo session attempts. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
        code: 'DEMO_TOKEN_RATE_LIMITED',
      });
      return;
    }

    if (!effectiveVerifyIdToken || !store) {
      res.status(503).json({
        error: 'Firebase backend is not configured on the server.',
        code: 'FIREBASE_UNCONFIGURED',
      });
      return;
    }

    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({
        error: 'Missing Authorization Bearer token.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }

    let decoded: DecodedIdToken;
    try {
      decoded = await effectiveVerifyIdToken(idToken);
    } catch {
      res.status(401).json({
        error: 'Invalid Firebase authentication token.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }

    // Security invariant: NEVER attach a demo session to a real Google/email user account.
    if (decoded.firebase?.sign_in_provider !== 'anonymous') {
      res.status(403).json({
        error: 'Demo fallback sessions require an anonymous Firebase session so real user accounts remain isolated.',
        code: 'ANONYMOUS_AUTH_REQUIRED',
      });
      return;
    }

    try {
      await ensureDemoWeddingSeeded(store);
      const session = await registerDemoSession(store, decoded.uid, role);
      res.json({
        active: true,
        mode: 'anonymous_session',
        weddingId: DEMO_WEDDING_ID,
        role: session.role,
        uid: decoded.uid,
        effectiveUid: session.effectiveUid,
        ...(role === 'couple'
          ? { displayName: 'Ananya Desai & Karan Joshi (Demo)' }
          : { guestName: DEMO_SAMPLE_GUEST_NAME }),
      });
    } catch (err) {
      handleDemoRouteError(err, res, firebaseProjectId);
    }
  }

  router.post('/api/demo/session/couple', async (req: Request, res: Response) => {
    await handleActivateAnonymousDemoSession(req, res, 'couple');
  });

  router.post('/api/demo/session/guest', async (req: Request, res: Response) => {
    await handleActivateAnonymousDemoSession(req, res, 'guest');
  });

  // Restore server-verified demo session metadata for the caller's current Firebase ID token
  router.get('/api/demo/session/me', async (req: Request, res: Response) => {
    if (!effectiveVerifyIdToken) {
      res.json({ active: false, weddingId: null, role: null, effectiveUid: null });
      return;
    }

    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.json({ active: false, weddingId: null, role: null, effectiveUid: null });
      return;
    }

    try {
      const decoded = await effectiveVerifyIdToken(idToken);
      if (isValidDemoCoupleClaims(decoded)) {
        res.json({
          active: true,
          mode: 'custom_token',
          weddingId: DEMO_WEDDING_ID,
          role: 'couple',
          effectiveUid: DEMO_COUPLE_UID,
        });
        return;
      }
      if (isValidDemoGuestClaims(decoded)) {
        res.json({
          active: true,
          mode: 'custom_token',
          weddingId: DEMO_WEDDING_ID,
          role: 'guest',
          effectiveUid: DEMO_SAMPLE_GUEST_UID,
        });
        return;
      }

      if (decoded.firebase?.sign_in_provider === 'anonymous' && store) {
        const session = await resolveDemoSession(store, decoded.uid);
        if (session) {
          res.json({
            active: true,
            mode: 'anonymous_session',
            weddingId: session.weddingId,
            role: session.role,
            effectiveUid: session.effectiveUid,
          });
          return;
        }
      }

      res.json({ active: false, weddingId: null, role: null, effectiveUid: null });
    } catch {
      res.status(401).json({
        error: 'Invalid Firebase authentication token.',
        code: 'UNAUTHENTICATED',
      });
    }
  });

  // Revoke an active server-backed demo session (e.g., when switching to "Continue with my name" or exiting demo)
  router.post('/api/demo/session/logout', async (req: Request, res: Response) => {
    const idToken = extractBearerToken(req);
    if (idToken && effectiveVerifyIdToken) {
      try {
        const decoded = await effectiveVerifyIdToken(idToken);
        await revokeDemoSession(store, decoded.uid);
      } catch {
        // Non-fatal on logout
      }
    }
    res.json({ success: true });
  });

  // Protected, rate-limited demo reset endpoint — strictly operates on WW-DEMO-2027 only
  router.post(
    '/api/demo/reset',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as { weddingId?: unknown };
      const queryWeddingId = typeof req.query.weddingId === 'string' ? req.query.weddingId : undefined;

      const bodyCheck = validateOptionalDemoWeddingParam(body.weddingId);
      const queryCheck = validateOptionalDemoWeddingParam(queryWeddingId);
      if (!bodyCheck.valid || !queryCheck.valid) {
        res.status(400).json({
          error: bodyCheck.error || queryCheck.error,
          code: 'INVALID_DEMO_WEDDING_ID',
        });
        return;
      }

      if (!isValidDemoCoupleClaims(req.decodedToken)) {
        res.status(403).json({
          error:
            'Only the authenticated demo couple session for WW-DEMO-2027 can reset the demo dataset.',
          code: 'DEMO_COUPLE_REQUIRED',
        });
        return;
      }

      if (!store) {
        res.status(503).json({
          error: 'Firebase Firestore backend is not configured on the server.',
          code: 'BACKEND_UNCONFIGURED',
        });
        return;
      }

      const rate = resetLimiter.checkAndRecord(`reset:${DEMO_WEDDING_ID}`);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        res.status(429).json({
          error: `Demo data was just reset. Please wait ${rate.retryAfterSeconds} seconds before resetting again.`,
          code: 'DEMO_RESET_RATE_LIMITED',
          retryAfterSeconds: rate.retryAfterSeconds,
        });
        return;
      }

      try {
        const summary: DemoSeedSummary = await seedDemoWedding(store, { forceReset: true });
        console.info(
          `[WedWish Demo] Demo dataset ${DEMO_WEDDING_ID} reset by ${req.decodedToken?.uid} (guests=${summary.counts.guests}, gifts=${summary.counts.gifts}, contributions=${summary.counts.contributions}).`,
        );
        res.json({
          success: true,
          message: 'Demo wedding WW-DEMO-2027 has been restored to its original sample state.',
          summary,
        });
      } catch (err) {
        handleDemoRouteError(err, res, firebaseProjectId);
      }
    },
  );

  return router;
}
