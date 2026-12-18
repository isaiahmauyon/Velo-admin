'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { roleLabels } from '@/lib/permissions';
import { formatDateTime, isPast } from '@/lib/format';
import { InviteForm } from './invite-form';

type InviteDetails = { name?: string; email?: string; role?: string; reset?: boolean; expiresAt?: string };
type LoadState = { status: 'loading' } | { status: 'loaded'; invite: InviteDetails } | { status: 'gone' } | { status: 'error' };
const API_URL = 'https://velo-backend-o3ib.onrender.com';

export function InvitePageClient({ token }: { token: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${API_URL}/admin/v1/auth/invites/${encodeURIComponent(token)}`, { cache: 'no-store', signal: controller.signal });
        if (!active) return;
        if (response.status >= 400 && response.status < 500) return setState({ status: 'gone' });
        if (!response.ok) throw new Error('Invite lookup failed');
        const body = await response.json();
        const invite = body.data ?? body;
        if (active && invite.expiresAt && isPast(invite.expiresAt)) return setState({ status: 'gone' });
        if (active) setState({ status: 'loaded', invite });
      } catch {
        if (active) setState({ status: 'error' });
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [token, attempt]);
  const invite = state.status === 'loaded' ? state.invite : null;
  const roleValue = invite?.role?.trim().toLowerCase();
  const role = roleValue === 'owner' || roleValue === 'finance' || roleValue === 'trust' || roleValue === 'support' ? roleValue : null;

  return <main className="flex min-h-svh items-center justify-center px-4 py-12"><div className="w-full max-w-sm">
    <div className="mb-8 flex items-center gap-2"><Image src="/brand/velo-icon.svg" alt="" width={36} height={36} unoptimized /><span className="text-2xl font-bold tracking-[-0.06em]">velo</span><span className="rounded-md bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lime">Admin</span></div>
    {state.status === 'loading' ? <p className="text-sm text-muted-foreground">Loading your invite…</p> : null}
    {state.status === 'gone' ? <><h1 className="font-display text-2xl font-bold">This link no longer works</h1><p className="mt-2 text-sm text-muted-foreground">Invite links work once and expire after a few days. Ask an Admin to send you a new one from the Staff page.</p><Link href="/sign-in" className="mt-6 inline-block text-sm font-semibold text-lime hover:underline">Go to sign-in</Link></> : null}
    {state.status === 'error' ? <><h1 className="font-display text-2xl font-bold">We couldn&apos;t load your invite. Try again.</h1><button onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }} className="mt-4 text-sm font-semibold text-lime hover:underline">Retry</button></> : null}
    {invite ? <>
      <h1 className="font-display text-2xl font-bold">{invite.reset ? 'Reset your access' : 'Set up your staff account'}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{invite.name ? <>Hi {invite.name.split(' ')[0]}. </> : null}{invite.reset ? 'Choose a new password, then add Velo to your authenticator app.' : 'Choose a password, then add Velo to an authenticator app. You’ll need a code from it every time you sign in.'}</p>
      {(invite.email || role || invite.expiresAt) && <dl className="mt-4 space-y-1 rounded-xl border border-white/[0.06] bg-card px-4 py-3 text-sm">{invite.email && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Email</dt><dd className="truncate font-medium">{invite.email}</dd></div>}{role && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Role</dt><dd className="font-medium">{roleLabels[role].name}</dd></div>}{invite.expiresAt && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Link expires</dt><dd className="font-medium">{formatDateTime(invite.expiresAt)}</dd></div>}</dl>}
      <InviteForm token={token} email={invite.email} />
    </> : null}
  </div></main>;
}
