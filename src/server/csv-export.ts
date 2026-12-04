import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { adminDownload } from './api/client';
import { ApiError, errorMessage } from './api/errors';
import { isUuid } from './api/raw';
import { currentAdmin } from './auth';

const text = (body: string, status: number) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

/**
 * Streams one of the backend's CSV exports (`GET /admin/v1/…/export.csv`) to the browser as a
 * download. The staff token lives in an httpOnly cookie, so the browser can't call the backend
 * itself. Only the listed query params are passed on; params ending in `Id` must be UUIDs.
 */
export async function streamCsvExport(request: Request, path: string, params: readonly string[], filename: string): Promise<Response> {
  const admin = await currentAdmin().catch(() => null);
  if (!admin) return text('Sign in first.', 401);

  const sp = new URL(request.url).searchParams;
  const query: Record<string, string> = {};
  for (const name of params) {
    const v = sp.get(name)?.trim();
    if (!v) continue;
    if (name.endsWith('Id') && !isUuid(v)) return text(`The ${name} filter isn’t a valid ID.`, 400);
    query[name] = v;
  }

  try {
    const res = await adminDownload(path, query);
    if (!res) return text('Your session ended. Sign in again.', 401);
    const day = new Date().toISOString().slice(0, 10);
    return new Response(res.body, {
      headers: {
        'Content-Type': res.headers.get('Content-Type') ?? 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}-${day}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    unstable_rethrow(e);
    const status = e instanceof ApiError && e.status >= 400 && e.status < 500 ? e.status : 502;
    return text(errorMessage(e), status);
  }
}
