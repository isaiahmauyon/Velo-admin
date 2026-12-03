import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, Empty, Field, PageHeader, Pill, Status, TextField } from '@/components/ui-bits';
import { formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { EmailsCard, NotesCard } from '@/components/staff-panels';
import { changeOrderEmail, declineRefund, refundOrder, renameTicket, resendTickets, retryRefund, transferTicket } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { getOrder } from '@/server/queries';

const channel = { card: 'Card', bank_transfer: 'Bank transfer', ussd: 'USSD', free: 'Free' } as const;
const scanResult = {
  admitted: ['green', 'Let in'],
  already_used: ['amber', 'Already used'],
  void: ['red', 'Void ticket'],
  wrong_event: ['red', 'Wrong event'],
} as const;

export async function generateMetadata({ params }: PageProps<'/orders/[id]'>) {
  return { title: getOrder((await params).id)?.order.reference ?? 'Order' };
}

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  const admin = await requireAdmin();
  const data = getOrder((await params).id);
  if (!data) notFound();
  const { order, event, disputes, webhooks, notes, emails, suppressed } = data;
  const support = can(admin.role, 'orders.support') ? undefined : 'Your role can’t do this.';
  const refund = can(admin.role, 'orders.refund') ? undefined : 'Only finance and admins can refund.';
  const active = order.status !== 'refunded' && order.status !== 'cancelled';

  return (
    <>
      <PageHeader
        back={{ href: '/orders', label: 'Orders' }}
        title={order.reference}
        description={
          <>
            <Status value={order.status} />{' '}
            <span className="ml-2">
              {order.quantity} ticket{order.quantity > 1 ? 's' : ''} for{' '}
              <Link href={`/events/${order.eventId}`} className="font-semibold text-white hover:text-lime">
                {order.eventTitle}
              </Link>
            </span>
          </>
        }
        actions={
          <>
            {active && (
              <ActionDialog
                action={resendTickets}
                fields={{ id: order.id }}
                tone="outline"
                label="Resend tickets"
                title="Email the tickets again?"
                description={`Tickets and the receipt go to ${order.buyerEmail}. Ask them to check spam first.`}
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
                fields={{ id: order.id }}
                tone="danger"
                label="Refund"
                title={`Refund ${order.reference}?`}
                description={<><b className="text-white">{formatNaira(order.subtotal)}</b> goes back to {order.buyerName} (the {formatNaira(order.fee)} service fee isn’t returned) and all {order.quantity} tickets stop working. This can’t be undone.</>}
                disabledReason={refund}
              />
            )}
          </>
        }
      />

      {order.refundStatus === 'failed' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#ff6b6b]/25 bg-[#ff6b6b]/10 px-4 py-3 text-sm text-[#ffb0b0]">
          <span className="flex-1">
            <span className="font-semibold">Refund failed:</span> {order.refundFailureReason}
          </span>
          <RefundFixes id={order.id} disabledReason={can(admin.role, 'payments.manage') ? undefined : 'Only finance and admins can do this.'} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title={`Tickets (${order.tickets.length})`} action={order.lastEmailedAt ? <span className="text-xs text-muted-foreground">Last emailed {timeAgo(order.lastEmailedAt)}</span> : undefined} />
            <ul className="divide-y divide-white/[0.06]">
              {order.tickets.map((t) => (
                <li key={t.code} className="px-5 py-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <code className="text-sm font-semibold">{t.code}</code>
                        <Status value={t.status} />
                        <Pill tone="gray">{t.tierName}</Pill>
                      </p>
                      <p className="mt-1 text-sm">
                        {t.attendeeName} <span className="text-muted-foreground">· {t.attendeeEmail}</span>
                      </p>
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
                  {t.scans.length > 0 && (
                    <ul className="mt-3 space-y-1 rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
                      {t.scans.map((s) => (
                        <li key={s.at + s.result} className="flex flex-wrap items-center gap-2">
                          <Pill tone={scanResult[s.result][0]}>{scanResult[s.result][1]}</Pill>
                          <span className="text-muted-foreground">
                            {formatDateTime(s.at)} · {s.gate} · {s.scannedBy}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          {(disputes.length > 0 || webhooks.length > 0) && (
            <Card>
              <CardHeader title="Payment events" />
              <ul className="divide-y divide-white/[0.06] text-sm">
                {disputes.map((d) => (
                  <li key={d.id} className="px-5 py-3">
                    <Status value={d.status} /> <span className="ml-1 font-semibold">Chargeback</span>
                    <span className="text-muted-foreground"> · {d.reason}</span>
                    <Link href="/payments" className="ml-2 text-xs font-semibold text-lime hover:underline">Open in payment checks</Link>
                  </li>
                ))}
                {webhooks.map((w) => (
                  <li key={w.id} className="px-5 py-3">
                    <code className="text-xs">{w.event}</code> <Status value={w.status} />
                    <span className="ml-2 text-xs text-muted-foreground">{formatDateTime(w.receivedAt)}</span>
                    {w.error && <span className="mt-1 block text-xs text-[#ff8a8a]">{w.error}</span>}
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
                <Link href={`/users/${order.buyerId}`} className="hover:text-lime">{order.buyerName}</Link>
              </Field>
              <Field label="Email">
                <span className="flex flex-col items-end gap-1.5">
                  <span className="break-all">{order.buyerEmail}</span>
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
              <Field label="Bought">{formatDateTime(order.createdAt)}</Field>
              <Field label="Paid with">{channel[order.channel]}</Field>
              <Field label="Tickets">{formatNaira(order.subtotal)}</Field>
              <Field label="Service fee">{formatNaira(order.fee)}</Field>
              <Field label="Total charged">{formatNaira(order.total)}</Field>
              <Field label="Velo commission">{formatNaira(order.commission)}</Field>
              <Field label="Host gets">{formatNaira(order.payout)}</Field>
              {order.refundedAt && <Field label="Refunded">{formatDateTime(order.refundedAt)}</Field>}
              {order.refundStatus && <Field label="Refund status"><Status value={order.refundStatus === 'processing' ? 'processing' : order.refundStatus} /></Field>}
              {order.refundReason && <Field label="Refund reason">{order.refundReason}</Field>}
            </dl>
          </Card>
          {event && (
            <Card className="px-5 py-2">
              <dl className="divide-y divide-white/[0.06]">
                <Field label="Event"><Status value={event.status} /></Field>
                <Field label="Starts">{formatDateTime(event.start)}</Field>
                <Field label="Venue">{event.venue}</Field>
              </dl>
            </Card>
          )}
          <NotesCard admin={admin} notes={notes} targetType="order" targetId={order.id} />
          <EmailsCard admin={admin} emails={emails} suppressed={suppressed} viewAllHref={`/emails?q=${encodeURIComponent(order.reference)}`} />
          {!order.tickets.length && <Empty title="No tickets on this order" />}
        </div>
      </div>
    </>
  );
}

function RefundFixes({ id, disabledReason }: { id: string; disabledReason?: string }) {
  return (
    <span className="flex gap-1.5">
      <ActionDialog
        action={retryRefund}
        fields={{ id, how: 'manual' }}
        tone="outline"
        label="Paid by transfer"
        title="Mark as paid back by bank transfer?"
        description="Use this after finance has sent the money to the buyer’s bank account by hand."
        reasonPlaceholder="Transfer reference and date"
        disabledReason={disabledReason}
      />
      <ActionDialog
        action={retryRefund}
        fields={{ id, how: 'retry' }}
        label="Retry refund"
        title="Send the refund to Paystack again?"
        description="If the card issuer declines again, pay it back by bank transfer instead."
        reason="none"
        disabledReason={disabledReason}
      />
    </span>
  );
}
