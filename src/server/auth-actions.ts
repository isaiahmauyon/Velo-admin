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
    error: 'Your account doesn’t have two-step verification set up, so it can’t sign in here yet. Ask the backend team to enrol an authenticator app.',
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
