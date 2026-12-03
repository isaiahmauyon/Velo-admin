'use client';

import { Button } from '@/components/ui/button';

/**
 * Shown when a page can't load, most often because the backend on Render is still waking up.
 * The real error is in the server logs (match it by `digest`); production hides its message here.
 */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="flex min-h-[60svh] items-center justify-center px-4 py-12">
      <div className="max-w-sm text-center">
        <h1 className="font-display text-2xl font-bold">Couldn’t load this page</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Velo’s server didn’t answer. It may be waking up, which can take about a minute. Try again shortly.
        </p>
        {error.digest && <p className="mt-2 text-xs text-muted-foreground/70">Reference: {error.digest}</p>}
        <Button onClick={() => retry()} className="mt-6 h-10 rounded-xl px-5 text-sm font-bold">
          Try again
        </Button>
      </div>
    </main>
  );
}
