import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, Empty, Field, PageHeader, Status, TextField } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { cancelEvent, restoreEvent, reviewEvent, suspendEvent, toggleFeatured } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { cancelPreview, getEvent } from '@/server/queries';

const noRole = 'Your role can’t do this.';

export async function generateMetadata({ params }: PageProps<'/events/[id]'>) {
  const data = getEvent((await params).id);
  return { title: data?.event.title ?? 'Event' };
}

export default async function EventPage({ params }: PageProps<'/events/[id]'>) {
  const admin = await requireAdmin();
  const data = getEvent((await params).id);
  if (!data) notFound();
  const { event, host, orders, payouts, reports } = data;
  const moderate = can(admin.role, 'events.moderate');
  const feature = can(admin.role, 'events.feature');
  const paidOrders = orders.filter((o) => o.status === 'paid' || o.status === 'refund_requested');
  const review = can(admin.role, 'events.review');
  const cancellable = ['published', 'suspended', 'ended'].includes(event.status);
  const preview = cancellable ? cancelPreview(event.id) : null;

  return (
    <>
      <PageHeader
        back={{ href: '/events', label: 'Events' }}
        title={event.title}
        description={
          <>
            <Status value={event.status} /> <span className="ml-2">{event.category} · {formatDate(event.start)} · {event.venue}, {event.city}</span>
          </>
        }
        actions={
          <>
            {event.status === 'in_review' && (
              <>
                <ActionDialog
                  action={reviewEvent}
                  fields={{ id: event.id, decision: 'reject' }}
                  tone="danger"
                  label="Send back"
                  title="Send this event back to the host?"
                  description="It goes back to draft. The host sees your note and can fix it and resubmit."
                  reasonPlaceholder="What the host needs to change"
                  disabledReason={review ? undefined : noRole}
                />
                <ActionDialog
                  action={reviewEvent}
                  fields={{ id: event.id, decision: 'approve' }}
                  label="Approve and publish"
                  title="Approve this event?"
                  description="It goes live and on sale straight away."
                  reason="optional"
                  reasonPlaceholder="Anything worth noting (optional)"
                  disabledReason={review ? undefined : noRole}
                />
              </>
            )}
            {(event.status === 'published' || event.featured) && (
              <ActionDialog
                action={toggleFeatured}
                fields={{ id: event.id }}
                tone="outline"
                label={event.featured ? 'Unfeature' : 'Feature on Discover'}
                title={event.featured ? 'Remove from featured?' : 'Feature this event?'}
                description={event.featured ? 'It stays live, it just leaves the featured row on Discover.' : 'It shows in the featured row on Discover for every attendee.'}
                reason="none"
                disabledReason={feature ? undefined : noRole}
              />
            )}
            {event.status === 'suspended' ? (
              <ActionDialog
                action={restoreEvent}
                fields={{ id: event.id }}
                label="Restore event"
                title="Restore this event?"
                description="It goes back on sale and any held payout goes back on schedule."
                disabledReason={moderate ? undefined : noRole}
              />
            ) : (
              (event.status === 'published' || event.status === 'ended') && (
                <ActionDialog
                  action={suspendEvent}
                  fields={{ id: event.id }}
                  tone="danger"
                  label="Suspend event"
                  title="Suspend this event?"
                  description="Ticket sales stop, the event page shows as unavailable and its payout is held. The host is emailed your reason. Existing tickets stay valid unless you refund them."
                  disabledReason={moderate ? undefined : noRole}
                />
              )
            )}
            {preview && (
              <ActionDialog
                action={cancelEvent}
                fields={{ id: event.id }}
                tone="danger"
                label="Cancel and refund all"
                title="Cancel this event and refund everyone?"
                description={
                  <>
                    <span className="block">
                      <b className="text-white">{preview.refundOrders}</b> paid orders get <b className="text-white">{formatNaira(preview.refundAmount)}</b> back (service fees aren’t returned).{' '}
                      {preview.freeOrders > 0 && <>{preview.freeOrders} free orders are cancelled. </>}
                      All {preview.tickets} tickets stop working and every guest is emailed.
                    </span>
                    {preview.clawback > 0 && (
                      <span className="mt-2 block text-amber">
                        The payout already went to the host, so {formatNaira(preview.clawback)} is added to what they owe Velo.
                      </span>
                    )}
                    <span className="mt-2 block font-semibold text-[#ff8a8a]">This can’t be undone.</span>
                  </>
                }
                confirmLabel="Cancel event and refund"
                reasonPlaceholder="Why it’s cancelled. Guests see this in their email."
                disabledReason={can(admin.role, 'events.cancel') ? undefined : 'Only admins can cancel events.'}
              >
                <TextField label={`Type “${event.title}” to confirm`} name="confirm" required autoComplete="off" />
              </ActionDialog>
            )}
          </>
        }
      />

      {event.status === 'in_review' && (
        <p className="mb-4 rounded-xl border border-amber/25 bg-amber/10 px-4 py-3 text-sm text-amber">
          Waiting for review: {host?.kyc === 'verified' ? 'flagged for a manual check.' : 'the host isn’t verified yet, so their events need a look before going live.'}
        </p>
      )}
      {event.reviewNote && event.status === 'draft' && (
        <p className="mb-4 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80">
          <span className="font-semibold">Sent back to host:</span> {event.reviewNote}
        </p>
      )}
      {event.cancelledReason && (
        <p className="mb-4 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80">
          <span className="font-semibold">Cancelled:</span> {event.cancelledReason}
        </p>
      )}

      {event.suspendedReason && (
        <p className="mb-4 rounded-xl border border-[#ff6b6b]/25 bg-[#ff6b6b]/10 px-4 py-3 text-sm text-[#ffb0b0]">
          <span className="font-semibold">Suspended:</span> {event.suspendedReason}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title={`Orders (${orders.length})`} action={<Link href={`/orders?q=${encodeURIComponent(event.title)}`} className="text-xs font-semibold text-lime hover:underline">Open in orders</Link>} />
            {orders.length ? (
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead>Buyer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                  </tr>
                </TableHeader>
                <TableBody>
                  {orders.slice(0, 8).map((o) => (
                    <TableRow key={o.id}>
                      <TableCell>
                        <Link href={`/orders/${o.id}`} className="font-medium hover:text-lime">{o.buyerName}</Link>
                        <span className="block text-xs text-muted-foreground">{o.reference} · {timeAgo(o.createdAt)}</span>
                      </TableCell>
                      <TableCell><Status value={o.status} /></TableCell>
                      <TableCell className="text-right">{o.quantity}</TableCell>
                      <TableCell className="text-right">{formatNaira(o.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty title="No orders yet" />
            )}
          </Card>

          <Card>
            <CardHeader title={`Reports (${reports.length})`} />
            {reports.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {reports.map((r) => (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center gap-2"><Status value={r.status} /><span className="text-xs text-muted-foreground">{r.reporterName} · {timeAgo(r.createdAt)}</span></div>
                    <p className="mt-1.5 text-white/80">{r.detail}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No reports" />
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="px-5 py-2">
            <dl className="divide-y divide-white/[0.06]">
              <Field label="Host">{host ? <Link href={`/hosts/${host.id}`} className="hover:text-lime">{host.name}</Link> : '—'}</Field>
              <Field label="Host verification">{host ? <Status value={host.kyc} /> : '—'}</Field>
              <Field label="Tickets sold">{event.sold} of {event.capacity}</Field>
              <Field label="Ticket sales">{formatNaira(event.gross)}</Field>
              <Field label="Velo commission">{formatNaira(paidOrders.reduce((s, o) => s + o.commission, 0))}</Field>
              <Field label="Created">{formatDate(event.createdAt)}</Field>
              <Field label="Event ID"><code className="text-xs">{event.id}</code></Field>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Payout" />
            {payouts.length ? (
              payouts.map((p) => (
                <dl key={p.id} className="divide-y divide-white/[0.06] px-5 py-1">
                  <Field label="Status"><Status value={p.status} /></Field>
                  <Field label="Amount">{formatNaira(p.amount)}</Field>
                  <Field label={p.paidAt ? 'Paid' : 'Scheduled'}>{formatDateTime(p.paidAt ?? p.scheduledFor)}</Field>
                  <Field label="To">{p.bankLabel}</Field>
                </dl>
              ))
            ) : (
              <Empty title="No payout">Free and unsold events have nothing to pay out.</Empty>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
