'use client';

import { startTransition, useActionState, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui-bits';
import { acceptInvite, type InviteState } from '@/server/auth-actions';

/** The secret in groups of four, as authenticator apps show it. */
const grouped = (secret: string) => secret.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');

export function InviteForm({ token, email }: { token: string; email?: string }) {
  const [state, action, pending] = useActionState(acceptInvite, { step: 'password' } satisfies InviteState);
  const [copied, setCopied] = useState(false);

  // Submit by hand so a wrong code or a rejected password doesn't wipe the fields (see SignInForm).
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };

  const error = state.error && (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {state.error}
    </p>
  );

  if (state.step === 'code' && state.enrolment) {
    const { secret, otpauthUri, qrCode, issuer, accountName } = state.enrolment;
    const copy = async () => {
      if (!secret) return;
      try {
        await navigator.clipboard.writeText(secret.replace(/\s+/g, ''));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Clipboard blocked: the key is on screen to copy by hand.
      }
    };
    return (
      <form key="code" onSubmit={submit} className="mt-8 space-y-4">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="intent" value="code" />
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-white">Step 2 of 2.</span> Scan this with your authenticator app, or open the link on the phone that has the app.
        </p>
        {qrCode && (
          // A data URL from the backend; next/image adds nothing for it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qrCode} alt="QR code for your authenticator app" width={192} height={192} className="mx-auto size-48 rounded-xl bg-white p-2" />
        )}
        {otpauthUri && (
          <a href={otpauthUri} className="block text-center text-sm font-semibold text-lime hover:underline">
            Open in authenticator app
          </a>
        )}
        {secret && (
          <div className="rounded-xl border border-white/[0.06] bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">
              Or enter this key by hand{issuer || accountName ? ` (account: ${[issuer, accountName].filter(Boolean).join(' · ')})` : ''}:
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all font-mono text-sm font-semibold">{grouped(secret)}</code>
              <button type="button" onClick={copy} className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-lime hover:bg-white/[0.06]">
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}
        <TextField
          label="6-digit code from the app"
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
          {pending ? 'Checking…' : 'Confirm and sign in'}
        </Button>
      </form>
    );
  }

  return (
    <form key="password" onSubmit={submit} className="mt-6 space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="intent" value="password" />
      {/* For password managers: which account this password belongs to. */}
      {email && <input type="hidden" name="username" autoComplete="username" value={email} />}
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-white">Step 1 of 2.</span> Choose a password.
      </p>
      <TextField label="New password" name="password" type="password" required minLength={8} autoComplete="new-password" autoFocus hint="At least 8 characters, including a number." />
      <TextField label="Type it again" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
      {error}
      <Button type="submit" disabled={pending} className="h-11 w-full rounded-xl text-sm font-bold">
        {pending ? 'Saving…' : 'Continue'}
      </Button>
    </form>
  );
}
