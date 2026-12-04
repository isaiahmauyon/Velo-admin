import 'server-only';
import { redirect } from 'next/navigation';
import { API_TIMEOUT_MS, API_URL } from './config';
import { ApiError } from './errors';
import { clearSession, getSessionToken } from '../session';

export type Query = Record<string, string | number | boolean | undefined | null>;

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  /** For the endpoints the guide marks @Idempotent (cancel event, refund order, release payout). */
  idempotencyKey?: string;
};

type Envelope<T> = { success?: boolean; message?: string; code?: string; data?: T; fields?: Record<string, string> };

const WAKING = 'Velo’s server didn’t answer. It may be waking up, which can take about a minute. Try again shortly.';

function url(path: string, query?: Query) {
  const u = new URL(path.startsWith('/') ? path : `/${path}`, `${API_URL}/`);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  return u;
}

/**
 * One request to the backend. Unwraps the `{ success, message, data }` envelope, returns
 * `undefined` for 204 and empty bodies, and throws ApiError for anything else.
 * Does not touch the session: use adminFetch for staff endpoints.
 */
export async function apiRequest<T>(path: string, opts: RequestOptions & { token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(url(path, opts.query), {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new ApiError(timedOut ? 504 : 0, timedOut ? 'TIMEOUT' : 'UNREACHABLE', WAKING);
  }

  const text = res.status === 204 ? '' : await res.text();
  let json: Envelope<T> | undefined;
  if (text) {
    try {
      json = JSON.parse(text) as Envelope<T>;
    } catch {
      // Render's proxy answers 502/503 with HTML while the service starts.
      if (!res.ok) throw new ApiError(res.status, res.status >= 502 ? 'UNREACHABLE' : 'BAD_RESPONSE', res.status >= 502 ? WAKING : `The server sent an unexpected reply (${res.status}).`);
      throw new ApiError(res.status, 'BAD_RESPONSE', 'The server sent a reply that isn’t JSON.');
    }
  }

  if (!res.ok || json?.success === false) {
    throw new ApiError(res.status, json?.code ?? `HTTP_${res.status}`, json?.message || `Request failed (${res.status}).`, json?.fields);
  }
  return json?.data as T;
}

/**
 * A staff GET whose reply isn't the JSON envelope (the CSV exports). Returns the backend's Response
 * so a route handler can stream its body straight through. Failures throw ApiError like apiRequest;
 * with no session or a 401 it returns null, and the caller answers 401 (a download can't redirect).
 */
export async function adminDownload(path: string, query?: Query, accept = 'text/csv'): Promise<Response | null> {
  const token = await getSessionToken();
  if (!token) return null;
  let res: Response;
  try {
    res = await fetch(url(path, query), {
      headers: { Accept: `${accept}, application/json`, Authorization: `Bearer ${token}` },
      cache: 'no-store',
      // Exports can be big; allow longer than a normal call.
      signal: AbortSignal.timeout(API_TIMEOUT_MS * 4),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new ApiError(timedOut ? 504 : 0, timedOut ? 'TIMEOUT' : 'UNREACHABLE', WAKING);
  }
  if (res.status === 401) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let json: Envelope<unknown> | undefined;
    try {
      json = text ? (JSON.parse(text) as Envelope<unknown>) : undefined;
    } catch {
      // HTML from Render's proxy while the service starts.
    }
    throw new ApiError(res.status, json?.code ?? `HTTP_${res.status}`, json?.message || (res.status >= 502 ? WAKING : `Export failed (${res.status}).`));
  }
  return res;
}

/**
 * A request to a staff endpoint (`/admin/v1/**`) as the signed-in admin.
 * With no session, or when the backend says the token is no longer valid (401), the session is
 * cleared and the admin is sent to /sign-in. Other failures throw ApiError.
 */
export async function adminFetch<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const token = await getSessionToken();
  if (!token) redirect('/sign-in');
  try {
    return await apiRequest<T>(path, { ...opts, token });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      await clearSession();
      redirect('/sign-in?expired=1');
    }
    throw e;
  }
}
