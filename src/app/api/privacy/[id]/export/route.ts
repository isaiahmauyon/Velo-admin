import { can } from '@/lib/permissions';
import { currentAdmin } from '@/server/auth';
import { db } from '@/server/db';
import { exportUserData } from '@/server/queries';

/** Downloads everything Velo holds about the person behind a privacy request. */
export async function GET(_request: Request, ctx: RouteContext<'/api/privacy/[id]/export'>) {
  const admin = await currentAdmin();
  if (!admin) return new Response('Sign in first.', { status: 401 });
  if (!can(admin.role, 'privacy.handle')) return new Response('Your role can’t export personal data.', { status: 403 });

  const { id } = await ctx.params;
  const request = db().privacyRequests.find((r) => r.id === id);
  if (!request || request.type !== 'export') return new Response('No export request with that ID.', { status: 404 });
  const data = exportUserData(request.userId);
  if (!data) return new Response('That account no longer exists.', { status: 404 });

  db().audit.unshift({
    id: `aud_${crypto.randomUUID().slice(0, 8)}`,
    at: new Date().toISOString(),
    adminId: admin.id,
    adminName: admin.name,
    action: 'Downloaded data export',
    targetType: 'privacy',
    targetId: request.id,
    targetLabel: request.userName,
  });

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="velo-data-${request.userId}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
