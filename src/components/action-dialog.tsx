'use client';

import { startTransition, useActionState, useEffect, useState, type ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { ActionResult } from '@/server/action-result';
import { cn } from '@/lib/utils';

type ServerAction = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

/**
 * A button that opens a confirm dialog, asks for a reason (saved to the audit log) and runs a
 * server action. Pass `disabledReason` when the admin's role can't do this, so they see why.
 */
export function ActionDialog({
  action,
  fields,
  label,
  title,
  description,
  confirmLabel,
  tone = 'default',
  reason = 'required',
  reasonPlaceholder = 'Why? This is saved in the audit log.',
  disabledReason,
  size = 'sm',
  icon,
  children,
}: {
  action: ServerAction;
  fields: Record<string, string>;
  label: string;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  tone?: 'default' | 'danger' | 'outline';
  reason?: 'required' | 'optional' | 'none';
  reasonPlaceholder?: string;
  disabledReason?: string;
  size?: 'sm' | 'default';
  icon?: ReactNode;
  /** Extra inputs, shown above the reason. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(async (prev: ActionResult | null, form: FormData) => {
    const result = await action(prev, form);
    if (result.ok) {
      setOpen(false);
      setToast(result.message ?? 'Done.');
    }
    return result;
  }, null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const variant = tone === 'danger' ? 'destructive' : tone === 'outline' ? 'outline' : 'default';

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <Button
            variant={variant}
            size={size}
            disabled={!!disabledReason}
            title={disabledReason}
            className={cn(size === 'sm' ? 'h-8 px-3' : 'h-9 px-4')}
          >
            {icon}
            {label}
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[#151517] p-6 shadow-2xl data-[state=open]:animate-in data-[state=open]:zoom-in-95">
            <Dialog.Title className="font-display text-lg font-bold">{title}</Dialog.Title>
            <Dialog.Description asChild>
              <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</div>
            </Dialog.Description>
            <form
              // Submit by hand: passing the action to `action` makes React clear every field after each
              // submit, so an error would wipe what the admin typed. On success the dialog closes anyway.
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                startTransition(() => formAction(data));
              }}
              className="mt-5 space-y-4"
            >
              {Object.entries(fields).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              {children}
              {reason !== 'none' && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-white/80">
                    Reason {reason === 'optional' && <span className="font-normal text-muted-foreground">(optional)</span>}
                  </span>
                  <Textarea name="reason" required={reason === 'required'} minLength={reason === 'required' ? 5 : undefined} placeholder={reasonPlaceholder} className="min-h-20" />
                </label>
              )}
              {state && !state.ok && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {state.error}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Dialog.Close asChild>
                  <Button type="button" variant="ghost" className="h-9 px-4">
                    Cancel
                  </Button>
                </Dialog.Close>
                <Button type="submit" variant={tone === 'danger' ? 'destructive' : 'default'} disabled={pending} className="h-9 px-4">
                  {pending ? 'Working…' : (confirmLabel ?? label)}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-[#0b0b0c] shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}
