import type { Metadata } from 'next';
import { Card, Empty, Filters, PageHeader, Pagination, num, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/format';
import { listAudit } from '@/server/queries';

export const metadata: Metadata = { title: 'Audit log' };

export default async function AuditPage({ searchParams }: PageProps<'/audit'>) {
  const sp = await searchParams;
  const q = str(sp.q);
  const result = listAudit({ q, page: num(sp.page) });

  return (
    <>
      <PageHeader title="Audit log" description="Every change made from this console, who made it and why. Entries can’t be edited or deleted." />
      <Filters q={q} placeholder="Search by admin, action or target" />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>When</TableHead>
                <TableHead>Admin</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Reason / detail</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(a.at)}</TableCell>
                  <TableCell className="whitespace-nowrap font-medium">{a.adminName}</TableCell>
                  <TableCell>
                    {a.action}
                    <span className="block text-xs text-muted-foreground">
                      {a.targetType} · {a.targetLabel}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-sm text-muted-foreground">{a.detail ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="Nothing logged yet" />
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q }} />
      </Card>
    </>
  );
}
