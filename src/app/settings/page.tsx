import type { Metadata } from 'next';
import Link from 'next/link';

import { ReminderSetting } from '@/components/reminders/ReminderSetting';
import { AccountSetting } from '@/components/settings/AccountSetting';
import { DeleteAccount } from '@/components/settings/DeleteAccount';
import { DrillSettings } from '@/components/settings/DrillSettings';
import { MidiSetting } from '@/components/settings/MidiSetting';
import { PlacementSetting } from '@/components/settings/PlacementSetting';
import { PrivacySetting } from '@/components/settings/PrivacySetting';
import { ThemeSetting } from '@/components/settings/ThemeSetting';

export const metadata: Metadata = {
  title: 'Settings — Overtone',
  description: 'Your account, how drills behave, reminders and appearance.',
};

const LEGAL_LINKS = [
  { href: '/about', label: 'About' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const;

export default function SettingsPage() {
  return (
    <main id="main" className="pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="text-muted mt-1 text-sm">Your account, how drills behave, and appearance.</p>

      <div className="mt-5 flex flex-col gap-4">
        <AccountSetting />
        <PrivacySetting />
        <DrillSettings />
        <MidiSetting />
        <ReminderSetting />
        <PlacementSetting />
        <ThemeSetting />
        <DeleteAccount />
      </div>

      <nav aria-label="About and legal" className="mt-4 flex justify-center gap-4">
        {LEGAL_LINKS.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="text-muted hover:text-text inline-flex min-h-11 min-w-11 items-center justify-center text-sm underline underline-offset-4"
          >
            {label}
          </Link>
        ))}
      </nav>
    </main>
  );
}
