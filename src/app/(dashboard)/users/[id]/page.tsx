import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { EmailsCard, NotesCard } from '@/components/staff-panels';
import { Card, CardHeader, Empty, Field, PageHeader, Status } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { reactivateUser, suspendUser } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { getUser } from '@/server/queries';

export async function generateMetadata({ params }: PageProps<'/users/[id]'>) {
  return { title: getUser((await params).id)?.user.name ?? 'User' };
}

export default async function UserPage({ params }: PageProps<'/users/[id]'>) {
  const admin = await requireAdmin();
  const data = getUser((await params).id);
  if (!data) notFound();
  const { user, orders, host, reports, notes, emails, suppressed } = data;
  const allowed = can(admin.role, 'users.suspend');

  return (
    <>
      <PageHeader
        back={{ href: '/users', label: 'Users' }}
        title={user.name}
        description={<><Status value={user.status} /> <span className="ml-2">{user.email}</span></>}
        actions={
          user.status === 'active' ? (
            <ActionDialog
              action={suspendUser}
              fields={{ id: user.id }}
              tone="danger"
              label="Suspend account"
              title={`Suspend ${user.name}?`}
              description="They’re signed out everywhere and can’t buy tickets or host events. Tickets they already hold stay valid. They’re emailed your reason."
              disabledReason={allowed ? undefined : 'Your role can’t do this.'}
            />
          ) : (
            <ActionDialog
              action={reactivateUser}
              fields={{ id: user.id }}
              label="Reactivate account"
              title={`Reactivate ${user.name}?`}
              description="They can sign in, buy tickets and host again."
              disabledReason={allowed ? undefined : 'Your role can’t do this.'}
            />
          )
        }
      />

      {user.suspendedReason && (
        <p className="mb-4 rounded-xl border border-[#ff6b6b]/25 bg-[#ff6b6b]/10 px-4 py-3 text-sm text-[#ffb0b0]">
          <span className="font-semibold">Suspended:</span> {user.suspendedReason}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title={`Orders (${orders.length})`} />
          {orders.length ? (
            <Table>
              <TableHeader>
                <tr>
                  <TableHead>Event</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <Link href={`/events/${o.eventId}`} className="font-medium hover:text-lime">{o.eventTitle}</Link>
                      <span className="block text-xs text-muted-foreground">{o.reference} · {o.quantity} ticket{o.quantity > 1 ? 's' : ''} · {timeAgo(o.createdAt)}</span>
                    </TableCell>
                    <TableCell><Status value={o.status} /></TableCell>
                    <TableCell className="text-right">{formatNaira(o.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Empty title="No orders yet" />
          )}
        </Card>

        <div className="space-y-4">
          <Card className="px-5 py-2">
            <dl className="divide-y divide-white/[0.06]">
              <Field label="Type">{user.role === 'organizer' ? 'Organizer' : 'Attendee'}</Field>
              <Field label="Phone">{user.phone ?? '—'}</Field>
              <Field label="City">{user.city}</Field>
              <Field label="Joined">{formatDate(user.createdAt)}</Field>
              <Field label="Last seen">{timeAgo(user.lastSeenAt)}</Field>
              <Field label="Tickets bought">{user.ticketsBought}</Field>
              <Field label="Total spent">{formatNaira(user.spent)}</Field>
              {host && <Field label="Hosts as"><Link href={`/hosts?q=${encodeURIComponent(host.name)}`} className="hover:text-lime">{host.name}</Link></Field>}
              <Field label="User ID"><code className="text-xs">{user.id}</code></Field>
            </dl>
          </Card>
          {reports.length > 0 && (
            <Card>
              <CardHeader title={`Reports about this user (${reports.length})`} />
              <ul className="divide-y divide-white/[0.06]">
                {reports.map((r) => (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    <Status value={r.status} />
                    <p className="mt-1.5 text-white/80">{r.detail}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <NotesCard admin={admin} notes={notes} targetType="user" targetId={user.id} />
          <EmailsCard admin={admin} emails={emails} suppressed={suppressed} viewAllHref={`/emails?q=${encodeURIComponent(user.email)}`} />
        </div>
      </div>
    </>
  );
}
