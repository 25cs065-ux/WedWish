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
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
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
