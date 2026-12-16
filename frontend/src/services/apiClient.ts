/**
 * Shared fetch wrapper for the Spring Boot API.
 *
 * The backend protects every state-changing request with a CSRF token stored in the
 * user's session. This wrapper fetches that token once, sends it in the X-CSRF-TOKEN
 * header on POST/PUT/PATCH/DELETE requests, and always includes the session cookie.
 */
export const API_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

type CsrfToken = { headerName: string; token: string };

let csrfTokenPromise: Promise<CsrfToken> | null = null;

async function fetchCsrfToken(): Promise<CsrfToken> {
  const response = await fetch(`${API_URL}/auth/csrf`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not start a secure session. Please refresh the page.");
  return (await response.json()) as CsrfToken;
}

function getCsrfToken(): Promise<CsrfToken> {
  if (!csrfTokenPromise) {
    csrfTokenPromise = fetchCsrfToken().catch((error) => {
      csrfTokenPromise = null;
      throw error;
    });
  }
  return csrfTokenPromise;
}

/** Forget the cached token. Call this whenever the session changes (sign-in, sign-out). */
export function clearCsrfToken() {
  csrfTokenPromise = null;
}

async function sendWithToken(input: string, init: RequestInit): Promise<Response> {
  const { headerName, token } = await getCsrfToken();
  const headers = new Headers(init.headers);
  headers.set(headerName, token);
  return fetch(input, { ...init, credentials: "include", headers });
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || "GET").toUpperCase();
  if (SAFE_METHODS.has(method)) {
    return fetch(input, { ...init, credentials: "include" });
  }

  const response = await sendWithToken(input, init);
  // A 403 can mean the session (and with it the token) expired. Retry once with a fresh token.
  if (response.status === 403) {
    clearCsrfToken();
    return sendWithToken(input, init);
  }
  return response;
}
