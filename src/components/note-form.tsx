'use client';

import { startTransition, useActionState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { ActionResult } from '@/server/action-result';
import { addNote } from '@/server/api-actions';

type ServerAction = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

/** Add a staff-only note (POST /admin/v1/notes). The form clears itself after a successful save. */
export function NoteForm({ targetType, targetId, disabledReason, save = addNote }: { targetType: 'user' | 'host' | 'order'; targetId: string; disabledReason?: string; save?: ServerAction }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, data: FormData) => {
    const result = await save(prev, data);
    if (result.ok) formRef.current?.reset(); // keep the text if saving failed
    return result;
  }, null);
  if (disabledReason) return <p className="px-5 pb-4 text-xs text-muted-foreground">{disabledReason}</p>;
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-2 border-t border-white/[0.06] px-5 py-4">
      <input type="hidden" name="targetType" value={targetType} />
      <input type="hidden" name="targetId" value={targetId} />
      <label className="sr-only" htmlFor={`note-${targetId}`}>Add a note</label>
      <Textarea
        id={`note-${targetId}`}
        name="body"
        required
        minLength={3}
        maxLength={2000}
        placeholder="What happened, what you told them, what’s next. Only staff see this."
        className="min-h-20 text-sm"
      />
      <div className="flex items-center justify-between gap-3">
        <p role={state && !state.ok ? 'alert' : 'status'} className={`text-xs ${state && !state.ok ? 'text-destructive' : 'text-muted-foreground'}`}>
          {state ? (state.ok ? state.message : state.error) : 'Notes can’t be edited or deleted.'}
        </p>
        <Button type="submit" size="sm" disabled={pending} className="h-8 px-3">
          {pending ? 'Saving…' : 'Add note'}
        </Button>
      </div>
    </form>
  );
}
