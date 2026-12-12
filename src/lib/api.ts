import { auth } from './firebase';
import type {
  AiConflictDecisionInput,
  CheckGiftConflictInput,
  CheckGiftConflictResponse,
  ContributionStatus,
  CoupleContributionView,
  CoupleReservationView,
  CoupleSuggestionView,
  CreateContributionInput,
  CreateDreamFundInput,
  CreatedContributionResponse,
  CreateGiftInput,
  CreateSuggestionInput,
  DreamFund,
  DreamFundsResponse,
  GiftSuggestion,
  GuestContributionView,
  GuestReservationView,
  PublicGift,
  ReservationRecord,
  UnifiedDashboardData,
  UpdateDreamFundInput,
  UpdateGiftInput,
  WeddingUpiPublicInfo,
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

// ============================================================================
// Phase 4: Shagun Contributions, Dream Funds, Unified Dashboard & PDF Reports
// ============================================================================

export async function updateWeddingUpiOnServer(
  weddingId: string,
  payload: { upiId?: string; receivingName?: string },
): Promise<WeddingUpiPublicInfo> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/upi`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseResponse<{ upi: WeddingUpiPublicInfo }>(res);
  return data.upi;
}

export async function fetchDreamFunds(weddingId: string): Promise<DreamFundsResponse> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/funds`, {
    headers,
  });
  const data = await parseResponse<DreamFundsResponse>(res);
  return {
    funds: Array.isArray(data.funds) ? data.funds : [],
    upi: data.upi,
    role: data.role,
  };
}

export async function createDreamFund(
  weddingId: string,
  payload: CreateDreamFundInput,
): Promise<DreamFund> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/funds`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseResponse<{ fund: DreamFund }>(res);
  return data.fund;
}

export async function updateDreamFund(
  weddingId: string,
  fundId: string,
  payload: UpdateDreamFundInput,
): Promise<DreamFund> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/funds/${encodeURIComponent(fundId)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ fund: DreamFund }>(res);
  return data.fund;
}

export async function pauseDreamFund(weddingId: string, fundId: string): Promise<DreamFund> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/funds/${encodeURIComponent(fundId)}/pause`,
    {
      method: 'POST',
      headers,
    },
  );
  const data = await parseResponse<{ fund: DreamFund }>(res);
  return data.fund;
}

export async function resumeDreamFund(weddingId: string, fundId: string): Promise<DreamFund> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/funds/${encodeURIComponent(fundId)}/resume`,
    {
      method: 'POST',
      headers,
    },
  );
  const data = await parseResponse<{ fund: DreamFund }>(res);
  return data.fund;
}

export async function deleteDreamFund(weddingId: string, fundId: string): Promise<void> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/funds/${encodeURIComponent(fundId)}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  await parseResponse<{ deleted: boolean }>(res);
}

export async function createGuestContribution(
  weddingId: string,
  fundId: string,
  payload: CreateContributionInput,
): Promise<CreatedContributionResponse> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/funds/${encodeURIComponent(fundId)}/contributions`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
  return parseResponse<CreatedContributionResponse>(res);
}

export async function submitGuestTransactionReference(
  weddingId: string,
  contributionId: string,
  transactionReference: string,
): Promise<{ contribution: GuestContributionView; message: string }> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions/${encodeURIComponent(contributionId)}/submit-reference`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ transactionReference }),
    },
  );
  return parseResponse<{ contribution: GuestContributionView; message: string }>(res);
}

export async function fetchGuestContributions(
  weddingId: string,
): Promise<GuestContributionView[]> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/my-contributions`, {
    headers,
  });
  const data = await parseResponse<{ contributions?: GuestContributionView[] }>(res);
  return Array.isArray(data.contributions) ? data.contributions : [];
}

export async function fetchCoupleContributions(
  weddingId: string,
  options?: {
    status?: 'ALL' | ContributionStatus;
    sort?: 'newest' | 'oldest' | 'highest' | 'lowest';
  },
): Promise<CoupleContributionView[]> {
  const headers = await getBearerHeaders();
  const params = new URLSearchParams();
  if (options?.status && options.status !== 'ALL') {
    params.set('status', options.status);
  }
  if (options?.sort) {
    params.set('sort', options.sort);
  }
  const query = params.toString();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions${query ? `?${query}` : ''}`,
    { headers },
  );
  const data = await parseResponse<{ contributions?: CoupleContributionView[] }>(res);
  return Array.isArray(data.contributions) ? data.contributions : [];
}

export async function confirmCoupleContribution(
  weddingId: string,
  contributionId: string,
): Promise<{ contribution: CoupleContributionView; fund: DreamFund }> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions/${encodeURIComponent(contributionId)}/confirm`,
    {
      method: 'POST',
      headers,
    },
  );
  return parseResponse<{ contribution: CoupleContributionView; fund: DreamFund }>(res);
}

export async function rejectCoupleContribution(
  weddingId: string,
  contributionId: string,
  rejectionReason?: string,
): Promise<CoupleContributionView> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions/${encodeURIComponent(contributionId)}/reject`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ rejectionReason: rejectionReason || '' }),
    },
  );
  const data = await parseResponse<{ contribution: CoupleContributionView }>(res);
  return data.contribution;
}

export async function fetchUnifiedCoupleDashboard(
  weddingId: string,
): Promise<UnifiedDashboardData> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/dashboard`, {
    headers,
  });
  const data = await parseResponse<{ dashboard: UnifiedDashboardData }>(res);
  return data.dashboard;
}

async function downloadAuthenticatedPdf(
  url: string,
  fallbackFilename: string,
  headers: Record<string, string>,
): Promise<void> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: headers.Authorization,
      Accept: 'application/pdf',
    },
  });

  if (!res.ok) {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const errData = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errData?.error || `Failed to generate PDF report (status ${res.status}).`);
    }
    throw new Error(`Failed to generate PDF report (status ${res.status}).`);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}

export async function downloadCoupleWeddingReportPdf(weddingId: string): Promise<void> {
  const headers = await getBearerHeaders();
  await downloadAuthenticatedPdf(
    `/api/weddings/${encodeURIComponent(weddingId)}/reports/wedding-summary`,
    `WedWish-${weddingId}-Wedding-Report.pdf`,
    headers,
  );
}

export async function downloadGuestSafeSummaryPdf(weddingId: string): Promise<void> {
  const headers = await getAnyAuthenticatedHeaders();
  await downloadAuthenticatedPdf(
    `/api/weddings/${encodeURIComponent(weddingId)}/reports/guest-summary`,
    `WedWish-${weddingId}-Guest-Summary.pdf`,
    headers,
  );
}


