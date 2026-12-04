import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { reviewHost } from '@/server/api-actions';
import { fetchHosts } from '@/server/api/hosts';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Hosts' };

export default async function HostsPage({ searchParams }: PageProps<'/hosts'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const kyc = pickParam(sp.kyc, ['pending', 'verified', 'rejected', 'unverified'] as const);
  const result = await fetchHosts({ q, kyc, page: num(sp.page) });
  const allowed = can(admin.role, 'hosts.verify');
  const noRole = allowed ? undefined : 'Your role can’t do this.';
  // The list row is { id, name, email, kyc, events, balanceOwed }; other columns appear once sent.
  const showBank = result.items.some((h) => h.bank || h.bankUnconfirmed);
  const showEvents = result.items.some((h) => h.events !== undefined);
  const showGross = result.items.some((h) => h.gross !== undefined);
  const showOwed = result.items.some((h) => h.balanceOwed);
  const showLastSeen = result.items.some((h) => h.lastSeenAt);

  return (
    <>
      <PageHeader title="Hosts" description="Organizers and their verification. Hosts need to be verified before they can sell paid tickets and get paid out." />
      <Filters
        q={q}
        placeholder="Search by host, owner or email"
        selects={[{ name: 'kyc', value: kyc, label: 'Verification', options: [['pending', 'Needs review'], ['verified', 'Verified'], ['rejected', 'Rejected'], ['unverified', 'Not submitted']] }]}
      />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Host</TableHead>
                <TableHead>Verification</TableHead>
                {showBank && <TableHead>Payout account</TableHead>}
                {showEvents && <TableHead className="text-right">Events</TableHead>}
                {showGross && <TableHead className="text-right">Ticket sales</TableHead>}
                {showOwed && <TableHead className="text-right">Owes Velo</TableHead>}
                {showLastSeen && <TableHead>Last seen</TableHead>}
                <TableHead className="text-right">Review</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((h) => {
                const owner = [h.ownerName, h.email].filter(Boolean).join(' · ');
                return (
                  <TableRow key={h.id}>
                    <TableCell>
                      <Link href={`/hosts/${h.id}`} className="block font-semibold hover:text-lime">{h.name}</Link>
                      {h.userId ? (
                        <Link href={`/users/${h.userId}`} className="text-xs text-muted-foreground hover:text-lime">{owner || 'Owner'}</Link>
                      ) : (
                        owner && <span className="text-xs text-muted-foreground">{owner}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Status value={h.kyc} />
                      {(h.kycDocument || h.kycSubmittedAt) && (
                        <span className="mt-1 block text-xs text-muted-foreground">{[h.kycDocument, h.kycSubmittedAt && timeAgo(h.kycSubmittedAt)].filter(Boolean).join(' · ')}</span>
                      )}
                      {h.kycNote && <span className="mt-1 block max-w-56 text-xs text-[#ff8a8a]">{h.kycNote}</span>}
                    </TableCell>
                    {showBank && (
                      <TableCell className="text-muted-foreground">
                        {h.bank ? `${h.bank.bankName}${h.bank.accountLast4 ? ` ••${h.bank.accountLast4}` : ''}` : '—'}
                        {h.bankUnconfirmed && <span className="mt-1 block text-xs font-semibold text-amber">Changed, not confirmed</span>}
                      </TableCell>
                    )}
                    {showEvents && <TableCell className="text-right">{h.events ?? '—'}</TableCell>}
                    {showGross && <TableCell className="text-right">{h.gross !== undefined ? formatNaira(h.gross) : '—'}</TableCell>}
                    {showOwed && <TableCell className="text-right">{h.balanceOwed ? <span className="text-amber">{formatNaira(h.balanceOwed)}</span> : '—'}</TableCell>}
                    {showLastSeen && <TableCell className="whitespace-nowrap text-muted-foreground">{h.lastSeenAt ? timeAgo(h.lastSeenAt) : '—'}</TableCell>}
                    <TableCell className="text-right">
                      {h.kyc === 'pending' ? (
                        <span className="inline-flex gap-1.5">
                          <ActionDialog
                            action={reviewHost}
                            fields={{ id: h.id, decision: 'verified' }}
                            label="Approve"
                            title={`Verify ${h.name}?`}
                            description={<>Check the {h.kycDocument ?? 'document'} matches <b className="text-white">{h.bank?.accountName ?? h.ownerName ?? h.name}</b> before you approve. They can sell paid tickets right after.</>}
                            reason="optional"
                            reasonPlaceholder="Anything worth noting (optional)"
                            disabledReason={noRole}
                          />
                          <ActionDialog
                            action={reviewHost}
                            fields={{ id: h.id, decision: 'rejected' }}
                            tone="danger"
                            label="Reject"
                            title={`Reject ${h.name}’s verification?`}
                            description="The host is emailed your reason and can submit again."
                            reasonPlaceholder="What’s wrong, in words the host will understand"
                            disabledReason={noRole}
                          />
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No hosts match">Try a different search or filter.</Empty>
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, kyc }} />
      </Card>
    </>
  );
}
