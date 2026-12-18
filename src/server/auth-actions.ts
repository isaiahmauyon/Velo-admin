'use server';

import { redirect, unstable_rethrow } from 'next/navigation';
import { apiRequest } from './api/client';
import { ApiError, errorMessage } from './api/errors';
import { toAdmin, type AdminProfile } from './api/admin-profile';
import { clearChallenge, clearSession, getChallenge, getSessionToken, setChallenge, setSessionToken } from './session';

/** Where the two-step sign-in form is. `email` is echoed back so the form can show it. */
export type SignInState = { step: 'password' | 'code'; email?: string; error?: string };

type SignInResult = { mfaRequired?: boolean; challengeId?: string };
type SessionResult = { token?: string; admin?: AdminProfile };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const field = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function safeNext(value: FormDataEntryValue | null) {
  const next = String(value ?? '/');
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';
}

/** Checks the session the backend issued and stores it. Returns an error message when it can't be used. */
async function startSession(result: SessionResult | undefined): Promise<string | null> {
  if (!result?.token) return 'The server didn’t return a session. Try again.';
  const admin = result.admin ? toAdmin(result.admin) : null;
  if (result.admin && !admin) return `Your staff role (${result.admin.role}) isn’t one this console knows. Ask an Admin to check your account.`;
  if (admin && admin.status !== 'active') return `Your staff account is ${admin.status}. Ask an Admin to reactivate it.`;
  await setSessionToken(result.token);
  return null;
}

/**
 * The whole staff sign-in, driven by the form's `intent`:
 * - `password`: email + password → `POST /admin/v1/auth/sign-in` → MFA challenge (kept in an httpOnly cookie).
 * - `code`: six-digit authenticator code → `POST /admin/v1/auth/mfa` → staff token in the session cookie.
 * - `restart`: forget the challenge and go back to the password step.
 */
export async function signIn(prev: SignInState, form: FormData): Promise<SignInState> {
  const intent = field(form, 'intent');
  const next = safeNext(form.get('next'));

  if (intent === 'restart') {
    await clearChallenge();
    return { step: 'password' };
  }

  if (intent === 'code') {
    const challenge = await getChallenge();
    if (!challenge) return { step: 'password', email: prev.email, error: 'That sign-in timed out. Enter your password again.' };
    const code = field(form, 'code').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(code)) return { step: 'code', email: challenge.email, error: 'Enter the 6-digit code from your authenticator app.' };
    try {
      const error = await startSession(await apiRequest<SessionResult>('/admin/v1/auth/mfa', { body: { challengeId: challenge.id, code } }));
      if (error) return { step: 'code', email: challenge.email, error };
    } catch (e) {
      // An expired challenge can't be retried with another code: start again from the password.
      if (e instanceof ApiError && /challenge/i.test(e.message)) {
        await clearChallenge();
        return { step: 'password', email: challenge.email, error: e.message };
      }
      return { step: 'code', email: challenge.email, error: errorMessage(e) };
    }
    await clearChallenge();
    redirect(next);
  }

  // Password step.
  const email = field(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!EMAIL_RE.test(email)) return { step: 'password', email, error: 'Enter your staff email address.' };
  if (!password) return { step: 'password', email, error: 'Enter your password.' };

  let result: (SignInResult & SessionResult) | undefined;
  try {
    result = await apiRequest<SignInResult & SessionResult>('/admin/v1/auth/sign-in', { body: { email, password } });
  } catch (e) {
    unstable_rethrow(e);
    return { step: 'password', email, error: errorMessage(e) };
  }

  if (result?.challengeId && result.mfaRequired !== false) {
    await setChallenge({ id: result.challengeId, email });
    return { step: 'code', email };
  }
  // The documented API always asks for a code. Accept a token directly in case MFA is ever switched off.
  if (result?.token) {
    const error = await startSession(result);
    if (error) return { step: 'password', email, error };
    redirect(next);
  }
  return {
    step: 'password',
    email,
    error: 'Your account doesn’t have an authenticator app set up yet. Open the invite link from your email to finish setting up, or ask an Admin to reset your authenticator from the Staff page.',
  };
}

/** Ends the session on the backend (best effort), then drops the cookie. */
export async function signOut() {
  const token = await getSessionToken();
  if (token) {
    try {
      await apiRequest('/admin/v1/auth/sign-out', { method: 'POST', token });
    } catch {
      // Already expired or the server is asleep: the local session still ends.
    }
  }
  await clearSession();
  redirect('/sign-in');
}

// ---------- Staff invites ----------

/** `EnrolmentResult` from accepting an invite: the TOTP secret to add to an authenticator app. */
export type Enrolment = { secret?: string; otpauthUri?: string; qrCode?: string; issuer?: string; accountName?: string };

/** Where the invite form is. `enrolment` is kept across a wrong code so the QR stays on screen. */
export type InviteState = { step: 'password' | 'code'; enrolment?: Enrolment; error?: string };

/** A QR image the backend sent, as a data URL: either one already, or bare base64 PNG. */
function qrDataUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = v.trim();
  if (/^data:image\/(png|svg\+xml|jpeg|gif|webp);base64,/i.test(t)) return t;
  return /^[A-Za-z0-9+/=\s]+$/.test(t) ? `data:image/png;base64,${t.replace(/\s+/g, '')}` : undefined;
}

const MIN_PASSWORD = 8;

/**
 * Accepting a staff invite (or an authenticator reset), driven by the form's `intent`:
 * - `password`: new password → `POST /admin/v1/auth/invite/accept { token, password }` → TOTP secret.
 * - `code`: the first 6-digit code → `POST /admin/v1/auth/invite/confirm { token, code }` → staff
 *   session, stored like a normal sign-in, then on to the overview.
 * The token goes in the body rather than the path so it stays out of request logs.
 */
export async function acceptInvite(prev: InviteState, form: FormData): Promise<InviteState> {
  const token = field(form, 'token');
  if (!token) return { ...prev, error: 'This invite link is incomplete. Open it again from your email.' };

  if (field(form, 'intent') === 'code') {
    const code = field(form, 'code').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(code)) return { ...prev, step: 'code', error: 'Enter the 6-digit code your authenticator app shows for Velo.' };
    try {
      const error = await startSession(await apiRequest<SessionResult>('/admin/v1/auth/invite/confirm', { body: { token, code } }));
      // Set up worked but the session couldn't start (e.g. a role this console doesn't know): sign in later.
      if (error) return { ...prev, step: 'code', error: `${error} Your authenticator is set up, so you can sign in once that’s fixed.` };
    } catch (e) {
      return { ...prev, step: 'code', error: errorMessage(e) };
    }
    await clearChallenge();
    redirect('/');
  }

  const password = String(form.get('password') ?? '');
  const confirm = String(form.get('confirm') ?? '');
  if (password.length < MIN_PASSWORD || !/\d/.test(password)) return { step: 'password', error: `Use at least ${MIN_PASSWORD} characters, including a number.` };
  if (password !== confirm) return { step: 'password', error: 'The two passwords don’t match.' };
  let result: Enrolment & { qrCode?: unknown };
  try {
    result = (await apiRequest<Enrolment>('/admin/v1/auth/invite/accept', { body: { token, password } })) ?? {};
  } catch (e) {
    return { step: 'password', error: errorMessage(e) };
  }
  if (!result.secret && !result.otpauthUri) return { step: 'password', error: 'The server didn’t send an authenticator key. Try again, or ask an Admin to resend the invite.' };
  return {
    step: 'code',
    enrolment: {
      secret: result.secret,
      otpauthUri: result.otpauthUri?.startsWith('otpauth://') ? result.otpauthUri : undefined,
      qrCode: qrDataUrl(result.qrCode),
      issuer: result.issuer,
      accountName: result.accountName,
    },
  };
}
