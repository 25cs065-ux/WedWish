import { fetchServerConfig } from './api';

let cachedBaseUrl: string | null = null;

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?/i.test(url);
}

export function getInitialBaseUrl(): string {
  const envUrl = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !isLocalhostUrl(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return '';
}

export async function resolvePublicBaseUrl(): Promise<string> {
  if (cachedBaseUrl) {
    return cachedBaseUrl;
  }

  const envUrl = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !isLocalhostUrl(envUrl)) {
    const clean = envUrl.replace(/\/+$/, '');
    cachedBaseUrl = clean;
    return clean;
  }

  try {
    const config = await fetchServerConfig();
    if (config.publicAppUrl && !isLocalhostUrl(config.publicAppUrl)) {
      const clean = config.publicAppUrl.replace(/\/+$/, '');
      cachedBaseUrl = clean;
      return clean;
    }
  } catch {
    // Fall back to window origin if server config endpoint is unavailable.
  }

  const fallback = getInitialBaseUrl();
  cachedBaseUrl = fallback;
  return fallback;
}

export function buildGuestJoinUrl(baseUrl: string, weddingId: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/join/${encodeURIComponent(weddingId)}`;
}

export function buildPartnerInviteUrl(baseUrl: string, token: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/invite/${encodeURIComponent(token)}`;
}

export function buildGroupGiftInviteUrl(baseUrl: string, token: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/group-gift/${encodeURIComponent(token)}`;
}

