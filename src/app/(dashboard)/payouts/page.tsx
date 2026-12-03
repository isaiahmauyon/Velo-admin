import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNaira, formatNairaCompact } from '@/lib/format';
import { can } from '@/lib/permissions';
import { holdPayout, releasePayout } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { listPayouts, payoutTotals } from '@/server/queries';

export const metadata: Metadata = { title: 'Payouts' };

const statuses = ['failed', 'on_hold', 'processing', 'scheduled', 'paid'] as const;
const labels: Record<(typeof statuses)[number], string> = { failed: 'Failed', on_hold: 'On hold', processing: 'Processing', scheduled: 'Scheduled', paid: 'Paid' };

export default async function PayoutsPage({ searchParams }: PageProps<'/payouts'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, statuses);
  const result = listPayouts({ q, status, page: num(sp.page) });
  const totals = payoutTotals();
  const noRole = can(admin.role, 'payouts.manage') ? undefined : 'Only finance and owners can manage payouts.';

  return (
    <>
      <PageHeader title="Payouts" description="Money owed to hosts after their events. Hold a payout while you look into something; failed transfers can be retried." />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {statuses.map((s) => (
          <Link
            key={s}
            href={status === s ? '/payouts' : `/payouts?status=${s}`}
            className={`rounded-2xl border p-4 transition-colors ${status === s ? 'border-lime/50 bg-lime/[0.06]' : 'border-white/[0.06] bg-card hover:border-white/15'}`}
          >
            <p className="text-xs text-muted-foreground">{labels[s]}</p>
            <p className="mt-1 font-display text-lg font-bold">{formatNairaCompact(totals[s])}</p>
          </Link>
        ))}
      </div>

      <Filters q={q} placeholder="Search by host or event" selects={[{ name: 'status', value: status, label: 'Status', options: statuses.map((s) => [s, labels[s]]) }]} />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Host</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>When</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <span className="block font-semibold">{p.hostName}</span>
                    <Link href={`/events/${p.eventId}`} className="block max-w-60 truncate text-xs text-muted-foreground hover:text-lime">{p.eventTitle}</Link>
                    <span className="block text-xs text-muted-foreground">{p.bankLabel}</span>
                  </TableCell>
                  <TableCell>
                    <Status value={p.status} />
                    {(p.failureReason || p.holdReason) && <span className="mt-1 block max-w-56 text-xs text-muted-foreground">{p.failureReason ?? p.holdReason}</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(p.paidAt ?? p.scheduledFor)}</TableCell>
                  <TableCell className="text-right font-medium">{formatNaira(p.amount)}</TableCell>
                  <TableCell className="text-right">
                    {(p.status === 'scheduled' || p.status === 'processing') && (
                      <ActionDialog
                        action={holdPayout}
                        fields={{ id: p.id }}
                        tone="outline"
                        label="Hold"
                        title={`Hold ${formatNaira(p.amount)} to ${p.hostName}?`}
                        description="The transfer won’t go out until someone releases it. The host sees it as under review."
                        disabledReason={noRole}
                      />
                    )}
                    {(p.status === 'on_hold' || p.status === 'failed') && (
                      <ActionDialog
                        action={releasePayout}
                        fields={{ id: p.id }}
                        label={p.status === 'failed' ? 'Retry' : 'Release'}
                        title={p.status === 'failed' ? 'Retry this transfer?' : 'Release this payout?'}
                        description={
                          p.status === 'failed'
                            ? `Make sure ${p.hostName} has fixed their bank details first, or it will fail again. It’s sent within the hour to ${p.bankLabel}.`
                            : `${formatNaira(p.amount)} is sent within the hour to ${p.bankLabel}.`
                        }
                        disabledReason={noRole}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No payouts match" />
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, status }} />
      </Card>
    </>
  );
}
