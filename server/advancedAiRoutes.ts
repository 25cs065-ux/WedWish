import { Router, type Response } from 'express';
import type { AuthenticatedRequest, AuthMiddleware } from './phase2Routes.ts';
import { Phase2Error, type Phase2Store } from './phase2Service.ts';
import { Phase4Service } from './phase4Service.ts';
import { FamilyReciprocityService } from './familyReciprocityService.ts';
import { PrivacyGuardianService } from './privacyGuardianService.ts';
import { GroupGiftService } from './groupGiftService.ts';
import {
  DEMO_COUPLE_CLAIM_KEY,
  DEMO_WEDDING_ID,
  type CreateFamilyRelationshipInput,
  type CreateGroupGiftInput,
  type GiftPrivacySettings,
  type UpdateFamilyRelationshipInput,
  type UpdateGroupGiftParticipationInput,
} from '../src/types/wedwish.ts';

interface AdvancedAiRouterOptions {
  store: Phase2Store | null;
  firebaseProjectId: string | null;
  requireVerifiedFirebaseUser: AuthMiddleware;
  requireAuthenticatedFirebaseUser: AuthMiddleware;
}

function handleAdvancedAiError(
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
    console.error('[WedWish AdvancedAI] Firestore Admin permission denied:', rawMessage);
    res.status(503).json({
      error: `Backend Firestore access is not yet authorized for Firebase project ${firebaseProjectId || '(unknown)'}.`,
      code: 'ADMIN_FIRESTORE_PERMISSION_DENIED',
    });
    return;
  }

  console.error('[WedWish AdvancedAI] Route error:', err);
  res.status(500).json({
    error: 'Something went wrong while processing your request. Please try again.',
    code: 'INTERNAL_ERROR',
  });
}

export function createAdvancedAiRouter({
  store,
  firebaseProjectId,
  requireVerifiedFirebaseUser,
  requireAuthenticatedFirebaseUser,
}: AdvancedAiRouterOptions): Router {
  const router = Router();

  const assertStore = (res: Response): Phase2Store | null => {
    if (!store) {
      res.status(503).json({
        error: 'Firebase Firestore backend is not configured on the server.',
        code: 'BACKEND_UNCONFIGURED',
      });
      return null;
    }
    return store;
  };

  // ==========================================================================
  // Feature 1: AI Shagun Reciprocity Intelligence ("Family Gifting Insights")
  // Strictly Couple-Only (requireVerifiedFirebaseUser + assertCoupleMember)
  // ==========================================================================

  router.get(
    '/api/weddings/:weddingId/family-relationships',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new FamilyReciprocityService(activeStore);
        const families = await service.listFamilyRelationships(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ families });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/family-relationships',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new FamilyReciprocityService(activeStore);
        const family = await service.createFamilyRelationship(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CreateFamilyRelationshipInput,
        );
        res.status(201).json({ family });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/family-relationships/:familyId',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new FamilyReciprocityService(activeStore);
        const family = await service.updateFamilyRelationship(
          String(req.params.weddingId || ''),
          String(req.params.familyId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as UpdateFamilyRelationshipInput,
        );
        res.json({ family });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.delete(
    '/api/weddings/:weddingId/family-relationships/:familyId',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new FamilyReciprocityService(activeStore);
        const result = await service.deleteFamilyRelationship(
          String(req.params.weddingId || ''),
          String(req.params.familyId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/family-insights/query',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as {
          searchName?: string;
          village?: string;
          occasion?: string;
          familyId?: string | null;
          candidateId?: string | null;
        };
        const service = new FamilyReciprocityService(activeStore);
        const insight = await service.getFamilyGiftingInsight(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          body,
        );
        res.json({ insight });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  // Strictly guest-scoped personal gifting insights (caller's own contributions ONLY)
  router.get(
    '/api/weddings/:weddingId/my-family-insights',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new FamilyReciprocityService(activeStore);
        const insights = await service.getGuestOwnFamilyInsights(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ insights });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // Feature 2: AI Gift Fairness & Privacy Guardian + Gift Privacy Settings
  // ==========================================================================

  router.get(
    '/api/weddings/:weddingId/privacy-settings',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new Phase4Service(activeStore);
        const privacySettings = await service.getPrivacySettings(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ privacySettings });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/privacy-settings',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new Phase4Service(activeStore);
        const privacySettings = await service.updatePrivacySettings(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as Partial<GiftPrivacySettings>,
        );
        res.json({ privacySettings });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/collective-progress',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new Phase4Service(activeStore);
        const progress = await service.getCollectiveFundProgress(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ progress });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/privacy-guardian/ask',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as { question?: string };
        const service = new PrivacyGuardianService(activeStore);
        const response = await service.askPrivacyGuardian(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          String(body.question || ''),
        );
        res.json({ response });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // Feature 3: AI Wedding Gift Negotiation Agent ("AI Group Gift Coordinator")
  // ==========================================================================

  router.get(
    '/api/group-gift-invites/:token',
    async (req, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new GroupGiftService(activeStore);
        const invite = await service.getInvitePreview(String(req.params.token || ''));
        res.json({ invite });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/group-gift-invites/:token/respond',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as {
          decision?: 'ACCEPTED' | 'DECLINED';
          displayName?: string;
        };
        const service = new GroupGiftService(activeStore);
        const tokenValue = String(req.params.token || '');
        const demoClaim = (req.decodedToken as Record<string, unknown> | undefined)?.[
          DEMO_COUPLE_CLAIM_KEY
        ];
        if (demoClaim !== undefined) {
          const preview = await service.getInvitePreview(tokenValue);
          if (preview.weddingId !== DEMO_WEDDING_ID) {
            res.status(403).json({
              error: `Demo sessions are strictly isolated to ${DEMO_WEDDING_ID}.`,
              code: 'DEMO_WEDDING_ISOLATION',
            });
            return;
          }
        }
        const result = await service.respondToInviteByToken(
          tokenValue,
          req.decodedToken!.uid,
          {
            decision: body.decision as 'ACCEPTED' | 'DECLINED',
            displayName: body.displayName,
          },
        );
        res.json(result);
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/group-gifts',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new GroupGiftService(activeStore);
        const groupGifts = await service.listGroupGiftsForUser(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ groupGifts });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/group-gifts',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new GroupGiftService(activeStore);
        const groupGift = await service.createGroupGift(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CreateGroupGiftInput,
        );
        res.status(201).json({ groupGift });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/group-gifts/:groupGiftId',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new GroupGiftService(activeStore);
        const groupGift = await service.getGroupGiftDetail(
          String(req.params.weddingId || ''),
          String(req.params.groupGiftId || ''),
          req.decodedToken!.uid,
        );
        res.json({ groupGift });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/group-gifts/:groupGiftId/invitees',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as { invitees?: string[] };
        const service = new GroupGiftService(activeStore);
        const groupGift = await service.addInvitees(
          String(req.params.weddingId || ''),
          String(req.params.groupGiftId || ''),
          req.decodedToken!.uid,
          Array.isArray(body.invitees) ? body.invitees : [],
        );
        res.json({ groupGift });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/group-gifts/:groupGiftId/participation',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const service = new GroupGiftService(activeStore);
        const groupGift = await service.updateParticipation(
          String(req.params.weddingId || ''),
          String(req.params.groupGiftId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as UpdateGroupGiftParticipationInput,
        );
        res.json({ groupGift });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/group-gifts/:groupGiftId/approve',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as { approved?: boolean };
        const service = new GroupGiftService(activeStore);
        const groupGift = await service.submitApproval(
          String(req.params.weddingId || ''),
          String(req.params.groupGiftId || ''),
          req.decodedToken!.uid,
          Boolean(body.approved),
        );
        res.json({ groupGift });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/group-gifts/:groupGiftId/authorize-purchase',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as { note?: string };
        const service = new GroupGiftService(activeStore);
        const groupGift = await service.authorizePurchase(
          String(req.params.weddingId || ''),
          String(req.params.groupGiftId || ''),
          req.decodedToken!.uid,
          body.note,
        );
        res.json({ groupGift });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/group-gifts/:groupGiftId/assistant',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const activeStore = assertStore(res);
      if (!activeStore) return;
      try {
        const body = (req.body || {}) as { question?: string };
        const service = new GroupGiftService(activeStore);
        const assistant = await service.askNegotiationAssistant(
          String(req.params.weddingId || ''),
          String(req.params.groupGiftId || ''),
          req.decodedToken!.uid,
          String(body.question || ''),
        );
        res.json({ assistant });
      } catch (err) {
        handleAdvancedAiError(err, res, firebaseProjectId);
      }
    },
  );

  return router;
}
