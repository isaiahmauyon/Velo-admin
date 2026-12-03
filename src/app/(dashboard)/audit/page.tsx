import type { Metadata } from 'next';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { Card, Empty, Filters, PageHeader, Pagination, num, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/format';
import { fetchAudit, fetchStaff } from '@/server/api/platform';
import { isUuid } from '@/server/api/raw';
import type { Admin } from '@/server/types';

export const metadata: Metadata = { title: 'Audit log' };

/** Target types the console writes. The backend takes any string, so the list is only for the filter. */
const targetTypes: [string, string][] = [
  ['event', 'Events'],
  ['user', 'Users'],
  ['host', 'Hosts'],
  ['order', 'Orders'],
  ['payout', 'Payouts'],
  ['payment', 'Payments'],
  ['report', 'Reports'],
  ['content', 'Posts'],
  ['promo', 'Promo codes'],
  ['email', 'Emails'],
  ['privacy', 'Privacy requests'],
  ['admin', 'Staff'],
  ['settings', 'Settings'],
];

const detailHref: Record<string, string> = { event: '/events', user: '/users', host: '/hosts', order: '/orders' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: string | string[] | undefined) => {
  const d = str(v);
  return d && DATE_RE.test(d) ? d : undefined;
};

const dateInput = 'h-10 rounded-xl border border-input bg-[#111113] px-3 text-sm text-white outline-none focus-visible:border-ring [color-scheme:dark]';

/** Staff for the "who" filter. The log still loads if this list can't. */
async function staffOptions(): Promise<Admin[]> {
  try {
    return await fetchStaff();
  } catch (e) {
    unstable_rethrow(e);
    return [];
  }
}

export default async function AuditPage({ searchParams }: PageProps<'/audit'>) {
  const sp = await searchParams;
  const q = str(sp.q);
  const adminId = isUuid(str(sp.adminId)) ? str(sp.adminId) : undefined;
  const targetType = str(sp.targetType)?.toLowerCase();
  const targetId = str(sp.targetId);
  const from = date(sp.from);
  const to = date(sp.to);
  const [result, staff] = await Promise.all([fetchAudit({ q, adminId, targetType, targetId, from, to, page: num(sp.page) }), staffOptions()]);
  const params = { q, adminId, targetType, targetId, from, to };
  const withoutTarget = new URLSearchParams(Object.entries({ ...params, targetId: undefined }).filter((e): e is [string, string] => Boolean(e[1]))).toString();

  return (
    <>
      <PageHeader title="Audit log" description="Every change made from this console, who made it and why. Entries can’t be edited or deleted." />
      <Filters
        q={q}
        placeholder="Search by action, target or reason"
        hidden={targetId ? { targetId } : {}}
        selects={[
          { name: 'adminId', value: adminId, label: 'Who', options: staff.map((a) => [a.id, a.name]) },
          { name: 'targetType', value: targetType, label: 'What', options: targetTypes },
        ]}
      >
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          From
          <input type="date" name="from" defaultValue={from} className={dateInput} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          To
          <input type="date" name="to" defaultValue={to} className={dateInput} />
        </label>
      </Filters>
      {targetId && (
        <p className="mb-3 text-sm text-muted-foreground">
          Showing one {targetType ?? 'record'} only.{' '}
          <Link href={withoutTarget ? `/audit?${withoutTarget}` : '/audit'} className="font-semibold text-lime hover:underline">
            Show everything
          </Link>
        </p>
      )}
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
              {result.items.map((a) => {
                const base = detailHref[a.targetType];
                const label = a.targetLabel || a.targetId;
                return (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(a.at)}</TableCell>
                    <TableCell className="whitespace-nowrap font-medium">
                      {isUuid(a.adminId) ? (
                        <Link href={`/audit?adminId=${a.adminId}`} className="hover:text-lime">
                          {a.adminName}
                        </Link>
                      ) : (
                        a.adminName
                      )}
                    </TableCell>
                    <TableCell>
                      {a.action}
                      {(a.targetType || label) && (
                        <span className="block text-xs text-muted-foreground">
                          {a.targetType}
                          {a.targetType && label && ' · '}
                          {label && base && isUuid(a.targetId) ? (
                            <Link href={`${base}/${a.targetId}`} className="hover:text-lime">
                              {label}
                            </Link>
                          ) : (
                            label
                          )}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-sm text-muted-foreground">{a.detail ?? '—'}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <Empty title={Object.values(params).some(Boolean) ? 'Nothing matches' : 'Nothing logged yet'} />
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={params} />
      </Card>
    </>
  );
}
