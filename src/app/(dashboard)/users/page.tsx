import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Empty, Filters, PageHeader, Pagination, Pill, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatNaira, timeAgo } from '@/lib/format';
import { fetchUsers } from '@/server/api/users';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage({ searchParams }: PageProps<'/users'>) {
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, ['active', 'suspended'] as const);
  const role = pickParam(sp.role, ['attendee', 'organizer'] as const);
  const result = await fetchUsers({ q, status, role, page: num(sp.page) });

  return (
    <>
      <PageHeader title="Users" description="Everyone with a Velo account. Look someone up for support, or suspend an account that’s abusing the platform." />
      <Filters
        q={q}
        placeholder="Search by name, email or phone"
        selects={[
          { name: 'role', value: role, label: 'Type', options: [['attendee', 'Attendee'], ['organizer', 'Organizer']] },
          { name: 'status', value: status, label: 'Status', options: [['active', 'Active'], ['suspended', 'Suspended']] },
        ]}
      />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last seen</TableHead>
                <TableHead className="text-right">Orders</TableHead>
                <TableHead className="text-right">Spent</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <Link href={`/users/${u.id}`} className="font-semibold hover:text-lime">{u.name}</Link>
                    <span className="block text-xs text-muted-foreground">{u.email}</span>
                  </TableCell>
                  <TableCell>{u.role === 'organizer' ? <Pill tone="violet">Organizer</Pill> : <Pill tone="gray">Attendee</Pill>}</TableCell>
                  <TableCell><Status value={u.status} /></TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{u.createdAt ? formatDate(u.createdAt) : '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{u.lastSeenAt ? timeAgo(u.lastSeenAt) : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {u.orderCount ? <Link href={`/orders?userId=${u.id}`} className="hover:text-lime">{u.orderCount}</Link> : (u.orderCount ?? '—')}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{u.spent !== undefined ? formatNaira(u.spent) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No users match">Try a different search or filter.</Empty>
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, status, role }} />
      </Card>
    </>
  );
}
