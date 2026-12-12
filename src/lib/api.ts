import { auth } from './firebase';
import type {
  AiConflictDecisionInput,
  BulkConfirmContributionsResult,
  ChandloBookResponse,
  CheckGiftConflictInput,
  CheckGiftConflictResponse,
  CollectiveFundProgressSummary,
  ContributionStatus,
  CoupleContributionView,
  CoupleReservationView,
  CoupleSuggestionView,
  CreateContributionInput,
  CreateDreamFundInput,
  CreatedContributionResponse,
  CreateFamilyRelationshipInput,
  CreateGiftInput,
  CreateGroupGiftInput,
  CreateSuggestionInput,
  DreamFund,
  DreamFundsResponse,
  FamilyGiftingInsightResult,
  FamilyRelationshipRecord,
  GiftPrivacySettings,
  GiftSuggestion,
  GroupGiftAssistantResponse,
  GroupGiftDetailView,
  GroupGiftInvitePreview,
  GuestContributionView,
  GuestFamilyInsightsSummary,
  GuestReservationView,
  PrivacyGuardianResponse,
  PublicGift,
  ReservationRecord,
  UnifiedDashboardData,
  UpdateDreamFundInput,
  UpdateFamilyRelationshipInput,
  UpdateGiftInput,
  UpdateGroupGiftParticipationInput,
  UpdateSuggestionInput,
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
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.toLowerCase().includes('application/json');

  if (!isJson) {
    const rawText = await res.text().catch(() => '');
    const preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 100);
    throw new Error(
      `Unexpected non-JSON response from server (HTTP ${res.status}): ${preview || '(empty response)'}`,
    );
  }

  const rawBody = await res.text().catch(() => '');
  let data: ({ error?: string; code?: string } & T) | null = null;
  try {
    data = JSON.parse(rawBody) as { error?: string; code?: string } & T;
  } catch {
    const preview = rawBody.replace(/\s+/g, ' ').trim().slice(0, 100);
    throw new Error(
      `Invalid JSON response from server (HTTP ${res.status}): ${preview || '(empty response)'}`,
    );
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (HTTP ${res.status})`);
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
// Phase 2: Couple Wishlist, Gift Reservations, Guest Gift Plans & Settings APIs
// ============================================================================

async function getAnyAuthenticatedHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Your session is not active. Please refresh or rejoin the wedding.');
  }
  const idToken = await user.getIdToken();
  return {
    Accept: 'application/json',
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

export async function markReservationReceived(
  weddingId: string,
  reservationId: string,
): Promise<ReservationRecord> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/reservations/${encodeURIComponent(reservationId)}/received`,
    {
      method: 'POST',
      headers,
    },
  );
  const data = await parseResponse<{ reservation: ReservationRecord }>(res);
  return data.reservation;
}

export async function sendReservationThankYou(
  weddingId: string,
  reservationId: string,
  message: string,
): Promise<ReservationRecord> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/reservations/${encodeURIComponent(reservationId)}/thank-you`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ message }),
    },
  );
  const data = await parseResponse<{ reservation: ReservationRecord }>(res);
  return data.reservation;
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

export async function markSuggestionReceived(
  weddingId: string,
  suggestionId: string,
): Promise<GiftSuggestion> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/suggestions/${encodeURIComponent(suggestionId)}/received`,
    {
      method: 'POST',
      headers,
    },
  );
  const data = await parseResponse<{ suggestion: GiftSuggestion }>(res);
  return data.suggestion;
}

export async function sendSuggestionThankYou(
  weddingId: string,
  suggestionId: string,
  message: string,
): Promise<GiftSuggestion> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/suggestions/${encodeURIComponent(suggestionId)}/thank-you`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ message }),
    },
  );
  const data = await parseResponse<{ suggestion: GiftSuggestion }>(res);
  return data.suggestion;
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
// Phase 2: Guest Wishlist, Gift Plans & Conflict Check APIs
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

export async function fetchGuestSuggestions(weddingId: string): Promise<GiftSuggestion[]> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/my-suggestions`, {
    headers,
  });
  const data = await parseResponse<{ suggestions?: GiftSuggestion[] }>(res);
  return Array.isArray(data.suggestions) ? data.suggestions : [];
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

export async function updateGuestSuggestion(
  weddingId: string,
  suggestionId: string,
  payload: UpdateSuggestionInput,
): Promise<GiftSuggestion> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/suggestions/${encodeURIComponent(suggestionId)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ suggestion: GiftSuggestion }>(res);
  return data.suggestion;
}

export async function cancelGuestSuggestion(
  weddingId: string,
  suggestionId: string,
): Promise<GiftSuggestion> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/suggestions/${encodeURIComponent(suggestionId)}/cancel`,
    {
      method: 'POST',
      headers,
    },
  );
  const data = await parseResponse<{ suggestion: GiftSuggestion }>(res);
  return data.suggestion;
}

// ============================================================================
// Phase 4: Shagun Contributions, Dream Funds, Bulk Confirmation, Receipts & Chandlo Book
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
    privacySettings: data.privacySettings,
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

export async function markContributionRecheck(
  weddingId: string,
  contributionId: string,
): Promise<CoupleContributionView> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions/${encodeURIComponent(contributionId)}/recheck`,
    {
      method: 'POST',
      headers,
    },
  );
  const data = await parseResponse<{ contribution: CoupleContributionView }>(res);
  return data.contribution;
}

export async function bulkConfirmCoupleContributions(
  weddingId: string,
  contributionIds: string[],
): Promise<BulkConfirmContributionsResult> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions/bulk-confirm`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ contributionIds }),
    },
  );
  return parseResponse<BulkConfirmContributionsResult>(res);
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

async function downloadAuthenticatedFile(
  url: string,
  fallbackFilename: string,
  headers: Record<string, string>,
  accept: string,
): Promise<void> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: headers.Authorization,
      Accept: accept,
    },
  });

  if (!res.ok) {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const errData = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errData?.error || `Failed to generate download (status ${res.status}).`);
    }
    throw new Error(`Failed to generate download (status ${res.status}).`);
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
  await downloadAuthenticatedFile(
    `/api/weddings/${encodeURIComponent(weddingId)}/reports/wedding-summary`,
    `WedWish-${weddingId}-Wedding-Report.pdf`,
    headers,
    'application/pdf',
  );
}

export async function downloadGuestSafeSummaryPdf(weddingId: string): Promise<void> {
  const headers = await getAnyAuthenticatedHeaders();
  await downloadAuthenticatedFile(
    `/api/weddings/${encodeURIComponent(weddingId)}/reports/guest-summary`,
    `WedWish-${weddingId}-Guest-Summary.pdf`,
    headers,
    'application/pdf',
  );
}

export async function downloadGuestContributionReceiptPdf(
  weddingId: string,
  contributionId: string,
): Promise<void> {
  const headers = await getAnyAuthenticatedHeaders();
  await downloadAuthenticatedFile(
    `/api/weddings/${encodeURIComponent(weddingId)}/contributions/${encodeURIComponent(contributionId)}/receipt`,
    `WedWish-Receipt-${contributionId}.pdf`,
    headers,
    'application/pdf',
  );
}

// ============================================================================
// Read-Only Chandlo Book APIs (Derived Strictly From Confirmed Shagun)
// ============================================================================

export interface ChandloBookQueryParams {
  q?: string;
  fund?: string;
  occasion?: string;
}

function buildChandloQueryString(params?: ChandloBookQueryParams): string {
  if (!params) return '';
  const search = new URLSearchParams();
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.fund?.trim() && params.fund !== 'ALL') search.set('fund', params.fund.trim());
  if (params.occasion?.trim() && params.occasion !== 'ALL') {
    search.set('occasion', params.occasion.trim());
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

export async function fetchWeddingChandloBook(
  weddingId: string,
  params?: ChandloBookQueryParams,
): Promise<ChandloBookResponse> {
  const headers = await getBearerHeaders();
  const query = buildChandloQueryString(params);
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/chandlo-book${query}`,
    { headers },
  );
  return parseResponse<ChandloBookResponse>(res);
}

export async function downloadChandloBookCsv(
  weddingId: string,
  params?: ChandloBookQueryParams,
): Promise<void> {
  const headers = await getBearerHeaders();
  const query = buildChandloQueryString(params);
  await downloadAuthenticatedFile(
    `/api/weddings/${encodeURIComponent(weddingId)}/chandlo-book/export.csv${query}`,
    `WedWish-${weddingId}-Chandlo-Book.csv`,
    headers,
    'text/csv',
  );
}

export async function downloadChandloBookPdf(
  weddingId: string,
  params?: ChandloBookQueryParams,
): Promise<void> {
  const headers = await getBearerHeaders();
  const query = buildChandloQueryString(params);
  await downloadAuthenticatedFile(
    `/api/weddings/${encodeURIComponent(weddingId)}/chandlo-book/export.pdf${query}`,
    `WedWish-${weddingId}-Chandlo-Book.pdf`,
    headers,
    'application/pdf',
  );
}

// ============================================================================
// Feature 1: AI Shagun Reciprocity Intelligence ("Family Gifting Insights")
// ============================================================================

export async function fetchFamilyRelationships(
  weddingId: string,
): Promise<FamilyRelationshipRecord[]> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/family-relationships`,
    { headers },
  );
  const data = await parseResponse<{ families?: FamilyRelationshipRecord[] }>(res);
  return Array.isArray(data.families) ? data.families : [];
}

export async function createFamilyRelationship(
  weddingId: string,
  payload: CreateFamilyRelationshipInput,
): Promise<FamilyRelationshipRecord> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/family-relationships`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ family: FamilyRelationshipRecord }>(res);
  return data.family;
}

export async function updateFamilyRelationship(
  weddingId: string,
  familyId: string,
  payload: UpdateFamilyRelationshipInput,
): Promise<FamilyRelationshipRecord> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/family-relationships/${encodeURIComponent(familyId)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ family: FamilyRelationshipRecord }>(res);
  return data.family;
}

export async function deleteFamilyRelationship(
  weddingId: string,
  familyId: string,
): Promise<void> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/family-relationships/${encodeURIComponent(familyId)}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  await parseResponse<{ deleted: boolean }>(res);
}

export async function queryFamilyGiftingInsight(
  weddingId: string,
  payload: {
    searchName?: string;
    village?: string;
    occasion?: string;
    familyId?: string | null;
    candidateId?: string | null;
  },
): Promise<FamilyGiftingInsightResult> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/family-insights/query`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ insight: FamilyGiftingInsightResult }>(res);
  return data.insight;
}

export async function fetchGuestOwnFamilyInsights(
  weddingId: string,
): Promise<GuestFamilyInsightsSummary> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/my-family-insights`,
    { headers },
  );
  const data = await parseResponse<{ insights: GuestFamilyInsightsSummary }>(res);
  return data.insights;
}

// ============================================================================
// Feature 2: AI Gift Fairness & Privacy Guardian + Gift Privacy Settings
// ============================================================================

export async function fetchWeddingPrivacySettings(
  weddingId: string,
): Promise<GiftPrivacySettings> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/privacy-settings`,
    { headers },
  );
  const data = await parseResponse<{ privacySettings: GiftPrivacySettings }>(res);
  return data.privacySettings;
}

export async function updateWeddingPrivacySettings(
  weddingId: string,
  payload: Partial<GiftPrivacySettings>,
): Promise<GiftPrivacySettings> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/privacy-settings`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ privacySettings: GiftPrivacySettings }>(res);
  return data.privacySettings;
}

export async function fetchCollectiveFundProgress(
  weddingId: string,
): Promise<CollectiveFundProgressSummary> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/collective-progress`,
    { headers },
  );
  const data = await parseResponse<{ progress: CollectiveFundProgressSummary }>(res);
  return data.progress;
}

export async function askPrivacyGuardian(
  weddingId: string,
  question: string,
): Promise<PrivacyGuardianResponse> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/privacy-guardian/ask`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ question }),
    },
  );
  const data = await parseResponse<{ response: PrivacyGuardianResponse }>(res);
  return data.response;
}

// ============================================================================
// Feature 3: AI Wedding Gift Negotiation Agent ("AI Group Gift Coordinator")
// ============================================================================

export async function fetchGroupGiftInvitePreview(
  token: string,
): Promise<GroupGiftInvitePreview> {
  const res = await fetch(`/api/group-gift-invites/${encodeURIComponent(token)}`, {
    headers: { Accept: 'application/json' },
  });
  const data = await parseResponse<{ invite: GroupGiftInvitePreview }>(res);
  return data.invite;
}

export async function respondToGroupGiftInvite(
  token: string,
  payload: { decision: 'ACCEPTED' | 'DECLINED'; displayName?: string },
): Promise<{
  decision: 'ACCEPTED' | 'DECLINED';
  weddingId: string;
  groupGiftId: string;
  groupGift: GroupGiftDetailView | null;
}> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/group-gift-invites/${encodeURIComponent(token)}/respond`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseResponse<{
    decision: 'ACCEPTED' | 'DECLINED';
    weddingId: string;
    groupGiftId: string;
    groupGift: GroupGiftDetailView | null;
  }>(res);
}

export async function fetchGroupGifts(weddingId: string): Promise<GroupGiftDetailView[]> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/group-gifts`, {
    headers,
  });
  const data = await parseResponse<{ groupGifts?: GroupGiftDetailView[] }>(res);
  return Array.isArray(data.groupGifts) ? data.groupGifts : [];
}

export async function createGroupGiftProposal(
  weddingId: string,
  payload: CreateGroupGiftInput,
): Promise<GroupGiftDetailView> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(`/api/weddings/${encodeURIComponent(weddingId)}/group-gifts`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseResponse<{ groupGift: GroupGiftDetailView }>(res);
  return data.groupGift;
}

export async function fetchGroupGiftDetail(
  weddingId: string,
  groupGiftId: string,
): Promise<GroupGiftDetailView> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/group-gifts/${encodeURIComponent(groupGiftId)}`,
    { headers },
  );
  const data = await parseResponse<{ groupGift: GroupGiftDetailView }>(res);
  return data.groupGift;
}

export async function addGroupGiftInvitees(
  weddingId: string,
  groupGiftId: string,
  invitees: string[],
): Promise<GroupGiftDetailView> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/group-gifts/${encodeURIComponent(groupGiftId)}/invitees`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ invitees }),
    },
  );
  const data = await parseResponse<{ groupGift: GroupGiftDetailView }>(res);
  return data.groupGift;
}

export async function updateGroupGiftParticipation(
  weddingId: string,
  groupGiftId: string,
  payload: UpdateGroupGiftParticipationInput,
): Promise<GroupGiftDetailView> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/group-gifts/${encodeURIComponent(groupGiftId)}/participation`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    },
  );
  const data = await parseResponse<{ groupGift: GroupGiftDetailView }>(res);
  return data.groupGift;
}

export async function submitGroupGiftApproval(
  weddingId: string,
  groupGiftId: string,
  approved: boolean,
): Promise<GroupGiftDetailView> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/group-gifts/${encodeURIComponent(groupGiftId)}/approve`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ approved }),
    },
  );
  const data = await parseResponse<{ groupGift: GroupGiftDetailView }>(res);
  return data.groupGift;
}

export async function authorizeGroupGiftPurchase(
  weddingId: string,
  groupGiftId: string,
  note?: string,
): Promise<GroupGiftDetailView> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/group-gifts/${encodeURIComponent(groupGiftId)}/authorize-purchase`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ note }),
    },
  );
  const data = await parseResponse<{ groupGift: GroupGiftDetailView }>(res);
  return data.groupGift;
}

export async function askGroupGiftAssistant(
  weddingId: string,
  groupGiftId: string,
  question: string,
): Promise<GroupGiftAssistantResponse> {
  const headers = await getAnyAuthenticatedHeaders();
  const res = await fetch(
    `/api/weddings/${encodeURIComponent(weddingId)}/group-gifts/${encodeURIComponent(groupGiftId)}/assistant`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ question }),
    },
  );
  const data = await parseResponse<{ assistant: GroupGiftAssistantResponse }>(res);
  return data.assistant;
}

// ============================================================================
// Built-in Demo Wedding (WW-DEMO-2027): Status, Custom Tokens & Reset
// ============================================================================

export interface DemoStatusResponse {
  weddingId: string;
  invitationCode: string;
  coupleLabel: string;
  weddingDate: string;
  location: string;
  sampleGuestName: string;
  seeded: boolean;
  seedVersion: number;
  expectedSeedVersion: number;
}

export interface DemoCoupleTokenResponse {
  mode?: 'custom_token' | 'anonymous_session';
  customToken: string | null;
  weddingId: string;
  role: 'couple';
  uid: string;
  displayName: string;
}

export interface DemoGuestTokenResponse {
  mode?: 'custom_token' | 'anonymous_session';
  customToken: string | null;
  weddingId: string;
  role: 'guest';
  uid: string;
  guestName: string;
}

export interface DemoSessionStatusResponse {
  active: boolean;
  mode?: 'custom_token' | 'anonymous_session';
  weddingId: string | null;
  role: 'couple' | 'guest' | null;
  effectiveUid: string | null;
}

export interface DemoResetResponse {
  success: boolean;
  message: string;
  summary: {
    weddingId: string;
    seeded: boolean;
    seedVersion: number;
    seededAt: string;
    counts: Record<string, number>;
  };
}

export async function fetchDemoStatus(): Promise<DemoStatusResponse> {
  const res = await fetch('/api/demo/status', {
    headers: { Accept: 'application/json' },
  });
  return parseResponse<DemoStatusResponse>(res);
}

export async function fetchDemoCoupleToken(): Promise<DemoCoupleTokenResponse> {
  const res = await fetch('/api/demo/token/couple', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ weddingId: 'WW-DEMO-2027' }),
  });
  return parseResponse<DemoCoupleTokenResponse>(res);
}

export async function fetchDemoSampleGuestToken(): Promise<DemoGuestTokenResponse> {
  const res = await fetch('/api/demo/token/guest', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ weddingId: 'WW-DEMO-2027' }),
  });
  return parseResponse<DemoGuestTokenResponse>(res);
}

export async function activateDemoCoupleSession(
  idToken: string,
): Promise<DemoSessionStatusResponse> {
  const res = await fetch('/api/demo/session/couple', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ weddingId: 'WW-DEMO-2027' }),
  });
  return parseResponse<DemoSessionStatusResponse>(res);
}

export async function activateDemoSampleGuestSession(
  idToken: string,
): Promise<DemoSessionStatusResponse> {
  const res = await fetch('/api/demo/session/guest', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ weddingId: 'WW-DEMO-2027' }),
  });
  return parseResponse<DemoSessionStatusResponse>(res);
}

export async function fetchDemoSessionMe(idToken: string): Promise<DemoSessionStatusResponse> {
  const res = await fetch('/api/demo/session/me', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });
  return parseResponse<DemoSessionStatusResponse>(res);
}

export async function logoutDemoSession(idToken?: string): Promise<void> {
  const token = idToken || (auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '');
  if (!token) return;
  await fetch('/api/demo/session/logout', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({}),
  }).catch(() => undefined);
}

export async function resetDemoWeddingData(): Promise<DemoResetResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/demo/reset', {
    method: 'POST',
    headers,
    body: JSON.stringify({ weddingId: 'WW-DEMO-2027' }),
  });
  return parseResponse<DemoResetResponse>(res);
}


