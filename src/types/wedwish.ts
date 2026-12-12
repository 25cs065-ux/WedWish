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
  REJECTION_REASON_MAX: 300,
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
export type ReservationStatus = 'ACTIVE' | 'CANCELLED' | 'COMPLETED';
export type SuggestionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type UserRole = 'couple' | 'partner';
export type WeddingStatus = 'active' | 'archived';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export interface WeddingSettings {
  hideReservedGifts: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  weddingIds: string[];
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Wedding {
  weddingId: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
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
  createdBy: string;
  status: WeddingStatus;
  createdAt?: Timestamp;
}

export interface GuestRecord {
  guestId: string;
  weddingId: string;
  guestName: string;
  anonymousUid: string;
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
// Phase 2: Wishlist, Reservations & Guest Suggestions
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
  cancelledAt?: string | null;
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
  cancelledAt: string | null;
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
  convertedGiftId?: string | null;
  createdAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  aiConflictLevel?: ConflictLevel | null;
  aiMatchingGift?: string | null;
  aiWarningAccepted?: boolean;
  aiCheckedAt?: string | null;
}

export interface CoupleSuggestionView extends GiftSuggestion {
  suggestedByName: string;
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
// Phase 4: Shagun Contributions, Dream Funds, Unified Dashboard & PDF Export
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

export type DreamFundStatus = 'ACTIVE' | 'PAUSED' | 'CLOSED';
export type ContributionStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';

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
 * Never exposes pending totals, rejected totals, or individual guest records.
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
  paymentReference: string;
  transactionReference: string | null;
  status: ContributionStatus;
  submittedAt: string | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  rejectedAt: string | null;
  rejectedBy: string | null;
  rejectionReason: string | null;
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
  amount: number;
  blessing: string;
  paymentReference: string;
  transactionReferenceMasked: string | null;
  hasTransactionReference: boolean;
  status: ContributionStatus;
  submittedAt: string | null;
  confirmedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
}

export interface CreateContributionInput {
  amount: number;
  blessing?: string;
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

export interface RejectContributionInput {
  rejectionReason?: string;
}

export type DashboardActivityType =
  | 'GUEST_JOINED'
  | 'GIFT_SUGGESTED'
  | 'GIFT_RESERVED'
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
    pendingSuggestions: number;
    approvedSuggestions: number;
    rejectedSuggestions: number;
  };
  shagun: {
    dreamFundCount: number;
    activeFundCount: number;
    totalGoalAmount: number;
    totalConfirmedAmount: number;
    totalPendingAmount: number;
    totalRejectedAmount: number;
    confirmedTransactionCount: number;
    pendingTransactionCount: number;
    rejectedTransactionCount: number;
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
