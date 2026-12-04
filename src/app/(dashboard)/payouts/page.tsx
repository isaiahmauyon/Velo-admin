import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { ActiveFilters, Card, DownloadLink, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, queryString, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNaira, formatNairaCompact } from '@/lib/format';
import { can } from '@/lib/permissions';
import { holdPayout, releasePayout } from '@/server/api-actions';
import { fetchPayoutTotals, fetchPayouts } from '@/server/api/payouts';
import { isUuid } from '@/server/api/raw';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Payouts' };

const statuses = ['failed', 'on_hold', 'processing', 'scheduled', 'paid'] as const;
const labels: Record<(typeof statuses)[number], string> = { failed: 'Failed', on_hold: 'On hold', processing: 'Processing', scheduled: 'Scheduled', paid: 'Paid' };

export default async function PayoutsPage({ searchParams }: PageProps<'/payouts'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = pickParam(sp.status, statuses);
  const q = str(sp.q);
  // Set by links from a host (`hostId`, their user id) or an event page.
  const hostId = isUuid(str(sp.hostId)) ? str(sp.hostId) : undefined;
  const eventId = isUuid(str(sp.eventId)) ? str(sp.eventId) : undefined;
  const filters = { status, q, hostId, eventId };
  const [result, totals] = await Promise.all([fetchPayouts({ ...filters, page: num(sp.page) }), fetchPayoutTotals()]);
  const hostName = hostId ? result.items.find((p) => p.hostUserId === hostId)?.hostName : undefined;
  const eventTitle = eventId ? result.items.find((p) => p.eventId === eventId)?.eventTitle : undefined;
  const noRole = can(admin.role, 'payouts.manage') ? undefined : 'Only finance and admins can manage payouts.';

  return (
    <>
      <PageHeader
        title="Payouts"
        description="Money owed to hosts after their events. Hold a payout while you look into something; failed transfers can be retried."
        actions={<DownloadLink href={`/api/payouts/export${queryString(filters)}`}>Export CSV</DownloadLink>}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {statuses.map((s) => (
          <Link
            key={s}
            href={`/payouts${queryString({ ...filters, status: status === s ? undefined : s })}`}
            className={`rounded-2xl border p-4 transition-colors ${status === s ? 'border-lime/50 bg-lime/[0.06]' : 'border-white/[0.06] bg-card hover:border-white/15'}`}
          >
            <p className="text-xs text-muted-foreground">{labels[s]}</p>
            <p className="mt-1 font-display text-lg font-bold">{totals[s] === undefined ? '—' : formatNairaCompact(totals[s])}</p>
          </Link>
        ))}
      </div>

      {/* The status tiles are platform-wide totals; the filters below only narrow the list. */}
      <Filters
        q={q}
        placeholder="Search by host, email, event or transfer code"
        hidden={{ hostId, eventId }}
        selects={[{ name: 'status', value: status, label: 'Status', options: statuses.map((s) => [s, labels[s]]) }]}
      />
      <ActiveFilters
        params={filters}
        chips={[
          { name: 'hostId', label: <>Host: <Link href={`/users/${hostId}`} className="font-semibold hover:text-lime">{hostName ?? 'this host'}</Link></> },
          { name: 'eventId', label: <>Event: <Link href={`/events/${eventId}`} className="font-semibold hover:text-lime">{eventTitle ?? 'this event'}</Link></> },
        ]}
      />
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
              {result.items.map((p) => {
                const host = p.hostName ?? 'the host';
                const when = p.paidAt ?? p.scheduledFor;
                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      {p.hostId ? (
                        <Link href={`/hosts/${p.hostId}`} className="block font-semibold hover:text-lime">{p.hostName ?? 'Host'}</Link>
                      ) : p.hostUserId ? (
                        <Link href={`/users/${p.hostUserId}`} className="block font-semibold hover:text-lime">{p.hostName ?? 'Host'}</Link>
                      ) : (
                        <span className="block font-semibold">{p.hostName ?? '—'}</span>
                      )}
                      {p.eventTitle &&
                        (p.eventId ? (
                          <Link href={`/events/${p.eventId}`} className="block max-w-60 truncate text-xs text-muted-foreground hover:text-lime">{p.eventTitle}</Link>
                        ) : (
                          <span className="block max-w-60 truncate text-xs text-muted-foreground">{p.eventTitle}</span>
                        ))}
                      {(p.hostEmail || p.bankLabel) && <span className="block text-xs text-muted-foreground">{[p.hostEmail, p.bankLabel].filter(Boolean).join(' · ')}</span>}
                    </TableCell>
                    <TableCell>
                      <Status value={p.status} />
                      {p.failureReason && <span className="mt-1 block max-w-56 text-xs text-[#ff8a8a]">Failed: {p.failureReason}</span>}
                      {p.holdReason && <span className="mt-1 block max-w-56 text-xs text-amber">Held: {p.holdReason}</span>}
                      {p.transferCode && <span className="mt-1 block font-mono text-[11px] text-muted-foreground">{p.transferCode}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{when ? formatDateTime(when) : '—'}</TableCell>
                    <TableCell className="text-right font-medium">{formatNaira(p.amount)}</TableCell>
                    <TableCell className="text-right">
                      {(p.status === 'scheduled' || p.status === 'processing') && (
                        <ActionDialog
                          action={holdPayout}
                          fields={{ id: p.id }}
                          tone="outline"
                          label="Hold"
                          title={`Hold ${formatNaira(p.amount)} to ${host}?`}
                          description="The transfer won’t go out until someone releases it. The host sees it as under review."
                          disabledReason={noRole}
                        />
                      )}
                      {(p.status === 'on_hold' || p.status === 'failed') && (
                        <ActionDialog
                          action={releasePayout}
                          // The nonce is made per render and becomes the Idempotency-Key (see api-actions).
                          fields={{ id: p.id, nonce: crypto.randomUUID(), retry: String(p.status === 'failed') }}
                          label={p.status === 'failed' ? 'Retry' : 'Release'}
                          title={p.status === 'failed' ? 'Retry this transfer?' : 'Release this payout?'}
                          description={
                            p.status === 'failed'
                              ? `Make sure ${host} has fixed their bank details first, or it will fail again.${p.bankLabel ? ` It goes to ${p.bankLabel}.` : ''}`
                              : `${formatNaira(p.amount)} goes back on schedule${p.bankLabel ? ` to ${p.bankLabel}` : ''}.`
                          }
                          disabledReason={noRole}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No payouts match" />
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={filters} />
      </Card>
    </>
  );
}
