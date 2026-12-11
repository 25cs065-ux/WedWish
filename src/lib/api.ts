import { auth } from './firebase';
import type {
  AiConflictDecisionInput,
  CheckGiftConflictInput,
  CheckGiftConflictResponse,
  CoupleReservationView,
  CoupleSuggestionView,
  CreateGiftInput,
  CreateSuggestionInput,
  GiftSuggestion,
  GuestReservationView,
  PublicGift,
  ReservationRecord,
  UpdateGiftInput,
  WishlistGift,
} from '../types/wedwish';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google to continue.');
  }
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  if (!isJson) {
    if (!res.ok) {
      throw new Error(`Request failed with status ${res.status}`);
    }
    throw new Error('Unexpected non-JSON response from server. Please refresh and try again.');
  }

  let data: ({ error?: string } & T) | null = null;
  try {
    data = (await res.json()) as { error?: string } & T;
  } catch {
    throw new Error(`Invalid JSON response from server (status ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export interface ServerConfigResponse {
  publicAppUrl: string;
  firebaseConfigured: boolean;
}

export async function fetchServerConfig(): Promise<ServerConfigResponse> {
  const res = await fetch('/api/config');
  return parseResponse<ServerConfigResponse>(res);
}

export interface PrepareWeddingResponse {
  weddingId: string;
  invitationCode: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
  upiId: string;
  createdBy: string;
}

export async function prepareWeddingOnServer(payload: {
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
  upiId: string;
}): Promise<PrepareWeddingResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/weddings/prepare', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseResponse<PrepareWeddingResponse>(res);
}

export interface PrepareInvitationResponse {
  invitationId: string;
  token: string;
  weddingId: string;
  invitedBy: string;
  expiresAtMs: number;
}

export async function prepareInvitationOnServer(payload: {
  weddingId: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
}): Promise<PrepareInvitationResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/invitations/prepare', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseResponse<PrepareInvitationResponse>(res);
}

export async function verifyInvitationAcceptanceOnServer(payload: {
  token: string;
  invitedBy: string;
  expiresAtMs: number;
}): Promise<{ verified: boolean; acceptedBy: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/invitations/verify-acceptance', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseResponse<{ verified: boolean; acceptedBy: string }>(res);
}

export interface GuestVerificationResponse {
  verified: boolean;
  uid: string;
  isAnonymous: boolean;
  projectId: string;
}

export async function verifyGuestSessionOnServer(
  idToken: string,
  payload: {
    weddingId: string;
    guestName: string;
  },
): Promise<GuestVerificationResponse> {
  const res = await fetch('/api/guests/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  return parseResponse<GuestVerificationResponse>(res);
}

// ============================================================================
// Phase 2: Couple Wishlist, Reservations, Suggestions & Settings APIs
// ============================================================================

async function getAnyAuthenticatedHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Your session is not active. Please refresh or rejoin the wedding.');
  }
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

export async function fetchCoupleGifts(weddingId: string): Promise<WishlistGift[]> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/gifts`, {
    headers,
  });
  const data = await parseResponse<{ gifts?: WishlistGift[] }>(res);
  return Array.isArray(data.gifts) ? data.gifts : [];
}

export async function createCoupleGift(
  weddingId: string,
  payload: CreateGiftInput,
): Promise<WishlistGift> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/gifts`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseResponse<{ gift: WishlistGift }>(res);
  return data.gift;
}

export async function updateCoupleGift(
  weddingId: string,
  giftId: string,
  payload: UpdateGiftInput,
): Promise<WishlistGift> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/gifts/${encodeURIComponent(giftId)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ gift: WishlistGift }>(res);
  return data.gift;
}

export async function deleteCoupleGift(weddingId: string, giftId: string): Promise<void> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/gifts/${encodeURIComponent(giftId)}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  await parseResponse<{ deleted: boolean }>(res);
}

export async function fetchCoupleReservations(
  weddingId: string,
): Promise<CoupleReservationView[]> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/reservations`, {
    headers,
  });
  const data = await parseResponse<{ reservations?: CoupleReservationView[] }>(res);
  return Array.isArray(data.reservations) ? data.reservations : [];
}

export async function fetchCoupleSuggestions(
  weddingId: string,
): Promise<CoupleSuggestionView[]> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/suggestions`, {
    headers,
  });
  const data = await parseResponse<{ suggestions?: CoupleSuggestionView[] }>(res);
  return Array.isArray(data.suggestions) ? data.suggestions : [];
}

export async function reviewCoupleSuggestion(
  weddingId: string,
  suggestionId: string,
  decision: 'APPROVED' | 'REJECTED',
): Promise<{ suggestion: GiftSuggestion; createdGift: WishlistGift | null }> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/suggestions/${encodeURIComponent(suggestionId)}/review`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision }),
    },
  );
  return parseResponse<{ suggestion: GiftSuggestion; createdGift: WishlistGift | null }>(res);
}

export async function updateWeddingSettingsOnServer(
  weddingId: string,
  hideReservedGifts: boolean,
): Promise<{ hideReservedGifts: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/settings`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ hideReservedGifts }),
  });
  const data = await parseResponse<{ settings: { hideReservedGifts: boolean } }>(res);
  return data.settings;
}

// ============================================================================
// Phase 2: Guest Wishlist, Reservations & Suggestions APIs
// ============================================================================

export async function fetchPublicWeddingGifts(
  weddingId: string,
): Promise<{ hideReservedGifts: boolean; gifts: PublicGift[] }> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/public-gifts`, {
    headers,
  });
  const data = await parseResponse<{ hideReservedGifts?: boolean; gifts?: PublicGift[] }>(res);
  return {
    hideReservedGifts: typeof data.hideReservedGifts === 'boolean' ? data.hideReservedGifts : true,
    gifts: Array.isArray(data.gifts) ? data.gifts : [],
  };
}

export async function checkWeddingGiftConflict(
  weddingId: string,
  payload: CheckGiftConflictInput,
): Promise<CheckGiftConflictResponse> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/gifts/check-conflict`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
  return parseResponse<CheckGiftConflictResponse>(res);
}

export async function reserveWeddingGift(
  weddingId: string,
  giftId: string,
  aiDecision?: AiConflictDecisionInput,
): Promise<{ reservation: ReservationRecord; giftTitle: string }> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/gifts/${encodeURIComponent(giftId)}/reserve`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(aiDecision || {}),
    },
  );
  return parseResponse<{ reservation: ReservationRecord; giftTitle: string }>(res);
}

export async function cancelGuestReservation(
  weddingId: string,
  reservationId: string,
): Promise<{ cancelled: boolean; reservationId: string; giftId: string }> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/reservations/${encodeURIComponent(reservationId)}/cancel`,
    {
      method: 'POST',
      headers,
    },
  );
  return parseResponse<{ cancelled: boolean; reservationId: string; giftId: string }>(res);
}

export async function fetchGuestReservations(
  weddingId: string,
): Promise<GuestReservationView[]> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/my-reservations`, {
    headers,
  });
  const data = await parseResponse<{ reservations?: GuestReservationView[] }>(res);
  return Array.isArray(data.reservations) ? data.reservations : [];
}

export async function submitGuestGiftSuggestion(
  weddingId: string,
  payload: CreateSuggestionInput,
): Promise<GiftSuggestion> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/suggestions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseResponse<{ suggestion: GiftSuggestion }>(res);
  return data.suggestion;
}

