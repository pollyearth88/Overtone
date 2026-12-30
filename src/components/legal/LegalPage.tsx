import Link from 'next/link';
import type { ReactNode } from 'react';

import { ChevronRightIcon } from '@/components/ui/icons';
import { LAST_UPDATED } from '@/lib/legal/placeholders';

export interface LegalSection {
  /** Also the anchor. */
  id: string;
  title: string;
  body: ReactNode;
}

export interface LegalPageProps {
  title: string;
  intro: ReactNode;
  sections: readonly LegalSection[];
  /** Shows the draft notice and the last-updated date. */
  draft?: boolean;
  /** Lists the sections at the top. For the long pages. */
  contents?: boolean;
}

const STANDALONE_LINK =
  'text-primary inline-flex min-h-11 min-w-11 items-center font-medium underline underline-offset-4';

/** A 44px target in a line of text: the padding is taken back, so nothing moves. */
const INLINE_LINK = 'text-primary -my-3.5 inline-block py-3.5 underline underline-offset-2';

function DraftNotice() {
  return (
    <div role="note" className="border-accent bg-surface rounded-card mt-4 flex gap-3 border p-4">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="text-accent mt-0.5 size-5 shrink-0"
      >
        <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5z" />
        <path d="M14.5 6l3 3" />
      </svg>
      <div>
        <p className="font-medium">Draft for review</p>
        <p className="text-muted mt-0.5 text-sm">
          This page isn’t final. Words in [SQUARE BRACKETS] still need filling in.
        </p>
      </div>
    </div>
  );
}

/** The shell for About, Privacy and Terms. */
export function LegalPage({
  title,
  intro,
  sections,
  draft = false,
  contents = false,
}: LegalPageProps) {
  return (
    <main id="main" className="max-w-[65ch] pt-2 text-[15px] leading-relaxed wrap-anywhere">
      <Link
        href="/settings"
        className="text-muted hover:text-text -ml-1 inline-flex min-h-11 items-center gap-1 text-sm"
      >
        <ChevronRightIcon className="size-4 rotate-180" />
        Settings
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {draft ? (
        <>
          <p className="text-muted mt-1 text-sm">
            Last updated <time dateTime={LAST_UPDATED.iso}>{LAST_UPDATED.text}</time>
          </p>
          <DraftNotice />
        </>
      ) : null}
      <div className="mt-4 flex flex-col gap-3">{intro}</div>

      {contents ? (
        <nav
          aria-labelledby="contents"
          className="bg-surface border-border rounded-card mt-6 border px-4 pt-4 pb-2"
        >
          <h2 id="contents" className="font-medium">
            On this page
          </h2>
          <ul className="mt-1">
            {sections.map(({ id, title: name }) => (
              <li key={id}>
                <a href={`#${id}`} className={STANDALONE_LINK}>
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {sections.map(({ id, title: name, body }) => (
        <section key={id} aria-labelledby={id} className="mt-8">
          <h2 id={id} className="scroll-mt-4 text-lg font-semibold tracking-tight">
            {name}
          </h2>
          <div className="mt-2 flex flex-col gap-3">{body}</div>
        </section>
      ))}
    </main>
  );
}

/** A bulleted list. */
export function Bullets({ items }: { items: readonly { id: string; text: ReactNode }[] }) {
  return (
    <ul className="marker:text-muted flex list-disc flex-col gap-1.5 pl-5">
      {items.map(({ id, text }) => (
        <li key={id}>{text}</li>
      ))}
    </ul>
  );
}

/** Names with an explanation under each. Reads well at phone width, where a table doesn't. */
export function Facts({ items }: { items: readonly { title: string; what: ReactNode }[] }) {
  return (
    <dl className="border-border divide-border divide-y border-y">
      {items.map(({ title, what }) => (
        <div key={title} className="py-3">
          <dt className="font-medium">{title}</dt>
          <dd className="text-muted mt-0.5 text-sm leading-relaxed">{what}</dd>
        </div>
      ))}
    </dl>
  );
}

export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} rel="noreferrer" className={INLINE_LINK}>
      {children}
    </a>
  );
}

export function PageLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={INLINE_LINK}>
      {children}
    </Link>
  );
}

/** Links that stand on their own, so they get a full-size target. */
export function LinkRow({ links }: { links: readonly { href: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-6">
      {links.map(({ href, label }) => (
        <li key={href}>
          <Link href={href} className={STANDALONE_LINK}>
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
