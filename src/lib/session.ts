// Cookie names and token helpers shared by proxy.ts and the server code.
// The session cookie holds the staff JWT the backend issued after MFA. It is httpOnly, so
// browser JavaScript never sees it; only this app's server sends it on to the backend.

export const SESSION_COOKIE = 'velo_admin_session';
/** Holds the MFA challenge between the password step and the code step. */
export const CHALLENGE_COOKIE = 'velo_admin_mfa';
/** Upper bound on a staff session: one working day, even if the backend token lives longer. */
export const SESSION_MAX_SECONDS = 60 * 60 * 8;
/** How long the code step stays open after the password step. */
export const CHALLENGE_MAX_SECONDS = 60 * 10;

/**
 * Reads the `exp` claim (seconds since epoch) from a JWT without verifying it. Only used to
 * size the cookie and to skip obviously expired tokens; the backend verifies every request.
 */
export function tokenExpiry(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
    return typeof json.exp === 'number' ? json.exp : null;
  } catch {
    return null;
  }
}

/** True when the token carries an `exp` claim that has passed. Tokens without one are left to the backend. */
export function tokenExpired(token: string, now = Date.now()): boolean {
  const exp = tokenExpiry(token);
  return exp !== null && exp * 1000 <= now;
}
