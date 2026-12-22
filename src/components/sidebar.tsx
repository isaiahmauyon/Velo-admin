'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Calendar, Card, DirectInbox, DocumentText, MessageText1, TicketDiscount, Lock1, People, Flag, Home2, Logout, Profile2User, Receipt2, Setting2, ShieldTick, Wallet3 } from 'iconsax-reactjs';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { initials } from '@/lib/format';
import { roleLabels } from '@/lib/permissions';
import type { AdminRole } from '@/server/types';

type Counts = { content: number; events: number; reports: number; hosts: number; orders: number; payouts: number; payments: number; privacy: number };

const sections = [
  {
    title: 'Overview',
    items: [{ title: 'Dashboard', href: '/', icon: Home2 }],
  },
  {
    title: 'Platform',
    items: [
      { title: 'Events', href: '/events', icon: Calendar, count: 'events' as const },
      { title: 'Users', href: '/users', icon: Profile2User },
      { title: 'Hosts', href: '/hosts', icon: ShieldTick, count: 'hosts' as const },
      { title: 'Reports', href: '/reports', icon: Flag, count: 'reports' as const },
      { title: 'Posts', href: '/content', icon: MessageText1, count: 'content' as const },
    ],
  },
  {
    title: 'Money',
    items: [
      { title: 'Orders', href: '/orders', icon: Receipt2, count: 'orders' as const },
      { title: 'Payouts', href: '/payouts', icon: Wallet3, count: 'payouts' as const },
      { title: 'Payout reviews', href: '/payout-reviews', icon: Wallet3 },
      { title: 'Fee income', href: '/fee-income', icon: Wallet3 },
      { title: 'Payment checks', href: '/payments', icon: Card, count: 'payments' as const },
      { title: 'Promo codes', href: '/promos', icon: TicketDiscount },
    ],
  },
  {
    title: 'Admin',
    items: [
      { title: 'Privacy requests', href: '/privacy', icon: Lock1, count: 'privacy' as const },
      { title: 'Send notification', href: '/notifications', icon: MessageText1 },
      { title: 'Email log', href: '/emails', icon: DirectInbox },
      { title: 'Staff', href: '/staff', icon: People },
      { title: 'Audit log', href: '/audit', icon: DocumentText },
      { title: 'Settings', href: '/settings', icon: Setting2 },
    ],
  },
];

export function Sidebar({
  admin,
  counts,
  signOut,
}: {
  admin: { name: string; email: string; role: AdminRole };
  counts: Counts;
  signOut: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const nav = (
    <nav aria-label="Admin navigation" className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      {sections.map((section) => (
        <div key={section.title}>
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">{section.title}</p>
          <ul className="space-y-0.5">
            {section.items.filter((item) => item.href !== '/fee-income' || admin.role === 'owner' || admin.role === 'finance').map(({ title, href, icon: Icon, ...rest }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              const count = 'count' in rest && rest.count ? counts[rest.count] : 0;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      active ? 'bg-white/[0.08] text-white' : 'text-white/60 hover:bg-white/[0.04] hover:text-white'
                    )}
                  >
                    <Icon size={18} variant={active ? 'Bold' : 'Linear'} className={active ? 'text-lime' : undefined} />
                    <span className="flex-1">{title}</span>
                    {count > 0 && (
                      <span className="min-w-5 rounded-full bg-pink/15 px-1.5 text-center text-[11px] font-semibold leading-5 text-pink">{count}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const account = (
    <div className="border-t border-white/[0.06] p-3">
      <div className="flex items-center gap-3 rounded-lg px-2 py-2">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-lime text-xs font-bold text-[#0b0b0c]">{initials(admin.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{admin.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{roleLabels[admin.role].name}</span>
        </span>
        <form action={signOut}>
          <button type="submit" aria-label="Sign out" title="Sign out" className="rounded-md p-2 text-white/50 hover:bg-white/[0.06] hover:text-white">
            <Logout size={18} />
          </button>
        </form>
      </div>
    </div>
  );

  const brand = (
    <Link href="/" className="flex items-center gap-2">
      <Image src="/brand/velo-icon.svg" alt="" width={28} height={28} unoptimized />
      <span className="text-xl font-bold tracking-[-0.06em]">velo</span>
      <span className="rounded-md bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lime">Admin</span>
    </Link>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#0f0f11] lg:flex">
        <div className="flex h-16 items-center px-6">{brand}</div>
        {nav}
        {account}
      </aside>

      {/* Phone and tablet */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/[0.06] bg-[#0f0f11]/95 px-4 backdrop-blur lg:hidden">
        {brand}
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-md p-2 text-white/70 hover:bg-white/[0.06]">
          <Menu className="size-5" />
        </button>
      </header>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-[#0f0f11]">
            <div className="flex h-14 items-center justify-between px-4">
              {brand}
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-md p-2 text-white/70 hover:bg-white/[0.06]">
                <X className="size-5" />
              </button>
            </div>
            {nav}
            {account}
          </div>
        </div>
      )}
    </>
  );
}
