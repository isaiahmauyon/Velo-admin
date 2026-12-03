import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNaira } from '@/lib/format';
import { can } from '@/lib/permissions';
import { declineRefund, refundOrder } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { listOrders } from '@/server/queries';

export const metadata: Metadata = { title: 'Orders' };

const channel = { card: 'Card', bank_transfer: 'Transfer', ussd: 'USSD', free: '—' } as const;

export default async function OrdersPage({ searchParams }: PageProps<'/orders'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, ['paid', 'free', 'refund_requested', 'refunded'] as const);
  const result = listOrders({ q, status, page: num(sp.page) });
  const noRole = can(admin.role, 'orders.refund') ? undefined : 'Only finance and owners can refund.';

  return (
    <>
      <PageHeader title="Orders" description="Every ticket purchase. Refunds go back through Paystack; the buyer keeps paying the service fee, and the host’s payout drops by their share." />
      <Filters
        q={q}
        placeholder="Search by reference, ticket code, buyer or event"
        selects={[{ name: 'status', value: status, label: 'Status', options: [['refund_requested', 'Refund requested'], ['paid', 'Paid'], ['free', 'Free'], ['refunded', 'Refunded']] }]}
      />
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
                <TableHead className="text-right">Actions</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link href={`/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-lime">{o.reference}</Link>
                    <Link href={`/events/${o.eventId}`} className="block max-w-56 truncate text-xs text-muted-foreground hover:text-lime">{o.eventTitle}</Link>
                    <span className="block text-xs text-muted-foreground">{formatDateTime(o.createdAt)} · {o.quantity}× · {channel[o.channel]}</span>
                  </TableCell>
                  <TableCell>
                    <Link href={`/users/${o.buyerId}`} className="font-medium hover:text-lime">{o.buyerName}</Link>
                    <span className="block text-xs text-muted-foreground">{o.buyerEmail}</span>
                  </TableCell>
                  <TableCell>
                    <Status value={o.status} />
                    {o.refundReason && <span className="mt-1 block max-w-48 text-xs text-muted-foreground">“{o.refundReason}”</span>}
                  </TableCell>
                  <TableCell className="text-right">{formatNaira(o.total)}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{formatNaira(o.commission)}</TableCell>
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
                          fields={{ id: o.id }}
                          tone={o.status === 'refund_requested' ? 'default' : 'outline'}
                          label="Refund"
                          title={`Refund ${o.reference}?`}
                          description={
                            <>
                              <b className="text-white">{formatNaira(o.subtotal)}</b> goes back to {o.buyerName} (the {formatNaira(o.fee)} service fee isn’t returned). Their {o.quantity} ticket{o.quantity > 1 ? 's stop' : ' stops'} working, and the host’s payout drops by {formatNaira(o.payout)}. This can’t be undone.
                            </>
                          }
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
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, status }} />
      </Card>
    </>
  );
}
