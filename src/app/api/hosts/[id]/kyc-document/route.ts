import { unstable_rethrow } from 'next/navigation';
import { can } from '@/lib/permissions';
import { ApiError, errorMessage } from '@/server/api/errors';
import { fetchKycDocumentUrl } from '@/server/api/hosts';
import { isUuid } from '@/server/api/raw';
import { currentAdmin } from '@/server/auth';

const text = (body: string, status: number) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

/**
 * Opens a host's KYC document. The backend (`GET /admin/v1/hosts/{id}/kyc-document`) returns a
 * short-lived signed link, so it's fetched on click and the admin is redirected to it, rather than
 * putting a link that expires into the page.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/hosts/[id]/kyc-document'>) {
  const admin = await currentAdmin();
  if (!admin) return text('Sign in first.', 401);
  if (!can(admin.role, 'hosts.verify')) return text('Your role can’t open verification documents.', 403);

  const { id } = await ctx.params;
  if (!isUuid(id)) return text('No host with that ID.', 404);
  try {
    const url = await fetchKycDocumentUrl(id);
    if (!url) return text('This host hasn’t uploaded a document.', 404);
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch (e) {
    unstable_rethrow(e); // expired session: adminFetch redirects to /sign-in
    const status = e instanceof ApiError && e.status >= 400 && e.status < 500 ? e.status : 502;
    return text(errorMessage(e), status);
  }
}
