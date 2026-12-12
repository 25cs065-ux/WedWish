import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  normalizeContributionStatus,
  normalizeGiftPlanStatus,
  type ContributionStatus,
  type ReservationStatus,
} from '../src/types/wedwish.js';

export const OBSOLETE_GIFT_APPROVAL_FIELDS = [
  'approved',
  'rejected',
  'approvalStatus',
  'pendingApproval',
  'approvedAt',
  'reviewedAt',
  'reviewedBy',
  'convertedGiftId',
] as const;

export const OBSOLETE_CONTRIBUTION_REJECTION_FIELDS = [
  'rejectedAt',
  'rejectedBy',
  'rejectionReason',
  'approved',
  'rejected',
] as const;

export interface WeddingMigrationReport {
  weddingId: string;
  reservationsUpdated: number;
  suggestionsUpdated: number;
  contributionsUpdated: number;
  dreamFundsRecalculated: number;
}

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure helper to compute normalized update fields for a legacy physical gift reservation.
 */
export function buildReservationMigrationPatch(
  raw: Record<string, unknown>,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  let changed = false;

  const normalizedStatus: ReservationStatus = normalizeGiftPlanStatus(raw.status);
  if (raw.status !== normalizedStatus) {
    patch.status = normalizedStatus;
    changed = true;
  }

  for (const obsoleteField of OBSOLETE_GIFT_APPROVAL_FIELDS) {
    if (obsoleteField in raw) {
      patch[obsoleteField] = FieldValue.delete();
      changed = true;
    }
  }

  return changed ? patch : null;
}

/**
 * Pure helper to compute normalized update fields for a legacy guest gift suggestion/plan.
 */
export function buildSuggestionMigrationPatch(
  raw: Record<string, unknown>,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  let changed = false;

  const normalizedStatus: ReservationStatus = normalizeGiftPlanStatus(raw.status);
  if (raw.status !== normalizedStatus) {
    patch.status = normalizedStatus;
    changed = true;
  }

  for (const obsoleteField of OBSOLETE_GIFT_APPROVAL_FIELDS) {
    if (obsoleteField in raw) {
      patch[obsoleteField] = FieldValue.delete();
      changed = true;
    }
  }

  return changed ? patch : null;
}

/**
 * Pure helper to compute normalized update fields for a legacy money contribution.
 * Never deletes user or contribution data.
 */
export function buildContributionMigrationPatch(
  raw: Record<string, unknown>,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  let changed = false;

  const normalizedStatus: ContributionStatus = normalizeContributionStatus(raw.status);
  if (raw.status !== normalizedStatus) {
    patch.status = normalizedStatus;
    changed = true;
  }

  if (normalizedStatus === 'PLEASE_RECHECK') {
    if (raw.recheckRequestedAt === undefined) {
      patch.recheckRequestedAt = raw.rejectedAt ?? null;
      changed = true;
    }
    if (raw.recheckRequestedBy === undefined) {
      patch.recheckRequestedBy = raw.rejectedBy ?? null;
      changed = true;
    }
  } else {
    if (raw.recheckRequestedAt === undefined) {
      patch.recheckRequestedAt = null;
      changed = true;
    }
    if (raw.recheckRequestedBy === undefined) {
      patch.recheckRequestedBy = null;
      changed = true;
    }
  }

  if (typeof raw.village !== 'string') {
    patch.village = '';
    changed = true;
  }

  if (typeof raw.occasion !== 'string' || !raw.occasion.trim()) {
    patch.occasion = 'Wedding';
    changed = true;
  }

  for (const obsoleteField of OBSOLETE_CONTRIBUTION_REJECTION_FIELDS) {
    if (obsoleteField in raw) {
      patch[obsoleteField] = FieldValue.delete();
      changed = true;
    }
  }

  return changed ? patch : null;
}

/**
 * Idempotently migrates existing records for a wedding to the refactored data model:
 * - Normalizes legacy physical gift reservation & suggestion statuses to PLANNED_WITH_LOVE / RECEIVED / CANCELLED.
 * - Strips obsolete gift approval fields (approved, rejected, reviewedAt, reviewedBy, convertedGiftId, etc.).
 * - Normalizes legacy money contribution statuses (PENDING -> AWAITING_PAYMENT_CHECK,
 *   CONFIRMED -> RECEIVED_WITH_LOVE, REJECTED -> PLEASE_RECHECK) and strips rejection fields.
 * - Recalculates Dream Fund confirmedTotal & confirmedCount solely from RECEIVED_WITH_LOVE contributions.
 * - Never deletes existing users, weddings, gift plans, or contributions.
 */
export async function migrateWeddingLegacyRecords(
  db: Firestore,
  weddingId: string,
): Promise<WeddingMigrationReport> {
  const report: WeddingMigrationReport = {
    weddingId,
    reservationsUpdated: 0,
    suggestionsUpdated: 0,
    contributionsUpdated: 0,
    dreamFundsRecalculated: 0,
  };

  // 1. Reservations
  const reservationsSnap = await db
    .collection('reservations')
    .where('weddingId', '==', weddingId)
    .get();

  for (const docSnap of reservationsSnap.docs) {
    const patch = buildReservationMigrationPatch(docSnap.data() as Record<string, unknown>);
    if (patch) {
      await docSnap.ref.update(patch);
      report.reservationsUpdated += 1;
    }
  }

  // 2. Guest Gift Plans (suggestions)
  const suggestionsSnap = await db
    .collection('weddings')
    .doc(weddingId)
    .collection('suggestions')
    .get();

  for (const docSnap of suggestionsSnap.docs) {
    const patch = buildSuggestionMigrationPatch(docSnap.data() as Record<string, unknown>);
    if (patch) {
      await docSnap.ref.update(patch);
      report.suggestionsUpdated += 1;
    }
  }

  // 3. Money Contributions + aggregate recalculation per fund
  const contributionsSnap = await db
    .collection('weddings')
    .doc(weddingId)
    .collection('contributions')
    .get();

  const confirmedByFund = new Map<string, { total: number; count: number }>();

  for (const docSnap of contributionsSnap.docs) {
    const raw = docSnap.data() as Record<string, unknown>;
    const patch = buildContributionMigrationPatch(raw);
    if (patch) {
      await docSnap.ref.update(patch);
      report.contributionsUpdated += 1;
    }

    const finalStatus = normalizeContributionStatus(raw.status);
    if (finalStatus === 'RECEIVED_WITH_LOVE' && typeof raw.fundId === 'string') {
      const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? raw.amount : 0;
      const existing = confirmedByFund.get(raw.fundId) ?? { total: 0, count: 0 };
      confirmedByFund.set(raw.fundId, {
        total: roundInr(existing.total + amount),
        count: existing.count + 1,
      });
    }
  }

  // 4. Recalculate Dream Fund totals accurately without double counting
  const fundsSnap = await db
    .collection('weddings')
    .doc(weddingId)
    .collection('dreamFunds')
    .get();

  for (const fundSnap of fundsSnap.docs) {
    const raw = fundSnap.data() as Record<string, unknown>;
    const aggregate = confirmedByFund.get(fundSnap.id) ?? { total: 0, count: 0 };
    const currentTotal = typeof raw.confirmedTotal === 'number' ? roundInr(raw.confirmedTotal) : 0;
    const currentCount = typeof raw.confirmedCount === 'number' ? raw.confirmedCount : 0;

    if (currentTotal !== aggregate.total || currentCount !== aggregate.count) {
      await fundSnap.ref.update({
        confirmedTotal: aggregate.total,
        confirmedCount: aggregate.count,
        updatedAt: FieldValue.serverTimestamp(),
      });
      report.dreamFundsRecalculated += 1;
    }
  }

  return report;
}
