import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, Empty, Field, PageHeader, Pagination, Status, TextField, num, str } from '@/components/ui-bits';
import { formatDate, formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { cancelEvent, restoreEvent, reviewEvent, setEventFeatured, suspendEvent } from '@/server/api-actions';
import { fetchCancelPreview, fetchEvent, fetchEventAttendees } from '@/server/api/events';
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

export default async function EventPage({ params, searchParams }: PageProps<'/events/[id]'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  // The attendee list pages and searches on its own params, so the rest of the page stays put.
  const attendeeQuery = str(sp.aq);
  const attendeePage = num(sp.ap);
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
  const [preview, sales, attendees] = await Promise.all([
    cancellable && mayCancel ? fetchCancelPreview(event.id) : null,
    fetchEventOrders(event.id).catch(() => null),
    fetchEventAttendees(event.id, { q: attendeeQuery, page: attendeePage }).catch(() => null),
  ]);
  const ordersHref = `/orders?eventId=${event.id}`;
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
              title={sales ? `Buyers (${sales.total} ${sales.total === 1 ? 'order' : 'orders'})` : 'Buyers'}
              action={sales && sales.total > 0 && <Link href={ordersHref} className="text-xs font-semibold text-lime hover:underline">All orders</Link>}
            />
            {!sales ? (
              <Empty title="Couldn’t load orders">Refresh the page to try again.</Empty>
            ) : sales.items.length ? (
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
                  {sales.items.map((o) => (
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
              <Empty title="No orders yet">Nobody has bought a ticket. Free RSVPs are under Attendees.</Empty>
            )}
            {sales && sales.total > sales.items.length && (
              <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-muted-foreground">
                Showing the latest {sales.items.length}.{' '}
                <Link href={ordersHref} className="font-semibold text-lime hover:underline">See all {sales.total} in Orders</Link>
              </p>
            )}
          </Card>

          <Card>
            <div id="attendees" className="scroll-mt-6" />
            <CardHeader title={attendees ? `Attendees (${attendees.total})` : 'Attendees'} />
            <form action="#attendees" className="flex gap-2 px-5 pt-4" role="search">
              <input
                name="aq"
                defaultValue={attendeeQuery}
                placeholder="Search by name, email or ticket code"
                aria-label="Search attendees"
                className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-[#111113] px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
              />
              <button type="submit" className="h-9 rounded-xl bg-white/[0.08] px-4 text-sm font-semibold hover:bg-white/[0.12]">Search</button>
            </form>
            {!attendees ? (
              <Empty title="Couldn’t load attendees">Refresh the page to try again.</Empty>
            ) : attendees.items.length ? (
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead>Guest</TableHead>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Checked in</TableHead>
                  </tr>
                </TableHeader>
                <TableBody>
                  {attendees.items.map((a) => (
                    <TableRow key={a.ticketId}>
                      <TableCell>
                        {a.userId ? (
                          <Link href={`/users/${a.userId}`} className="font-medium hover:text-lime">{a.name ?? a.email ?? 'Guest'}</Link>
                        ) : (
                          <span className="font-medium">{a.name ?? '—'}</span>
                        )}
                        {a.email && <span className="block text-xs text-muted-foreground">{a.email}</span>}
                      </TableCell>
                      <TableCell>
                        {a.code && <code className="text-xs font-semibold">{a.code}</code>}
                        <span className="block text-xs text-muted-foreground">
                          {[a.tier, a.orderId ? null : 'RSVP', a.registeredAt && formatDateTime(a.registeredAt)].filter(Boolean).join(' · ')}
                        </span>
                        {a.orderId && (
                          <Link href={`/orders/${a.orderId}`} className="block font-mono text-xs text-muted-foreground hover:text-lime">{a.orderReference ?? 'Order'}</Link>
                        )}
                      </TableCell>
                      <TableCell><Status value={a.status} /></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{a.checkedInAt ? formatDateTime(a.checkedInAt) : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty title={attendeeQuery ? 'No attendees match' : 'No attendees yet'}>{attendeeQuery ? 'Try a name, email or the full ticket code.' : 'Paid tickets and free RSVPs both show here.'}</Empty>
            )}
            {attendees && attendees.pages > 1 && (
              <Pagination page={attendees.page} pages={attendees.pages} total={attendees.total} params={{ aq: attendeeQuery }} pageParam="ap" hash="attendees" />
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
              {orderCount !== undefined && <Field label="Orders"><Link href={ordersHref} className="hover:text-lime">{orderCount}</Link></Field>}
              {event.sold !== undefined && <Field label="Tickets sold">{event.capacity !== undefined ? `${event.sold} of ${event.capacity}` : event.sold}</Field>}
              {event.gross !== undefined && <Field label="Ticket sales">{formatNaira(event.gross)}</Field>}
              {event.commission !== undefined && <Field label="Velo commission">{formatNaira(event.commission)}</Field>}
              {event.createdAt && <Field label="Created">{formatDate(event.createdAt)}</Field>}
              <Field label="Event ID"><code className="text-xs">{event.id}</code></Field>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Payout" action={payouts.length > 0 && <Link href={`/payouts?eventId=${event.id}`} className="text-xs font-semibold text-lime hover:underline">In payouts</Link>} />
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
