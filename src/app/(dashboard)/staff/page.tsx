import type { Metadata } from 'next';
import { ActionDialog } from '@/components/action-dialog';
import { Card, CardHeader, PageHeader, Pill, SelectField, Status, TextField } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatDateTime, initials, isPast, timeAgo } from '@/lib/format';
import { can, roleLabels } from '@/lib/permissions';
import { changeAdminRole, inviteAdmin, resendStaffInvite, resetStaffAuthenticator, setAdminStatus } from '@/server/api-actions';
import { fetchStaff } from '@/server/api/platform';
import { requireAdmin } from '@/server/auth';
import type { AdminRole } from '@/server/types';

export const metadata: Metadata = { title: 'Staff' };

const roleOptions = (Object.keys(roleLabels) as AdminRole[]).map((r) => [r, roleLabels[r].name] as [string, string]);

export default async function StaffPage() {
  const admin = await requireAdmin();
  const admins = await fetchStaff();
  const noRole = can(admin.role, 'staff.manage') ? undefined : 'Only admins can manage staff.';
  // A UI hint only: the backend refuses to demote or disable the last active admin either way.
  const activeOwners = admins.filter((a) => a.role === 'owner' && a.status === 'active').length;
  const lastOwner = (a: (typeof admins)[number]) => a.role === 'owner' && a.status === 'active' && activeOwners <= 1;

  return (
    <>
      <PageHeader
        title="Staff"
        description="Who can use this console and what they can do. Disabling someone signs them out straight away."
        actions={
          <ActionDialog
            action={inviteAdmin}
            fields={{}}
            size="default"
            label="Invite staff"
            title="Invite someone to the console"
            description="They get an email with a link to set a password and add Velo to an authenticator app. The link expires after a few days; you can resend it from here."
            reason="none"
            disabledReason={noRole}
          >
            <TextField label="Full name" name="name" required autoComplete="off" />
            <TextField label="Work email" name="email" type="email" required placeholder="name@velo.events" autoComplete="off" />
            <SelectField label="Role" name="role" defaultValue="support" options={roleOptions} />
          </ActionDialog>
        }
      />

      <Card>
        <Table>
          <TableHeader>
            <tr>
              <TableHead>Person</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last sign-in</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </tr>
          </TableHeader>
          <TableBody>
            {admins.map((a) => (
              <TableRow key={a.id}>
                <TableCell>
                  <span className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-xs font-bold">{initials(a.name)}</span>
                    <span>
                      <span className="block font-semibold">
                        {a.name} {a.id === admin.id && <span className="font-normal text-muted-foreground">(you)</span>}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {a.email}
                        {a.invitedBy && ` · invited by ${a.invitedBy}`}
                        {a.createdAt && ` · since ${formatDate(a.createdAt)}`}
                      </span>
                      {a.inviteExpiresAt && a.status === 'invited' && <InviteExpiry at={a.inviteExpiresAt} />}
                    </span>
                  </span>
                </TableCell>
                <TableCell>
                  <Pill tone={a.role === 'owner' ? 'lime' : 'gray'}>{roleLabels[a.role].name}</Pill>
                </TableCell>
                <TableCell>
                  <Status value={a.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{a.lastSignInAt ? timeAgo(a.lastSignInAt) : '—'}</TableCell>
                <TableCell className="text-right">
                  <span className="inline-flex flex-wrap justify-end gap-1.5">
                    {a.status === 'invited' && (
                      <ActionDialog
                        action={resendStaffInvite}
                        fields={{ id: a.id, name: a.name, email: a.email }}
                        tone="outline"
                        label="Resend invite"
                        title={`Send ${a.name} a new invite?`}
                        description={`A fresh link goes to ${a.email}. The old link stops working.`}
                        reason="none"
                        confirmLabel="Send invite"
                        disabledReason={noRole}
                      />
                    )}
                    {a.status === 'active' && (
                      <ActionDialog
                        action={resetStaffAuthenticator}
                        fields={{ id: a.id, name: a.name }}
                        tone="outline"
                        label="Reset authenticator"
                        title={`Reset ${a.name}’s authenticator?`}
                        description={`Use this when they’ve lost their phone or authenticator app. They’re signed out, can’t sign in, and get an email at ${a.email} to set a new password and add Velo to an authenticator again. Check it’s really them first (call them on a number you know).`}
                        reasonPlaceholder="Why, e.g. lost phone, confirmed by call"
                        confirmLabel="Reset and email them"
                        disabledReason={noRole ?? (a.id === admin.id ? 'Ask another admin to reset yours.' : undefined)}
                      />
                    )}
                    {a.status !== 'disabled' && (
                      <ActionDialog
                        action={changeAdminRole}
                        fields={{ id: a.id, name: a.name }}
                        tone="outline"
                        label="Change role"
                        title={`Change ${a.name}’s role`}
                        description="Their access changes on their next click. There must always be at least one admin."
                        disabledReason={noRole ?? (lastOwner(a) ? 'They’re the only admin. Make someone else an admin first.' : undefined)}
                      >
                        <SelectField label="New role" name="role" defaultValue={a.role} options={roleOptions} />
                      </ActionDialog>
                    )}
                    {a.status === 'disabled' ? (
                      <ActionDialog
                        action={setAdminStatus}
                        fields={{ id: a.id, name: a.name, status: 'active' }}
                        label="Re-enable"
                        title={`Let ${a.name} sign in again?`}
                        description="They keep the role they had."
                        disabledReason={noRole}
                      />
                    ) : (
                      <ActionDialog
                        action={setAdminStatus}
                        fields={{ id: a.id, name: a.name, status: 'disabled' }}
                        tone="danger"
                        label="Disable"
                        title={`Disable ${a.name}?`}
                        description="They’re signed out everywhere and can’t sign in. Their audit history stays."
                        disabledReason={noRole ?? (a.id === admin.id ? 'You can’t disable yourself.' : lastOwner(a) ? 'There has to be at least one active admin.' : undefined)}
                      />
                    )}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card className="mt-4">
        <CardHeader title="What each role can do" />
        <div className="grid gap-px bg-white/[0.06] sm:grid-cols-2">
          {Object.values(roleLabels).map((r) => (
            <div key={r.name} className="bg-card px-5 py-4 text-sm">
              <p className="font-semibold">{r.name}</p>
              <p className="mt-1 text-muted-foreground">{r.summary}</p>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

/** "Invite expires in 2d", or that it has expired, for someone who hasn't accepted yet. */
function InviteExpiry({ at }: { at: string }) {
  if (Number.isNaN(Date.parse(at))) return null;
  const expired = isPast(at);
  return (
    <span className={`block text-xs ${expired ? 'text-[#ff8a8a]' : 'text-amber'}`} title={formatDateTime(at)}>
      {expired ? `Invite expired ${formatDateTime(at)}. Resend it.` : `Invite expires ${timeAgo(at)}`}
    </span>
  );
}
