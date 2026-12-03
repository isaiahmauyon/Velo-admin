import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/server/auth';
import { getChallenge, getSessionToken } from '@/server/session';
import type { SignInState } from '@/server/auth-actions';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  // Only ask the backend when there's a session to check; a sleeping server shouldn't block the form.
  if (await getSessionToken()) {
    const admin = await currentAdmin().catch(() => null);
    if (admin) redirect('/');
  }
  const { next, expired } = await searchParams;
  const challenge = await getChallenge();
  const initial: SignInState = challenge
    ? { step: 'code', email: challenge.email }
    : { step: 'password', error: expired ? 'Your session ended. Sign in again.' : undefined };

  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <Image src="/brand/velo-icon.svg" alt="" width={36} height={36} unoptimized />
          <span className="text-2xl font-bold tracking-[-0.06em]">velo</span>
          <span className="rounded-md bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lime">Admin</span>
        </div>
        <h1 className="font-display text-2xl font-bold">Staff sign-in</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">For the Velo team only. Every action you take here is logged.</p>
        <SignInForm next={typeof next === 'string' ? next : '/'} initial={initial} />
      </div>
    </main>
  );
}
