import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, Empty, PageHeader, Status } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNaira, hoursUntil, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { answerDispute, replayWebhook, retryRefund, settleAttempt } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { getPayments } from '@/server/queries';

export const metadata: Metadata = { title: 'Payment checks' };

export default async function PaymentsPage() {
  const admin = await requireAdmin();
  const p = getPayments();
  const noRole = can(admin.role, 'payments.manage') ? undefined : 'Only finance and owners can do this.';

  const tiles = [
    { label: 'Chargebacks to answer', value: p.openDisputes.length, href: '#disputes' },
    { label: 'Charged, no tickets', value: p.failedWebhooks.length, href: '#webhooks' },
    { label: 'Stuck checkouts', value: p.stuck.length, href: '#stuck' },
    { label: 'Failed refunds', value: p.failedRefunds.length, href: '#refunds' },
  ];

  return (
    <>
      <PageHeader title="Payment checks" description="Where Paystack and Velo disagree. Anything here means someone may have paid without getting tickets, or Velo may lose money." />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <a key={t.label} href={t.href} className="rounded-2xl border border-white/[0.06] bg-card p-4 hover:border-white/15">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className={`mt-1 font-display text-2xl font-bold ${t.value ? 'text-pink' : 'text-white/40'}`}>{t.value}</p>
          </a>
        ))}
      </div>

      <div className="space-y-4">
        <Card>
          <div id="disputes" className="scroll-mt-6" />
          <CardHeader title="Chargebacks" action={<span className="text-xs text-muted-foreground">Unanswered ones are lost automatically at the deadline</span>} />
          {p.disputes.length ? (
            <ul className="divide-y divide-white/[0.06]">
              {p.disputes.map((d) => {
                const hoursLeft = hoursUntil(d.dueBy);
                return (
                  <li key={d.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="flex flex-wrap items-center gap-2">
                        <Status value={d.status} />
                        <Link href={`/orders/${d.orderId}`} className="font-mono text-xs font-semibold hover:text-lime">{d.reference}</Link>
                        <span className="font-semibold">{formatNaira(d.amount)}</span>
                        {d.status === 'open' && <span className={`text-xs font-semibold ${hoursLeft < 24 ? 'text-[#ff8a8a]' : 'text-amber'}`}>Answer within {hoursLeft < 24 ? `${hoursLeft}h` : `${Math.round(hoursLeft / 24)}d`}</span>}
                      </p>
                      <p className="mt-1.5 text-white/80">{d.reason}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{d.buyerName} · {d.eventTitle} · opened {timeAgo(d.openedAt)}</p>
                      {d.note && <p className="mt-1.5 text-xs text-muted-foreground">Note: {d.note}</p>}
                    </div>
                    {d.status === 'open' && (
                      <span className="flex shrink-0 gap-1.5">
                        <ActionDialog
                          action={answerDispute}
                          fields={{ id: d.id, decision: 'accept' }}
                          tone="outline"
                          label="Accept"
                          title="Accept this chargeback?"
                          description={`The bank keeps ${formatNaira(d.amount)} with the buyer. The order is refunded and its tickets voided.`}
                          reasonPlaceholder="Why we’re not fighting it"
                          disabledReason={noRole}
                        />
                        <ActionDialog
                          action={answerDispute}
                          fields={{ id: d.id, decision: 'contest' }}
                          label="Contest"
                          title="Contest with evidence"
                          description={<>Open the <Link href={`/orders/${d.orderId}`} className="text-lime underline">order</Link> first: door scans and the ticket email are the strongest evidence. Paystack sends what you write to the bank.</>}
                          reasonPlaceholder="Evidence summary: scan times, emails sent, device or IP match"
                          disabledReason={noRole}
                        />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty title="No chargebacks" />
          )}
        </Card>

        <Card>
          <div id="webhooks" className="scroll-mt-6" />
          <CardHeader title="Paystack webhooks" action={<span className="text-xs text-muted-foreground">Latest 40</span>} />
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Event</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Received</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Fix</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {[...p.failedWebhooks, ...p.webhooks.filter((w) => w.status !== 'failed')].map((w) => (
                <TableRow key={w.id}>
                  <TableCell><code className="text-xs">{w.event}</code></TableCell>
                  <TableCell className="font-mono text-xs">{w.reference}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(w.receivedAt)}</TableCell>
                  <TableCell>
                    <Status value={w.status} />
                    {w.error && <span className="mt-1 block max-w-sm text-xs text-[#ff8a8a]">{w.error} ({w.attempts} tries)</span>}
                  </TableCell>
                  <TableCell className="text-right">
                    {w.status === 'failed' && (
                      <ActionDialog
                        action={replayWebhook}
                        fields={{ id: w.id }}
                        label="Replay"
                        title="Process this webhook again?"
                        description="Velo re-runs it from the stored payload. It’s safe to replay: it won’t issue tickets twice."
                        reason="none"
                        disabledReason={noRole}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div id="stuck" className="scroll-mt-6" />
            <CardHeader title="Stuck checkouts" />
            {p.attempts.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {p.attempts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <code className="text-xs font-semibold">{a.reference}</code>
                        <Status value={a.status} />
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {a.buyerName} · {formatNaira(a.amount)} · {a.eventTitle} · {timeAgo(a.createdAt)}
                      </span>
                    </span>
                    {a.status === 'pending' && (
                      <span className="flex gap-1.5">
                        <ActionDialog
                          action={settleAttempt}
                          fields={{ id: a.id, outcome: 'abandoned' }}
                          tone="outline"
                          label="Not paid"
                          title="Close as not paid?"
                          description="Check Paystack first. If it shows no successful charge, nothing is owed."
                          reason="none"
                          disabledReason={noRole}
                        />
                        <ActionDialog
                          action={settleAttempt}
                          fields={{ id: a.id, outcome: 'paid' }}
                          label="Paid, issue tickets"
                          title="Paystack shows this as paid?"
                          description={`Velo issues the tickets and emails them to ${a.buyerEmail}. Only do this when Paystack shows a successful charge.`}
                          reason="none"
                          disabledReason={noRole}
                        />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No stuck checkouts" />
            )}
          </Card>

          <Card>
            <div id="refunds" className="scroll-mt-6" />
            <CardHeader title="Failed refunds" />
            {p.failedRefunds.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {p.failedRefunds.map((o) => (
                  <li key={o.id} className="px-5 py-3 text-sm">
                    <Link href={`/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-lime">{o.reference}</Link>
                    <span className="ml-2 font-semibold">{formatNaira(o.subtotal)}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{o.buyerName} · {o.refundFailureReason}</span>
                    <span className="mt-2 flex gap-1.5">
                      <ActionDialog action={retryRefund} fields={{ id: o.id, how: 'retry' }} label="Retry" title="Send the refund to Paystack again?" description="If it fails again, pay it back by bank transfer." reason="none" disabledReason={noRole} />
                      <ActionDialog action={retryRefund} fields={{ id: o.id, how: 'manual' }} tone="outline" label="Paid by transfer" title="Mark as paid back by bank transfer?" description="Use this after the money went to the buyer’s bank account by hand." reasonPlaceholder="Transfer reference and date" disabledReason={noRole} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No failed refunds" />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
