'use client';

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui-bits';
import { signIn, type SignInState } from '@/server/auth-actions';

/** After this long, say why it's slow: the backend on Render can take about a minute to wake. */
const SLOW_MS = 6000;

export function SignInForm({ next, initial }: { next: string; initial: SignInState }) {
  const [state, action, pending] = useActionState(signIn, initial);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [pending]);

  // Submit by hand: passing the action to `action` makes React clear every field after each
  // submit, so a wrong password would also wipe the email. (Same pattern as ActionDialog.)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  const restart = () => {
    const data = new FormData();
    data.set('intent', 'restart');
    startTransition(() => action(data));
  };

  const error = state.error && (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {state.error}
    </p>
  );
  const waking = pending && slow && (
    <p role="status" className="text-center text-xs text-muted-foreground">
      Still working. The Velo server may be waking up, which can take about a minute.
    </p>
  );

  if (state.step === 'code') {
    return (
      <form key="code" onSubmit={submit} className="mt-8 space-y-4">
        <input type="hidden" name="intent" value="code" />
        <input type="hidden" name="next" value={next} />
        <p className="text-sm text-muted-foreground">
          Enter the 6-digit code from your authenticator app{state.email ? <> for <span className="font-semibold text-white">{state.email}</span></> : null}.
        </p>
        <TextField
          label="Authenticator code"
          name="code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\s*\d{3}\s*\d{3}\s*"
          maxLength={7}
          placeholder="123456"
        />
        {error}
        <Button type="submit" disabled={pending} className="h-11 w-full rounded-xl text-sm font-bold">
          {pending ? 'Checking…' : 'Verify and sign in'}
        </Button>
        {waking}
        <button type="button" onClick={restart} disabled={pending} className="block w-full text-center text-sm font-semibold text-muted-foreground hover:text-white disabled:opacity-50">
          Use a different account
        </button>
      </form>
    );
  }

  return (
    <form key="password" onSubmit={submit} className="mt-8 space-y-4">
      <input type="hidden" name="intent" value="password" />
      <input type="hidden" name="next" value={next} />
      <TextField label="Email" name="email" type="email" required autoComplete="username" autoFocus={!state.email} defaultValue={state.email} placeholder="you@velo.events" />
      <TextField label="Password" name="password" type="password" required autoComplete="current-password" autoFocus={!!state.email} />
      {error}
      <Button type="submit" disabled={pending} className="h-11 w-full rounded-xl text-sm font-bold">
        {pending ? 'Signing in…' : 'Continue'}
      </Button>
      {waking}
    </form>
  );
}
