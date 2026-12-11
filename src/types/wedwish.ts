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
} as const;

export type UserRole = 'couple' | 'partner';
export type WeddingStatus = 'active' | 'archived';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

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
  memberIds: string[];
  partner1DisplayName?: string;
  partner2DisplayName?: string;
  acceptedInvitationToken?: string;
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

export function normalizeLookupCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-');
}
