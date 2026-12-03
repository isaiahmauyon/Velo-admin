import type { Metadata } from 'next';
import Link from 'next/link';
import { Star1 } from 'iconsax-reactjs';
import { Card, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatNaira } from '@/lib/format';
import { fetchEvents } from '@/server/api/events';

export const metadata: Metadata = { title: 'Events' };

const statuses = ['in_review', 'published', 'live', 'scheduled', 'featured', 'draft', 'suspended', 'ended', 'cancelled'] as const;

export default async function EventsPage({ searchParams }: PageProps<'/events'>) {
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, statuses);
  const result = await fetchEvents({ q, status, page: num(sp.page) });
  // EventSummary doesn't include sales yet; the columns appear once the backend sends them.
  const showSold = result.items.some((e) => e.sold !== undefined);
  const showGross = result.items.some((e) => e.gross !== undefined);

  return (
    <>
      <PageHeader title="Events" description="Every event on Velo. Suspend anything that breaks the rules, and pick what gets featured on Discover." />
      <Filters
        q={q}
        placeholder="Search by event, host or city"
        selects={[
          {
            name: 'status',
            value: status,
            label: 'Status',
            options: [['in_review', 'In review'], ['published', 'Live'], ['live', 'Happening now'], ['scheduled', 'Scheduled'], ['featured', 'Featured'], ['draft', 'Draft'], ['suspended', 'Suspended'], ['ended', 'Ended'], ['cancelled', 'Cancelled']],
          },
        ]}
      />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Event</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                {showSold && <TableHead className="text-right">Sold</TableHead>}
                {showGross && <TableHead className="text-right">Ticket sales</TableHead>}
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
                  {showSold && (
                    <TableCell className="text-right">
                      {e.sold ?? '—'}
                      {e.capacity !== undefined && <span className="text-muted-foreground">/{e.capacity}</span>}
                    </TableCell>
                  )}
                  {showGross && <TableCell className="text-right font-medium">{e.gross !== undefined ? formatNaira(e.gross) : '—'}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No events match">Try a different search or status.</Empty>
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, status }} />
      </Card>
    </>
  );
}
