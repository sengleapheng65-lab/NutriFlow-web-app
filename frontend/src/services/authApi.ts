import { API_URL, apiFetch, clearCsrfToken } from "./apiClient";
import { setActiveUserEmail } from "./userStorage";

/** Shape returned by the server for the account that owns the active session. */
export type AuthUser = {
  id: number;
  fullName: string;
  email: string;
  isAdmin: boolean;
  hasPassword: boolean;
  needsPersonalization: boolean;
};

async function readError(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { detail?: string; message?: string };
    return body.detail || body.message || fallback;
  } catch {
    return fallback;
  }
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const response = await apiFetch(`${API_URL}/auth/me`, { credentials: "include" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not verify your session.");
  const user = (await response.json()) as AuthUser;
  setActiveUserEmail(user.email);
  return user;
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const response = await apiFetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(await readError(response, "Invalid email or password."));
  const user = (await response.json()) as AuthUser;
  setActiveUserEmail(user.email);
  clearCsrfToken();
  return user;
}

export async function loginWithGoogle(credential: string): Promise<AuthUser> {
  const response = await apiFetch(`${API_URL}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ credential }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: string; message?: string };
    throw new Error(body.detail || body.message || `Google sign-in failed (${response.status}).`);
  }
  const user = (await response.json()) as AuthUser;
  setActiveUserEmail(user.email);
  clearCsrfToken();
  return user;
}

export async function loginWithGoogleCode(code: string, registerIntent = false): Promise<AuthUser> {
  const response = await apiFetch(`${API_URL}/auth/google/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
    credentials: "include",
    body: JSON.stringify({ code, register: registerIntent }),
  });
  if (!response.ok) {
    if (response.status === 409) {
      throw new Error("An account with this Google email already exists. Please sign in instead.");
    }
    const body = (await response.json().catch(() => ({}))) as { detail?: string; message?: string };
    throw new Error(body.detail || body.message || `Google sign-in failed (${response.status}).`);
  }
  const user = (await response.json()) as AuthUser;
  setActiveUserEmail(user.email);
  clearCsrfToken();
  return user;
}

export async function register(fullName: string, email: string, password: string): Promise<AuthUser> {
  const response = await apiFetch(`${API_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ fullName, email, password }),
  });
  if (response.status === 409) {
    throw new Error("An account with this email already exists. Please sign in instead.");
  }
  if (!response.ok) throw new Error(await readError(response, "Could not create your account."));
  return response.json();
}

export async function logout(): Promise<void> {
  await apiFetch(`${API_URL}/auth/logout`, { method: "POST" });
  clearCsrfToken();
  localStorage.removeItem("activeUserEmail");
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const response = await apiFetch(`${API_URL}/auth/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!response.ok) throw new Error(await readError(response, `Could not change your password (status ${response.status}).`));
}

export async function setPassword(password: string): Promise<void> {
  const response = await apiFetch(`${API_URL}/auth/set-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ password }),
  });
  if (!response.ok) throw new Error(await readError(response, `Could not create your password (status ${response.status}).`));
}

export async function requestPasswordReset(email: string): Promise<void> {
  const response = await apiFetch(`${API_URL}/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: string; message?: string };
    throw new Error(body.detail || body.message || `Could not request a password reset (${response.status}).`);
  }
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const response = await apiFetch(`${API_URL}/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new Error(body.detail || "Could not reset your password.");
  }
}
