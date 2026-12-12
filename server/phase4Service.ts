import crypto from 'node:crypto';
import {
  CONTRIBUTION_STATUS_LABELS,
  DREAM_FUND_CATEGORIES,
  VALIDATION_RULES,
  isSafeHttpUrl,
  maskTransactionReference,
  normalizeContributionStatus,
  normalizeGiftPlanStatus,
  normalizeGiftPrivacySettings,
  type BulkConfirmContributionsResult,
  type ChandloBookResponse,
  type CollectiveFundProgressSummary,
  type ContributionStatus,
  type CoupleContributionView,
  type CreateContributionInput,
  type CreateDreamFundInput,
  type CreatedContributionResponse,
  type DashboardActivityItem,
  type DreamFund,
  type DreamFundCategory,
  type DreamFundStatus,
  type DreamFundsResponse,
  type GiftPrivacySettings,
  type GuestContributionView,
  type UnifiedDashboardData,
  type UpdateDreamFundInput,
  type WeddingUpiPublicInfo,
} from '../src/types/wedwish.ts';
import { Phase2Error, type Phase2Store } from './phase2Service.ts';

export type ContributionSort = 'newest' | 'oldest' | 'highest' | 'lowest';
export type ContributionStatusFilter = 'ALL' | ContributionStatus;

export interface CoupleReportPayload {
  dashboard: UnifiedDashboardData;
  contributions: CoupleContributionView[];
}

export interface GuestContributionReceiptPayload {
  generatedAt: string;
  wedding: {
    weddingId: string;
    partner1Name: string;
    partner2Name: string;
    weddingDate: string;
  };
  guestName: string;
  contribution: GuestContributionView;
}

export type ChandloBookReportPayload = ChandloBookResponse;

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function generateChandloBookCsv(payload: ChandloBookReportPayload): string {
  const headers = [
    'Guest Name',
    'Village / City',
    'Amount (INR)',
    'Occasion',
    'Dream Fund',
    'Blessing',
    'Transaction Reference (UTR)',
    'Confirmed Date',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];
  for (const entry of payload.entries) {
    const confirmedDate = entry.confirmedAt
      ? new Date(entry.confirmedAt).toISOString().slice(0, 10)
      : entry.submittedAt
        ? new Date(entry.submittedAt).toISOString().slice(0, 10)
        : '';
    rows.push(
      [
        entry.guestName,
        entry.village || '',
        formatUpiAmount(entry.amount),
        entry.occasion || 'Wedding',
        entry.fundTitle,
        entry.blessing || '',
        entry.transactionReference || '',
        confirmedDate,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  // UTF-8 BOM ensures Excel opens Indian scripts and currency cleanly
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

export interface GuestSafeSummaryPayload {
  generatedAt: string;
  wedding: {
    weddingId: string;
    partner1Name: string;
    partner2Name: string;
    weddingDate: string;
  };
  wishlistSummary: {
    totalPublicGifts: number;
    availableGifts: number;
    reservedGifts: number;
    hideReservedGifts: boolean;
  };
  shagunSummary: {
    collectiveProgressEnabled: boolean;
    dreamFundCount: number;
    totalGoalAmount: number;
    totalConfirmedAmount: number;
    confirmedContributionCount: number;
    overallProgressPercent: number;
    funds: DreamFund[];
  };
}

export function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatUpiAmount(amount: number): string {
  const rounded = roundInr(amount);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function getConfiguredMaxShagunAmount(): number {
  const raw = process.env.SHAGUN_MAX_AMOUNT_INR?.trim();
  if (!raw) return VALIDATION_RULES.CONTRIBUTION_DEFAULT_MAX_INR;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 100 || parsed > 10_000_000) {
    return VALIDATION_RULES.CONTRIBUTION_DEFAULT_MAX_INR;
  }
  return roundInr(parsed);
}

/**
 * Generates a standard NPCI UPI payment intent URI with properly URL-encoded parameters.
 * NOTE: UPI links initiate payment only; they do not verify payment completion.
 */
export function buildUpiPaymentUri(params: {
  upiId: string;
  receivingName: string;
  amount: number;
  paymentNote: string;
  paymentReference: string;
}): string {
  const pa = params.upiId.trim();
  const pn = params.receivingName.trim().slice(0, 60) || 'WedWish Couple';
  const am = formatUpiAmount(params.amount);
  const tn = params.paymentNote.trim().slice(0, 80) || 'Wedding Shagun';
  const tr = params.paymentReference.trim().slice(0, 35);

  const queryParts = [
    `pa=${encodeURIComponent(pa)}`,
    `pn=${encodeURIComponent(pn)}`,
    `am=${encodeURIComponent(am)}`,
    'cu=INR',
    `tn=${encodeURIComponent(tn)}`,
    `tr=${encodeURIComponent(tr)}`,
  ];

  return `upi://pay?${queryParts.join('&')}`;
}

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return new Date((val as { toMillis: () => number }).toMillis()).toISOString();
  }
  return null;
}

function toMillis(val: unknown): number {
  const iso = toIsoString(val);
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function assertValidWeddingId(weddingId: string): string {
  const clean = typeof weddingId === 'string' ? weddingId.trim() : '';
  if (
    !clean ||
    clean.length < VALIDATION_RULES.WEDDING_ID_MIN ||
    clean.length > VALIDATION_RULES.WEDDING_ID_MAX ||
    !VALIDATION_RULES.ID_PATTERN.test(clean)
  ) {
    throw new Phase2Error(400, 'INVALID_ID', 'Invalid Wedding ID.');
  }
  return clean;
}

function assertValidDocId(id: string, label: string): string {
  const clean = typeof id === 'string' ? id.trim() : '';
  if (!clean || clean.length > 128 || !VALIDATION_RULES.ID_PATTERN.test(clean)) {
    throw new Phase2Error(400, 'INVALID_ID', `Invalid ${label}.`);
  }
  return clean;
}

function isWeddingMemberDoc(wedding: Record<string, unknown>, uid: string): boolean {
  if (!uid) return false;
  if (wedding.createdBy === uid) return true;
  if (wedding.partnerUid === uid) return true;
  if (Array.isArray(wedding.memberIds) && wedding.memberIds.includes(uid)) return true;
  return false;
}

function resolveReceivingName(wedding: Record<string, unknown>): string {
  const explicit = typeof wedding.receivingName === 'string' ? wedding.receivingName.trim() : '';
  if (explicit) return explicit;
  const p1 = typeof wedding.partner1Name === 'string' ? wedding.partner1Name.trim() : '';
  const p2 = typeof wedding.partner2Name === 'string' ? wedding.partner2Name.trim() : '';
  if (p1 && p2) return `${p1} & ${p2}`;
  return p1 || p2 || 'WedWish Couple';
}

function validateDreamFundCategory(raw: unknown): DreamFundCategory {
  if (typeof raw !== 'string' || !(DREAM_FUND_CATEGORIES as readonly string[]).includes(raw)) {
    throw new Phase2Error(400, 'INVALID_CATEGORY', 'Please select a valid Dream Fund category.');
  }
  return raw as DreamFundCategory;
}

function validatePositiveInrAmount(
  raw: unknown,
  min: number,
  max: number,
  fieldLabel: string,
): number {
  const parsed = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    throw new Phase2Error(400, 'INVALID_AMOUNT', `${fieldLabel} must be a valid monetary amount.`);
  }
  if (parsed < min) {
    throw new Phase2Error(
      400,
      'INVALID_AMOUNT',
      `${fieldLabel} must be at least ₹${min.toLocaleString('en-IN')}.`,
    );
  }
  if (parsed > max) {
    throw new Phase2Error(
      400,
      'AMOUNT_EXCEEDS_LIMIT',
      `${fieldLabel} cannot exceed ₹${max.toLocaleString('en-IN')}.`,
    );
  }
  // Enforce up to 2 decimal places strictly
  const scaled = parsed * 100;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-4) {
    throw new Phase2Error(
      400,
      'INVALID_AMOUNT',
      `${fieldLabel} can include at most two decimal places.`,
    );
  }
  return roundInr(parsed);
}

function validateCoverImageUrl(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return '';
  if (!isSafeHttpUrl(value)) {
    throw new Phase2Error(
      400,
      'INVALID_URL',
      'Cover image URL must start with https:// or http:// and be at most 1000 characters.',
    );
  }
  return value;
}

function computeProgressPercent(confirmedTotal: number, goalAmount: number): number {
  if (goalAmount <= 0 || confirmedTotal <= 0) return 0;
  const pct = (confirmedTotal / goalAmount) * 100;
  return Math.round(pct * 10) / 10;
}

function serializeDreamFund(id: string, data: Record<string, unknown>): DreamFund {
  const goalAmount = roundInr(typeof data.goalAmount === 'number' ? data.goalAmount : 0);
  const confirmedTotal = roundInr(typeof data.confirmedTotal === 'number' ? data.confirmedTotal : 0);
  const confirmedCount =
    typeof data.confirmedCount === 'number' && Number.isFinite(data.confirmedCount)
      ? Math.max(0, Math.floor(data.confirmedCount))
      : 0;
  const remainingAmount = roundInr(Math.max(0, goalAmount - confirmedTotal));
  const progressPercent = computeProgressPercent(confirmedTotal, goalAmount);

  return {
    fundId: typeof data.fundId === 'string' ? data.fundId : id,
    weddingId: String(data.weddingId || ''),
    title: String(data.title || ''),
    description: String(data.description || ''),
    category: ((DREAM_FUND_CATEGORIES as readonly string[]).includes(String(data.category))
      ? String(data.category)
      : 'Custom Goal') as DreamFundCategory,
    goalAmount,
    coverImageUrl: String(data.coverImageUrl || ''),
    status: (data.status === 'PAUSED' || data.status === 'CLOSED'
      ? data.status
      : 'ACTIVE') as DreamFundStatus,
    confirmedTotal,
    confirmedCount,
    progressPercent,
    remainingAmount,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function serializeGuestContribution(
  id: string,
  data: Record<string, unknown>,
  fundTitle: string,
  fundCategory = 'Custom Goal',
): GuestContributionView {
  const rawUtr =
    typeof data.transactionReference === 'string' && data.transactionReference.trim().length > 0
      ? data.transactionReference.trim()
      : null;

  return {
    contributionId: typeof data.contributionId === 'string' ? data.contributionId : id,
    weddingId: String(data.weddingId || ''),
    fundId: String(data.fundId || ''),
    fundTitle,
    fundCategory,
    amount: roundInr(typeof data.amount === 'number' ? data.amount : 0),
    blessing: String(data.blessing || ''),
    village: typeof data.village === 'string' ? data.village.trim() : '',
    occasion:
      typeof data.occasion === 'string' && data.occasion.trim().length > 0
        ? data.occasion.trim()
        : 'Wedding',
    isAnonymous: data.isAnonymous === true,
    groupGiftId:
      typeof data.groupGiftId === 'string' && data.groupGiftId.trim().length > 0
        ? data.groupGiftId.trim()
        : null,
    paymentReference: String(data.paymentReference || ''),
    transactionReference: rawUtr,
    transactionReferenceMasked: maskTransactionReference(rawUtr),
    hasTransactionReference: Boolean(rawUtr),
    status: normalizeContributionStatus(data.status),
    submittedAt: toIsoString(data.submittedAt),
    confirmedAt: toIsoString(data.confirmedAt),
    recheckRequestedAt: toIsoString(data.recheckRequestedAt ?? data.rejectedAt),
  };
}

function serializeCoupleContribution(
  id: string,
  data: Record<string, unknown>,
  guestName: string,
  fundTitle: string,
  fundCategory: string,
): CoupleContributionView {
  return {
    contributionId: typeof data.contributionId === 'string' ? data.contributionId : id,
    weddingId: String(data.weddingId || ''),
    fundId: String(data.fundId || ''),
    guestId: String(data.guestId || ''),
    guestName,
    fundTitle,
    fundCategory,
    amount: roundInr(typeof data.amount === 'number' ? data.amount : 0),
    blessing: String(data.blessing || ''),
    village: typeof data.village === 'string' ? data.village.trim() : '',
    occasion:
      typeof data.occasion === 'string' && data.occasion.trim().length > 0
        ? data.occasion.trim()
        : 'Wedding',
    isAnonymous: data.isAnonymous === true,
    groupGiftId:
      typeof data.groupGiftId === 'string' && data.groupGiftId.trim().length > 0
        ? data.groupGiftId.trim()
        : null,
    paymentReference: String(data.paymentReference || ''),
    transactionReference:
      typeof data.transactionReference === 'string' && data.transactionReference.trim().length > 0
        ? data.transactionReference.trim()
        : null,
    status: normalizeContributionStatus(data.status),
    submittedAt: toIsoString(data.submittedAt),
    confirmedAt: toIsoString(data.confirmedAt),
    confirmedBy: typeof data.confirmedBy === 'string' ? data.confirmedBy : null,
    recheckRequestedAt: toIsoString(data.recheckRequestedAt ?? data.rejectedAt),
    recheckRequestedBy:
      typeof data.recheckRequestedBy === 'string'
        ? data.recheckRequestedBy
        : typeof data.rejectedBy === 'string'
          ? data.rejectedBy
          : null,
  };
}

function generateDocId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
}

function generatePaymentReference(weddingId: string): string {
  const compactWedding = weddingId.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
  const nonce = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `WW${compactWedding}${nonce}`.slice(0, 32);
}

export class Phase4Service {
  private readonly store: Phase2Store;
  private readonly maxContributionAmount: number;

  constructor(store: Phase2Store, options?: { maxContributionAmount?: number }) {
    this.store = store;
    this.maxContributionAmount =
      options?.maxContributionAmount ?? getConfiguredMaxShagunAmount();
  }

  private async assertWedding(weddingId: string): Promise<Record<string, unknown>> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.store.getDoc(`weddings/${cleanWeddingId}`);
    if (!wedding) {
      throw new Phase2Error(404, 'WEDDING_NOT_FOUND', 'Wedding space not found.');
    }
    return wedding;
  }

  private async assertCoupleMember(
    weddingId: string,
    uid: string,
  ): Promise<Record<string, unknown>> {
    const wedding = await this.assertWedding(weddingId);
    if (!isWeddingMemberDoc(wedding, uid)) {
      throw new Phase2Error(
        403,
        'FORBIDDEN_COUPLE_ACTION',
        'Only authenticated couple members of this wedding can perform this action.',
      );
    }
    return wedding;
  }

  private async assertGuestOrCoupleMember(
    weddingId: string,
    uid: string,
  ): Promise<{ wedding: Record<string, unknown>; role: 'couple' | 'guest' }> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.assertWedding(cleanWeddingId);
    if (isWeddingMemberDoc(wedding, uid)) {
      return { wedding, role: 'couple' };
    }
    const guestDoc = await this.store.getDoc(`weddings/${cleanWeddingId}/guests/${uid}`);
    if (!guestDoc) {
      throw new Phase2Error(
        403,
        'GUEST_MEMBERSHIP_REQUIRED',
        'Please join this wedding celebration first to view Dream Funds or send Shagun.',
      );
    }
    return { wedding, role: 'guest' };
  }

  private async assertJoinedGuest(
    weddingId: string,
    uid: string,
  ): Promise<{ wedding: Record<string, unknown>; guest: Record<string, unknown> }> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.assertWedding(cleanWeddingId);
    const guestDoc = await this.store.getDoc(`weddings/${cleanWeddingId}/guests/${uid}`);
    if (!guestDoc) {
      throw new Phase2Error(
        403,
        'GUEST_MEMBERSHIP_REQUIRED',
        'Please join this wedding celebration as a guest before contributing Shagun.',
      );
    }
    return { wedding, guest: guestDoc };
  }

  private buildPublicUpiInfo(wedding: Record<string, unknown>): WeddingUpiPublicInfo {
    const upiId = typeof wedding.upiId === 'string' ? wedding.upiId.trim() : '';
    const isValid = upiId.length > 0 && VALIDATION_RULES.UPI_PATTERN.test(upiId);
    return {
      upiId: isValid ? upiId : '',
      receivingName: resolveReceivingName(wedding),
      upiConfigured: isValid,
      maxContributionAmount: this.maxContributionAmount,
    };
  }

  // ==========================================================================
  // Couple UPI Settings
  // ==========================================================================

  async updateWeddingUpiSettings(
    weddingId: string,
    coupleUid: string,
    input: { upiId?: string; receivingName?: string },
  ): Promise<WeddingUpiPublicInfo> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const nextUpiId =
      input.upiId !== undefined
        ? String(input.upiId).trim()
        : typeof wedding.upiId === 'string'
          ? wedding.upiId.trim()
          : '';

    if (
      nextUpiId.length > VALIDATION_RULES.UPI_MAX ||
      !VALIDATION_RULES.UPI_PATTERN.test(nextUpiId)
    ) {
      throw new Phase2Error(
        400,
        'INVALID_UPI_ID',
        'Please enter a valid UPI ID (for example, couple@okhdfcbank) or leave it blank.',
      );
    }

    const nextReceivingName =
      input.receivingName !== undefined
        ? String(input.receivingName).trim()
        : typeof wedding.receivingName === 'string'
          ? wedding.receivingName.trim()
          : '';

    if (nextReceivingName.length > VALIDATION_RULES.RECEIVING_NAME_MAX) {
      throw new Phase2Error(
        400,
        'INVALID_RECEIVING_NAME',
        `Receiving name must be at most ${VALIDATION_RULES.RECEIVING_NAME_MAX} characters.`,
      );
    }

    await this.store.updateDoc(`weddings/${cleanWeddingId}`, {
      upiId: nextUpiId,
      receivingName: nextReceivingName,
      updatedAt: this.store.now(),
    });

    return this.buildPublicUpiInfo({
      ...wedding,
      upiId: nextUpiId,
      receivingName: nextReceivingName,
    });
  }

  // ==========================================================================
  // Dream Fund Management (Couple & Guest Read)
  // ==========================================================================

  async createDreamFund(
    weddingId: string,
    coupleUid: string,
    input: CreateDreamFundInput,
  ): Promise<DreamFund> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (
      title.length < VALIDATION_RULES.FUND_TITLE_MIN ||
      title.length > VALIDATION_RULES.FUND_TITLE_MAX
    ) {
      throw new Phase2Error(
        400,
        'INVALID_TITLE',
        `Dream Fund title must be between ${VALIDATION_RULES.FUND_TITLE_MIN} and ${VALIDATION_RULES.FUND_TITLE_MAX} characters.`,
      );
    }

    const description = typeof input.description === 'string' ? input.description.trim() : '';
    if (description.length > VALIDATION_RULES.FUND_DESCRIPTION_MAX) {
      throw new Phase2Error(
        400,
        'INVALID_DESCRIPTION',
        `Description must be at most ${VALIDATION_RULES.FUND_DESCRIPTION_MAX} characters.`,
      );
    }

    const category = validateDreamFundCategory(input.category);
    const goalAmount = validatePositiveInrAmount(
      input.goalAmount,
      VALIDATION_RULES.FUND_GOAL_MIN,
      VALIDATION_RULES.FUND_GOAL_MAX,
      'Goal amount',
    );
    const coverImageUrl = validateCoverImageUrl(input.coverImageUrl);

    const fundId = generateDocId('fund');
    const now = this.store.now();

    const record: Record<string, unknown> = {
      fundId,
      weddingId: cleanWeddingId,
      title,
      description,
      category,
      goalAmount,
      coverImageUrl,
      status: 'ACTIVE' as DreamFundStatus,
      confirmedTotal: 0,
      confirmedCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.setDoc(`weddings/${cleanWeddingId}/dreamFunds/${fundId}`, record);
    return serializeDreamFund(fundId, record);
  }

  // ==========================================================================
  // Gift Privacy Settings & Collective Fund Progress (Feature 2)
  // ==========================================================================

  async getPrivacySettings(weddingId: string, uid: string): Promise<GiftPrivacySettings> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const { wedding } = await this.assertGuestOrCoupleMember(cleanWeddingId, uid);
    return normalizeGiftPrivacySettings(wedding.privacySettings);
  }

  async updatePrivacySettings(
    weddingId: string,
    coupleUid: string,
    input: Partial<GiftPrivacySettings>,
  ): Promise<GiftPrivacySettings> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.assertCoupleMember(cleanWeddingId, coupleUid);
    const current = normalizeGiftPrivacySettings(wedding.privacySettings);

    // Cross-guest financial isolation is a strict platform invariant and cannot be disabled.
    const nextSettings: GiftPrivacySettings = {
      hideIndividualAmounts: true,
      hideContributorIdentities:
        typeof input.hideContributorIdentities === 'boolean'
          ? input.hideContributorIdentities
          : current.hideContributorIdentities,
      disableRankings: true,
      anonymousGiftingEnabled:
        typeof input.anonymousGiftingEnabled === 'boolean'
          ? input.anonymousGiftingEnabled
          : current.anonymousGiftingEnabled,
      collectiveProgressEnabled:
        typeof input.collectiveProgressEnabled === 'boolean'
          ? input.collectiveProgressEnabled
          : current.collectiveProgressEnabled,
      guestsViewOwnOnly: true,
      updatedAt: toIsoString(this.store.now()) || new Date().toISOString(),
    };

    await this.store.updateDoc(`weddings/${cleanWeddingId}`, {
      privacySettings: nextSettings,
      updatedAt: this.store.now(),
    });

    return nextSettings;
  }

  async getCollectiveFundProgress(
    weddingId: string,
    uid: string,
  ): Promise<CollectiveFundProgressSummary> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const { wedding, role } = await this.assertGuestOrCoupleMember(cleanWeddingId, uid);
    const privacySettings = normalizeGiftPrivacySettings(wedding.privacySettings);

    if (role === 'guest' && !privacySettings.collectiveProgressEnabled) {
      return {
        collectiveProgressEnabled: false,
        totalGoalAmount: 0,
        totalConfirmedAmount: 0,
        confirmedContributionCount: 0,
        overallProgressPercent: 0,
        funds: [],
      };
    }

    const fundDocs = await this.store.queryCollection(`weddings/${cleanWeddingId}/dreamFunds`);
    const visibleFunds = fundDocs
      .map((f) => serializeDreamFund(f.id, f.data))
      .filter((f) => role === 'couple' || f.status === 'ACTIVE' || f.status === 'CLOSED')
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const totalGoalAmount = roundInr(visibleFunds.reduce((sum, f) => sum + f.goalAmount, 0));
    const totalConfirmedAmount = roundInr(
      visibleFunds.reduce((sum, f) => sum + f.confirmedTotal, 0),
    );
    const confirmedContributionCount = visibleFunds.reduce(
      (sum, f) => sum + f.confirmedCount,
      0,
    );

    return {
      collectiveProgressEnabled: privacySettings.collectiveProgressEnabled,
      totalGoalAmount,
      totalConfirmedAmount,
      confirmedContributionCount,
      overallProgressPercent: computeProgressPercent(totalConfirmedAmount, totalGoalAmount),
      funds: visibleFunds.map((f) => ({
        fundId: f.fundId,
        title: f.title,
        category: f.category,
        goalAmount: f.goalAmount,
        confirmedTotal: f.confirmedTotal,
        confirmedCount: f.confirmedCount,
        progressPercent: f.progressPercent,
        remainingAmount: f.remainingAmount,
        status: f.status,
      })),
    };
  }

  async getDreamFunds(weddingId: string, uid: string): Promise<DreamFundsResponse> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const { wedding, role } = await this.assertGuestOrCoupleMember(cleanWeddingId, uid);
    const privacySettings = normalizeGiftPrivacySettings(wedding.privacySettings);

    const fundDocs = await this.store.queryCollection(`weddings/${cleanWeddingId}/dreamFunds`);
    const allFunds = fundDocs
      .map((d) => serializeDreamFund(d.id, d.data))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    // Guests see active funds (and closed completed goals as read-only); paused funds are hidden from new contributions
    const visibleFunds =
      role === 'couple'
        ? allFunds
        : allFunds
            .filter((fund) => fund.status === 'ACTIVE' || fund.status === 'CLOSED')
            .map((fund) =>
              privacySettings.collectiveProgressEnabled
                ? fund
                : {
                    ...fund,
                    confirmedTotal: 0,
                    confirmedCount: 0,
                    progressPercent: 0,
                    remainingAmount: fund.goalAmount,
                  },
            );

    return {
      funds: visibleFunds,
      upi: this.buildPublicUpiInfo(wedding),
      role,
      privacySettings,
    };
  }

  async updateDreamFund(
    weddingId: string,
    fundId: string,
    coupleUid: string,
    input: UpdateDreamFundInput,
  ): Promise<DreamFund> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanFundId = assertValidDocId(fundId, 'Dream Fund ID');
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${cleanFundId}`;
    const existing = await this.store.getDoc(fundPath);
    if (!existing || existing.weddingId !== cleanWeddingId) {
      throw new Phase2Error(404, 'FUND_NOT_FOUND', 'Dream Fund not found.');
    }

    const patch: Record<string, unknown> = {
      updatedAt: this.store.now(),
    };

    if (input.title !== undefined) {
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      if (
        title.length < VALIDATION_RULES.FUND_TITLE_MIN ||
        title.length > VALIDATION_RULES.FUND_TITLE_MAX
      ) {
        throw new Phase2Error(
          400,
          'INVALID_TITLE',
          `Dream Fund title must be between ${VALIDATION_RULES.FUND_TITLE_MIN} and ${VALIDATION_RULES.FUND_TITLE_MAX} characters.`,
        );
      }
      patch.title = title;
    }

    if (input.description !== undefined) {
      const description = typeof input.description === 'string' ? input.description.trim() : '';
      if (description.length > VALIDATION_RULES.FUND_DESCRIPTION_MAX) {
        throw new Phase2Error(
          400,
          'INVALID_DESCRIPTION',
          `Description must be at most ${VALIDATION_RULES.FUND_DESCRIPTION_MAX} characters.`,
        );
      }
      patch.description = description;
    }

    if (input.category !== undefined) {
      patch.category = validateDreamFundCategory(input.category);
    }

    if (input.goalAmount !== undefined) {
      patch.goalAmount = validatePositiveInrAmount(
        input.goalAmount,
        VALIDATION_RULES.FUND_GOAL_MIN,
        VALIDATION_RULES.FUND_GOAL_MAX,
        'Goal amount',
      );
    }

    if (input.coverImageUrl !== undefined) {
      patch.coverImageUrl = validateCoverImageUrl(input.coverImageUrl);
    }

    if (input.status !== undefined) {
      if (input.status !== 'ACTIVE' && input.status !== 'PAUSED' && input.status !== 'CLOSED') {
        throw new Phase2Error(400, 'INVALID_STATUS', 'Invalid Dream Fund status.');
      }
      patch.status = input.status;
    }

    await this.store.updateDoc(fundPath, patch);
    return serializeDreamFund(cleanFundId, { ...existing, ...patch });
  }

  async pauseDreamFund(weddingId: string, fundId: string, coupleUid: string): Promise<DreamFund> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanFundId = assertValidDocId(fundId, 'Dream Fund ID');
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${cleanFundId}`;
    const existing = await this.store.getDoc(fundPath);
    if (!existing || existing.weddingId !== cleanWeddingId) {
      throw new Phase2Error(404, 'FUND_NOT_FOUND', 'Dream Fund not found.');
    }
    if (existing.status === 'CLOSED') {
      throw new Phase2Error(
        409,
        'FUND_ALREADY_CLOSED',
        'A closed Dream Fund cannot be paused.',
      );
    }

    const patch = { status: 'PAUSED' as DreamFundStatus, updatedAt: this.store.now() };
    await this.store.updateDoc(fundPath, patch);
    return serializeDreamFund(cleanFundId, { ...existing, ...patch });
  }

  async resumeDreamFund(weddingId: string, fundId: string, coupleUid: string): Promise<DreamFund> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanFundId = assertValidDocId(fundId, 'Dream Fund ID');
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${cleanFundId}`;
    const existing = await this.store.getDoc(fundPath);
    if (!existing || existing.weddingId !== cleanWeddingId) {
      throw new Phase2Error(404, 'FUND_NOT_FOUND', 'Dream Fund not found.');
    }
    if (existing.status === 'CLOSED') {
      throw new Phase2Error(
        409,
        'FUND_ALREADY_CLOSED',
        'Closed Dream Funds cannot be resumed automatically.',
      );
    }

    const patch = { status: 'ACTIVE' as DreamFundStatus, updatedAt: this.store.now() };
    await this.store.updateDoc(fundPath, patch);
    return serializeDreamFund(cleanFundId, { ...existing, ...patch });
  }

  async deleteDreamFund(
    weddingId: string,
    fundId: string,
    coupleUid: string,
  ): Promise<{ deleted: true; fundId: string }> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanFundId = assertValidDocId(fundId, 'Dream Fund ID');
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${cleanFundId}`;
    const existing = await this.store.getDoc(fundPath);
    if (!existing || existing.weddingId !== cleanWeddingId) {
      throw new Phase2Error(404, 'FUND_NOT_FOUND', 'Dream Fund not found.');
    }

    const associatedContributions = await this.store.queryCollection(
      `weddings/${cleanWeddingId}/contributions`,
      [{ field: 'fundId', op: '==', value: cleanFundId }],
    );

    if (associatedContributions.length > 0) {
      throw new Phase2Error(
        409,
        'FUND_HAS_CONTRIBUTIONS',
        'This Dream Fund has existing contribution records and cannot be deleted. Please close or pause the fund instead.',
      );
    }

    await this.store.deleteDoc(fundPath);
    return { deleted: true, fundId: cleanFundId };
  }

  // ==========================================================================
  // Guest Contribution Initiation & UTR Reference Submission
  // ==========================================================================

  async createContribution(
    weddingId: string,
    fundId: string,
    guestUid: string,
    input: CreateContributionInput,
  ): Promise<CreatedContributionResponse> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanFundId = assertValidDocId(fundId, 'Dream Fund ID');
    const { wedding } = await this.assertGuestOrCoupleMember(cleanWeddingId, guestUid);
    // For standard guests, confirm guest registration; couple members may also contribute to group gifts.
    const isCouple = isWeddingMemberDoc(wedding, guestUid);
    if (!isCouple) {
      await this.assertJoinedGuest(cleanWeddingId, guestUid);
    }

    const privacySettings = normalizeGiftPrivacySettings(wedding.privacySettings);
    const isAnonymous = input.isAnonymous === true;
    if (isAnonymous && !privacySettings.anonymousGiftingEnabled) {
      throw new Phase2Error(
        403,
        'ANONYMOUS_GIFTING_DISABLED',
        'Anonymous gifting is currently disabled by the couple.',
      );
    }

    const upiInfo = this.buildPublicUpiInfo(wedding);
    if (!upiInfo.upiConfigured || !upiInfo.upiId) {
      throw new Phase2Error(
        400,
        'UPI_NOT_CONFIGURED',
        'The couple has not added a valid receiving UPI ID yet. Please check back later.',
      );
    }

    const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${cleanFundId}`;
    const fundDoc = await this.store.getDoc(fundPath);
    if (!fundDoc || fundDoc.weddingId !== cleanWeddingId) {
      throw new Phase2Error(404, 'FUND_NOT_FOUND', 'Selected Dream Fund was not found.');
    }

    if (fundDoc.status === 'PAUSED') {
      throw new Phase2Error(
        409,
        'FUND_PAUSED',
        'Contributions to this Dream Fund are currently paused by the couple.',
      );
    }
    if (fundDoc.status === 'CLOSED') {
      throw new Phase2Error(
        409,
        'FUND_CLOSED',
        'This Dream Fund has been closed and is no longer accepting contributions.',
      );
    }

    let cleanGroupGiftId: string | null = null;
    if (typeof input.groupGiftId === 'string' && input.groupGiftId.trim()) {
      cleanGroupGiftId = assertValidDocId(input.groupGiftId, 'Group Gift ID');
      const groupGiftDoc = await this.store.getDoc(
        `weddings/${cleanWeddingId}/groupGifts/${cleanGroupGiftId}`,
      );
      if (!groupGiftDoc || groupGiftDoc.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'GROUP_GIFT_NOT_FOUND', 'Associated Group Gift proposal was not found.');
      }
      const participantDoc = await this.store.getDoc(
        `weddings/${cleanWeddingId}/groupGifts/${cleanGroupGiftId}/participants/${guestUid}`,
      );
      if (!participantDoc || participantDoc.invitationStatus !== 'ACCEPTED') {
        throw new Phase2Error(
          403,
          'GROUP_GIFT_PARTICIPATION_REQUIRED',
          'You must accept this group gift invitation before recording a payment for it.',
        );
      }
      if (
        participantDoc.paymentStatus === 'AWAITING_PAYMENT_CHECK' ||
        participantDoc.paymentStatus === 'RECEIVED_WITH_LOVE'
      ) {
        throw new Phase2Error(
          409,
          'DUPLICATE_GROUP_GIFT_PAYMENT',
          'You already have an active or confirmed payment recorded for this group gift.',
        );
      }
    }

    const amount = validatePositiveInrAmount(
      input.amount,
      VALIDATION_RULES.CONTRIBUTION_MIN_INR,
      this.maxContributionAmount,
      'Contribution amount',
    );

    const blessing = typeof input.blessing === 'string' ? input.blessing.trim() : '';
    if (blessing.length > VALIDATION_RULES.BLESSING_MAX) {
      throw new Phase2Error(
        400,
        'INVALID_BLESSING',
        `Blessing message must be at most ${VALIDATION_RULES.BLESSING_MAX} characters.`,
      );
    }

    const village = typeof input.village === 'string' ? input.village.trim() : '';
    if (village.length > VALIDATION_RULES.CHANDLO_VILLAGE_MAX) {
      throw new Phase2Error(
        400,
        'INVALID_VILLAGE',
        `Village / city must be at most ${VALIDATION_RULES.CHANDLO_VILLAGE_MAX} characters.`,
      );
    }

    const rawOccasion = typeof input.occasion === 'string' ? input.occasion.trim() : '';
    if (rawOccasion.length > VALIDATION_RULES.CHANDLO_OCCASION_MAX) {
      throw new Phase2Error(
        400,
        'INVALID_OCCASION',
        `Occasion must be at most ${VALIDATION_RULES.CHANDLO_OCCASION_MAX} characters.`,
      );
    }
    const occasion = rawOccasion || 'Wedding';

    let initialUtr: string | null = null;
    let initialUtrNormalized: string | null = null;
    if (typeof input.transactionReference === 'string' && input.transactionReference.trim()) {
      const cleanRef = input.transactionReference.trim();
      if (
        cleanRef.length < VALIDATION_RULES.UTR_MIN ||
        cleanRef.length > VALIDATION_RULES.UTR_MAX ||
        !VALIDATION_RULES.UTR_PATTERN.test(cleanRef)
      ) {
        throw new Phase2Error(
          400,
          'INVALID_TRANSACTION_REFERENCE',
          `Please enter a valid UPI Transaction Reference / UTR (${VALIDATION_RULES.UTR_MIN}–${VALIDATION_RULES.UTR_MAX} alphanumeric characters).`,
        );
      }
      initialUtr = cleanRef;
      initialUtrNormalized = cleanRef.toUpperCase();
    }

    const contributionId = generateDocId('shg');
    const paymentReference = generatePaymentReference(cleanWeddingId);
    const now = this.store.now();
    const fundTitle = String(fundDoc.title || 'Dream Fund');
    const fundCategory = String(fundDoc.category || 'Custom Goal');

    const record: Record<string, unknown> = {
      contributionId,
      weddingId: cleanWeddingId,
      fundId: cleanFundId,
      guestId: guestUid,
      amount,
      blessing,
      village,
      occasion,
      isAnonymous,
      groupGiftId: cleanGroupGiftId,
      paymentReference,
      transactionReference: initialUtr,
      transactionReferenceNormalized: initialUtrNormalized,
      status: 'AWAITING_PAYMENT_CHECK' as ContributionStatus,
      submittedAt: now,
      confirmedAt: null,
      confirmedBy: null,
      recheckRequestedAt: null,
      recheckRequestedBy: null,
    };

    if (initialUtrNormalized || cleanGroupGiftId) {
      await this.store.runTransaction(async (tx) => {
        if (initialUtrNormalized) {
          const existingMatches = await tx.queryCollection(
            `weddings/${cleanWeddingId}/contributions`,
            [{ field: 'transactionReferenceNormalized', op: '==', value: initialUtrNormalized }],
          );
          if (existingMatches.length > 0) {
            throw new Phase2Error(
              409,
              'DUPLICATE_TRANSACTION_REFERENCE',
              'This UPI transaction reference has already been submitted. Please check your UTR number.',
            );
          }
        }
        if (cleanGroupGiftId) {
          const participantPath = `weddings/${cleanWeddingId}/groupGifts/${cleanGroupGiftId}/participants/${guestUid}`;
          const participant = await tx.getDoc(participantPath);
          if (!participant || participant.invitationStatus !== 'ACCEPTED') {
            throw new Phase2Error(
              403,
              'GROUP_GIFT_PARTICIPATION_REQUIRED',
              'You must accept this group gift invitation before recording a payment for it.',
            );
          }
          if (
            participant.paymentStatus === 'AWAITING_PAYMENT_CHECK' ||
            participant.paymentStatus === 'RECEIVED_WITH_LOVE'
          ) {
            throw new Phase2Error(
              409,
              'DUPLICATE_GROUP_GIFT_PAYMENT',
              'You already have an active or confirmed payment recorded for this group gift.',
            );
          }
          tx.updateDoc(participantPath, {
            linkedContributionId: contributionId,
            paymentStatus: 'AWAITING_PAYMENT_CHECK',
            updatedAt: now,
          });
        }
        tx.setDoc(`weddings/${cleanWeddingId}/contributions/${contributionId}`, record);
      });
    } else {
      await this.store.setDoc(
        `weddings/${cleanWeddingId}/contributions/${contributionId}`,
        record,
      );
    }

    const paymentNote = `Shagun - ${fundTitle}`.slice(0, 60);
    const upiUri = buildUpiPaymentUri({
      upiId: upiInfo.upiId,
      receivingName: upiInfo.receivingName,
      amount,
      paymentNote,
      paymentReference,
    });

    return {
      contribution: serializeGuestContribution(contributionId, record, fundTitle, fundCategory),
      payment: {
        upiUri,
        upiId: upiInfo.upiId,
        receivingName: upiInfo.receivingName,
        amount,
        currency: 'INR',
        paymentNote,
        paymentReference,
        fundTitle,
      },
    };
  }

  async submitTransactionReference(
    weddingId: string,
    contributionId: string,
    guestUid: string,
    rawReference: string,
  ): Promise<GuestContributionView> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanContributionId = assertValidDocId(contributionId, 'Contribution ID');
    await this.assertGuestOrCoupleMember(cleanWeddingId, guestUid);

    const cleanRef = typeof rawReference === 'string' ? rawReference.trim() : '';
    if (
      cleanRef.length < VALIDATION_RULES.UTR_MIN ||
      cleanRef.length > VALIDATION_RULES.UTR_MAX ||
      !VALIDATION_RULES.UTR_PATTERN.test(cleanRef)
    ) {
      throw new Phase2Error(
        400,
        'INVALID_TRANSACTION_REFERENCE',
        `Please enter a valid UPI Transaction Reference / UTR (${VALIDATION_RULES.UTR_MIN}–${VALIDATION_RULES.UTR_MAX} alphanumeric characters).`,
      );
    }

    const normalizedRef = cleanRef.toUpperCase();
    const contributionPath = `weddings/${cleanWeddingId}/contributions/${cleanContributionId}`;

    const updatedRecord = await this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(contributionPath);
      if (!existing || existing.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'CONTRIBUTION_NOT_FOUND', 'Contribution record not found.');
      }

      if (existing.guestId !== guestUid) {
        throw new Phase2Error(
          403,
          'FORBIDDEN_CONTRIBUTION_ACCESS',
          'You can only update the transaction reference for your own contribution.',
        );
      }

      const currentStatus = normalizeContributionStatus(existing.status);
      if (currentStatus === 'RECEIVED_WITH_LOVE') {
        throw new Phase2Error(
          409,
          'CONTRIBUTION_ALREADY_CONFIRMED',
          'This contribution has already been confirmed by the couple and can no longer be edited.',
        );
      }
      const existingRef =
        typeof existing.transactionReference === 'string'
          ? existing.transactionReference.trim()
          : '';
      if (currentStatus === 'AWAITING_PAYMENT_CHECK' && existingRef.length > 0) {
        throw new Phase2Error(
          409,
          'REFERENCE_ALREADY_SUBMITTED',
          'Your UPI reference is currently awaiting payment check. You can edit it if the couple asks you to recheck.',
        );
      }

      // Check for duplicate UTR across other contributions in the same wedding
      const existingMatches = await tx.queryCollection(
        `weddings/${cleanWeddingId}/contributions`,
        [{ field: 'transactionReferenceNormalized', op: '==', value: normalizedRef }],
      );
      if (existingMatches.some((doc) => doc.id !== cleanContributionId)) {
        throw new Phase2Error(
          409,
          'DUPLICATE_TRANSACTION_REFERENCE',
          'This UPI transaction reference has already been submitted. Please check your UTR number.',
        );
      }

      const now = this.store.now();
      const patch = {
        transactionReference: cleanRef,
        transactionReferenceNormalized: normalizedRef,
        // Always returns to AWAITING_PAYMENT_CHECK (never self-confirms and never changes amount)
        status: 'AWAITING_PAYMENT_CHECK' as ContributionStatus,
        submittedAt: now,
      };

      tx.updateDoc(contributionPath, patch);
      if (typeof existing.groupGiftId === 'string' && existing.groupGiftId.trim()) {
        const participantPath = `weddings/${cleanWeddingId}/groupGifts/${existing.groupGiftId.trim()}/participants/${guestUid}`;
        const participantDoc = await tx.getDoc(participantPath);
        if (participantDoc) {
          tx.updateDoc(participantPath, {
            paymentStatus: 'AWAITING_PAYMENT_CHECK',
            updatedAt: now,
          });
        }
      }
      return { ...existing, ...patch } as Record<string, unknown>;
    });

    const fundId = String(updatedRecord.fundId || '');
    const fundDoc = fundId
      ? await this.store.getDoc(`weddings/${cleanWeddingId}/dreamFunds/${fundId}`)
      : null;
    const fundTitle = typeof fundDoc?.title === 'string' ? fundDoc.title : 'Dream Fund';
    const fundCategory = typeof fundDoc?.category === 'string' ? fundDoc.category : 'Custom Goal';

    return serializeGuestContribution(cleanContributionId, updatedRecord, fundTitle, fundCategory);
  }

  async getGuestContributions(
    weddingId: string,
    guestUid: string,
  ): Promise<GuestContributionView[]> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    await this.assertGuestOrCoupleMember(cleanWeddingId, guestUid);

    const [contributionDocs, fundDocs] = await Promise.all([
      this.store.queryCollection(`weddings/${cleanWeddingId}/contributions`, [
        { field: 'guestId', op: '==', value: guestUid },
      ]),
      this.store.queryCollection(`weddings/${cleanWeddingId}/dreamFunds`),
    ]);

    const fundById = new Map<string, { title: string; category: string }>();
    for (const f of fundDocs) {
      fundById.set(f.id, {
        title: String(f.data.title || 'Dream Fund'),
        category: String(f.data.category || 'Custom Goal'),
      });
    }

    return contributionDocs
      .map((doc) => {
        const fundInfo = fundById.get(String(doc.data.fundId || ''));
        return serializeGuestContribution(
          doc.id,
          doc.data,
          fundInfo?.title || 'Dream Fund',
          fundInfo?.category || 'Custom Goal',
        );
      })
      .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));
  }

  async buildGuestContributionReceiptPayload(
    weddingId: string,
    contributionId: string,
    guestUid: string,
  ): Promise<GuestContributionReceiptPayload> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanContributionId = assertValidDocId(contributionId, 'Contribution ID');
    const { wedding } = await this.assertGuestOrCoupleMember(cleanWeddingId, guestUid);

    const contributionPath = `weddings/${cleanWeddingId}/contributions/${cleanContributionId}`;
    const existing = await this.store.getDoc(contributionPath);
    if (!existing || existing.weddingId !== cleanWeddingId) {
      throw new Phase2Error(404, 'CONTRIBUTION_NOT_FOUND', 'Contribution record not found.');
    }

    if (existing.guestId !== guestUid) {
      throw new Phase2Error(
        403,
        'FORBIDDEN_CONTRIBUTION_ACCESS',
        'You can only download a receipt for your own Shagun contribution.',
      );
    }

    const fundId = String(existing.fundId || '');
    const [fundDoc, guestDoc] = await Promise.all([
      fundId ? this.store.getDoc(`weddings/${cleanWeddingId}/dreamFunds/${fundId}`) : null,
      this.store.getDoc(`weddings/${cleanWeddingId}/guests/${guestUid}`),
    ]);

    const fundTitle = typeof fundDoc?.title === 'string' ? fundDoc.title : 'Dream Fund';
    const fundCategory = typeof fundDoc?.category === 'string' ? fundDoc.category : 'Custom Goal';
    const guestName = typeof guestDoc?.guestName === 'string' ? guestDoc.guestName : 'Wedding Guest';

    return {
      generatedAt: toIsoString(this.store.now()) || new Date().toISOString(),
      wedding: {
        weddingId: cleanWeddingId,
        partner1Name: String(wedding.partner1Name || ''),
        partner2Name: String(wedding.partner2Name || ''),
        weddingDate: String(wedding.weddingDate || ''),
      },
      guestName,
      contribution: serializeGuestContribution(
        cleanContributionId,
        existing,
        fundTitle,
        fundCategory,
      ),
    };
  }

  // ==========================================================================
  // Couple Contribution Payment Check (Payment received / Can't find / Bulk)
  // ==========================================================================

  async getCoupleContributions(
    weddingId: string,
    coupleUid: string,
    options?: {
      status?: ContributionStatusFilter;
      sort?: ContributionSort;
    },
  ): Promise<CoupleContributionView[]> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const [contributionDocs, fundDocs, guestDocs] = await Promise.all([
      this.store.queryCollection(`weddings/${cleanWeddingId}/contributions`),
      this.store.queryCollection(`weddings/${cleanWeddingId}/dreamFunds`),
      this.store.queryCollection(`weddings/${cleanWeddingId}/guests`),
    ]);

    const fundById = new Map<string, { title: string; category: string }>();
    for (const f of fundDocs) {
      fundById.set(f.id, {
        title: String(f.data.title || 'Dream Fund'),
        category: String(f.data.category || 'Custom Goal'),
      });
    }

    const guestNameById = new Map<string, string>();
    for (const g of guestDocs) {
      guestNameById.set(g.id, String(g.data.guestName || 'Wedding Guest'));
    }

    let items = contributionDocs.map((doc) => {
      const fundInfo = fundById.get(String(doc.data.fundId || ''));
      const guestName = guestNameById.get(String(doc.data.guestId || '')) || 'Wedding Guest';
      return serializeCoupleContribution(
        doc.id,
        doc.data,
        guestName,
        fundInfo?.title || 'Dream Fund',
        fundInfo?.category || 'Custom Goal',
      );
    });

    const statusFilter = options?.status;
    if (
      statusFilter === 'AWAITING_PAYMENT_CHECK' ||
      statusFilter === 'RECEIVED_WITH_LOVE' ||
      statusFilter === 'PLEASE_RECHECK'
    ) {
      items = items.filter((item) => item.status === statusFilter);
    }

    const sort = options?.sort ?? 'newest';
    items.sort((a, b) => {
      if (sort === 'oldest') return toMillis(a.submittedAt) - toMillis(b.submittedAt);
      if (sort === 'highest') return b.amount - a.amount;
      if (sort === 'lowest') return a.amount - b.amount;
      return toMillis(b.submittedAt) - toMillis(a.submittedAt);
    });

    return items;
  }

  async confirmContribution(
    weddingId: string,
    contributionId: string,
    coupleUid: string,
  ): Promise<{ contribution: CoupleContributionView; fund: DreamFund }> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanContributionId = assertValidDocId(contributionId, 'Contribution ID');
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const contributionPath = `weddings/${cleanWeddingId}/contributions/${cleanContributionId}`;

    const txResult = await this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(contributionPath);
      if (!existing || existing.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'CONTRIBUTION_NOT_FOUND', 'Contribution record not found.');
      }

      const currentStatus = normalizeContributionStatus(existing.status);
      if (currentStatus === 'RECEIVED_WITH_LOVE') {
        throw new Phase2Error(
          409,
          'CONTRIBUTION_ALREADY_CONFIRMED',
          'This contribution has already been confirmed and counted.',
        );
      }
      if (currentStatus !== 'AWAITING_PAYMENT_CHECK') {
        throw new Phase2Error(
          409,
          'INVALID_CONTRIBUTION_TRANSITION',
          'This payment is marked for guest recheck and must be resubmitted before confirmation.',
        );
      }

      const fundId = String(existing.fundId || '');
      const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${fundId}`;
      const fundDoc = await tx.getDoc(fundPath);
      if (!fundDoc || fundDoc.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'FUND_NOT_FOUND', 'Associated Dream Fund not found.');
      }

      const amount = roundInr(typeof existing.amount === 'number' ? existing.amount : 0);
      const prevTotal = roundInr(
        typeof fundDoc.confirmedTotal === 'number' ? fundDoc.confirmedTotal : 0,
      );
      const prevCount =
        typeof fundDoc.confirmedCount === 'number' && Number.isFinite(fundDoc.confirmedCount)
          ? Math.max(0, Math.floor(fundDoc.confirmedCount))
          : 0;

      const now = this.store.now();
      const nextContributionPatch = {
        status: 'RECEIVED_WITH_LOVE' as ContributionStatus,
        confirmedAt: now,
        confirmedBy: coupleUid,
      };

      const nextFundPatch = {
        confirmedTotal: roundInr(prevTotal + amount),
        confirmedCount: prevCount + 1,
        updatedAt: now,
      };

      tx.updateDoc(contributionPath, nextContributionPatch);
      tx.updateDoc(fundPath, nextFundPatch);

      if (typeof existing.groupGiftId === 'string' && existing.groupGiftId.trim()) {
        const gid = existing.groupGiftId.trim();
        const guestIdForGroup = String(existing.guestId || '');
        const participantPath = `weddings/${cleanWeddingId}/groupGifts/${gid}/participants/${guestIdForGroup}`;
        const participantDoc = await tx.getDoc(participantPath);
        if (participantDoc) {
          tx.updateDoc(participantPath, {
            paymentStatus: 'RECEIVED_WITH_LOVE',
            updatedAt: now,
          });
        }
      }

      return {
        updatedContribution: { ...existing, ...nextContributionPatch } as Record<string, unknown>,
        updatedFund: { ...fundDoc, ...nextFundPatch } as Record<string, unknown>,
        fundId,
      };
    });

    const guestId = String(txResult.updatedContribution.guestId || '');
    const guestDoc = guestId
      ? await this.store.getDoc(`weddings/${cleanWeddingId}/guests/${guestId}`)
      : null;
    const guestName = typeof guestDoc?.guestName === 'string' ? guestDoc.guestName : 'Wedding Guest';
    const serializedFund = serializeDreamFund(txResult.fundId, txResult.updatedFund);

    return {
      contribution: serializeCoupleContribution(
        cleanContributionId,
        txResult.updatedContribution,
        guestName,
        serializedFund.title,
        serializedFund.category,
      ),
      fund: serializedFund,
    };
  }

  async markContributionRecheck(
    weddingId: string,
    contributionId: string,
    coupleUid: string,
  ): Promise<CoupleContributionView> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const cleanContributionId = assertValidDocId(contributionId, 'Contribution ID');
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const contributionPath = `weddings/${cleanWeddingId}/contributions/${cleanContributionId}`;

    const updated = await this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(contributionPath);
      if (!existing || existing.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'CONTRIBUTION_NOT_FOUND', 'Contribution record not found.');
      }

      const currentStatus = normalizeContributionStatus(existing.status);
      if (currentStatus === 'RECEIVED_WITH_LOVE') {
        throw new Phase2Error(
          409,
          'CONTRIBUTION_ALREADY_CONFIRMED',
          'A confirmed payment cannot be changed.',
        );
      }
      if (currentStatus !== 'AWAITING_PAYMENT_CHECK') {
        throw new Phase2Error(
          409,
          'ALREADY_MARKED_RECHECK',
          'This contribution is already marked for the guest to recheck.',
        );
      }

      const now = this.store.now();
      const patch = {
        status: 'PLEASE_RECHECK' as ContributionStatus,
        recheckRequestedAt: now,
        recheckRequestedBy: coupleUid,
      };
      tx.updateDoc(contributionPath, patch);
      if (typeof existing.groupGiftId === 'string' && existing.groupGiftId.trim()) {
        const gid = existing.groupGiftId.trim();
        const guestIdForGroup = String(existing.guestId || '');
        const participantPath = `weddings/${cleanWeddingId}/groupGifts/${gid}/participants/${guestIdForGroup}`;
        const participantDoc = await tx.getDoc(participantPath);
        if (participantDoc) {
          tx.updateDoc(participantPath, {
            paymentStatus: 'PLEASE_RECHECK',
            updatedAt: now,
          });
        }
      }
      return { ...existing, ...patch } as Record<string, unknown>;
    });

    const fundId = String(updated.fundId || '');
    const guestId = String(updated.guestId || '');
    const [fundDoc, guestDoc] = await Promise.all([
      fundId ? this.store.getDoc(`weddings/${cleanWeddingId}/dreamFunds/${fundId}`) : null,
      guestId ? this.store.getDoc(`weddings/${cleanWeddingId}/guests/${guestId}`) : null,
    ]);

    return serializeCoupleContribution(
      cleanContributionId,
      updated,
      typeof guestDoc?.guestName === 'string' ? guestDoc.guestName : 'Wedding Guest',
      typeof fundDoc?.title === 'string' ? fundDoc.title : 'Dream Fund',
      typeof fundDoc?.category === 'string' ? fundDoc.category : 'Custom Goal',
    );
  }

  async bulkConfirmContributions(
    weddingId: string,
    coupleUid: string,
    contributionIds: string[],
  ): Promise<BulkConfirmContributionsResult> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    await this.assertCoupleMember(cleanWeddingId, coupleUid);

    if (!Array.isArray(contributionIds) || contributionIds.length === 0) {
      throw new Phase2Error(
        400,
        'EMPTY_BULK_SELECTION',
        'Select at least one awaiting contribution to confirm.',
      );
    }

    const uniqueIds = Array.from(
      new Set(
        contributionIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    );

    if (uniqueIds.length === 0) {
      throw new Phase2Error(
        400,
        'EMPTY_BULK_SELECTION',
        'Select at least one awaiting contribution to confirm.',
      );
    }

    if (uniqueIds.length > VALIDATION_RULES.BULK_CONFIRM_MAX_BATCH) {
      throw new Phase2Error(
        400,
        'BULK_BATCH_TOO_LARGE',
        `You can bulk-confirm up to ${VALIDATION_RULES.BULK_CONFIRM_MAX_BATCH} contributions at a time.`,
      );
    }

    const confirmedIds: string[] = [];
    const skippedIds: string[] = [];
    const failedIds: string[] = [];
    const errors: Array<{ contributionId: string; message: string }> = [];

    for (const rawId of uniqueIds) {
      let cleanId: string;
      try {
        cleanId = assertValidDocId(rawId, 'Contribution ID');
      } catch {
        skippedIds.push(rawId);
        continue;
      }

      const contributionPath = `weddings/${cleanWeddingId}/contributions/${cleanId}`;
      try {
        const outcome = await this.store.runTransaction(async (tx) => {
          const existing = await tx.getDoc(contributionPath);
          if (!existing || existing.weddingId !== cleanWeddingId) {
            return 'skipped' as const;
          }
          const currentStatus = normalizeContributionStatus(existing.status);
          if (currentStatus !== 'AWAITING_PAYMENT_CHECK') {
            return 'skipped' as const;
          }

          const fundId = String(existing.fundId || '');
          const fundPath = `weddings/${cleanWeddingId}/dreamFunds/${fundId}`;
          const fundDoc = await tx.getDoc(fundPath);
          if (!fundDoc || fundDoc.weddingId !== cleanWeddingId) {
            return 'skipped' as const;
          }

          const amount = roundInr(typeof existing.amount === 'number' ? existing.amount : 0);
          const prevTotal = roundInr(
            typeof fundDoc.confirmedTotal === 'number' ? fundDoc.confirmedTotal : 0,
          );
          const prevCount =
            typeof fundDoc.confirmedCount === 'number' && Number.isFinite(fundDoc.confirmedCount)
              ? Math.max(0, Math.floor(fundDoc.confirmedCount))
              : 0;

          const now = this.store.now();
          tx.updateDoc(contributionPath, {
            status: 'RECEIVED_WITH_LOVE' as ContributionStatus,
            confirmedAt: now,
            confirmedBy: coupleUid,
          });
          tx.updateDoc(fundPath, {
            confirmedTotal: roundInr(prevTotal + amount),
            confirmedCount: prevCount + 1,
            updatedAt: now,
          });
          if (typeof existing.groupGiftId === 'string' && existing.groupGiftId.trim()) {
            const gid = existing.groupGiftId.trim();
            const guestIdForGroup = String(existing.guestId || '');
            const participantPath = `weddings/${cleanWeddingId}/groupGifts/${gid}/participants/${guestIdForGroup}`;
            const participantDoc = await tx.getDoc(participantPath);
            if (participantDoc) {
              tx.updateDoc(participantPath, {
                paymentStatus: 'RECEIVED_WITH_LOVE',
                updatedAt: now,
              });
            }
          }
          return 'confirmed' as const;
        });

        if (outcome === 'confirmed') {
          confirmedIds.push(cleanId);
        } else {
          skippedIds.push(cleanId);
        }
      } catch (err) {
        failedIds.push(cleanId);
        errors.push({
          contributionId: cleanId,
          message: err instanceof Error ? err.message : 'Unable to confirm contribution.',
        });
      }
    }

    return {
      confirmedCount: confirmedIds.length,
      confirmedIds,
      skippedIds,
      failedIds,
      errors,
    };
  }

  async buildChandloBookReportPayload(
    weddingId: string,
    coupleUid: string,
    options?: { q?: string; fund?: string; occasion?: string },
  ): Promise<ChandloBookReportPayload> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const confirmed = await this.getCoupleContributions(cleanWeddingId, coupleUid, {
      status: 'RECEIVED_WITH_LOVE',
      sort: 'newest',
    });

    const filterQuery = typeof options?.q === 'string' ? options.q.trim() : '';
    const filterFund = typeof options?.fund === 'string' ? options.fund.trim() : '';
    const filterOccasion = typeof options?.occasion === 'string' ? options.occasion.trim() : '';
    const qLower = filterQuery.toLowerCase();
    const fundLower = filterFund.toLowerCase();
    const occasionLower = filterOccasion.toLowerCase();

    const distinctOccasions = Array.from(
      new Set(confirmed.map((e) => e.occasion || 'Wedding')),
    ).sort((a, b) => a.localeCompare(b));

    const distinctFunds = Array.from(
      new Set(confirmed.map((e) => e.fundTitle).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));

    const entries = confirmed.filter((entry) => {
      if (
        fundLower &&
        fundLower !== 'all' &&
        entry.fundId.toLowerCase() !== fundLower &&
        entry.fundTitle.toLowerCase() !== fundLower &&
        entry.fundCategory.toLowerCase() !== fundLower
      ) {
        return false;
      }
      if (
        occasionLower &&
        occasionLower !== 'all' &&
        (entry.occasion || 'Wedding').toLowerCase() !== occasionLower
      ) {
        return false;
      }
      if (!qLower) return true;
      return (
        entry.guestName.toLowerCase().includes(qLower) ||
        (entry.village || '').toLowerCase().includes(qLower) ||
        (entry.occasion || 'Wedding').toLowerCase().includes(qLower) ||
        entry.fundTitle.toLowerCase().includes(qLower) ||
        entry.fundCategory.toLowerCase().includes(qLower) ||
        entry.blessing.toLowerCase().includes(qLower) ||
        (entry.transactionReference || '').toLowerCase().includes(qLower)
      );
    });

    const totalConfirmedAmount = roundInr(confirmed.reduce((sum, item) => sum + item.amount, 0));
    const filteredAmount = roundInr(entries.reduce((sum, item) => sum + item.amount, 0));

    return {
      generatedAt: toIsoString(this.store.now()) || new Date().toISOString(),
      wedding: {
        weddingId: cleanWeddingId,
        partner1Name: String(wedding.partner1Name || ''),
        partner2Name: String(wedding.partner2Name || ''),
        weddingDate: String(wedding.weddingDate || ''),
      },
      filterQuery,
      filterFund,
      filterOccasion,
      summary: {
        totalConfirmedAmount,
        totalConfirmedCount: confirmed.length,
        filteredAmount,
        filteredCount: entries.length,
        distinctOccasions,
        distinctFunds,
      },
      entries,
    };
  }

  // ==========================================================================
  // Unified Couple Dashboard & Report Data Builders
  // ==========================================================================

  async getUnifiedDashboard(
    weddingId: string,
    coupleUid: string,
  ): Promise<UnifiedDashboardData> {
    const { dashboard } = await this.buildCoupleReportPayload(weddingId, coupleUid);
    return dashboard;
  }

  async buildCoupleReportPayload(
    weddingId: string,
    coupleUid: string,
  ): Promise<CoupleReportPayload> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const wedding = await this.assertCoupleMember(cleanWeddingId, coupleUid);

    const [guestDocs, giftDocs, reservationDocs, suggestionDocs, fundDocs, contributionDocs] =
      await Promise.all([
        this.store.queryCollection(`weddings/${cleanWeddingId}/guests`),
        this.store.queryCollection(`weddings/${cleanWeddingId}/gifts`),
        this.store.queryCollection('reservations', [
          { field: 'weddingId', op: '==', value: cleanWeddingId },
        ]),
        this.store.queryCollection(`weddings/${cleanWeddingId}/suggestions`),
        this.store.queryCollection(`weddings/${cleanWeddingId}/dreamFunds`),
        this.store.queryCollection(`weddings/${cleanWeddingId}/contributions`),
      ]);

    const guestNameById = new Map<string, string>();
    for (const g of guestDocs) {
      guestNameById.set(g.id, String(g.data.guestName || 'Wedding Guest'));
    }

    const giftTitleById = new Map<string, string>();
    let availableGifts = 0;
    let reservedGifts = 0;
    let completedGifts = 0;
    let unavailableGifts = 0;
    for (const g of giftDocs) {
      giftTitleById.set(g.id, String(g.data.title || 'Wishlist Gift'));
      const status = String(g.data.status || 'AVAILABLE');
      if (status === 'AVAILABLE') availableGifts += 1;
      else if (status === 'RESERVED') reservedGifts += 1;
      else if (status === 'COMPLETED') completedGifts += 1;
      else if (status === 'UNAVAILABLE') unavailableGifts += 1;
    }

    let plannedSuggestions = 0;
    let receivedSuggestions = 0;
    for (const s of suggestionDocs) {
      const status = normalizeGiftPlanStatus(s.data.status);
      if (status === 'PLANNED_WITH_LOVE') plannedSuggestions += 1;
      else if (status === 'RECEIVED') receivedSuggestions += 1;
    }

    // Authoritative Shagun aggregation from actual contribution documents
    // Unchecked contributions (AWAITING_PAYMENT_CHECK / PLEASE_RECHECK) NEVER count in fund totals.
    const confirmedByFund = new Map<string, { total: number; count: number }>();
    let totalConfirmedAmount = 0;
    let totalAwaitingCheckAmount = 0;
    let confirmedTransactionCount = 0;
    let awaitingCheckCount = 0;
    let pleaseRecheckCount = 0;

    const fundInfoById = new Map<string, { title: string; category: string }>();
    for (const f of fundDocs) {
      fundInfoById.set(f.id, {
        title: String(f.data.title || 'Dream Fund'),
        category: String(f.data.category || 'Custom Goal'),
      });
    }

    const serializedContributions: CoupleContributionView[] = [];
    for (const c of contributionDocs) {
      const amount = roundInr(typeof c.data.amount === 'number' ? c.data.amount : 0);
      const status = normalizeContributionStatus(c.data.status);
      const fundId = String(c.data.fundId || '');

      if (status === 'RECEIVED_WITH_LOVE') {
        totalConfirmedAmount = roundInr(totalConfirmedAmount + amount);
        confirmedTransactionCount += 1;
        const prev = confirmedByFund.get(fundId) ?? { total: 0, count: 0 };
        confirmedByFund.set(fundId, {
          total: roundInr(prev.total + amount),
          count: prev.count + 1,
        });
      } else if (status === 'AWAITING_PAYMENT_CHECK') {
        totalAwaitingCheckAmount = roundInr(totalAwaitingCheckAmount + amount);
        awaitingCheckCount += 1;
      } else if (status === 'PLEASE_RECHECK') {
        pleaseRecheckCount += 1;
      }

      const fundInfo = fundInfoById.get(fundId);
      const guestName = guestNameById.get(String(c.data.guestId || '')) || 'Wedding Guest';
      serializedContributions.push(
        serializeCoupleContribution(
          c.id,
          c.data,
          guestName,
          fundInfo?.title || 'Dream Fund',
          fundInfo?.category || 'Custom Goal',
        ),
      );
    }

    serializedContributions.sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));

    // Serialize Dream Funds using authoritative confirmed aggregates
    const funds: DreamFund[] = fundDocs
      .map((f) => {
        const agg = confirmedByFund.get(f.id) ?? { total: 0, count: 0 };
        return serializeDreamFund(f.id, {
          ...f.data,
          confirmedTotal: agg.total,
          confirmedCount: agg.count,
        });
      })
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const totalGoalAmount = roundInr(funds.reduce((sum, f) => sum + f.goalAmount, 0));
    const activeFundCount = funds.filter((f) => f.status === 'ACTIVE').length;
    const overallProgressPercent = computeProgressPercent(totalConfirmedAmount, totalGoalAmount);

    // Guest statistics
    const nowMs = toMillis(this.store.now()) || Date.now();
    const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
    const sortedGuests = guestDocs
      .map((g) => ({
        guestId: String(g.data.guestId || g.id),
        guestName: String(g.data.guestName || 'Wedding Guest'),
        joinedAt: toIsoString(g.data.joinedAt),
      }))
      .sort((a, b) => toMillis(b.joinedAt) - toMillis(a.joinedAt));

    const joinedLast7Days = sortedGuests.filter(
      (g) => toMillis(g.joinedAt) >= sevenDaysAgoMs,
    ).length;

    // Build genuine Recent Activity feed strictly from existing Firestore timestamps
    const activity: DashboardActivityItem[] = [];

    for (const g of sortedGuests.slice(0, 12)) {
      if (!g.joinedAt) continue;
      activity.push({
        id: `guest-${g.guestId}`,
        type: 'GUEST_JOINED',
        title: `${g.guestName} joined the wedding`,
        detail: 'Checked in via invitation link or QR code',
        timestamp: g.joinedAt,
      });
    }

    for (const s of suggestionDocs) {
      const ts = toIsoString(s.data.createdAt);
      if (!ts) continue;
      const guestName = guestNameById.get(String(s.data.suggestedBy || '')) || 'A guest';
      const st = normalizeGiftPlanStatus(s.data.status);
      if (st === 'CANCELLED') continue;
      activity.push({
        id: `sug-${s.id}`,
        type: 'GIFT_SUGGESTED',
        title: `Gift planned with love: ${String(s.data.giftName || 'Gift')}`,
        detail: `Planned by ${guestName}`,
        timestamp: ts,
      });
    }

    for (const r of reservationDocs) {
      const giftTitle = giftTitleById.get(String(r.data.giftId || '')) || 'Wishlist Gift';
      const guestName = guestNameById.get(String(r.data.guestId || '')) || 'A guest';
      const st = normalizeGiftPlanStatus(r.data.status);
      const reservedTs = toIsoString(r.data.reservedAt);
      if (reservedTs) {
        activity.push({
          id: `res-${r.id}`,
          type: 'GIFT_RESERVED',
          title: `Gift planned with love: ${giftTitle}`,
          detail: `Planned by ${guestName}`,
          timestamp: reservedTs,
        });
      }
      const receivedTs = toIsoString(r.data.receivedAt);
      if (st === 'RECEIVED' && receivedTs) {
        activity.push({
          id: `res-recv-${r.id}`,
          type: 'GIFT_RECEIVED',
          title: `Gift received: ${giftTitle}`,
          detail: `From ${guestName}`,
          timestamp: receivedTs,
        });
      }
      const cancelledTs = toIsoString(r.data.cancelledAt);
      if (st === 'CANCELLED' && cancelledTs) {
        activity.push({
          id: `res-cancel-${r.id}`,
          type: 'RESERVATION_CANCELLED',
          title: `Gift plan changed: ${giftTitle}`,
          detail: `Released back to wishlist by ${guestName}`,
          timestamp: cancelledTs,
        });
      }
    }

    for (const f of funds) {
      if (!f.createdAt) continue;
      activity.push({
        id: `fund-${f.fundId}`,
        type: 'DREAM_FUND_CREATED',
        title: `Dream Fund created: ${f.title}`,
        detail: `Goal ₹${f.goalAmount.toLocaleString('en-IN')}`,
        timestamp: f.createdAt,
      });
    }

    for (const c of serializedContributions) {
      if (c.submittedAt) {
        activity.push({
          id: `shg-sub-${c.contributionId}`,
          type: 'SHAGUN_SUBMITTED',
          title: `Shagun submitted for ${c.fundTitle}`,
          detail: `${c.guestName} · ₹${c.amount.toLocaleString('en-IN')} (${CONTRIBUTION_STATUS_LABELS[c.status]})`,
          timestamp: c.submittedAt,
        });
      }
      if (c.status === 'RECEIVED_WITH_LOVE' && c.confirmedAt) {
        activity.push({
          id: `shg-conf-${c.contributionId}`,
          type: 'SHAGUN_CONFIRMED',
          title: `Shagun received with love: ₹${c.amount.toLocaleString('en-IN')}`,
          detail: `${c.guestName} · ${c.fundTitle}`,
          timestamp: c.confirmedAt,
        });
      }
    }

    activity.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

    const memberIds = Array.isArray(wedding.memberIds) ? wedding.memberIds : [];
    const settings = wedding.settings as { hideReservedGifts?: unknown } | undefined;
    const hideReservedGifts =
      typeof settings?.hideReservedGifts === 'boolean' ? settings.hideReservedGifts : true;

    const dashboard: UnifiedDashboardData = {
      generatedAt: toIsoString(this.store.now()) || new Date().toISOString(),
      wedding: {
        weddingId: cleanWeddingId,
        partner1Name: String(wedding.partner1Name || ''),
        partner2Name: String(wedding.partner2Name || ''),
        weddingDate: String(wedding.weddingDate || ''),
        invitationCode: String(wedding.invitationCode || ''),
        partnerConnected: memberIds.length >= 2 || Boolean(wedding.partnerUid),
        memberCount: Math.max(1, memberIds.length),
        upiId: typeof wedding.upiId === 'string' ? wedding.upiId.trim() : '',
        receivingName: resolveReceivingName(wedding),
        hideReservedGifts,
      },
      guests: {
        totalRegistered: sortedGuests.length,
        joinedLast7Days,
        recent: sortedGuests.slice(0, 15),
      },
      wishlist: {
        totalGifts: giftDocs.length,
        availableGifts,
        reservedGifts,
        completedGifts,
        unavailableGifts,
        plannedSuggestions,
        receivedSuggestions,
      },
      shagun: {
        dreamFundCount: funds.length,
        activeFundCount,
        totalGoalAmount,
        totalConfirmedAmount,
        totalAwaitingCheckAmount,
        confirmedTransactionCount,
        awaitingCheckCount,
        pleaseRecheckCount,
        overallProgressPercent,
        funds,
      },
      recentActivity: activity.slice(0, 20),
    };

    return {
      dashboard,
      contributions: serializedContributions,
    };
  }

  /**
   * Builds strictly guest-safe report data containing ZERO guest PII, UTRs,
   * individual contribution amounts, private blessings, or pending/rejected details.
   */
  async buildGuestSafeSummaryPayload(
    weddingId: string,
    uid: string,
  ): Promise<GuestSafeSummaryPayload> {
    const cleanWeddingId = assertValidWeddingId(weddingId);
    const { wedding } = await this.assertGuestOrCoupleMember(cleanWeddingId, uid);

    const [giftDocs, fundDocs] = await Promise.all([
      this.store.queryCollection(`weddings/${cleanWeddingId}/gifts`),
      this.store.queryCollection(`weddings/${cleanWeddingId}/dreamFunds`),
    ]);

    const settings = wedding.settings as { hideReservedGifts?: unknown } | undefined;
    const hideReservedGifts =
      typeof settings?.hideReservedGifts === 'boolean' ? settings.hideReservedGifts : true;

    let totalPublicGifts = 0;
    let availableGifts = 0;
    let reservedGifts = 0;

    for (const g of giftDocs) {
      if (g.data.visibility !== 'PUBLIC') continue;
      const status = String(g.data.status || 'AVAILABLE');
      if (status === 'AVAILABLE') {
        totalPublicGifts += 1;
        availableGifts += 1;
      } else if (status === 'RESERVED' && !hideReservedGifts) {
        totalPublicGifts += 1;
        reservedGifts += 1;
      }
    }

    const privacySettings = normalizeGiftPrivacySettings(wedding.privacySettings);
    const showCollective = privacySettings.collectiveProgressEnabled;

    const funds = fundDocs
      .map((f) => serializeDreamFund(f.id, f.data))
      .filter((f) => f.status === 'ACTIVE' || f.status === 'CLOSED')
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .map((f) =>
        showCollective
          ? f
          : {
              ...f,
              confirmedTotal: 0,
              confirmedCount: 0,
              progressPercent: 0,
              remainingAmount: f.goalAmount,
            },
      );

    const totalGoalAmount = showCollective
      ? roundInr(funds.reduce((sum, f) => sum + f.goalAmount, 0))
      : 0;
    const totalConfirmedAmount = showCollective
      ? roundInr(funds.reduce((sum, f) => sum + f.confirmedTotal, 0))
      : 0;
    const confirmedContributionCount = showCollective
      ? funds.reduce((sum, f) => sum + f.confirmedCount, 0)
      : 0;

    return {
      generatedAt: toIsoString(this.store.now()) || new Date().toISOString(),
      wedding: {
        weddingId: cleanWeddingId,
        partner1Name: String(wedding.partner1Name || ''),
        partner2Name: String(wedding.partner2Name || ''),
        weddingDate: String(wedding.weddingDate || ''),
      },
      wishlistSummary: {
        totalPublicGifts,
        availableGifts,
        reservedGifts,
        hideReservedGifts,
      },
      shagunSummary: {
        collectiveProgressEnabled: showCollective,
        dreamFundCount: funds.length,
        totalGoalAmount,
        totalConfirmedAmount,
        confirmedContributionCount,
        overallProgressPercent: showCollective
          ? computeProgressPercent(totalConfirmedAmount, totalGoalAmount)
          : 0,
        funds: showCollective ? funds : [],
      },
    };
  }
}
