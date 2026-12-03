import { unstable_rethrow } from 'next/navigation';
import { can } from '@/lib/permissions';
import { ApiError, errorMessage } from '@/server/api/errors';
import { fetchPrivacyExport } from '@/server/api/privacy';
import { isUuid, obj, pickStr } from '@/server/api/raw';
import { currentAdmin } from '@/server/auth';

const text = (body: string, status: number) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

/**
 * Downloads everything Velo holds about the person behind a privacy request, as a JSON file.
 * The backend (`GET /admin/v1/privacy-requests/{id}/export`) builds the data and writes the audit
 * entry; this only turns its reply into a download.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/privacy/[id]/export'>) {
  const admin = await currentAdmin();
  if (!admin) return text('Sign in first.', 401);
  if (!can(admin.role, 'privacy.handle')) return text('Your role can’t export personal data.', 403);

  const { id } = await ctx.params;
  if (!isUuid(id)) return text('No export request with that ID.', 404);
  try {
    const data = await fetchPrivacyExport(id);
    const userId = pickStr(obj(obj(data).user), 'id');
    const name = (userId ?? id).replace(/[^\w-]/g, '');
    return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), requestId: id, ...obj(data) }, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="velo-data-${name}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    unstable_rethrow(e); // expired session: adminFetch redirects to /sign-in
    const status = e instanceof ApiError && e.status >= 400 && e.status < 500 ? e.status : 502;
    return text(errorMessage(e), status);
  }
}
