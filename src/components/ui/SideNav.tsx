'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Wordmark } from '@/components/Wordmark';
import { cn } from '@/lib/cn';
import { SettingsIcon } from './icons';
import { TABS, isActiveTab, type Tab } from './tabs';

const SETTINGS: Tab = {
  href: '/settings',
  label: 'Settings',
  Icon: SettingsIcon,
  also: ['/about', '/privacy', '/terms'],
};

function NavLink({ tab, pathname }: { tab: Tab; pathname: string }) {
  const { href, label, name, Icon } = tab;
  const active = isActiveTab(tab, pathname);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'rounded-control flex min-h-11 items-center gap-3 px-3 text-[15px] transition-colors duration-150',
        active ? 'bg-track text-text font-medium' : 'text-muted hover:bg-track/60 hover:text-text',
      )}
    >
      <Icon width={20} height={20} strokeWidth={active ? 2.1 : 1.75} />
      {name ?? label}
    </Link>
  );
}

/** The desktop's navigation, from 1024px. The phone has `TabBar`. */
export function SideNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="border-border bg-surface fixed inset-y-0 left-0 z-50 hidden w-60 flex-col gap-1 border-r p-4 lg:flex"
    >
      <div className="mb-4 px-2">
        <Wordmark />
      </div>
      {TABS.map((tab) => (
        <NavLink key={tab.href} tab={tab} pathname={pathname} />
      ))}
      <div className="mt-auto">
        <NavLink tab={SETTINGS} pathname={pathname} />
      </div>
    </nav>
  );
}
