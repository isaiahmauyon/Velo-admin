import { refundBadge } from '@/server/api/mappers';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { RefundSummary, channelLabels } from '@/components/order-bits';
import { ActiveFilters, Card, DownloadLink, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, queryString, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNaira } from '@/lib/format';
import { can } from '@/lib/permissions';
import { declineRefund, refundOrder } from '@/server/api-actions';
import type { OrderView } from '@/server/api/mappers';
import { fetchOrders, fetchTicket, looksLikeTicketCode } from '@/server/api/orders';
import { isUuid, type AdminPage } from '@/server/api/raw';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Orders' };

export default async function OrdersPage({ searchParams }: PageProps<'/orders'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, ['paid', 'free', 'refund_requested', 'refund_failed', 'refunded'] as const);
  const page = num(sp.page);
  // Set by links from an event (its orders) or a user (what they bought).
  const eventId = isUuid(str(sp.eventId)) ? str(sp.eventId) : undefined;
  const userId = isUuid(str(sp.userId)) ? str(sp.userId) : undefined;
  const filters = { q, status, eventId, userId };
  // Something shaped like a ticket code also goes to GET /tickets/{code}. If it isn't a ticket,
  // the normal search (run alongside) is what shows.
  const tryTicket = looksLikeTicketCode(q) && !status && !eventId && !userId && page <= 1;
  const [ticket, found] = await Promise.all([tryTicket ? fetchTicket(q) : null, fetchOrders({ ...filters, page })]);
  const result: AdminPage<OrderView> = ticket?.kind === 'order' ? { items: [ticket.detail.order], total: 1, page: 1, pages: 1 } : found;
  const noRole = can(admin.role, 'orders.refund') ? undefined : 'Only finance and admins can refund.';
  // Names for the filter chips, from the rows when there are any.
  const eventTitle = eventId ? found.items.find((o) => o.eventId === eventId)?.eventTitle : undefined;
  const buyer = userId ? found.items.find((o) => o.buyerId === userId) : undefined;

  return (
    <>
      <PageHeader
        title="Orders"
        description="Every ticket purchase. Refunds go back through the payment provider; the buyer keeps paying the service fee, and the host’s payout drops by their share."
        actions={<DownloadLink href={`/api/orders/export${queryString(filters)}`}>Export CSV</DownloadLink>}
      />
      <Filters
        q={q}
        placeholder="Search by reference, ticket code, buyer or event"
        hidden={{ eventId, userId }}
        selects={[{ name: 'status', value: status, label: 'Status', options: [['refund_requested', 'Refund requested'], ['refund_failed', 'Refund failed'], ['paid', 'Paid'], ['free', 'Free'], ['refunded', 'Refunded']] }]}
      />
      <ActiveFilters
        params={filters}
        chips={[
          { name: 'eventId', label: <>Event: <Link href={`/events/${eventId}`} className="font-semibold hover:text-lime">{eventTitle ?? 'this event'}</Link></> },
          { name: 'userId', label: <>Buyer: <Link href={`/users/${userId}`} className="font-semibold hover:text-lime">{buyer?.buyerName ?? buyer?.buyerEmail ?? 'this person'}</Link></> },
        ]}
      />
      {ticket?.kind === 'order' && (
        <p className="mb-4 rounded-xl border border-lime/25 bg-lime/[0.06] px-4 py-3 text-sm">
          Ticket <code className="font-semibold">{ticket.code.toUpperCase()}</code> is on this order.
        </p>
      )}
      {ticket?.kind === 'ticket' && (
        <p className="mb-4 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm">
          Ticket <code className="font-semibold">{ticket.code.toUpperCase()}</code> is a free or RSVP ticket, so there’s no order.
          {ticket.eventId && (
            <>
              {' '}
              <Link href={`/events/${ticket.eventId}`} className="font-semibold text-lime hover:underline">Open the event</Link>
            </>
          )}
        </p>
      )}
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Order</TableHead>
                <TableHead>Buyer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Velo</TableHead>
                <TableHead className="text-right">Host gets</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link href={`/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-lime">{o.reference}</Link>
                    {o.eventTitle &&
                      (o.eventId ? (
                        <Link href={`/events/${o.eventId}`} className="block max-w-56 truncate text-xs text-muted-foreground hover:text-lime">{o.eventTitle}</Link>
                      ) : (
                        <span className="block max-w-56 truncate text-xs text-muted-foreground">{o.eventTitle}</span>
                      ))}
                    <span className="block text-xs text-muted-foreground">
                      {[o.createdAt && formatDateTime(o.createdAt), o.quantity !== undefined && `${o.quantity}×`, o.channel && (channelLabels[o.channel] ?? o.channel)].filter(Boolean).join(' · ')}
                    </span>
                  </TableCell>
                  <TableCell>
                    {o.buyerId ? (
                      <Link href={`/users/${o.buyerId}`} className="font-medium hover:text-lime">{o.buyerName ?? o.buyerEmail ?? 'Buyer'}</Link>
                    ) : (
                      <span className="font-medium">{o.buyerName ?? '—'}</span>
                    )}
                    {o.buyerEmail && <span className="block text-xs text-muted-foreground">{o.buyerEmail}</span>}
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Status value={o.status} />
                      {/* A ticket refund leaves the order paid; the refund's own stage shows beside it. */}
                      {refundBadge(o.refundStatus) && refundBadge(o.refundStatus) !== o.status && <Status value={refundBadge(o.refundStatus)!} />}
                    </span>
                    {o.refundReason && <span className="mt-1 block max-w-48 text-xs text-muted-foreground">“{o.refundReason}”</span>}
                    {o.refundStatus === 'failed' && o.refundFailureReason && (
                      <span className="mt-1 block max-w-48 text-xs text-[#ff8a8a]">{o.refundFailureReason}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {o.total !== undefined ? formatNaira(o.total) : '—'}
                    {!!o.fee && <span className="block text-xs text-muted-foreground">incl. {formatNaira(o.fee)} fee</span>}
                    {!!o.refunded && <span className="block text-xs text-muted-foreground">{formatNaira(o.refunded)} refunded</span>}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">{o.commission !== undefined ? formatNaira(o.commission) : '—'}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{o.payout !== undefined ? formatNaira(o.payout) : '—'}</TableCell>
                  <TableCell className="text-right">
                    {(o.status === 'paid' || o.status === 'refund_requested') && (
                      <span className="inline-flex gap-1.5">
                        {o.status === 'refund_requested' && (
                          <ActionDialog
                            action={declineRefund}
                            fields={{ id: o.id }}
                            tone="outline"
                            label="Decline"
                            title="Decline this refund request?"
                            description="The order stays paid. The buyer is emailed your reason."
                            reasonPlaceholder="Why it isn’t eligible, in words the buyer will understand"
                            disabledReason={noRole}
                          />
                        )}
                        <ActionDialog
                          action={refundOrder}
                          // The nonce is made per render and becomes the Idempotency-Key (see api-actions).
                          fields={{ id: o.id, nonce: crypto.randomUUID() }}
                          tone={o.status === 'refund_requested' ? 'default' : 'outline'}
                          label="Refund"
                          title={`Refund ${o.reference}?`}
                          description={<RefundSummary order={o} />}
                          confirmLabel="Refund"
                          disabledReason={noRole}
                        />
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No orders match">Try a different search or status.</Empty>
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={filters} />
      </Card>
    </>
  );
}
