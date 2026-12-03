import type { Metadata } from 'next';
import Link from 'next/link';
import { Star1 } from 'iconsax-reactjs';
import { Card, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatNaira } from '@/lib/format';
import { listEvents } from '@/server/queries';

export const metadata: Metadata = { title: 'Events' };

const statuses = ['in_review', 'published', 'featured', 'draft', 'suspended', 'ended', 'cancelled'] as const;

export default async function EventsPage({ searchParams }: PageProps<'/events'>) {
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, statuses);
  const result = listEvents({ q, status, page: num(sp.page) });

  return (
    <>
      <PageHeader title="Events" description="Every event on Velo. Suspend anything that breaks the rules, and pick what gets featured on Discover." />
      <Filters
        q={q}
        placeholder="Search by event, host or city"
        selects={[{ name: 'status', value: status, label: 'Status', options: [['in_review', 'In review'], ['published', 'Live'], ['featured', 'Featured'], ['draft', 'Draft'], ['suspended', 'Suspended'], ['ended', 'Ended'], ['cancelled', 'Cancelled']] }]}
      />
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
                    <span className="text-xs text-muted-foreground">
                      {e.hostName} · {e.city}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(e.start)}</TableCell>
                  <TableCell>
                    <Status value={e.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    {e.sold}
                    <span className="text-muted-foreground">/{e.capacity}</span>
                  </TableCell>
                  <TableCell className="text-right font-medium">{formatNaira(e.gross)}</TableCell>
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
