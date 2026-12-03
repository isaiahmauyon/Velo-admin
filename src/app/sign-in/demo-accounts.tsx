import { ArrowRight2 } from 'iconsax-reactjs';
import { roleLabels } from '@/lib/permissions';
import { demoSignIn } from '@/server/actions';
import { db } from '@/server/db';

/** One-click sign-in as each active staff role. Only rendered outside production. */
export function DemoAccounts({ next }: { next: string }) {
  const admins = db().admins.filter((a) => a.status === 'active');
  return (
    <section aria-labelledby="demo-heading" className="mt-8 border-t border-white/[0.08] pt-6">
      <h2 id="demo-heading" className="text-xs font-semibold">Demo accounts</h2>
      <p className="mt-1 text-xs text-muted-foreground">Sign in with one click to see what each role can do. Local only.</p>
      <ul className="mt-3 space-y-2">
        {admins.map((a) => (
          <li key={a.id}>
            <form action={demoSignIn}>
              <input type="hidden" name="adminId" value={a.id} />
              <input type="hidden" name="next" value={next} />
              <button
                type="submit"
                className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left transition-colors hover:border-lime/40 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {roleLabels[a.role].name}
                    <span className="truncate text-xs font-normal text-muted-foreground">{a.name}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{roleLabels[a.role].summary}</span>
                </span>
                <ArrowRight2 size={16} className="shrink-0 text-muted-foreground" />
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
