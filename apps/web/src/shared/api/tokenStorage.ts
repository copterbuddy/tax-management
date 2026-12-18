// ─── Session Token Storage ──────────────────────────────────────────────────
// Iframe-safe session token persistence: tries localStorage -> sessionStorage
// -> in-memory fallback so Google Apps Script iframe storage restrictions
// never throw or crash authentication.

export const SESSION_TOKEN_KEY = 'tax_tracker_session_token';

let memoryToken: string | null = null;

/** Read the persisted session token across storage tiers without throwing. */
export function getStoredToken(): string | null {
  try {
    const val = localStorage.getItem(SESSION_TOKEN_KEY);
    if (val !== null) return val;
  } catch {
    // localStorage unavailable or blocked by iframe sandbox
  }

  try {
    const val = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (val !== null) return val;
  } catch {
    // sessionStorage unavailable or blocked by iframe sandbox
  }

  return memoryToken;
}

/**
 * Persist the session token in the first writable storage tier without throwing.
 * Clears higher/lower tiers on fallback so stale tokens never shadow newer writes.
 */
export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(SESSION_TOKEN_KEY, token);
    memoryToken = null;
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
    return;
  } catch {
    // Clear any stale localStorage value before falling back
    try {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }

  try {
    sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    memoryToken = null;
    return;
  } catch {
    // Clear any stale sessionStorage value before falling back to memory
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }

  memoryToken = token;
}

/** Clear the session token from all storage tiers without throwing. */
export function clearStoredToken(): void {
  memoryToken = null;

  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }

  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}
