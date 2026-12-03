import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { emailKindLabels } from '@/components/staff-panels';
import { Card, CardHeader, Empty, Filters, PageHeader, Pagination, Status, num, pickParam, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { unblockEmail } from '@/server/api-actions';
import { fetchEmails, fetchSuppressed } from '@/server/api/emails';
import { requireAdmin } from '@/server/auth';
import type { EmailLog } from '@/server/types';

export const metadata: Metadata = { title: 'Email log' };

const statuses = ['bounced', 'spam_complaint', 'opened', 'delivered', 'queued'] as const satisfies readonly EmailLog['status'][];
const kinds = Object.keys(emailKindLabels) as EmailLog['kind'][];

export default async function EmailsPage({ searchParams }: PageProps<'/emails'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const status = pickParam(sp.status, statuses);
  const kind = pickParam(sp.kind, kinds);
  const [result, suppressed] = await Promise.all([fetchEmails({ q, status, kind, page: num(sp.page) }), fetchSuppressed()]);
  const noRole = can(admin.role, 'emails.manage') ? undefined : 'Only finance and admins can unblock addresses.';

  return (
    <>
      <PageHeader
        title="Email log"
        description="Every email Velo sent and what the email provider said happened to it. Start here when someone says “I never got my tickets”."
      />

      {suppressed.length > 0 && (
        <Card className="mb-4">
          <CardHeader title={`Blocked addresses (${suppressed.length})`} action={<span className="text-xs text-muted-foreground">The provider won’t send to these</span>} />
          <ul className="divide-y divide-white/[0.06]">
            {suppressed.map((x) => (
              <li key={x.email} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <Link href={`/emails?q=${encodeURIComponent(x.email)}`} className="font-medium hover:text-lime">{x.email}</Link>
                  <span className="block text-xs text-muted-foreground">
                    {x.reason === 'bounced' ? 'Bounced' : 'Marked a Velo email as spam'} {timeAgo(x.since)}
                  </span>
                </span>
                <ActionDialog
                  action={unblockEmail}
                  fields={{ email: x.email }}
                  tone="outline"
                  label="Unblock"
                  title={`Unblock ${x.email}?`}
                  description={
                    x.reason === 'bounced'
                      ? 'Only if the customer confirmed this exact address works. If it was a typo, open the order and change the email instead.'
                      : 'Only if they asked to get Velo emails again. Sending to people who complained hurts delivery for everyone.'
                  }
                  reasonPlaceholder="How the customer confirmed it"
                  disabledReason={noRole}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Filters
        q={q}
        placeholder="Search by email address, subject or order reference"
        selects={[
          { name: 'status', value: status, label: 'Status', options: [['bounced', 'Bounced'], ['spam_complaint', 'Marked as spam'], ['opened', 'Opened'], ['delivered', 'Delivered'], ['queued', 'Sending']] },
          { name: 'kind', value: kind, label: 'Type', options: kinds.map((k) => [k, emailKindLabels[k]]) },
        ]}
      />
      <Card>
        {result.items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Email</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead>Status</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {result.items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <span className="block max-w-md truncate font-medium">{e.subject}</span>
                    <span className="block text-xs text-muted-foreground">
                      {emailKindLabels[e.kind] ?? e.kind.replace(/_/g, ' ')}
                      {e.reference && (
                        <>
                          {' · '}
                          <Link href={e.orderId ? `/orders/${e.orderId}` : `/orders?q=${encodeURIComponent(e.reference)}`} className="font-mono hover:text-lime">
                            {e.reference}
                          </Link>
                        </>
                      )}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Link href={e.userId ? `/users/${e.userId}` : `/users?q=${encodeURIComponent(e.to)}`} className="hover:text-lime">
                      {e.to}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(e.sentAt)}</TableCell>
                  <TableCell>
                    <Status value={`email_${e.status}`} />
                    {e.bounceReason && <span className="mt-1 block max-w-xs text-xs text-[#ff8a8a]">{e.bounceReason}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No emails match">Try the full email address, or the order reference like VLO-123456.</Empty>
        )}
      </Card>
      <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, status, kind }} />
    </>
  );
}
