import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { EmailsCard, NotesCard } from '@/components/staff-panels';
import { Card, CardHeader, Empty, Field, PageHeader, Status } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { addNote, reactivateUser, suspendUser, unblockEmail } from '@/server/api-actions';
import { fetchUserOrders } from '@/server/api/orders';
import { fetchNotes, fetchUserEmails } from '@/server/api/staff-panels';
import { fetchUser } from '@/server/api/users';
import { requireAdmin } from '@/server/auth';

export async function generateMetadata({ params }: PageProps<'/users/[id]'>) {
  const data = await fetchUser((await params).id).catch(() => null);
  return { title: data?.user.name ?? 'User' };
}

export default async function UserPage({ params }: PageProps<'/users/[id]'>) {
  const admin = await requireAdmin();
  const data = await fetchUser((await params).id);
  if (!data) notFound();
  const { user, host, reports } = data;
  const [notes, mail, orders] = await Promise.all([fetchNotes('user', user.id), fetchUserEmails(user.id, user.email), fetchUserOrders(user.id).catch(() => null)]);
  const allowed = can(admin.role, 'users.suspend');
  const ordersHref = `/orders?userId=${user.id}`;

  return (
    <>
      <PageHeader
        back={{ href: '/users', label: 'Users' }}
        title={user.name}
        description={<><Status value={user.status} /> <span className="ml-2">{user.email}</span></>}
        actions={
          user.status === 'suspended' ? (
            <ActionDialog
              action={reactivateUser}
              fields={{ id: user.id }}
              label="Reactivate account"
              title={`Reactivate ${user.name}?`}
              description="They can sign in, buy tickets and host again."
              disabledReason={allowed ? undefined : 'Your role can’t do this.'}
            />
          ) : (
            <ActionDialog
              action={suspendUser}
              fields={{ id: user.id }}
              tone="danger"
              label="Suspend account"
              title={`Suspend ${user.name}?`}
              description="They’re signed out everywhere and can’t buy tickets or host events. Tickets they already hold stay valid. They’re emailed your reason."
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
        <div className="space-y-4">
          <Card>
            <CardHeader
              title={orders ? `Orders (${orders.total})` : 'Orders'}
              action={orders && orders.total > 0 && <Link href={ordersHref} className="text-xs font-semibold text-lime hover:underline">All orders</Link>}
            />
            {!orders ? (
              <Empty title="Couldn’t load orders">Refresh the page to try again.</Empty>
            ) : orders.items.length ? (
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead>Order</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </tr>
                </TableHeader>
                <TableBody>
                  {orders.items.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell>
                        <Link href={`/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-lime">{o.reference}</Link>
                        {o.eventTitle &&
                          (o.eventId ? (
                            <Link href={`/events/${o.eventId}`} className="block max-w-72 truncate text-xs text-muted-foreground hover:text-lime">{o.eventTitle}</Link>
                          ) : (
                            <span className="block max-w-72 truncate text-xs text-muted-foreground">{o.eventTitle}</span>
                          ))}
                        <span className="block text-xs text-muted-foreground">
                          {[o.createdAt && formatDateTime(o.createdAt), o.quantity !== undefined && `${o.quantity}×`].filter(Boolean).join(' · ')}
                        </span>
                      </TableCell>
                      <TableCell><Status value={o.status} /></TableCell>
                      <TableCell className="text-right tabular-nums">{o.total !== undefined ? formatNaira(o.total) : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty title="No orders yet" />
            )}
            {orders && orders.total > orders.items.length && (
              <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-muted-foreground">
                Showing the latest {orders.items.length}. <Link href={ordersHref} className="font-semibold text-lime hover:underline">See all {orders.total}</Link>
              </p>
            )}
          </Card>
          <NotesCard admin={admin} notes={notes} targetType="user" targetId={user.id} save={addNote} />
          {mail && <EmailsCard admin={admin} emails={mail.emails} suppressed={mail.suppressed} unblock={unblockEmail} viewAllHref={`/emails?userId=${user.id}`} />}
        </div>

        <div className="space-y-4">
          <Card className="px-5 py-2">
            <dl className="divide-y divide-white/[0.06]">
              <Field label="Type">{user.role === 'organizer' ? 'Organizer' : 'Attendee'}</Field>
              <Field label="Phone">{user.phone ?? '—'}</Field>
              {user.city && <Field label="City">{user.city}</Field>}
              {user.createdAt && <Field label="Joined">{formatDate(user.createdAt)}</Field>}
              {user.lastSeenAt && <Field label="Last seen">{timeAgo(user.lastSeenAt)}</Field>}
              {user.orderCount !== undefined && <Field label="Orders"><Link href={ordersHref} className="hover:text-lime">{user.orderCount}</Link></Field>}
              {user.ticketsBought !== undefined && <Field label="Tickets bought">{user.ticketsBought}</Field>}
              {user.spent !== undefined && <Field label="Total spent">{formatNaira(user.spent)}</Field>}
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
                    <div className="flex items-center gap-2">
                      <Status value={r.status} />
                      {(r.reporterName || r.createdAt) && <span className="text-xs text-muted-foreground">{[r.reporterName, r.createdAt && timeAgo(r.createdAt)].filter(Boolean).join(' · ')}</span>}
                    </div>
                    {r.detail && <p className="mt-1.5 text-white/80">{r.detail}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
