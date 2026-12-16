import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, Empty, PageHeader, Pagination, Pill, Status, num, pickParam } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNaira, hoursUntil, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { manualRefund, replayWebhook, respondToDispute, verifyPayment } from '@/server/api-actions';
import { fetchDisputes, fetchPaymentProblems, fetchWebhooks } from '@/server/api/payments';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Payment checks' };

const disputeStatuses = ['open', 'contested', 'accepted', 'won', 'lost'] as const;
const disputeLabels: Record<(typeof disputeStatuses)[number], string> = { open: 'Open', contested: 'Contested', accepted: 'Accepted', won: 'Won', lost: 'Lost' };
const webhookStatuses = ['failed', 'processed'] as const;

/** A row of tab links for one list's status filter. `param` is that list's own query param. */
function StatusTabs({ param, value, options, params, hash }: { param: string; value?: string; options: [string | undefined, string][]; params: Record<string, string | undefined>; hash: string }) {
  const href = (v: string | undefined) => {
    const sp = new URLSearchParams();
    for (const [k, x] of Object.entries({ ...params, [param]: v })) if (x) sp.set(k, x);
    const q = sp.toString();
    return `${q ? `?${q}` : '?'}#${hash}`;
  };
  return (
    <nav aria-label="Filter by status" className="flex flex-wrap gap-1 px-5 pt-3">
      {options.map(([v, label]) => (
        <Link
          key={label}
          href={href(v)}
          aria-current={value === v ? 'page' : undefined}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${value === v ? 'bg-lime text-[#0b0b0c]' : 'text-white/60 hover:bg-white/[0.06] hover:text-white'}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

export default async function PaymentsPage({ searchParams }: PageProps<'/payments'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  // The chargeback and webhook lists filter and page independently, each on its own params.
  const dstatus = pickParam(sp.dstatus, disputeStatuses);
  const wstatus = pickParam(sp.wstatus, webhookStatuses);
  const dpage = num(sp.dpage);
  const wpage = num(sp.wpage);
  const [problems, disputes, webhooks] = await Promise.all([
    fetchPaymentProblems(),
    fetchDisputes({ status: dstatus, page: dpage }),
    fetchWebhooks({ status: wstatus, page: wpage }),
  ]);
  const params = { dstatus, wstatus, dpage: dpage > 1 ? String(dpage) : undefined, wpage: wpage > 1 ? String(wpage) : undefined };
  const noRole = can(admin.role, 'payments.manage') ? undefined : 'Only finance and admins can do this.';
  const openDisputes = Math.max(problems.openDisputes.length, dstatus === 'open' ? disputes.total : 0);

  const tiles = [
    { label: 'Chargebacks to answer', value: openDisputes, href: '#disputes' },
    { label: 'Charged, no tickets', value: problems.failedWebhooks, href: '#webhooks' },
    { label: 'Stuck checkouts', value: problems.stuck, href: '#stuck' },
    { label: 'Failed refunds', value: problems.failedRefunds.length, href: '#refunds' },
  ];

  return (
    <>
      <PageHeader title="Payment checks" description="Where the payment provider and Velo disagree. Anything here means someone may have paid without getting tickets, or Velo may lose money." />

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
          <StatusTabs
            param="dstatus"
            value={dstatus}
            options={[[undefined, 'All'], ...disputeStatuses.map((v) => [v, disputeLabels[v]] as [string, string])]}
            params={{ ...params, dpage: undefined }}
            hash="disputes"
          />
          {disputes.items.length ? (
            <ul className="divide-y divide-white/[0.06]">
              {disputes.items.map((d) => {
                const hoursLeft = d.dueBy ? hoursUntil(d.dueBy) : undefined;
                const amount = d.amount !== undefined ? formatNaira(d.amount) : 'the amount';
                const orderLink = d.orderId ? <Link href={`/orders/${d.orderId}`} className="text-lime underline">order</Link> : 'order';
                return (
                  <li key={d.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="flex flex-wrap items-center gap-2">
                        <Status value={d.status} />
                        {d.reference &&
                          (d.orderId ? (
                            <Link href={`/orders/${d.orderId}`} className="font-mono text-xs font-semibold hover:text-lime">{d.reference}</Link>
                          ) : (
                            <span className="font-mono text-xs font-semibold">{d.reference}</span>
                          ))}
                        {d.amount !== undefined && <span className="font-semibold">{formatNaira(d.amount)}</span>}
                        {d.status === 'open' && hoursLeft !== undefined && (
                          <span className={`text-xs font-semibold ${hoursLeft < 24 ? 'text-[#ff8a8a]' : 'text-amber'}`}>Answer within {hoursLeft < 24 ? `${hoursLeft}h` : `${Math.round(hoursLeft / 24)}d`}</span>
                        )}
                      </p>
                      {d.reason && <p className="mt-1.5 text-white/80">{d.reason}</p>}
                      <p className="mt-0.5 text-xs text-muted-foreground">{[d.buyerName, d.eventTitle, d.openedAt && `opened ${timeAgo(d.openedAt)}`].filter(Boolean).join(' · ')}</p>
                      {d.note && <p className="mt-1.5 text-xs text-muted-foreground">Note: {d.note}</p>}
                    </div>
                    {d.status === 'open' && (
                      <span className="flex shrink-0 gap-1.5">
                        <ActionDialog
                          action={respondToDispute}
                          fields={{ id: d.id, decision: 'accept' }}
                          tone="outline"
                          label="Accept"
                          title="Accept this chargeback?"
                          description={`The bank keeps ${amount} with the buyer. The order is refunded and its tickets voided.`}
                          reasonPlaceholder="Why we’re not fighting it"
                          disabledReason={noRole}
                        />
                        <ActionDialog
                          action={respondToDispute}
                          fields={{ id: d.id, decision: 'contest' }}
                          label="Contest"
                          title="Contest with evidence"
                          description={<>Open the {orderLink} first: door scans and the ticket email are the strongest evidence. The payment provider sends what you write to the bank.</>}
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
            <Empty title={dstatus ? `No ${disputeLabels[dstatus].toLowerCase()} chargebacks` : 'No chargebacks'} />
          )}
          <Pagination page={disputes.page} pages={disputes.pages} total={disputes.total} params={{ ...params, dpage: undefined }} pageParam="dpage" hash="disputes" />
        </Card>

        <Card>
          <div id="webhooks" className="scroll-mt-6" />
          <CardHeader
            title="Payment webhooks"
            action={problems.failedWebhooks > 0 ? <span className="text-xs text-[#ff8a8a]">{problems.failedWebhooks} failed</span> : undefined}
          />
          <StatusTabs
            param="wstatus"
            value={wstatus}
            options={[[undefined, 'All'], ['failed', 'Failed'], ['processed', 'Processed']]}
            params={{ ...params, wpage: undefined }}
            hash="webhooks"
          />
          {webhooks.items.length ? (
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
                {webhooks.items.map((w) => (
                  <TableRow key={w.id}>
                    <TableCell><code className="text-xs">{w.event}</code></TableCell>
                    <TableCell className="font-mono text-xs">
                      {w.reference ? <Link href={`/orders?q=${encodeURIComponent(w.reference)}`} className="hover:text-lime">{w.reference}</Link> : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{w.receivedAt ? formatDateTime(w.receivedAt) : '—'}</TableCell>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Status value={w.status} />
                        {w.signatureValid === false && <Pill tone="red">Bad signature</Pill>}
                      </span>
                      {w.error && (
                        <span className="mt-1 block max-w-sm text-xs text-[#ff8a8a]">
                          {w.error}
                          {w.attempts !== undefined && ` (${w.attempts} ${w.attempts === 1 ? 'try' : 'tries'})`}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {w.status === 'failed' && w.signatureValid !== false && (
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
          ) : (
            <Empty title={wstatus === 'failed' ? 'No failed webhooks' : 'No webhooks yet'} />
          )}
          <Pagination page={webhooks.page} pages={webhooks.pages} total={webhooks.total} params={{ ...params, wpage: undefined }} pageParam="wpage" hash="webhooks" />
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div id="stuck" className="scroll-mt-6" />
            <CardHeader title="Stuck checkouts" />
            {problems.stuckCheckouts.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {problems.stuckCheckouts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-start gap-3 px-5 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        {c.reference &&
                          (c.orderId ? (
                            <Link href={`/orders/${c.orderId}`} className="font-mono text-xs font-semibold hover:text-lime">{c.reference}</Link>
                          ) : (
                            <span className="font-mono text-xs font-semibold">{c.reference}</span>
                          ))}
                        {c.amount !== undefined && <span className="font-semibold">{formatNaira(c.amount)}</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {[c.buyerName ?? c.buyerEmail, c.eventTitle, c.startedAt && `started ${timeAgo(c.startedAt)}`].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <ActionDialog
                      action={verifyPayment}
                      fields={{ id: c.id }}
                      tone="outline"
                      label="Verify"
                      title="Ask the payment provider if this was paid?"
                      description="If the provider confirms a successful charge, Velo issues the tickets and emails them to the buyer. If not, nothing changes."
                      reason="none"
                      confirmLabel="Check payment"
                      disabledReason={noRole}
                    />
                  </li>
                ))}
              </ul>
            ) : problems.stuck ? (
              <div className="px-5 pb-5 text-sm">
                <p>
                  <b className="text-white">{problems.stuck}</b> checkout{problems.stuck === 1 ? '' : 's'} started but never heard back from the payment provider.
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  When a buyer says they paid but got no tickets, search their reference in <Link href="/orders" className="text-lime hover:underline">Orders</Link> and use <b>Check payment</b> on the order.
                </p>
              </div>
            ) : (
              <Empty title="No stuck checkouts" />
            )}
          </Card>

          <Card>
            <div id="refunds" className="scroll-mt-6" />
            <CardHeader title="Failed refunds" />
            {problems.failedRefunds.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {problems.failedRefunds.map((r) => (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    {r.orderId ? (
                      <Link href={`/orders/${r.orderId}`} className="font-mono text-xs font-semibold hover:text-lime">{r.reference ?? 'Open order'}</Link>
                    ) : (
                      <span className="font-mono text-xs font-semibold">{r.reference ?? '—'}</span>
                    )}
                    {r.amount !== undefined && <span className="ml-2 font-semibold">{formatNaira(r.amount)}</span>}
                    <span className="mt-0.5 block text-xs text-muted-foreground">{[r.buyerName, r.failureReason].filter(Boolean).join(' · ')}</span>
                    {r.orderId && (
                      <span className="mt-2 flex gap-1.5">
                        <ActionDialog
                          action={manualRefund}
                          fields={{ id: r.orderId }}
                          tone="outline"
                          label="Paid by transfer"
                          title="Mark as paid back by bank transfer?"
                          description="Use this after the money went to the buyer’s bank account by hand."
                          reasonPlaceholder="Transfer reference and date"
                          disabledReason={noRole}
                        />
                      </span>
                    )}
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
