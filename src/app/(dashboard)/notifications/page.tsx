import type { Metadata } from 'next';
import { NotificationForm } from './notification-form';
import { Card, CardHeader, PageHeader } from '@/components/ui-bits';
import { can } from '@/lib/permissions';
import { fetchNotificationEventOptions } from '@/server/api/notifications';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Send notification' };

export default async function NotificationsPage() {
  const admin = await requireAdmin();
  const eventOptions = await fetchNotificationEventOptions();
  const noRole = can(admin.role, 'notifications.send') ? undefined : 'Only the Owner role can send announcements.';

  return (
    <>
      <PageHeader
        title="Send notification"
        description="Send an announcement to Velo users. It appears in their notification list and can also be delivered as a browser or mobile push."
      />
      <Card>
        <CardHeader title="Announcement" action={<span className="text-xs text-muted-foreground">Saved to the audit log</span>} />
        <NotificationForm eventOptions={eventOptions} disabledReason={noRole} />
      </Card>
    </>
  );
}
