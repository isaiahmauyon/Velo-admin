import { refundBadge } from '@/server/api/mappers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { RefundSummary, channelLabels } from '@/components/order-bits';
import { EmailsCard, NotesCard } from '@/components/staff-panels';
import { Card, CardHeader, Empty, Field, PageHeader, Pill, Status, TextField } from '@/components/ui-bits';
import { formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { addNote, changeOrderEmail, declineRefund, manualRefund, refundOrder, renameTicket, resendTickets, transferTicket, unblockEmail, verifyPayment } from '@/server/api-actions';
import type { ScanView, TicketView } from '@/server/api/mappers';
import { fetchOrder } from '@/server/api/orders';
import { fetchNotes, fetchOrderEmails } from '@/server/api/staff-panels';
import { requireAdmin } from '@/server/auth';

const scanResult: Record<string, readonly ['green' | 'amber' | 'red', string]> = {
  admitted: ['green', 'Let in'],
  already_used: ['amber', 'Already used'],
  void: ['red', 'Void ticket'],
  wrong_event: ['red', 'Wrong event'],
};

export async function generateMetadata({ params }: PageProps<'/orders/[id]'>) {
  const data = await fetchOrder((await params).id).catch(() => null);
  return { title: data?.order.reference ?? 'Order' };
}

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  const admin = await requireAdmin();
  const data = await fetchOrder((await params).id);
  if (!data) notFound();
  const { order, tickets, scans, disputes } = data;
  const [notes, mail] = await Promise.all([fetchNotes('order', order.id), fetchOrderEmails(order.id, order.buyerEmail)]);
  const support = can(admin.role, 'orders.support') ? undefined : 'Your role can’t do this.';
  const refund = can(admin.role, 'orders.refund') ? undefined : 'Only finance and admins can refund.';
  const payments = can(admin.role, 'payments.manage') ? undefined : 'Only finance and admins can do this.';
  const active = order.status === 'paid' || order.status === 'free' || order.status === 'refund_requested';
  const quantity = order.quantity ?? tickets.length;

  // Door scans come as one list for the order; put each under its ticket when the scan says which.
  const scansFor = (t: TicketView) => scans.filter((s) => (s.ticketId && s.ticketId === t.id) || (s.ticketCode && s.ticketCode === t.code));
  const unmatched = scans.filter((s) => !tickets.some((t) => scansFor(t).includes(s)));

  return (
    <>
      <PageHeader
        back={{ href: '/orders', label: 'Orders' }}
        title={order.reference}
        description={
          <>
            <Status value={order.status} />{' '}
            <span className="ml-2">
              {quantity > 0 && <>{quantity} ticket{quantity > 1 ? 's' : ''}</>}
              {order.eventTitle && (
                <>
                  {quantity > 0 ? ' for ' : ''}
                  {order.eventId ? (
                    <Link href={`/events/${order.eventId}`} className="font-semibold text-white hover:text-lime">
                      {order.eventTitle}
                    </Link>
                  ) : (
                    <span className="font-semibold text-white">{order.eventTitle}</span>
                  )}
                </>
              )}
            </span>
          </>
        }
        actions={
          <>
            {order.status === 'awaiting_payment' && (
              <ActionDialog
                action={verifyPayment}
                fields={{ id: order.id }}
                tone="outline"
                label="Check payment"
                title="Ask the payment provider if this was paid?"
                description="If the provider confirms a successful charge, Velo issues the tickets and emails them to the buyer. If not, nothing changes."
                reason="none"
                confirmLabel="Check"
                disabledReason={payments}
              />
            )}
            {active && (
              <ActionDialog
                action={resendTickets}
                fields={{ id: order.id, email: order.buyerEmail ?? '' }}
                tone="outline"
                label="Resend tickets"
                title="Email the tickets again?"
                description={order.buyerEmail ? `Tickets and the receipt go to ${order.buyerEmail}. Ask them to check spam first.` : 'Tickets and the receipt go to the buyer’s email. Ask them to check spam first.'}
                reason="none"
                confirmLabel="Send"
                disabledReason={support}
              />
            )}
            {order.status === 'refund_requested' && (
              <ActionDialog
                action={declineRefund}
                fields={{ id: order.id }}
                tone="outline"
                label="Decline refund"
                title="Decline this refund request?"
                description="The order stays paid. The buyer is emailed your reason."
                disabledReason={refund}
              />
            )}
            {(order.status === 'paid' || order.status === 'refund_requested') && (
              <ActionDialog
                action={refundOrder}
                // The nonce is made per render and becomes the Idempotency-Key (see api-actions).
                fields={{ id: order.id, nonce: crypto.randomUUID() }}
                tone="danger"
                label="Refund"
                title={`Refund ${order.reference}?`}
                description={<RefundSummary order={order} />}
                disabledReason={refund}
              />
            )}
          </>
        }
      />

      {order.refundStatus === 'failed' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#ff6b6b]/25 bg-[#ff6b6b]/10 px-4 py-3 text-sm text-[#ffb0b0]">
          <span className="flex-1">
            <span className="font-semibold">Refund failed{order.refundFailureReason ? ':' : '.'}</span> {order.refundFailureReason}
          </span>
          <ActionDialog
            action={manualRefund}
            fields={{ id: order.id }}
            tone="outline"
            label="Paid by transfer"
            title="Mark as paid back by bank transfer?"
            description="Use this after finance has sent the money to the buyer’s bank account by hand."
            reasonPlaceholder="Transfer reference and date"
            disabledReason={payments}
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title={`Tickets (${tickets.length})`} action={order.lastEmailedAt ? <span className="text-xs text-muted-foreground">Last emailed {timeAgo(order.lastEmailedAt)}</span> : undefined} />
            {tickets.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {tickets.map((t) => (
                  <li key={t.code} className="px-5 py-4">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <code className="text-sm font-semibold">{t.code}</code>
                          <Status value={t.status} />
                          {t.tierName && <Pill tone="gray">{t.tierName}</Pill>}
                        </p>
                        {(t.attendeeName || t.attendeeEmail) && (
                          <p className="mt-1 text-sm">
                            {t.attendeeName}
                            {t.attendeeEmail && <span className="text-muted-foreground">{t.attendeeName ? ' · ' : ''}{t.attendeeEmail}</span>}
                          </p>
                        )}
                        {t.replacedCode && <p className="mt-0.5 text-xs text-muted-foreground">Replaces {t.replacedCode}, which no longer works.</p>}
                      </div>
                      {t.status === 'valid' && (
                        <span className="flex gap-1.5">
                          <ActionDialog
                            action={renameTicket}
                            fields={{ id: order.id, code: t.code }}
                            tone="outline"
                            label="Fix name"
                            title="Fix the name on this ticket"
                            description="For typos and nicknames. The code stays the same, so the guest can keep using the ticket they have."
                            reason="none"
                            confirmLabel="Save name"
                            disabledReason={support}
                          >
                            <TextField label="Guest’s full name" name="name" defaultValue={t.attendeeName} required />
                          </ActionDialog>
                          <ActionDialog
                            action={transferTicket}
                            fields={{ id: order.id, code: t.code }}
                            tone="outline"
                            label="Give to someone else"
                            title="Move this ticket to another guest"
                            description="They get a new ticket code by email. The old code stops working at the door straight away."
                            confirmLabel="Move ticket"
                            reasonPlaceholder="Who asked for this, and how you checked it was them"
                            disabledReason={support}
                          >
                            <TextField label="New guest’s full name" name="name" required />
                            <TextField label="New guest’s email" name="email" type="email" required />
                          </ActionDialog>
                        </span>
                      )}
                    </div>
                    <Scans scans={scansFor(t)} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No tickets on this order" />
            )}
            {unmatched.length > 0 && (
              <div className="border-t border-white/[0.06] px-5 py-4">
                <p className="text-xs font-semibold text-muted-foreground">Door scans</p>
                <Scans scans={unmatched} showCode />
              </div>
            )}
          </Card>

          {disputes.length > 0 && (
            <Card>
              <CardHeader title="Chargebacks" />
              <ul className="divide-y divide-white/[0.06] text-sm">
                {disputes.map((d) => (
                  <li key={d.id} className="px-5 py-3">
                    <Status value={d.status} /> <span className="ml-1 font-semibold">Chargeback</span>
                    {d.amount !== undefined && <span className="ml-1">{formatNaira(d.amount)}</span>}
                    {d.reason && <span className="text-muted-foreground"> · {d.reason}</span>}
                    {d.dueBy && d.status === 'open' && <span className="text-muted-foreground"> · answer by {formatDateTime(d.dueBy)}</span>}
                    <Link href="/payments#disputes" className="ml-2 text-xs font-semibold text-lime hover:underline">Open in payment checks</Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="px-5 py-2">
            <dl className="divide-y divide-white/[0.06]">
              <Field label="Buyer">
                {order.buyerId ? <Link href={`/users/${order.buyerId}`} className="hover:text-lime">{order.buyerName ?? 'Open account'}</Link> : (order.buyerName ?? '—')}
              </Field>
              <Field label="Email">
                <span className="flex flex-col items-end gap-1.5">
                  <span className="break-all">{order.buyerEmail ?? '—'}</span>
                  <ActionDialog
                    action={changeOrderEmail}
                    fields={{ id: order.id }}
                    tone="outline"
                    label="Change"
                    title="Change the email on this order"
                    description="For typos, like gmial.com. Tickets on this order that went to the old address move to the new one, and Velo sends them there straight away."
                    confirmLabel={active ? 'Change and resend' : 'Change email'}
                    reasonPlaceholder="How the buyer confirmed the right address"
                    disabledReason={support}
                  >
                    <TextField label="Correct email" name="email" type="email" defaultValue={order.buyerEmail} required />
                  </ActionDialog>
                </span>
              </Field>
              {order.createdAt && <Field label="Bought">{formatDateTime(order.createdAt)}</Field>}
              {order.paidAt && order.paidAt !== order.createdAt && <Field label="Paid">{formatDateTime(order.paidAt)}</Field>}
              <Field label="Paid with">{order.channel ? (channelLabels[order.channel] ?? order.channel) : order.status === 'free' ? 'Free' : '—'}</Field>
              {order.subtotal !== undefined && <Field label="Tickets">{formatNaira(order.subtotal)}</Field>}
              {order.fee !== undefined && <Field label="Service fee">{formatNaira(order.fee)}</Field>}
              {order.total !== undefined && <Field label="Total charged">{formatNaira(order.total)}</Field>}
              {order.commission !== undefined && <Field label="Velo commission">{formatNaira(order.commission)}</Field>}
              {order.payout !== undefined && <Field label="Host gets">{formatNaira(order.payout)}</Field>}
              {!!order.refunded && <Field label="Refunded amount">{formatNaira(order.refunded)}</Field>}
              {order.refundedAt && <Field label="Refunded">{formatDateTime(order.refundedAt)}</Field>}
              {refundBadge(order.refundStatus) && <Field label="Refund status"><Status value={refundBadge(order.refundStatus)!} /></Field>}
              {order.refundReason && <Field label="Refund reason">{order.refundReason}</Field>}
              <Field label="Order ID"><code className="text-xs">{order.id}</code></Field>
            </dl>
          </Card>
          {order.event && (order.event.startsAt || order.event.venue) && (
            <Card className="px-5 py-2">
              <dl className="divide-y divide-white/[0.06]">
                <Field label="Event"><Status value={order.event.status} /></Field>
                {order.event.startsAt && <Field label="Starts">{formatDateTime(order.event.startsAt)}</Field>}
                {order.event.venue && <Field label="Venue">{order.event.venue}</Field>}
              </dl>
            </Card>
          )}
          <NotesCard admin={admin} notes={notes} targetType="order" targetId={order.id} save={addNote} />
          {mail && <EmailsCard admin={admin} emails={mail.emails} suppressed={mail.suppressed} unblock={unblockEmail} viewAllHref={`/emails?orderId=${order.id}`} />}
        </div>
      </div>
    </>
  );
}

function Scans({ scans, showCode }: { scans: ScanView[]; showCode?: boolean }) {
  if (!scans.length) return null;
  return (
    <ul className="mt-3 space-y-1 rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
      {scans.map((s, i) => {
        const [tone, label] = scanResult[s.result] ?? (['amber', s.result.replace(/_/g, ' ')] as const);
        return (
          <li key={`${s.at ?? ''}-${s.result}-${i}`} className="flex flex-wrap items-center gap-2">
            <Pill tone={tone}>{label}</Pill>
            <span className="text-muted-foreground">{[showCode && s.ticketCode, s.at && formatDateTime(s.at), s.gate, s.scannedBy].filter(Boolean).join(' · ')}</span>
          </li>
        );
      })}
    </ul>
  );
}
