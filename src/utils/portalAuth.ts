const PORTAL_TOKEN_KEY = 'igcse_portal_api_token';

export function getPortalToken(): string | null {
  try {
    return window.sessionStorage.getItem(PORTAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setPortalToken(token: string): void {
  try {
    window.sessionStorage.setItem(PORTAL_TOKEN_KEY, token);
  } catch {
    // ignore storage failures
  }
}

export function clearPortalToken(): void {
  try {
    window.sessionStorage.removeItem(PORTAL_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function portalAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getPortalToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

/** Allow only safe http(s) URLs or local /api/ or /assets/ paths; blocks javascript:/data: XSS. */
export function sanitizeSafeHref(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '#') return null;
  if (trimmed.startsWith('/api/') || trimmed.startsWith('/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function isTestStudentUsername(username?: string | null): boolean {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return false;
  return /^student\d+$/.test(clean) || clean.startsWith('test') || clean.startsWith('demo');
}
