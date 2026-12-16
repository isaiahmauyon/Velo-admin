'use client';

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { SelectField, TextField } from '@/components/ui-bits';
import { previewNotificationAction, sendNotificationAction } from '@/server/api-actions';

export function NotificationForm({
  eventOptions,
  disabledReason,
}: {
  eventOptions: [string, string][];
  disabledReason?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [audience, setAudience] = useState('ALL');
  const [preview, previewAction, previewing] = useActionState(previewNotificationAction, null);
  const [sent, sendAction, sending] = useActionState(sendNotificationAction, null);

  useEffect(() => {
    if (sent?.ok) formRef.current?.reset();
  }, [sent]);

  function previewAudience() {
    if (!formRef.current) return;
    startTransition(() => previewAction(new FormData(formRef.current!)));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (audience === 'ALL' && !window.confirm('Send this notification to every active Velo user?')) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => sendAction(data));
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-5 p-5">
      <fieldset disabled={!!disabledReason} className="space-y-5 disabled:opacity-70">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Audience"
            name="audience"
            value={audience}
            onChange={(event) => {
              setAudience(event.target.value);
            }}
            options={[
              ['ALL', 'Every active user'],
              ['ATTENDEES', 'Active attendees'],
              ['ORGANIZERS', 'Active organizers'],
              ['EVENT_GUESTS', 'Registered guests of an event'],
              ['USERS', 'Chosen users'],
            ]}
          />
          {audience === 'EVENT_GUESTS' && (
            <SelectField label="Event" name="eventId" options={[['', 'Choose an event'], ...eventOptions]} />
          )}
          {audience === 'USERS' && (
            <TextField label="User IDs" name="userIds" placeholder={'UUID, one per line'} />
          )}
        </div>
        {audience === 'USERS' && (
          <p className="-mt-3 text-xs text-muted-foreground">Up to 500 user UUIDs, separated by lines, commas or spaces.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Title" name="title" required maxLength={80} placeholder="Discover is new" />
          <TextField label="Optional link" name="actionUrl" placeholder="/discover" />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-white/80">Message</span>
          <Textarea name="message" required maxLength={300} className="min-h-28" placeholder="Find events near you by date, price and category." />
          <span className="mt-1 block text-xs text-muted-foreground">Up to 300 characters.</span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.06] p-4 hover:border-white/15">
          <input type="checkbox" name="push" value="true" defaultChecked className="mt-0.5 size-4 accent-[#c6f24e]" />
          <span>
            <span className="block text-sm font-semibold">Also send as push</span>
            <span className="block text-xs text-muted-foreground">Users still get the item in their notification list.</span>
          </span>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-white/80">Reason</span>
          <Textarea name="reason" required minLength={5} className="min-h-20" placeholder="Launch of the new Discover page" />
          <span className="mt-1 block text-xs text-muted-foreground">Required. Saved in the audit log.</span>
        </label>
      </fieldset>

      {preview && (
        <div role="status" className={`rounded-xl px-4 py-3 text-sm ${preview.ok ? 'bg-lime/10 text-lime' : 'bg-destructive/10 text-destructive'}`}>
          {preview.ok
            ? `${preview.recipients.toLocaleString()} users, ${preview.withDevices.toLocaleString()} will get a push`
            : preview.error}
        </div>
      )}
      {sent && (
        <div role={sent.ok ? 'status' : 'alert'} className={`rounded-xl px-4 py-3 text-sm ${sent.ok ? 'bg-lime/10 text-lime' : 'bg-destructive/10 text-destructive'}`}>
          {sent.ok ? sent.message : sent.error}
        </div>
      )}

      {disabledReason && <p className="text-sm text-destructive">{disabledReason}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={previewAudience} disabled={!!disabledReason || previewing} className="h-10 rounded-xl px-4">
          {previewing ? 'Counting…' : 'Preview audience'}
        </Button>
        <Button type="submit" disabled={!!disabledReason || sending} className="h-10 rounded-xl px-5 font-bold">
          {sending ? 'Queuing…' : 'Send notification'}
        </Button>
      </div>
    </form>
  );
}
