import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { roleLabels } from '@/lib/permissions';
import { apiRequest } from '@/server/api/client';
import { ApiError, errorMessage } from '@/server/api/errors';
import { toRole } from '@/server/api/admin-profile';
import { formatDateTime, isPast } from '@/lib/format';
import { InviteForm } from './invite-form';

export const metadata: Metadata = { title: 'Set up your staff account' };

/** `InviteDetails` from `GET /admin/v1/auth/invites/{token}`. `reset` is true for an authenticator reset. */
type InviteDetails = { name?: string; email?: string; role?: string; reset?: boolean; expiresAt?: string };

type Loaded = { ok: true; invite: InviteDetails } | { ok: false; gone: boolean; message: string };

async function loadInvite(token: string): Promise<Loaded> {
  try {
    return { ok: true, invite: (await apiRequest<InviteDetails>(`/admin/v1/auth/invites/${encodeURIComponent(token)}`)) ?? {} };
  } catch (e) {
    // 400/404/410: unknown, used or expired. Anything else (server asleep) is worth a retry.
    const gone = e instanceof ApiError && e.status >= 400 && e.status < 500;
    return { ok: false, gone, message: errorMessage(e) };
  }
}

/**
 * Where a staff invite email lands (assumed to be {console}/invite/{token}). Open without a
 * session: the person sets a password, adds Velo to an authenticator app and confirms the first
 * code, which signs them in.
 */
export default async function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  const { token } = await params;
  const loaded = await loadInvite(token);
  const invite = loaded.ok ? loaded.invite : null;
  const role = toRole(invite?.role ?? undefined);
  const expired = invite?.expiresAt ? isPast(invite.expiresAt) : false;

  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <Image src="/brand/velo-icon.svg" alt="" width={36} height={36} unoptimized />
          <span className="text-2xl font-bold tracking-[-0.06em]">velo</span>
          <span className="rounded-md bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lime">Admin</span>
        </div>

        {!loaded.ok || expired ? (
          <>
            <h1 className="font-display text-2xl font-bold">{loaded.ok || loaded.gone ? 'This link no longer works' : 'Couldn’t open your invite'}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {!loaded.ok && !loaded.gone
                ? `${loaded.message} Reload this page to try again.`
                : 'Invite links work once and expire after a few days. Ask an Admin to send you a new one from the Staff page.'}
            </p>
            <Link href="/sign-in" className="mt-6 inline-block text-sm font-semibold text-lime hover:underline">
              Go to sign-in
            </Link>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-bold">{invite?.reset ? 'Set up a new authenticator' : 'Set up your staff account'}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {invite?.name ? <>Hi {invite.name.split(' ')[0]}. </> : null}
              {invite?.reset
                ? 'An Admin reset your two-step sign-in. Choose a new password, then add Velo to your authenticator app.'
                : 'Choose a password, then add Velo to an authenticator app such as Google Authenticator or 1Password. You’ll need a code from it every time you sign in.'}
            </p>
            {(invite?.email || role || invite?.expiresAt) && (
              <dl className="mt-4 space-y-1 rounded-xl border border-white/[0.06] bg-card px-4 py-3 text-sm">
                {invite?.email && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="truncate font-medium">{invite.email}</dd>
                  </div>
                )}
                {role && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Role</dt>
                    <dd className="font-medium">{roleLabels[role].name}</dd>
                  </div>
                )}
                {invite?.expiresAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Link expires</dt>
                    <dd className="font-medium">{formatDateTime(invite.expiresAt)}</dd>
                  </div>
                )}
              </dl>
            )}
            <InviteForm token={token} email={invite?.email} />
          </>
        )}
      </div>
    </main>
  );
}
