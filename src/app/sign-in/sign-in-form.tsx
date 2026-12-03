'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { signIn } from '@/server/actions';

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold">Work email</span>
        <Input name="email" type="email" autoComplete="username" required placeholder="you@velo.events" className="h-11 rounded-xl" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold">Password</span>
        <Input name="password" type="password" autoComplete="current-password" required className="h-11 rounded-xl" />
      </label>
      {state && !state.ok && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-11 w-full rounded-xl text-sm font-bold">
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
