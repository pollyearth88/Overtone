'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { TABS, isActiveTab } from './tabs';

/**
 * Bottom tab bar, on anything narrower than a desktop. `SideNav` takes over from
 * there.
 */
export function TabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      data-tab-bar
      className="bg-surface/95 border-border fixed inset-x-0 bottom-0 z-20 border-t backdrop-blur-sm lg:hidden"
    >
      <ul className="mx-auto flex w-full max-w-[480px] items-stretch pb-[env(safe-area-inset-bottom)]">
        {TABS.map((tab) => {
          const { href, label, name, Icon } = tab;
          const active = isActiveTab(tab, pathname);

          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                aria-label={name}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 transition-colors duration-150',
                  active ? 'text-primary' : 'text-muted hover:text-text',
                )}
              >
                <Icon width={22} height={22} strokeWidth={active ? 2.1 : 1.75} />
                <span className={cn('text-[11px] leading-none', active && 'font-medium')}>
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
