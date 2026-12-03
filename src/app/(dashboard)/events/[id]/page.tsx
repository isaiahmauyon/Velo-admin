import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, Empty, Field, PageHeader, Status, TextField } from '@/components/ui-bits';
import { formatDate, formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { cancelEvent, restoreEvent, reviewEvent, setEventFeatured, suspendEvent } from '@/server/api-actions';
import { fetchCancelPreview, fetchEvent } from '@/server/api/events';
import { fetchEventOrders } from '@/server/api/orders';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { channelLabels } from '@/components/order-bits';
import { requireAdmin } from '@/server/auth';

const noRole = 'Your role can’t do this.';
const ON_SALE = ['published', 'live', 'scheduled'];

export async function generateMetadata({ params }: PageProps<'/events/[id]'>) {
  const data = await fetchEvent((await params).id).catch(() => null);
  return { title: data?.event.title ?? 'Event' };
}

export default async function EventPage({ params }: PageProps<'/events/[id]'>) {
  const admin = await requireAdmin();
  const data = await fetchEvent((await params).id);
  if (!data) notFound();
  const { event, host, orderCount, payouts, reports } = data;
  const moderate = can(admin.role, 'events.moderate');
  const feature = can(admin.role, 'events.feature');
  const review = can(admin.role, 'events.review');
  const mayCancel = can(admin.role, 'events.cancel');
  const onSale = ON_SALE.includes(event.status);
  const cancellable = onSale || event.status === 'suspended' || event.status === 'ended';
  // Cancel-preview needs events.cancel, so only ask when this admin could use it.
  const [preview, sales] = await Promise.all([
    cancellable && mayCancel ? fetchCancelPreview(event.id) : null,
    fetchEventOrders(event).catch(() => null),
  ]);
  const ticketTotal = sales?.orders.reduce((n, o) => n + (o.quantity ?? 0), 0) ?? 0;
  const subtitle = [event.category, event.startsAt && formatDate(event.startsAt), [event.venue, event.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ');

  return (
    <>
      <PageHeader
        back={{ href: '/events', label: 'Events' }}
        title={event.title}
        description={
          <>
            <Status value={event.status} /> {subtitle && <span className="ml-2">{subtitle}</span>}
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
            {(onSale || event.featured) && (
              <ActionDialog
                action={setEventFeatured}
                fields={{ id: event.id, featured: String(!event.featured) }}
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
              (onSale || event.status === 'ended') && (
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
            {cancellable && (
              <ActionDialog
                action={cancelEvent}
                // The nonce is made per page render; see cancelEvent for how it becomes the Idempotency-Key.
                fields={{ id: event.id, title: event.title, nonce: crypto.randomUUID() }}
                tone="danger"
                label="Cancel and refund all"
                title="Cancel this event and refund everyone?"
                description={
                  <>
                    {preview ? (
                      <span className="block">
                        <b className="text-white">{preview.refundOrders}</b> paid orders get <b className="text-white">{formatNaira(preview.refundAmount)}</b> back (service fees aren’t returned).{' '}
                        {!!preview.freeOrders && <>{preview.freeOrders} free orders are cancelled. </>}
                        All {preview.tickets} tickets stop working and every guest is emailed.
                      </span>
                    ) : (
                      <span className="block">Every paid order is refunded (service fees aren’t returned), every ticket stops working and every guest is emailed. The refund total couldn’t be loaded.</span>
                    )}
                    {!!preview?.clawback && (
                      <span className="mt-2 block text-amber">
                        The payout already went to the host, so {formatNaira(preview.clawback)} is added to what they owe Velo.
                      </span>
                    )}
                    <span className="mt-2 block font-semibold text-[#ff8a8a]">This can’t be undone.</span>
                  </>
                }
                confirmLabel="Cancel event and refund"
                reasonPlaceholder="Why it’s cancelled. Guests see this in their email."
                disabledReason={mayCancel ? undefined : 'Only admins can cancel events.'}
              >
                <TextField label={`Type “${event.title}” to confirm`} name="confirm" required autoComplete="off" />
              </ActionDialog>
            )}
          </>
        }
      />

      {event.status === 'in_review' && (
        <p className="mb-4 rounded-xl border border-amber/25 bg-amber/10 px-4 py-3 text-sm text-amber">
          Waiting for review
          {host?.kyc === 'verified' ? ': flagged for a manual check.' : host?.kyc ? ': the host isn’t verified yet, so their events need a look before going live.' : '.'}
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
            <CardHeader
              title={sales ? `Buyers (${sales.orders.length} ${sales.orders.length === 1 ? 'order' : 'orders'}${ticketTotal ? `, ${ticketTotal} ${ticketTotal === 1 ? 'ticket' : 'tickets'}` : ''})` : 'Buyers'}
            />
            {!sales ? (
              <Empty title="Couldn’t load orders">Refresh the page to try again.</Empty>
            ) : sales.orders.length ? (
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead>Buyer</TableHead>
                    <TableHead>Order</TableHead>
                    <TableHead className="text-right">Tickets</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </tr>
                </TableHeader>
                <TableBody>
                  {sales.orders.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell>
                        {o.buyerId ? (
                          <Link href={`/users/${o.buyerId}`} className="font-medium hover:text-lime">{o.buyerName ?? o.buyerEmail ?? 'Buyer'}</Link>
                        ) : (
                          <span className="font-medium">{o.buyerName ?? '—'}</span>
                        )}
                        {o.buyerEmail && <span className="block text-xs text-muted-foreground">{o.buyerEmail}</span>}
                      </TableCell>
                      <TableCell>
                        <Link href={`/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-lime">{o.reference}</Link>
                        <span className="block text-xs text-muted-foreground">
                          {[o.createdAt && formatDateTime(o.createdAt), o.channel && (channelLabels[o.channel] ?? o.channel)].filter(Boolean).join(' · ')}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{o.quantity ?? '—'}</TableCell>
                      <TableCell><Status value={o.status} /></TableCell>
                      <TableCell className="text-right tabular-nums">{o.total !== undefined ? formatNaira(o.total) : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty title="No orders yet">
                {orderCount ? `The event has ${orderCount} orders, but the search didn’t return them. ` : 'Nobody has bought or booked a ticket. '}
                Free RSVP tickets without an order don’t show here.
              </Empty>
            )}
            {sales?.partial && (
              <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-muted-foreground">
                Showing the first {sales.orders.length}.{' '}
                <Link href={`/orders?q=${encodeURIComponent(event.title)}`} className="font-semibold text-lime hover:underline">See all in Orders</Link>
              </p>
            )}
          </Card>

          <Card>
            <CardHeader title={`Reports (${reports.length})`} />
            {reports.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {reports.map((r) => (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center gap-2">
                      <Status value={r.status} />
                      <span className="text-xs text-muted-foreground">{[r.reporterName, r.createdAt && timeAgo(r.createdAt)].filter(Boolean).join(' · ')}</span>
                    </div>
                    {r.detail && <p className="mt-1.5 text-white/80">{r.detail}</p>}
                    {r.resolution && <p className="mt-1 text-xs text-muted-foreground">{r.resolution}</p>}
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
              <Field label="Host">{host?.id ? <Link href={`/hosts/${host.id}`} className="hover:text-lime">{host.name ?? 'Host'}</Link> : (host?.name ?? '—')}</Field>
              {host?.email && <Field label="Host email">{host.email}</Field>}
              {host?.kyc && <Field label="Host verification"><Status value={host.kyc} /></Field>}
              {orderCount !== undefined && <Field label="Orders"><Link href={`/orders?q=${encodeURIComponent(event.title)}`} className="hover:text-lime">{orderCount}</Link></Field>}
              {event.sold !== undefined && <Field label="Tickets sold">{event.capacity !== undefined ? `${event.sold} of ${event.capacity}` : event.sold}</Field>}
              {event.gross !== undefined && <Field label="Ticket sales">{formatNaira(event.gross)}</Field>}
              {event.commission !== undefined && <Field label="Velo commission">{formatNaira(event.commission)}</Field>}
              {event.createdAt && <Field label="Created">{formatDate(event.createdAt)}</Field>}
              <Field label="Event ID"><code className="text-xs">{event.id}</code></Field>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Payout" />
            {payouts.length ? (
              payouts.map((p) => {
                const when = p.paidAt ?? p.scheduledFor;
                return (
                  <dl key={p.id} className="divide-y divide-white/[0.06] px-5 py-1">
                    <Field label="Status"><Status value={p.status} /></Field>
                    <Field label="Amount">{formatNaira(p.amount)}</Field>
                    {when && <Field label={p.paidAt ? 'Paid' : 'Scheduled'}>{formatDateTime(when)}</Field>}
                    {p.bankLabel && <Field label="To">{p.bankLabel}</Field>}
                    {(p.holdReason || p.failureReason) && <Field label={p.failureReason ? 'Failed' : 'Held'}>{p.failureReason ?? p.holdReason}</Field>}
                  </dl>
                );
              })
            ) : (
              <Empty title="No payout">Free and unsold events have nothing to pay out.</Empty>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
