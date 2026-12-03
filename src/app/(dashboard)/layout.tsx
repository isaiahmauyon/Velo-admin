import { Sidebar } from '@/components/sidebar';
import { requireAdmin } from '@/server/auth';
import { signOut } from '@/server/actions';
import { attentionCounts } from '@/server/queries';

export default async function DashboardLayout({ children }: LayoutProps<'/'>) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-svh lg:flex">
      <Sidebar admin={{ name: admin.name, email: admin.email, role: admin.role }} counts={attentionCounts()} signOut={signOut} />
      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-[1200px]">{children}</div>
      </main>
    </div>
  );
}
