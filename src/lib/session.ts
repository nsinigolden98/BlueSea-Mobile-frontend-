// Session token handling for the cookie migration.
// The access JWT lives ONLY here, in memory: never localStorage, never a
// readable cookie (both are XSS-readable). The httpOnly server cookies carry
// the web session automatically (withCredentials); this memory token carries
// native apps and WebSocket URLs, where cookies don't flow cross-origin.

let memoryToken: string | null = null;
let memoryRefresh: string | null = null;
// Each explicit login/logout replaces the current session generation. A
// refresh started for an older session must never overwrite newer credentials.
let sessionGeneration = 0;

export function setSessionToken(token: string | null, refresh?: string | null) {
  sessionGeneration += 1;
  memoryToken = token && token.trim().length > 0 ? token.trim() : null;
  if (refresh !== undefined) {
    memoryRefresh = refresh && refresh.trim().length > 0 ? refresh.trim() : null;
  }
  if (token === null) memoryRefresh = null;

  // A previous account's failed refresh must not block the first refresh for
  // a newly authenticated account.
  lastFinish = 0;
  lastResult = false;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

export function getSessionRefresh(): string | null {
  return memoryRefresh;
}

/** Set a refresh credential without creating an access-token session. */
export function setSessionRefresh(refresh: string | null) {
  memoryRefresh = refresh && refresh.trim().length > 0 ? refresh.trim() : null;
}

export function hasSessionToken(): boolean {
  return memoryToken !== null;
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const hit = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('csrf_token='));
  if (!hit) return null;
  try {
    return decodeURIComponent(hit.slice('csrf_token='.length));
  } catch {
    return hit.slice('csrf_token='.length);
  }
}

// Double-submit CSRF value (readable `csrf_token` cookie set by the API).
export function csrfToken(): string | null {
  return readCsrfCookie();
}

// Headers for an authenticated API call: Bearer when we hold the token in
// memory (native + explicit callers), CSRF on unsafe methods for the
// cookie session (web). `withCredentials` must be set on the request.
export function authHeaders(unsafe = false, includeBearer = true): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = includeBearer ? getSessionToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (unsafe) {
    const csrf = csrfToken();
    if (csrf) headers['X-CSRFToken'] = csrf;
  }
  return headers;
}

// ---- silent refresh ----

type Listener = () => void;
const listeners = new Set<Listener>();

// Sockets subscribe: after a rotation they must reconnect with the new
// memory token (their 4401 handlers stop otherwise).
export function onSessionRefreshed(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function notifyRefreshed() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // A failing listener must never break the refresh flow.
    }
  });
}

// Endpoints that must never trigger a refresh (would loop or leak).
function isAuthEndpoint(url: string): boolean {
  return [
    '/accounts/login',
    '/accounts/biometric/login',
    '/accounts/sign-up',
    '/accounts/verify',
    '/accounts/token/refresh',
    '/accounts/password',
    '/accounts/resend',
    '/accounts/pin/reset',
  ].some((path) => url.includes(path));
}

export function shouldAttemptRefresh(url: string, status: number): boolean {
  return status === 401 && !isAuthEndpoint(url);
}

let inflight: Promise<boolean> | null = null;
let inflightGeneration = -1;

// Rotation cooldown: a completed rotation (success or failure) suppresses
// new network rotations briefly. A new login resets this cooldown.
const ROTATE_COOLDOWN_MS = 10_000;
let lastFinish = 0;
let lastResult = false;

// Rotate the session: cookie-first (web), memory-refresh body fallback
// (native, where httpOnly cookies don't flow). Single-flighted per session.
export function refreshAccessToken(apiBase: string): Promise<boolean> {
  const generation = sessionGeneration;

  if (inflight && inflightGeneration === generation) return inflight;
  // Discard a stale in-flight reference after login/logout. The old network
  // request may finish, but its generation check prevents it changing tokens.
  if (inflightGeneration !== generation) {
    inflight = null;
    inflightGeneration = -1;
  }

  const now = Date.now();
  const cooldown = lastResult ? ROTATE_COOLDOWN_MS : 1_500;
  if (now - lastFinish < cooldown) return Promise.resolve(lastResult);

  const request = doRefresh(apiBase, generation)
    .then((ok) => {
      if (sessionGeneration === generation) {
        lastFinish = Date.now();
        lastResult = ok;
      }
      return ok;
    })
    .finally(() => {
      if (inflight === request) {
        inflight = null;
        inflightGeneration = -1;
      }
    });

  inflight = request;
  inflightGeneration = generation;
  return request;
}

async function doRefresh(apiBase: string, expectedGeneration: number): Promise<boolean> {
  try {
    const body = memoryRefresh ? { refresh_token: memoryRefresh } : {};
    // Preserve the existing CSRF cookie/header contract exactly. Cookies ride
    // with credentials; the readable token is mirrored in X-CSRFToken.
    const csrf = readCsrfCookie();
    const res = await fetch(`${apiBase}/accounts/token/refresh/`, {
      method: 'POST',
      credentials: 'include',
      signal: AbortSignal.timeout(60_000),
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRFToken': csrf } : {}),
      },
      body: JSON.stringify(body),
    });

    if (sessionGeneration !== expectedGeneration) return false;

    if (!res.ok) {
      // A CSRF rejection, rate limit, or transient server response is not
      // proof that a refresh credential is invalid. Only 401 clears the
      // current session, and only if it is still the same session generation.
      if (res.status === 401 && sessionGeneration === expectedGeneration) {
        // Clear only this rejected session without advancing its generation;
        // the caller can apply the short failed-refresh cooldown below.
        memoryToken = null;
        memoryRefresh = null;
      }
      return false;
    }

    const raw = await res.json().catch(() => null);
    if (sessionGeneration !== expectedGeneration) return false;
    const data = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
    const access = typeof data?.access_token === 'string' ? data.access_token.trim() : '';
    if (!access) return false;

    memoryToken = access;
    if (typeof data?.refresh_token === 'string' && data.refresh_token.trim()) {
      memoryRefresh = data.refresh_token.trim();
    }
    notifyRefreshed();
    return true;
  } catch {
    return false;
  }
}
