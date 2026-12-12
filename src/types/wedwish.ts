import type { Timestamp } from 'firebase/firestore';

// Validation constants synchronized verbatim with firebase-blueprint.json
export const VALIDATION_RULES = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  WEDDING_ID_MIN: 4,
  WEDDING_ID_MAX: 64,
  INVITATION_CODE_PATTERN: /^[A-Z0-9-]+$/,
  INVITATION_CODE_MIN: 4,
  INVITATION_CODE_MAX: 48,
  NAME_MIN: 1,
  NAME_MAX: 80,
  GUEST_NAME_MIN: 2,
  GUEST_NAME_MAX: 80,
  DISPLAY_NAME_MAX: 120,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  UPI_PATTERN: /^(|[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32})$/,
  UPI_MAX: 100,
  TOKEN_MIN: 16,
  TOKEN_MAX: 128,
  MAX_WEDDING_MEMBERS: 2,
  MAX_USER_WEDDINGS: 10,
  // Phase 2 validation limits
  GIFT_TITLE_MIN: 1,
  GIFT_TITLE_MAX: 120,
  GIFT_DESCRIPTION_MAX: 600,
  GIFT_URL_MAX: 1000,
  GIFT_PRICE_MAX: 100_000_000,
  // Phase 4 validation limits (Dream Funds & Shagun)
  FUND_TITLE_MIN: 2,
  FUND_TITLE_MAX: 100,
  FUND_DESCRIPTION_MAX: 500,
  FUND_GOAL_MIN: 1,
  FUND_GOAL_MAX: 50_000_000,
  CONTRIBUTION_MIN_INR: 1,
  CONTRIBUTION_DEFAULT_MAX_INR: 500_000,
  BLESSING_MAX: 400,
  RECEIVING_NAME_MAX: 120,
  UTR_MIN: 6,
  UTR_MAX: 35,
  UTR_PATTERN: /^[A-Za-z0-9][A-Za-z0-9\-_/]{5,34}$/,
  BULK_CONFIRM_MAX_BATCH: 500,
  CHANDLO_VILLAGE_MAX: 100,
  CHANDLO_OCCASION_MAX: 80,
  // Advanced AI Features validation limits
  FAMILY_NAME_MAX: 120,
  FAMILY_RELATIONSHIP_MAX: 80,
  FAMILY_NOTES_MAX: 400,
  PRIVACY_QUESTION_MAX: 500,
  GROUP_GIFT_NAME_MIN: 2,
  GROUP_GIFT_NAME_MAX: 120,
  GROUP_GIFT_DESC_MAX: 600,
  GROUP_GIFT_GROUP_NAME_MAX: 100,
  GROUP_GIFT_MESSAGE_MAX: 500,
  GROUP_GIFT_MAX_INVITES: 50,
  GROUP_GIFT_TARGET_MIN_INR: 100,
  GROUP_GIFT_TARGET_MAX_INR: 50_000_000,
} as const;

export const GIFT_CATEGORIES = [
  'Home & Kitchen',
  'Electronics',
  'Furniture',
  'Travel & Experiences',
  'Decor',
  'Appliances',
  'Personal Care',
  'Other',
] as const;

export type GiftCategory = (typeof GIFT_CATEGORIES)[number];

export const GIFT_PRIORITIES = ['High', 'Medium', 'Low'] as const;
export type GiftPriority = (typeof GIFT_PRIORITIES)[number] | '';

export type GiftStatus = 'AVAILABLE' | 'RESERVED' | 'COMPLETED' | 'UNAVAILABLE';
export type GiftVisibility = 'PUBLIC' | 'HIDDEN';
export type ReservationStatus = 'PLANNED_WITH_LOVE' | 'RECEIVED' | 'CANCELLED';
export type SuggestionStatus = 'PLANNED_WITH_LOVE' | 'RECEIVED' | 'CANCELLED';

export const GIFT_PLAN_STATUS_LABELS: Record<ReservationStatus, string> = {
  PLANNED_WITH_LOVE: 'Planned with love',
  RECEIVED: 'Received',
  CANCELLED: 'Cancelled',
};

export const PRESET_THANK_YOU_MESSAGES = [
  'Thank you so much for your thoughtful wedding gift! We are truly touched by your love and blessings.',
  'We received your wonderful gift with full hearts. Thank you for celebrating our new beginning with us!',
  'Your warmth and generosity mean the world to us. Thank you for this lovely wedding gift!',
  'With heartfelt gratitude, thank you for being part of our celebration and for this special gift.',
] as const;

export type PresetThankYouMessage = (typeof PRESET_THANK_YOU_MESSAGES)[number];

export function normalizeGiftPlanStatus(raw: unknown): ReservationStatus {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (val === 'RECEIVED' || val === 'COMPLETED') return 'RECEIVED';
  if (val === 'CANCELLED') return 'CANCELLED';
  return 'PLANNED_WITH_LOVE';
}

export type UserRole = 'couple' | 'partner';
export type WeddingStatus = 'active' | 'archived';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export interface WeddingSettings {
  hideReservedGifts: boolean;
}

export interface GiftPrivacySettings {
  hideIndividualAmounts: boolean;
  hideContributorIdentities: boolean;
  disableRankings: boolean;
  anonymousGiftingEnabled: boolean;
  collectiveProgressEnabled: boolean;
  guestsViewOwnOnly: boolean;
  updatedAt?: string | null;
}

export const DEFAULT_GIFT_PRIVACY_SETTINGS: GiftPrivacySettings = {
  hideIndividualAmounts: true,
  hideContributorIdentities: true,
  disableRankings: true,
  anonymousGiftingEnabled: true,
  collectiveProgressEnabled: true,
  guestsViewOwnOnly: true,
};

export function normalizeGiftPrivacySettings(raw: unknown): GiftPrivacySettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    // Non-overridable cross-guest privacy invariants always remain true
    hideIndividualAmounts: true,
    hideContributorIdentities:
      typeof obj.hideContributorIdentities === 'boolean'
        ? obj.hideContributorIdentities
        : DEFAULT_GIFT_PRIVACY_SETTINGS.hideContributorIdentities,
    disableRankings: true,
    anonymousGiftingEnabled:
      typeof obj.anonymousGiftingEnabled === 'boolean'
        ? obj.anonymousGiftingEnabled
        : DEFAULT_GIFT_PRIVACY_SETTINGS.anonymousGiftingEnabled,
    collectiveProgressEnabled:
      typeof obj.collectiveProgressEnabled === 'boolean'
        ? obj.collectiveProgressEnabled
        : DEFAULT_GIFT_PRIVACY_SETTINGS.collectiveProgressEnabled,
    guestsViewOwnOnly: true,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
  };
}

// ============================================================================
// Built-in Demo Wedding Constants (WW-DEMO-2027)
// ============================================================================
export const DEMO_WEDDING_ID = 'WW-DEMO-2027' as const;
export const DEMO_INVITATION_CODE = 'ANANYA-KARAN-2027' as const;
export const DEMO_COUPLE_UID = 'demo-couple-ww-demo-2027' as const;
export const DEMO_PARTNER_UID = 'demo-partner-ww-demo-2027' as const;
export const DEMO_SAMPLE_GUEST_UID = 'demo-guest-neha-kulkarni' as const;
export const DEMO_SAMPLE_GUEST_NAME = 'Neha Kulkarni' as const;
export const DEMO_COUPLE_CLAIM_KEY = 'demoWedding' as const;
export const DEMO_ROLE_CLAIM_KEY = 'demoRole' as const;
export const DEMO_CEREMONIES = [
  'Roka',
  'Haldi',
  'Mehendi',
  'Sangeet',
  'Wedding',
  'Reception',
] as const;

export type DemoRole = 'couple' | 'guest';

export function isDemoWeddingId(weddingId: string | null | undefined): boolean {
  return typeof weddingId === 'string' && weddingId.trim().toUpperCase() === DEMO_WEDDING_ID;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  weddingIds: string[];
  role: UserRole;
  isDemo?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Wedding {
  weddingId: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
  location?: string;
  ceremonies?: string[];
  invitationCode: string;
  upiId: string;
  receivingName?: string;
  createdBy: string;
  partnerUid: string;
  memberIds: string[];
  partner1DisplayName?: string;
  partner2DisplayName?: string;
  acceptedInvitationToken?: string;
  settings?: WeddingSettings;
  privacySettings?: GiftPrivacySettings;
  presetThankYouMessages?: string[];
  isDemo?: boolean;
  demoSeedVersion?: number;
  status: WeddingStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WeddingDirectoryEntry {
  lookupKey: string;
  weddingId: string;
  invitationCode: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
  location?: string;
  createdBy: string;
  isDemo?: boolean;
  status: WeddingStatus;
  createdAt?: Timestamp;
}

export interface GuestRecord {
  guestId: string;
  weddingId: string;
  guestName: string;
  anonymousUid: string;
  relationshipLabel?: string;
  village?: string;
  isDemo?: boolean;
  joinedAt?: Timestamp;
}

export interface PartnerInvitation {
  invitationId: string;
  weddingId: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
  invitedBy: string;
  invitedByName: string;
  token: string;
  status: InvitationStatus;
  acceptedBy?: string;
  createdAt?: Timestamp;
  expiresAt: Timestamp;
  acceptedAt?: Timestamp;
}

export interface CreateWeddingInput {
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
  upiId?: string;
}

// ============================================================================
// Phase 2: Wishlist, Reservations & Guest Gift Plans
// ============================================================================

export interface WishlistGift {
  giftId: string;
  weddingId: string;
  title: string;
  description: string;
  category: GiftCategory;
  estimatedPrice: number | null;
  imageUrl: string;
  productUrl: string;
  priority: GiftPriority;
  visibility: GiftVisibility;
  status: GiftStatus;
  createdAt?: string | null;
  updatedAt?: string | null;
}

/**
 * Guest-safe gift view returned by /api/weddings/:weddingId/public-gifts.
 * Never includes guest identities, UIDs, or reservation metadata.
 */
export interface PublicGift {
  giftId: string;
  weddingId: string;
  title: string;
  description: string;
  category: GiftCategory;
  estimatedPrice: number | null;
  imageUrl: string;
  productUrl: string;
  priority: GiftPriority;
  status: GiftStatus;
}

export interface ReservationRecord {
  reservationId: string;
  weddingId: string;
  giftId: string;
  guestId: string;
  status: ReservationStatus;
  reservedAt?: string | null;
  receivedAt?: string | null;
  cancelledAt?: string | null;
  thankYouMessage?: string | null;
  thankYouSentAt?: string | null;
  aiConflictLevel?: ConflictLevel | null;
  aiMatchingGift?: string | null;
  aiWarningAccepted?: boolean;
  aiCheckedAt?: string | null;
}

export interface CoupleReservationView extends ReservationRecord {
  guestName: string;
  giftTitle: string;
  giftCategory: GiftCategory | string;
  giftEstimatedPrice: number | null;
  giftStatus: GiftStatus | string;
}

export interface GuestReservationView {
  reservationId: string;
  weddingId: string;
  giftId: string;
  status: ReservationStatus;
  reservedAt: string | null;
  receivedAt: string | null;
  cancelledAt: string | null;
  thankYouMessage: string | null;
  thankYouSentAt: string | null;
  giftTitle: string;
  giftCategory: GiftCategory | string;
  giftEstimatedPrice: number | null;
  giftImageUrl: string;
  giftProductUrl: string;
  giftStatus: GiftStatus | string;
}

export interface GiftSuggestion {
  suggestionId: string;
  weddingId: string;
  giftName: string;
  category: GiftCategory;
  estimatedPrice: number | null;
  description: string;
  productUrl: string;
  suggestedBy: string;
  status: SuggestionStatus;
  createdAt?: string | null;
  updatedAt?: string | null;
  receivedAt?: string | null;
  cancelledAt?: string | null;
  thankYouMessage?: string | null;
  thankYouSentAt?: string | null;
  aiConflictLevel?: ConflictLevel | null;
  aiMatchingGift?: string | null;
  aiWarningAccepted?: boolean;
  aiCheckedAt?: string | null;
}

export interface CoupleSuggestionView extends GiftSuggestion {
  suggestedByName: string;
}

export interface UpdateSuggestionInput {
  giftName?: string;
  category?: GiftCategory;
  estimatedPrice?: number | null;
  description?: string;
  productUrl?: string;
}

export interface CreateGiftInput {
  title: string;
  description?: string;
  category: GiftCategory;
  estimatedPrice?: number | null;
  imageUrl?: string;
  productUrl?: string;
  priority?: GiftPriority;
  visibility?: GiftVisibility;
}

export interface UpdateGiftInput {
  title?: string;
  description?: string;
  category?: GiftCategory;
  estimatedPrice?: number | null;
  imageUrl?: string;
  productUrl?: string;
  priority?: GiftPriority;
  visibility?: GiftVisibility;
  status?: GiftStatus;
}

export interface CreateSuggestionInput {
  giftName: string;
  category: GiftCategory;
  estimatedPrice?: number | null;
  description?: string;
  productUrl?: string;
  aiConflictLevel?: ConflictLevel | null;
  aiMatchingGift?: string | null;
  aiWarningAccepted?: boolean;
}

// ============================================================================
// Phase 3: AI-Powered Gift Conflict Detection
// ============================================================================

export type ConflictLevel = 'duplicate' | 'similar' | 'none';

export interface GiftConflictResult {
  level: ConflictLevel;
  matchingGift: string | null;
  reason: string;
  alternatives: string[];
}

export interface CheckGiftConflictInput {
  title: string;
  description?: string;
  category?: GiftCategory | string;
  estimatedPrice?: number | null;
  excludeGiftId?: string;
}

export interface CheckGiftConflictResponse {
  success: true;
  aiAvailable: boolean;
  conflict: GiftConflictResult;
}

export interface AiConflictDecisionInput {
  aiConflictLevel?: ConflictLevel | null;
  aiMatchingGift?: string | null;
  aiWarningAccepted?: boolean;
}

// ============================================================================
// Phase 4: Shagun Contributions, Dream Funds, Unified Dashboard & Exports
// ============================================================================

export const DREAM_FUND_CATEGORIES = [
  'Dream Honeymoon',
  'First Home Fund',
  'Home Appliances',
  'Dream Vacation',
  'Future Savings',
  'Wedding Celebration',
  'Custom Goal',
] as const;

export type DreamFundCategory = (typeof DREAM_FUND_CATEGORIES)[number];

export const CHANDLO_COMMON_OCCASIONS = [
  'Wedding',
  'Engagement',
  'Sangeet',
  'Haldi',
  'Reception',
  'Housewarming',
  'Anniversary',
  'Other',
] as const;

export type DreamFundStatus = 'ACTIVE' | 'PAUSED' | 'CLOSED';
export type ContributionStatus =
  | 'AWAITING_PAYMENT_CHECK'
  | 'RECEIVED_WITH_LOVE'
  | 'PLEASE_RECHECK';

export const CONTRIBUTION_STATUS_LABELS: Record<ContributionStatus, string> = {
  AWAITING_PAYMENT_CHECK: 'Awaiting payment check',
  RECEIVED_WITH_LOVE: 'Received with love',
  PLEASE_RECHECK: 'Please recheck',
};

export const CONTRIBUTION_GUEST_MESSAGES: Record<ContributionStatus, string> = {
  AWAITING_PAYMENT_CHECK:
    'Your Shagun details have been shared and are awaiting a quick payment check by the couple.',
  RECEIVED_WITH_LOVE: 'Your blessing has reached the couple. Thank you.',
  PLEASE_RECHECK:
    "The couple couldn't match this payment yet. Please check the transaction reference and send it again.",
};

export function normalizeContributionStatus(raw: unknown): ContributionStatus {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (val === 'RECEIVED_WITH_LOVE' || val === 'CONFIRMED') return 'RECEIVED_WITH_LOVE';
  if (val === 'PLEASE_RECHECK' || val === 'REJECTED') return 'PLEASE_RECHECK';
  return 'AWAITING_PAYMENT_CHECK';
}

export const SUGGESTED_SHAGUN_AMOUNTS = [101, 501, 1001, 2001] as const;

export interface DreamFund {
  fundId: string;
  weddingId: string;
  title: string;
  description: string;
  category: DreamFundCategory;
  goalAmount: number;
  coverImageUrl: string;
  status: DreamFundStatus;
  confirmedTotal: number;
  confirmedCount: number;
  progressPercent: number;
  remainingAmount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

/**
 * Guest-safe Dream Fund response containing strictly confirmed aggregates.
 * Never exposes unchecked totals or individual guest records.
 */
export type PublicDreamFund = DreamFund;

export interface WeddingUpiPublicInfo {
  upiId: string;
  receivingName: string;
  upiConfigured: boolean;
  maxContributionAmount: number;
}

export interface DreamFundsResponse {
  funds: DreamFund[];
  upi: WeddingUpiPublicInfo;
  role: 'couple' | 'guest';
  privacySettings?: GiftPrivacySettings;
}

export interface CreateDreamFundInput {
  title: string;
  description?: string;
  category: DreamFundCategory;
  goalAmount: number;
  coverImageUrl?: string;
}

export interface UpdateDreamFundInput {
  title?: string;
  description?: string;
  category?: DreamFundCategory;
  goalAmount?: number;
  coverImageUrl?: string;
  status?: DreamFundStatus;
}

export interface ContributionRecord {
  contributionId: string;
  weddingId: string;
  fundId: string;
  guestId: string;
  amount: number;
  blessing: string;
  village: string;
  occasion: string;
  isAnonymous?: boolean;
  groupGiftId?: string | null;
  paymentReference: string;
  transactionReference: string | null;
  status: ContributionStatus;
  submittedAt: string | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  recheckRequestedAt: string | null;
  recheckRequestedBy: string | null;
}

export interface CoupleContributionView extends ContributionRecord {
  guestName: string;
  fundTitle: string;
  fundCategory: DreamFundCategory | string;
}

export interface GuestContributionView {
  contributionId: string;
  weddingId: string;
  fundId: string;
  fundTitle: string;
  fundCategory: DreamFundCategory | string;
  amount: number;
  blessing: string;
  village: string;
  occasion: string;
  isAnonymous: boolean;
  groupGiftId: string | null;
  paymentReference: string;
  transactionReference: string | null;
  transactionReferenceMasked: string | null;
  hasTransactionReference: boolean;
  status: ContributionStatus;
  submittedAt: string | null;
  confirmedAt: string | null;
  recheckRequestedAt: string | null;
}

export interface CreateContributionInput {
  amount: number;
  blessing?: string;
  village?: string;
  occasion?: string;
  isAnonymous?: boolean;
  groupGiftId?: string | null;
  transactionReference?: string;
}

export interface CreatedContributionResponse {
  contribution: GuestContributionView;
  payment: {
    upiUri: string;
    upiId: string;
    receivingName: string;
    amount: number;
    currency: 'INR';
    paymentNote: string;
    paymentReference: string;
    fundTitle: string;
  };
}

export interface SubmitTransactionReferenceInput {
  transactionReference: string;
}

export interface BulkConfirmContributionsInput {
  contributionIds: string[];
}

export interface BulkConfirmContributionsResult {
  confirmedCount: number;
  confirmedIds: string[];
  skippedIds: string[];
  failedIds: string[];
  errors: Array<{ contributionId: string; message: string }>;
}

export interface ChandloBookSummary {
  totalConfirmedAmount: number;
  totalConfirmedCount: number;
  filteredAmount: number;
  filteredCount: number;
  distinctOccasions: string[];
  distinctFunds: string[];
}

export interface ChandloBookResponse {
  generatedAt: string;
  wedding: {
    weddingId: string;
    partner1Name: string;
    partner2Name: string;
    weddingDate: string;
  };
  filterQuery: string;
  filterFund: string;
  filterOccasion: string;
  summary: ChandloBookSummary;
  entries: CoupleContributionView[];
}

export type DashboardActivityType =
  | 'GUEST_JOINED'
  | 'GIFT_SUGGESTED'
  | 'GIFT_RESERVED'
  | 'GIFT_RECEIVED'
  | 'RESERVATION_CANCELLED'
  | 'SHAGUN_SUBMITTED'
  | 'SHAGUN_CONFIRMED'
  | 'DREAM_FUND_CREATED';

export interface DashboardActivityItem {
  id: string;
  type: DashboardActivityType;
  title: string;
  detail: string;
  timestamp: string;
}

export interface UnifiedDashboardData {
  generatedAt: string;
  wedding: {
    weddingId: string;
    partner1Name: string;
    partner2Name: string;
    weddingDate: string;
    invitationCode: string;
    partnerConnected: boolean;
    memberCount: number;
    upiId: string;
    receivingName: string;
    hideReservedGifts: boolean;
  };
  guests: {
    totalRegistered: number;
    joinedLast7Days: number;
    recent: Array<{
      guestId: string;
      guestName: string;
      joinedAt: string | null;
    }>;
  };
  wishlist: {
    totalGifts: number;
    availableGifts: number;
    reservedGifts: number;
    completedGifts: number;
    unavailableGifts: number;
    plannedSuggestions: number;
    receivedSuggestions: number;
  };
  shagun: {
    dreamFundCount: number;
    activeFundCount: number;
    totalGoalAmount: number;
    totalConfirmedAmount: number;
    totalAwaitingCheckAmount: number;
    confirmedTransactionCount: number;
    awaitingCheckCount: number;
    pleaseRecheckCount: number;
    overallProgressPercent: number;
    funds: DreamFund[];
  };
  recentActivity: DashboardActivityItem[];
}

export function formatWeddingDate(isoDate: string): string {
  if (!VALIDATION_RULES.DATE_PATTERN.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Just now';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Just now';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

export function formatInrPrice(amount: number | null | undefined): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return '';
  }
  const hasDecimals = Math.round(amount * 100) % 100 !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function maskTransactionReference(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const clean = ref.trim();
  if (!clean) return null;
  if (clean.length <= 4) return clean;
  if (clean.length <= 8) {
    return `${clean.slice(0, 2)}${'•'.repeat(clean.length - 4)}${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 3)}${'•'.repeat(Math.min(clean.length - 7, 8))}${clean.slice(-4)}`;
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > VALIDATION_RULES.GIFT_URL_MAX) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeLookupCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-');
}

// ============================================================================
// Feature 1: AI Shagun Reciprocity Intelligence ("Family Gifting Insights")
// ============================================================================

export type MatchingConfidence = 'High' | 'Medium' | 'Low';

export const FAMILY_RELATIONSHIP_CATEGORIES = [
  'Immediate Family',
  'Close Relative',
  'Extended Family',
  'Maternal Side (Mosal)',
  'Paternal Side',
  'Close Friend',
  'Family Friend',
  'Colleague / Neighbor',
  'Community Elder',
  'Other',
] as const;

export type FamilyRelationshipCategory = (typeof FAMILY_RELATIONSHIP_CATEGORIES)[number];

export const RECIPROCITY_DISCLAIMER =
  'This is an optional reference based on historical records. You are never expected to match or exceed previous contributions. Choose an amount that feels comfortable.';

export const RECIPROCITY_INSUFFICIENT_MESSAGE =
  'Not enough historical information to generate a reliable suggestion.';

export const RECIPROCITY_PRIVACY_NOTICE =
  'Private couple-only insight derived from confirmed Chandlo Book records. Never shared with guests or other families.';

export interface FamilyRelationshipRecord {
  familyId: string;
  weddingId: string;
  familyName: string;
  primaryContactName: string;
  alternateNames: string[];
  village: string;
  relationship: string;
  notes: string;
  linkedGuestIds: string[];
  linkedContributionIds: string[];
  createdBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CreateFamilyRelationshipInput {
  familyName: string;
  primaryContactName?: string;
  alternateNames?: string[];
  village?: string;
  relationship?: string;
  notes?: string;
  linkedGuestIds?: string[];
  linkedContributionIds?: string[];
}

export interface UpdateFamilyRelationshipInput {
  familyName?: string;
  primaryContactName?: string;
  alternateNames?: string[];
  village?: string;
  relationship?: string;
  notes?: string;
  linkedGuestIds?: string[];
  linkedContributionIds?: string[];
}

export interface FamilyHistoryEntry {
  contributionId: string;
  guestId: string;
  guestName: string;
  village: string;
  occasion: string;
  fundTitle: string;
  amount: number;
  blessing: string;
  confirmedAt: string | null;
  isAnonymous: boolean;
}

export interface FamilyMatchCandidate {
  candidateId: string;
  sourceType: 'familyRelationship' | 'chandloGroup';
  familyId: string | null;
  familyName: string;
  primaryContactName: string;
  village: string;
  relationship: string;
  confidence: MatchingConfidence;
  matchScore: number;
  recordCount: number;
  totalConfirmedAmount: number;
  matchReasons: string[];
  historicalRecords: FamilyHistoryEntry[];
}

export interface SuggestedShagunRange {
  minInr: number;
  maxInr: number;
  currency: 'INR';
}

export interface FamilyGiftingInsightResult {
  query: {
    searchName: string;
    village: string;
    occasion: string;
    familyId: string | null;
  };
  needsDisambiguation: boolean;
  candidates: FamilyMatchCandidate[];
  matchedFamily: {
    familyId: string | null;
    familyName: string;
    primaryContactName: string;
    village: string;
    relationship: string;
  } | null;
  matchingConfidence: MatchingConfidence;
  historicalRecords: FamilyHistoryEntry[];
  previousContributionSummary: {
    recordCount: number;
    totalAmount: number;
    averageAmount: number | null;
    minAmount: number | null;
    maxAmount: number | null;
    occasions: string[];
    mostRecentDate: string | null;
  };
  suggestedRange: SuggestedShagunRange | null;
  insufficientData: boolean;
  explanation: string;
  dataLimitations: string[];
  privacyNotice: string;
  disclaimer: string;
  aiAvailable: boolean;
  generatedAt: string;
}

/**
 * Strictly guest-scoped personal gifting insights derived ONLY from the
 * authenticated guest's own contributions for this wedding. Never exposes
 * the couple's Chandlo Book, family relationships, or other guests' data.
 */
export interface GuestFamilyInsightsSummary {
  guestName: string;
  weddingLabel: string;
  ownSummary: {
    totalContributionsCount: number;
    confirmedCount: number;
    awaitingCheckCount: number;
    totalConfirmedAmount: number;
    anonymousCount: number;
    occasionsBlessed: string[];
    fundsBlessed: string[];
    mostRecentContributionDate: string | null;
  };
  ownEntries: Array<{
    contributionId: string;
    fundTitle: string;
    occasion: string;
    amount: number;
    status: ContributionStatus;
    isAnonymous: boolean;
    createdAt: string | null;
    confirmedAt: string | null;
  }>;
  culturalGuidance: string[];
  disclaimer: string;
  privacyNotice: string;
  generatedAt: string;
}

// ============================================================================
// Feature 2: AI Gift Fairness & Privacy Guardian
// ============================================================================

export const PRIVACY_GUARDIAN_BLOCKED_RESPONSE =
  'Individual contributions are private. You can view your own contribution and the overall fund progress.';

export interface PrivacyGuardianSafeAction {
  id: 'collective_progress' | 'own_contribution' | 'own_receipt' | 'available_gifts';
  label: string;
  description: string;
}

export interface CollectiveFundProgressSummary {
  collectiveProgressEnabled: boolean;
  totalGoalAmount: number;
  totalConfirmedAmount: number;
  confirmedContributionCount: number;
  overallProgressPercent: number;
  funds: Array<{
    fundId: string;
    title: string;
    category: string;
    goalAmount: number;
    confirmedTotal: number;
    confirmedCount: number;
    progressPercent: number;
    remainingAmount: number;
    status: DreamFundStatus;
  }>;
}

export interface PrivacyGuardianResponse {
  blocked: boolean;
  blockReason: string | null;
  answer: string;
  privacyGuarantees: string[];
  safeActions: PrivacyGuardianSafeAction[];
  aiAvailable: boolean;
}

// ============================================================================
// Feature 3: AI Wedding Gift Negotiation Agent ("AI Group Gift Coordinator")
// ============================================================================

export type GroupGiftStatus =
  | 'OPEN'
  | 'READY_FOR_APPROVAL'
  | 'FINALIZED'
  | 'FUNDED'
  | 'PURCHASE_AUTHORIZED'
  | 'CANCELLED';

export const GROUP_GIFT_STATUS_LABELS: Record<GroupGiftStatus, string> = {
  OPEN: 'Open for Participation',
  READY_FOR_APPROVAL: 'Ready for Approval',
  FINALIZED: 'Finalized (Awaiting UPI)',
  FUNDED: 'Funded via UPI',
  PURCHASE_AUTHORIZED: 'Purchase Authorized',
  CANCELLED: 'Cancelled',
};

export type GroupGiftApprovalPolicy = 'ALL_COMMITTED' | 'MAJORITY_COMMITTED';

export const GROUP_GIFT_APPROVAL_POLICY_LABELS: Record<GroupGiftApprovalPolicy, string> = {
  ALL_COMMITTED: 'All committed participants must approve',
  MAJORITY_COMMITTED: 'Majority of committed participants must approve',
};

export type GroupGiftInvitationStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED';
export type GroupGiftInterestStatus = 'UNDECIDED' | 'INTERESTED' | 'NOT_INTERESTED';
export type GroupGiftApprovalStatus = 'PENDING' | 'APPROVED' | 'DECLINED';
export type GroupGiftPaymentStatus =
  | 'NOT_STARTED'
  | 'AWAITING_PAYMENT_CHECK'
  | 'PLEASE_RECHECK'
  | 'RECEIVED_WITH_LOVE';

export interface GroupGiftProposal {
  groupGiftId: string;
  weddingId: string;
  giftName: string;
  description: string;
  targetAmount: number;
  productUrl: string;
  occasion: string;
  groupName: string;
  proposalMessage: string;
  deadline: string | null;
  organizerId: string;
  organizerName: string;
  organizerRole: 'couple' | 'guest';
  inviteToken: string;
  linkedFundId: string | null;
  approvalPolicy: GroupGiftApprovalPolicy;
  status: GroupGiftStatus;
  invitedEmailsOrNames: string[];
  purchaseAuthorizedBy: string | null;
  purchaseAuthorizedAt: string | null;
  purchaseAuthorizationNote: string | null;
  lastWithdrawalAlert: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GroupGiftParticipant {
  userId: string;
  groupGiftId: string;
  weddingId: string;
  displayName: string;
  role: 'organizer' | 'participant';
  invitationStatus: GroupGiftInvitationStatus;
  interestStatus: GroupGiftInterestStatus;
  proposedContribution: number | null;
  committedContribution: number | null;
  approvalStatus: GroupGiftApprovalStatus;
  paymentStatus: GroupGiftPaymentStatus;
  linkedContributionId: string | null;
  joinedAt: string | null;
  updatedAt: string | null;
}

export interface GroupGiftApprovalRecord {
  userId: string;
  groupGiftId: string;
  weddingId: string;
  approved: boolean;
  committedAmountSnapshot: number;
  decidedAt: string | null;
}

export interface GroupGiftDeterministicSummary {
  targetAmount: number;
  totalProposed: number;
  totalCommitted: number;
  totalVerifiedReceived: number;
  totalAwaitingVerification: number;
  remainingProposedGap: number;
  remainingCommittedGap: number;
  remainingVerifiedGap: number;
  committedProgressPercent: number;
  verifiedProgressPercent: number;
  acceptedParticipantCount: number;
  interestedCount: number;
  committedParticipantCount: number;
  undecidedParticipantCount: number;
  approvedCount: number;
  requiredApprovalsCount: number;
  approvalPolicyMet: boolean;
  readyForPurchaseAuthorization: boolean;
  purchaseAuthorized: boolean;
}

export interface GroupGiftParticipantSafeView {
  userId: string;
  displayName: string;
  role: 'organizer' | 'participant';
  invitationStatus: GroupGiftInvitationStatus;
  interestStatus: GroupGiftInterestStatus;
  hasProposed: boolean;
  hasCommitted: boolean;
  approvalStatus: GroupGiftApprovalStatus;
  paymentStatus: GroupGiftPaymentStatus;
  // Individual amounts are ONLY populated for the caller's own row (never leaked to other participants)
  isCurrentUser: boolean;
  proposedContribution: number | null;
  committedContribution: number | null;
  linkedContributionId: string | null;
}

export interface GroupGiftDetailView {
  proposal: GroupGiftProposal;
  summary: GroupGiftDeterministicSummary;
  myParticipant: GroupGiftParticipant | null;
  participants: GroupGiftParticipantSafeView[];
  isOrganizer: boolean;
  isCoupleMember: boolean;
  readyMessage: string | null;
}

export interface GroupGiftInvitePreview {
  inviteToken: string;
  weddingId: string;
  groupGiftId: string;
  groupName: string;
  giftName: string;
  description: string;
  occasion: string;
  targetAmount: number;
  approvalPolicy: GroupGiftApprovalPolicy;
  organizerName: string;
  proposalMessage: string;
  deadline: string | null;
  status: GroupGiftStatus;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
}

export interface CreateGroupGiftInput {
  giftName: string;
  description?: string;
  targetAmount: number;
  productUrl?: string;
  occasion?: string;
  groupName: string;
  proposalMessage?: string;
  invitedEmailsOrNames?: string[];
  deadline?: string | null;
  approvalPolicy?: GroupGiftApprovalPolicy;
  linkedFundId?: string | null;
}

export interface UpdateGroupGiftParticipationInput {
  invitationStatus?: GroupGiftInvitationStatus;
  interestStatus?: GroupGiftInterestStatus;
  proposedContribution?: number | null;
  committedContribution?: number | null;
  withdraw?: boolean;
}

export interface GroupGiftAlternativeSuggestion {
  title: string;
  estimatedInr: number;
  reason: string;
}

export interface GroupGiftAssistantResponse {
  answer: string;
  fundingStatusSummary: string;
  voluntaryOptions: string[];
  alternativeGifts: GroupGiftAlternativeSuggestion[];
  nonBindingNotice: string;
  aiAvailable: boolean;
}

