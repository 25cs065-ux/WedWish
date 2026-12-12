import { Router, type Request, type Response, type NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { GiftConflictDetectionService } from './conflictDetectionService.ts';
import { Phase2Error, Phase2Service, type Phase2Store } from './phase2Service.ts';
import type {
  AiConflictDecisionInput,
  CheckGiftConflictInput,
  CreateGiftInput,
  CreateSuggestionInput,
  UpdateGiftInput,
  UpdateSuggestionInput,
} from '../src/types/wedwish.ts';

export interface AuthenticatedRequest extends Request {
  decodedToken?: DecodedIdToken;
}

export type AuthMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => Promise<void> | void;

interface Phase2RouterOptions {
  store: Phase2Store | null;
  firebaseProjectId: string | null;
  requireVerifiedFirebaseUser: AuthMiddleware;
  requireAuthenticatedFirebaseUser: AuthMiddleware;
}

function handlePhase2RouteError(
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

  const grpcErr = err as { code?: number | string; message?: string } | null;
  const rawMessage = grpcErr?.message || (err instanceof Error ? err.message : 'Unexpected server error');

  if (
    grpcErr?.code === 7 ||
    grpcErr?.code === 'permission-denied' ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('Missing or insufficient permissions')
  ) {
    console.error('[WedWish Phase2] Firestore Admin permission denied:', rawMessage);
    res.status(503).json({
      error: `Backend Firestore access is not yet authorized for Firebase project ${firebaseProjectId || '(unknown)'}. Grant Cloud Datastore User (roles/datastore.user) to the server runtime service account in IAM.`,
      code: 'ADMIN_FIRESTORE_PERMISSION_DENIED',
    });
    return;
  }

  if (grpcErr?.code === 9 || rawMessage.includes('FAILED_PRECONDITION') || rawMessage.includes('index')) {
    console.error('[WedWish Phase2] Firestore index required:', rawMessage);
    res.status(503).json({
      error: 'A Firestore composite index is required for this query. Deploy firestore.indexes.json to your Firebase project.',
      code: 'FIRESTORE_INDEX_REQUIRED',
    });
    return;
  }

  console.error('[WedWish Phase2] Route error:', err);
  res.status(500).json({
    error: 'Something went wrong while processing your request. Please try again.',
    code: 'INTERNAL_ERROR',
  });
}

export function createPhase2Router({
  store,
  firebaseProjectId,
  requireVerifiedFirebaseUser,
  requireAuthenticatedFirebaseUser,
}: Phase2RouterOptions): Router {
  const router = Router();
  const conflictService = store ? new GiftConflictDetectionService(store) : null;

  const getService = (res: Response): Phase2Service | null => {
    if (!store) {
      res.status(503).json({
        error: 'Firebase Firestore backend is not configured on the server.',
        code: 'BACKEND_UNCONFIGURED',
      });
      return null;
    }
    return new Phase2Service(store);
  };

  // ==========================================================================
  // Couple Endpoints (Verified Google Account Required + Couple Ownership Check)
  // ==========================================================================

  router.post(
    '/api/weddings/:weddingId/gifts',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const gift = await service.createGift(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CreateGiftInput,
        );
        res.status(201).json({ gift });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/gifts',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const gifts = await service.getCoupleGifts(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ gifts });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/gifts/:giftId',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const gift = await service.updateGift(
          String(req.params.weddingId || ''),
          String(req.params.giftId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as UpdateGiftInput,
        );
        res.json({ gift });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.delete(
    '/api/weddings/:weddingId/gifts/:giftId',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.deleteGift(
          String(req.params.weddingId || ''),
          String(req.params.giftId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/reservations',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const reservations = await service.getCoupleReservations(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ reservations });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/reservations/:reservationId/received',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const reservation = await service.markReservationReceived(
          String(req.params.weddingId || ''),
          String(req.params.reservationId || ''),
          req.decodedToken!.uid,
        );
        res.json({ reservation });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/reservations/:reservationId/thank-you',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as { message?: unknown };
        const reservation = await service.sendReservationThankYou(
          String(req.params.weddingId || ''),
          String(req.params.reservationId || ''),
          req.decodedToken!.uid,
          typeof body.message === 'string' ? body.message : '',
        );
        res.json({ reservation });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/suggestions',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const suggestions = await service.getCoupleSuggestions(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ suggestions });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/suggestions/:suggestionId/received',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const suggestion = await service.markSuggestionReceived(
          String(req.params.weddingId || ''),
          String(req.params.suggestionId || ''),
          req.decodedToken!.uid,
        );
        res.json({ suggestion });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/suggestions/:suggestionId/thank-you',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as { message?: unknown };
        const suggestion = await service.sendSuggestionThankYou(
          String(req.params.weddingId || ''),
          String(req.params.suggestionId || ''),
          req.decodedToken!.uid,
          typeof body.message === 'string' ? body.message : '',
        );
        res.json({ suggestion });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/settings',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as { hideReservedGifts?: unknown };
        const settings = await service.updateWeddingSettings(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          { hideReservedGifts: body.hideReservedGifts as boolean },
        );
        res.json({ settings });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // Guest Endpoints (Authenticated Anonymous or Signed-In Firebase User)
  // ==========================================================================

  router.get(
    '/api/weddings/:weddingId/public-gifts',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.getPublicGifts(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  // Phase 3: AI-Powered Gift Conflict Detection
  router.post(
    '/api/weddings/:weddingId/gifts/check-conflict',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!conflictService) {
        res.status(503).json({
          error: 'Firebase Firestore backend is not configured on the server.',
          code: 'BACKEND_UNCONFIGURED',
        });
        return;
      }
      try {
        const result = await conflictService.checkGiftConflict(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CheckGiftConflictInput,
        );
        res.json(result);
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/gifts/:giftId/reserve',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as AiConflictDecisionInput;
        const result = await service.reserveGift(
          String(req.params.weddingId || ''),
          String(req.params.giftId || ''),
          req.decodedToken!.uid,
          body,
        );
        res.status(201).json(result);
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/reservations/:reservationId/cancel',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.cancelReservation(
          String(req.params.weddingId || ''),
          String(req.params.reservationId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/my-reservations',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const reservations = await service.getGuestReservations(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ reservations });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/my-suggestions',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const suggestions = await service.getGuestSuggestions(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ suggestions });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/suggestions',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const suggestion = await service.createSuggestion(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CreateSuggestionInput,
        );
        res.status(201).json({ suggestion });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/suggestions/:suggestionId',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const suggestion = await service.updateGuestSuggestion(
          String(req.params.weddingId || ''),
          String(req.params.suggestionId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as UpdateSuggestionInput,
        );
        res.json({ suggestion });
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/suggestions/:suggestionId/cancel',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.cancelGuestSuggestion(
          String(req.params.weddingId || ''),
          String(req.params.suggestionId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase2RouteError(err, res, firebaseProjectId);
      }
    },
  );

  return router;
}
