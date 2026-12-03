import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardHeader, PageHeader } from '@/components/ui-bits';
import { can } from '@/lib/permissions';
import { fetchSettings } from '@/server/api/platform';
import { requireAdmin } from '@/server/auth';
import { SettingsForm } from './settings-form';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const settings = await fetchSettings();
  const canEdit = can(admin.role, 'settings.edit');

  return (
    <>
      <PageHeader
        title="Settings"
        description={
          <>
            Platform rules that apply to every host and order. Staff and roles are on the{' '}
            <Link href="/staff" className="font-semibold text-lime hover:underline">
              Staff
            </Link>{' '}
            page.
          </>
        }
      />
      <Card className="max-w-2xl">
        <CardHeader title="Fees and payouts" action={canEdit ? undefined : <span className="text-xs text-muted-foreground">Only admins can change these</span>} />
        <SettingsForm settings={settings} canEdit={canEdit} />
      </Card>
    </>
  );
}
