import { auth } from './firebase';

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
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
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
