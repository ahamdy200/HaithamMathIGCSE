const STORAGE_KEY = 'haitham_api_base_url';
const DEFAULT_PRODUCTION_API_BASE =
  'https://br-fragrant-tree-bguvddvo-api.compute.c-9.eu-central-1.aws.neon.tech';

function normalizeBaseUrl(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && /^https?:\/\//i.test(saved.trim()) && !saved.includes('railway.app')) {
      return normalizeBaseUrl(saved);
    }
  } catch {
    // Ignore storage access failures
  }

  const envUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (envUrl && envUrl.trim() && !envUrl.includes('railway.app')) {
    return normalizeBaseUrl(envUrl);
  }

  try {
    const host = window.location.hostname;
    if (
      host.endsWith('github.io') ||
      host === 'mr-haithamhussein.com' ||
      host === 'www.mr-haithamhussein.com'
    ) {
      return DEFAULT_PRODUCTION_API_BASE;
    }
  } catch {
    // Ignore window access failures
  }

  return '';
}

export function setApiBaseUrl(url: string): void {
  try {
    const clean = normalizeBaseUrl(url);
    if (clean) {
      window.localStorage.setItem(STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage access failures
  }
}

export function apiUrl(path: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

/**
 * Safely parses an API Response as JSON without throwing raw
 * `Unexpected token '<', "<!doctype "...` syntax errors if an HTML fallback
 * or proxy page is returned during a server restart/deploy.
 */
export async function safeParseJson<T = any>(
  res: Response
): Promise<{ ok: boolean; data: T | null; isHtml: boolean; error?: string }> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text().catch(() => '');
  const trimmed = text.trim();
  const looksHtml =
    ct.includes('text/html') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html');

  if (looksHtml) {
    return {
      ok: false,
      data: null,
      isHtml: true,
      error: 'The backend server is restarting or updating. Please refresh in a few seconds.',
    };
  }

  if (!trimmed) {
    return {
      ok: res.ok,
      data: null,
      isHtml: false,
      error: res.ok ? undefined : `Request failed (HTTP ${res.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    const errMsg =
      !res.ok && parsed && typeof parsed === 'object' && 'error' in (parsed as any)
        ? String((parsed as any).error)
        : !res.ok
        ? `Request failed (HTTP ${res.status}).`
        : undefined;
    return { ok: res.ok, data: parsed, isHtml: false, error: errMsg };
  } catch {
    return {
      ok: false,
      data: null,
      isHtml: false,
      error: `Unexpected server response (HTTP ${res.status}). Please refresh.`,
    };
  }
}
