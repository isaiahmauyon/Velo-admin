import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { NoteForm } from '@/components/note-form';
import { Card, CardHeader, Empty, Status } from '@/components/ui-bits';
import { formatDateTime, initials, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import type { ActionResult } from '@/server/action-result';
import { unblockEmail as unblockBackendEmail } from '@/server/api-actions';
import type { Admin, EmailLog, Note, SuppressedAddress } from '@/server/types';

// Both cards default to the backend actions in `@/server/api-actions`.
type ServerAction = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

export const emailKindLabels: Record<EmailLog['kind'], string> = {
  tickets: 'Tickets',
  receipt: 'Receipt',
  refund: 'Refund',
  reminder: 'Reminder',
  host_broadcast: 'Host message',
  sign_in: 'Sign-in code',
  payout: 'Payout',
  event_cancelled: 'Event cancelled',
  privacy: 'Privacy',
};

/** Staff-only notes on a user, host or order. */
export function NotesCard({ admin, notes, targetType, targetId, save }: { admin: Admin; notes: Note[]; targetType: 'user' | 'host' | 'order'; targetId: string; save?: ServerAction }) {
  return (
    <Card>
      <CardHeader title={`Staff notes${notes.length ? ` (${notes.length})` : ''}`} />
      {notes.length ? (
        <ol className="divide-y divide-white/[0.06]">
          {notes.map((n) => (
            <li key={n.id} className="flex gap-3 px-5 py-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold">{initials(n.adminName)}</span>
              <div className="min-w-0 text-sm">
                <p className="whitespace-pre-line leading-relaxed text-white/90">{n.body}</p>
                <p className="mt-1 text-xs text-muted-foreground" title={formatDateTime(n.at)}>
                  {n.adminName} · {timeAgo(n.at)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-5 pb-1 pt-0 text-xs text-muted-foreground">No notes yet. Leave one after every call or email so the next person has the story.</p>
      )}
      <NoteForm targetType={targetType} targetId={targetId} save={save} disabledReason={can(admin.role, 'notes.write') ? undefined : 'Your role can’t add notes.'} />
    </Card>
  );
}

/** Emails Velo sent to this person or about this order, with delivery status. */
export function EmailsCard({
  admin,
  emails,
  suppressed,
  viewAllHref,
  unblock = unblockBackendEmail,
}: {
  admin: Admin;
  emails: EmailLog[];
  suppressed: SuppressedAddress | null;
  viewAllHref: string;
  unblock?: ServerAction;
}) {
  return (
    <Card>
      <CardHeader title="Emails sent" action={<Link href={viewAllHref} className="text-xs font-semibold text-lime hover:underline">Email log</Link>} />
      {suppressed && (
        <div className="mx-5 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#ff6b6b]/30 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ff8a8a]">
          <span className="flex-1">
            <b>{suppressed.email}</b> is blocked after {suppressed.reason === 'bounced' ? 'a bounce' : 'a spam complaint'}. Nothing reaches them until it’s fixed.
          </span>
          <ActionDialog
            action={unblock}
            fields={{ email: suppressed.email }}
            tone="outline"
            label="Unblock"
            title={`Unblock ${suppressed.email}?`}
            description={
              suppressed.reason === 'bounced'
                ? 'Only if the customer confirmed this exact address works. If it was a typo, change the email on the order instead.'
                : 'Only if they asked to get Velo emails again. Sending to people who complained hurts delivery for everyone.'
            }
            reasonPlaceholder="e.g. Buyer confirmed on the phone their inbox is fixed"
            disabledReason={can(admin.role, 'emails.manage') ? undefined : 'Only finance and admins can unblock addresses.'}
          />
        </div>
      )}
      {emails.length ? (
        <ul className="divide-y divide-white/[0.06]">
          {emails.map((e) => (
            <li key={e.id} className="px-5 py-2.5 text-sm">
              <p className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">{e.subject}</span>
                <Status value={`email_${e.status}`} />
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {emailKindLabels[e.kind] ?? e.kind} · {e.to} · {formatDateTime(e.sentAt)}
              </p>
              {e.bounceReason && <p className="mt-0.5 text-xs text-[#ff8a8a]">{e.bounceReason}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No emails yet" />
      )}
    </Card>
  );
}
