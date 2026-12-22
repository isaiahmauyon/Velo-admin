'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { updateSettings } from '@/server/api-actions';
import type { SettingsView } from '@/server/api/mappers';

export function SettingsForm({ settings, canEdit }: { settings: SettingsView; canEdit: boolean }) {
  const [state, action, pending] = useActionState(updateSettings, null);
  // Never offer to save values we filled in ourselves: that would write them platform-wide.
  const editable = canEdit && settings.complete;
  return (
    <form action={action} className="space-y-5 p-5">
      {!settings.complete && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          The current settings didn’t load correctly, so the values below may be wrong. Saving is turned off to avoid
          overwriting the real ones. Reload the page; if this keeps happening, check the backend’s /admin/v1/settings response.
        </p>
      )}
      <fieldset disabled={!editable} className="space-y-5 disabled:opacity-70">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">Velo commission (%)</span>
            <Input name="commissionPercent" type="number" step="1" min={0} max={20} defaultValue={settings.commissionPercent} className="h-10 rounded-xl" />
            <span className="mt-1 block text-xs text-muted-foreground">Whole percent, 0 to 20. Taken from the host’s share of each paid ticket.</span>
          </label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold">Selfie threshold (₦)</span><Input name="selfieThresholdNaira" type="number" step="1" min={0} defaultValue={settings.selfieThresholdKobo / 100} className="h-10 rounded-xl" /><span className="mt-1 block text-xs text-muted-foreground">Lifetime payout level that triggers an organizer selfie check.</span></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold">Bank change hold (hours)</span><Input name="bankChangeHoldHours" type="number" step="1" min={0} max={168} defaultValue={settings.bankChangeHoldHours} className="h-10 rounded-xl" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold">Identity grace period (days)</span><Input name="identityGraceDays" type="number" step="1" min={0} max={90} defaultValue={settings.identityGraceDays} className="h-10 rounded-xl" /></label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">Payout delay (days)</span>
            <Input name="payoutDelayDays" type="number" step="1" min={0} max={30} defaultValue={settings.payoutDelayDays} className="h-10 rounded-xl" />
            <span className="mt-1 block text-xs text-muted-foreground">Days after an event ends before the host is paid.</span>
          </label>
        </div>
        <Toggle name="requireKycForPaidEvents" defaultChecked={settings.requireKycForPaidEvents} title="Verified hosts only for paid tickets" detail="Hosts must pass verification before they can sell paid tickets." />
        <Toggle name="reviewUnverifiedHosts" defaultChecked={settings.reviewUnverifiedHosts} title="Review new hosts’ first event" detail="Events from unverified hosts wait for a review before they go live." />
      </fieldset>
      {state && (
        <p role={state.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2 text-sm ${state.ok ? 'bg-lime/10 text-lime' : 'bg-destructive/10 text-destructive'}`}>
          {state.ok ? state.message : state.error}
        </p>
      )}
      {editable && (
        <Button type="submit" disabled={pending} className="h-10 rounded-xl px-5 font-bold">
          {pending ? 'Saving…' : 'Save settings'}
        </Button>
      )}
    </form>
  );
}

function Toggle({ name, defaultChecked, title, detail }: { name: string; defaultChecked: boolean; title: string; detail: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.06] p-4 hover:border-white/15">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-[#c6f24e]" />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}
