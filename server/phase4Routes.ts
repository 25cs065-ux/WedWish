import { Router, type Response } from 'express';
import { Phase2Error, type Phase2Store } from './phase2Service.ts';
import type { AuthenticatedRequest, AuthMiddleware } from './phase2Routes.ts';
import {
  Phase4Service,
  type ContributionSort,
  type ContributionStatusFilter,
} from './phase4Service.ts';
import {
  generateCoupleWeddingReportPdf,
  generateGuestSafeReportPdf,
} from './pdfReportService.ts';
import type {
  CreateContributionInput,
  CreateDreamFundInput,
  RejectContributionInput,
  SubmitTransactionReferenceInput,
  UpdateDreamFundInput,
} from '../src/types/wedwish.ts';

interface Phase4RouterOptions {
  store: Phase2Store | null;
  firebaseProjectId: string | null;
  requireVerifiedFirebaseUser: AuthMiddleware;
  requireAuthenticatedFirebaseUser: AuthMiddleware;
}

function handlePhase4RouteError(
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
    console.error('[WedWish Phase4] Firestore Admin permission denied:', rawMessage);
    res.status(503).json({
      error: `Backend Firestore access is not yet authorized for Firebase project ${firebaseProjectId || '(unknown)'}. Grant Cloud Datastore User (roles/datastore.user) to the server runtime service account in IAM.`,
      code: 'ADMIN_FIRESTORE_PERMISSION_DENIED',
    });
    return;
  }

  if (grpcErr?.code === 9 || rawMessage.includes('FAILED_PRECONDITION') || rawMessage.includes('index')) {
    console.error('[WedWish Phase4] Firestore index required:', rawMessage);
    res.status(503).json({
      error: 'A Firestore composite index is required for this query. Deploy firestore.indexes.json to your Firebase project.',
      code: 'FIRESTORE_INDEX_REQUIRED',
    });
    return;
  }

  console.error('[WedWish Phase4] Route error:', err);
  res.status(500).json({
    error: 'Something went wrong while processing your request. Please try again.',
    code: 'INTERNAL_ERROR',
  });
}

function parseStatusFilter(raw: unknown): ContributionStatusFilter | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === 'ALL' || upper === 'PENDING' || upper === 'CONFIRMED' || upper === 'REJECTED') {
    return upper;
  }
  return undefined;
}

function parseSortOption(raw: unknown): ContributionSort | undefined {
  if (typeof raw !== 'string') return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower === 'newest' || lower === 'oldest' || lower === 'highest' || lower === 'lowest') {
    return lower;
  }
  return undefined;
}

function safePdfFilenameSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'Wedding';
}

export function createPhase4Router({
  store,
  firebaseProjectId,
  requireVerifiedFirebaseUser,
  requireAuthenticatedFirebaseUser,
}: Phase4RouterOptions): Router {
  const router = Router();

  const getService = (res: Response): Phase4Service | null => {
    if (!store) {
      res.status(503).json({
        error: 'Firebase Firestore backend is not configured on the server.',
        code: 'BACKEND_UNCONFIGURED',
      });
      return null;
    }
    return new Phase4Service(store);
  };

  // ==========================================================================
  // Couple Receiving UPI Configuration
  // ==========================================================================

  router.patch(
    '/api/weddings/:weddingId/upi',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as { upiId?: string; receivingName?: string };
        const upi = await service.updateWeddingUpiSettings(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          {
            upiId: body.upiId,
            receivingName: body.receivingName,
          },
        );
        res.json({ upi });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // Dream Fund Management Endpoints
  // ==========================================================================

  router.post(
    '/api/weddings/:weddingId/funds',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const fund = await service.createDreamFund(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CreateDreamFundInput,
        );
        res.status(201).json({ fund });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/funds',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.getDreamFunds(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.patch(
    '/api/weddings/:weddingId/funds/:fundId',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const fund = await service.updateDreamFund(
          String(req.params.weddingId || ''),
          String(req.params.fundId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as UpdateDreamFundInput,
        );
        res.json({ fund });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.delete(
    '/api/weddings/:weddingId/funds/:fundId',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.deleteDreamFund(
          String(req.params.weddingId || ''),
          String(req.params.fundId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/funds/:fundId/pause',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const fund = await service.pauseDreamFund(
          String(req.params.weddingId || ''),
          String(req.params.fundId || ''),
          req.decodedToken!.uid,
        );
        res.json({ fund });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/funds/:fundId/resume',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const fund = await service.resumeDreamFund(
          String(req.params.weddingId || ''),
          String(req.params.fundId || ''),
          req.decodedToken!.uid,
        );
        res.json({ fund });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // Guest Shagun Contributions & UTR Reference Submission
  // ==========================================================================

  router.post(
    '/api/weddings/:weddingId/funds/:fundId/contributions',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const created = await service.createContribution(
          String(req.params.weddingId || ''),
          String(req.params.fundId || ''),
          req.decodedToken!.uid,
          (req.body || {}) as CreateContributionInput,
        );
        res.status(201).json(created);
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/contributions/:contributionId/submit-reference',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as SubmitTransactionReferenceInput;
        const contribution = await service.submitTransactionReference(
          String(req.params.weddingId || ''),
          String(req.params.contributionId || ''),
          req.decodedToken!.uid,
          body.transactionReference,
        );
        res.json({
          contribution,
          message:
            'Your Shagun submission has been received. The couple will verify your contribution.',
        });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/my-contributions',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const contributions = await service.getGuestContributions(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ contributions });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // Couple Shagun Verification & Unified Dashboard
  // ==========================================================================

  router.get(
    '/api/weddings/:weddingId/contributions',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const contributions = await service.getCoupleContributions(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
          {
            status: parseStatusFilter(req.query.status),
            sort: parseSortOption(req.query.sort),
          },
        );
        res.json({ contributions });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/contributions/:contributionId/confirm',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const result = await service.confirmContribution(
          String(req.params.weddingId || ''),
          String(req.params.contributionId || ''),
          req.decodedToken!.uid,
        );
        res.json(result);
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.post(
    '/api/weddings/:weddingId/contributions/:contributionId/reject',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const body = (req.body || {}) as RejectContributionInput;
        const contribution = await service.rejectContribution(
          String(req.params.weddingId || ''),
          String(req.params.contributionId || ''),
          req.decodedToken!.uid,
          body.rejectionReason,
        );
        res.json({ contribution });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/dashboard',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const dashboard = await service.getUnifiedDashboard(
          String(req.params.weddingId || ''),
          req.decodedToken!.uid,
        );
        res.json({ dashboard });
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  // ==========================================================================
  // PDF Reports (Couple Confidential Full Report & Guest-Safe Summary)
  // ==========================================================================

  router.get(
    '/api/weddings/:weddingId/reports/wedding-summary',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const weddingId = String(req.params.weddingId || '');
        const payload = await service.buildCoupleReportPayload(
          weddingId,
          req.decodedToken!.uid,
        );
        const pdfBuffer = generateCoupleWeddingReportPdf(payload);
        const safeId = safePdfFilenameSegment(payload.dashboard.wedding.weddingId);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="WedWish-${safeId}-Wedding-Report.pdf"`,
        );
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', String(pdfBuffer.length));
        res.status(200).send(pdfBuffer);
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  router.get(
    '/api/weddings/:weddingId/reports/guest-summary',
    requireAuthenticatedFirebaseUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const service = getService(res);
      if (!service) return;
      try {
        const weddingId = String(req.params.weddingId || '');
        const payload = await service.buildGuestSafeSummaryPayload(
          weddingId,
          req.decodedToken!.uid,
        );
        const pdfBuffer = generateGuestSafeReportPdf(payload);
        const safeId = safePdfFilenameSegment(payload.wedding.weddingId);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="WedWish-${safeId}-Guest-Summary.pdf"`,
        );
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', String(pdfBuffer.length));
        res.status(200).send(pdfBuffer);
      } catch (err) {
        handlePhase4RouteError(err, res, firebaseProjectId);
      }
    },
  );

  return router;
}
