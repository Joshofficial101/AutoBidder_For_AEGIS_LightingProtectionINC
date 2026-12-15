import { AuthUser } from "../api/types";

const AUTH_SESSION_KEY = "lightningbid.auth.user";
const AUTH_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const AUTH_MAX_SESSION_MS = 8 * 60 * 60 * 1000;
export const AUTH_ACTIVITY_PERSIST_MS = 15 * 1000;
export const AUTH_UPPER_PATTERN = /[A-Z]/;
export const AUTH_LOWER_PATTERN = /[a-z]/;
export const AUTH_DIGIT_PATTERN = /\d/;
export const AUTH_SYMBOL_PATTERN = /[^A-Za-z0-9]/;
export const AUTH_COMMON_WEAK_PASSWORDS = new Set([
  "password",
  "password123",
  "letmein",
  "qwerty",
  "qwerty123",
  "12345678",
  "123456789",
  "admin123",
  "welcome1",
]);

type AuthSessionState = {
  user: AuthUser;
  created_at: string;
  last_active_at: string;
  expires_at: string;
};

export function buildAuthSession(user: AuthUser, nowMs: number = Date.now()): AuthSessionState {
  return {
    user,
    created_at: new Date(nowMs).toISOString(),
    last_active_at: new Date(nowMs).toISOString(),
    expires_at: new Date(nowMs + AUTH_IDLE_TIMEOUT_MS).toISOString(),
  };
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value !== "string") {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseAuthSession(raw: string | null): AuthSessionState | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const parsedObj = parsed as Record<string, unknown>;
    const parsedSessionUser = parsedObj.user as Record<string, unknown> | undefined;
    if (
      parsedSessionUser &&
      typeof parsedSessionUser.user_id === "number" &&
      typeof parsedSessionUser.username === "string" &&
      typeof parsedSessionUser.access_token === "string" &&
      typeof parsedSessionUser.token_type === "string" &&
      typeof parsedSessionUser.expires_at === "string"
    ) {
      const session = parsed as AuthSessionState;
      const created = parseTimestamp(session.created_at);
      const lastActive = parseTimestamp(session.last_active_at);
      const expires = parseTimestamp(session.expires_at);
      if (created !== null && lastActive !== null && expires !== null) {
        return session;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function isAuthSessionExpired(session: AuthSessionState, nowMs: number = Date.now()): boolean {
  const createdAtMs = parseTimestamp(session.created_at);
  const lastActiveAtMs = parseTimestamp(session.last_active_at);
  const expiresAtMs = parseTimestamp(session.expires_at);
  if (createdAtMs === null || lastActiveAtMs === null || expiresAtMs === null) {
    return true;
  }
  if (nowMs > expiresAtMs) {
    return true;
  }
  if (nowMs - lastActiveAtMs > AUTH_IDLE_TIMEOUT_MS) {
    return true;
  }
  return nowMs - createdAtMs > AUTH_MAX_SESSION_MS;
}

export function withSessionActivity(session: AuthSessionState, nowMs: number = Date.now()): AuthSessionState {
  const createdAtMs = parseTimestamp(session.created_at) ?? nowMs;
  const maxExpiryMs = createdAtMs + AUTH_MAX_SESSION_MS;
  return {
    ...session,
    last_active_at: new Date(nowMs).toISOString(),
    expires_at: new Date(Math.min(maxExpiryMs, nowMs + AUTH_IDLE_TIMEOUT_MS)).toISOString(),
  };
}

export function readAuthSessionFromStorage(): AuthSessionState | null {
  const sessionRaw = window.sessionStorage.getItem(AUTH_SESSION_KEY);
  if (sessionRaw) {
    return parseAuthSession(sessionRaw);
  }

  // Cleanup: remove any older persisted auth session so launch requires sign-in.
  window.localStorage.removeItem(AUTH_SESSION_KEY);
  return null;
}

export function writeAuthSessionToStorage(session: AuthSessionState): void {
  window.sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
}

export function clearAuthSessionFromStorage(): void {
  window.localStorage.removeItem(AUTH_SESSION_KEY);
  window.sessionStorage.removeItem(AUTH_SESSION_KEY);
}
