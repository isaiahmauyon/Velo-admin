import 'server-only';
import { cookies } from 'next/headers';
import { CHALLENGE_COOKIE, CHALLENGE_MAX_SECONDS, SESSION_COOKIE, SESSION_MAX_SECONDS, tokenExpired, tokenExpiry } from '@/lib/session';

const base = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
};

/** The staff JWT for this request, or null when there is none or it has visibly expired. */
export async function getSessionToken(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token && !tokenExpired(token) ? token : null;
}

/** Stores the staff JWT. The cookie lasts as long as the token, capped at one working day. */
export async function setSessionToken(token: string) {
  const exp = tokenExpiry(token);
  const left = exp ? Math.floor(exp - Date.now() / 1000) : SESSION_MAX_SECONDS;
  (await cookies()).set(SESSION_COOKIE, token, { ...base, maxAge: Math.max(60, Math.min(left, SESSION_MAX_SECONDS)) });
}

/**
 * Drops the session cookie. Cookies can only change in server actions and route handlers; during
 * a page render this is a no-op and the stale cookie is replaced at the next sign-in (every page
 * still asks the backend, so a stale cookie never lets anyone in).
 */
export async function clearSession() {
  try {
    (await cookies()).delete(SESSION_COOKIE);
  } catch {
    // Rendering a server component: cookies are read-only here.
  }
}

/** The MFA challenge between the password and code steps. Kept server-side in an httpOnly cookie. */
export type Challenge = { id: string; email: string };

export async function setChallenge(c: Challenge) {
  (await cookies()).set(CHALLENGE_COOKIE, JSON.stringify(c), { ...base, maxAge: CHALLENGE_MAX_SECONDS });
}

export async function getChallenge(): Promise<Challenge | null> {
  const raw = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as Partial<Challenge>;
    return typeof c.id === 'string' && typeof c.email === 'string' ? { id: c.id, email: c.email } : null;
  } catch {
    return null;
  }
}

export async function clearChallenge() {
  (await cookies()).delete(CHALLENGE_COOKIE);
}
