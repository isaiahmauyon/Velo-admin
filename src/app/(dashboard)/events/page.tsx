import type { Metadata } from 'next';
import Link from 'next/link';
import { Star1 } from 'iconsax-reactjs';
import { ActiveFilters, Card, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatNaira } from '@/lib/format';
import { fetchEvents } from '@/server/api/events';
import { fetchEventPayoutTotals } from '@/server/api/payouts';
import { isUuid } from '@/server/api/raw';

export const metadata: Metadata = { title: 'Events' };

const statuses = ['in_review', 'published', 'live', 'scheduled', 'featured', 'draft', 'suspended', 'ended', 'cancelled'] as const;

export default async function EventsPage({ searchParams }: PageProps<'/events'>) {
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, statuses);
  // `hostId` comes from the host page's link (the host's user id); `from` is a day, YYYY-MM-DD.
  const hostId = isUuid(str(sp.hostId)) ? str(sp.hostId) : undefined;
  const fromParam = str(sp.from);
  const from = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : undefined;
  const filters = { q, status, hostId, from };
  const result = await fetchEvents({ ...filters, page: num(sp.page) });
  const payoutTotals = await fetchEventPayoutTotals(result.items.map((event) => event.id));
  const hostName = hostId ? result.items.find((e) => e.hostId === hostId)?.hostName : undefined;

  return (
    <>
      <PageHeader title="Events" description="Every event on Velo. Suspend anything that breaks the rules, and pick what gets featured on Discover." />
      <Filters
        q={q}
        placeholder="Search by event, host or city"
        hidden={{ hostId }}
        selects={[
          {
            name: 'status',
            value: status,
            label: 'Status',
            options: [['in_review', 'In review'], ['published', 'Live'], ['live', 'Happening now'], ['scheduled', 'Scheduled'], ['featured', 'Featured'], ['draft', 'Draft'], ['suspended', 'Suspended'], ['ended', 'Ended'], ['cancelled', 'Cancelled']],
          },
        ]}
      >
        <label className="flex h-10 items-center gap-2 rounded-xl border border-input bg-[#111113] px-3 text-sm">
          <span className="text-muted-foreground">Starting from</span>
          <input type="date" name="from" defaultValue={from} className="bg-transparent outline-none [color-scheme:dark]" />
        </label>
      </Filters>
      <ActiveFilters params={filters} chips={[{ name: 'hostId', label: <>Host: <span className="font-semibold">{hostName ?? 'one host'}</span></> }]} />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Event</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Sold</TableHead>
                <TableHead className="text-right">Ticket sales</TableHead>
                <TableHead className="text-right">Velo</TableHead>
                <TableHead className="text-right">Host payouts</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <Link href={`/events/${e.id}`} className="flex items-center gap-1.5 font-semibold hover:text-lime">
                      {e.title}
                      {e.featured && <Star1 size={14} variant="Bold" className="text-lime" aria-label="Featured" />}
                    </Link>
                    <span className="text-xs text-muted-foreground">{[e.hostName, e.city].filter(Boolean).join(' · ')}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{e.startsAt ? formatDate(e.startsAt) : '—'}</TableCell>
                  <TableCell>
                    <Status value={e.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {e.sold ?? '—'}
                    {/* Capacity is null for events without a cap. */}
                    {e.capacity ? <span className="text-muted-foreground"> / {e.capacity}</span> : null}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{e.gross !== undefined ? formatNaira(e.gross) : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{e.commission !== undefined ? formatNaira(e.commission) : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNaira(payoutTotals.get(e.id) ?? 0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No events match">Try a different search or status.</Empty>
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={filters} />
      </Card>
    </>
  );
}
