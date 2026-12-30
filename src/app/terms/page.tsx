import type { Metadata } from 'next';

import {
  Bullets,
  LegalPage,
  LinkRow,
  PageLink,
  type LegalSection,
} from '@/components/legal/LegalPage';
import { CONTACT_EMAIL, JURISDICTION, MINIMUM_AGE, OPERATOR } from '@/lib/legal/placeholders';

export const metadata: Metadata = {
  title: 'Terms — Overtone',
  description: 'The rules for using Overtone, in plain language.',
};

const SECTIONS: readonly LegalSection[] = [
  {
    id: 'who',
    title: 'Who can use Overtone',
    body: (
      <p>
        Anyone can practise without an account. To make an account you must be at least{' '}
        {MINIMUM_AGE}. If you’re under 18, ask a parent or guardian to read these terms with you.
      </p>
    ),
  },
  {
    id: 'account',
    title: 'Your account and username',
    body: (
      <>
        <p>
          You sign in with an email link or with Google. Keep your email account secure, because
          anyone who can open your email can sign in as you.
        </p>
        <p>
          Other players see your username, and you can’t change it in the app. Don’t pick one that:
        </p>
        <Bullets
          items={[
            { id: 'offend', text: 'is offensive, hateful or sexual' },
            { id: 'pretend', text: 'pretends to be someone else' },
            { id: 'private', text: 'gives away private details, yours or anyone else’s' },
          ]}
        />
        <p>
          The app refuses some words. To report a name that gets through, tap it and choose
          “Report”. We may remove a username or an account that breaks these rules.
        </p>
      </>
    ),
  },
  {
    id: 'fair-play',
    title: 'Fair play',
    body: (
      <>
        <p>You get one attempt at each daily challenge and each friend challenge. Please don’t:</p>
        <Bullets
          items={[
            { id: 'bots', text: 'use a bot, a script or note-detecting software to answer' },
            { id: 'accounts', text: 'use extra accounts to get another attempt' },
            {
              id: 'break',
              text: 'send fake scores, overload the service or try to get around its limits',
            },
            { id: 'harass', text: 'use friend requests, challenges or reports to bother people' },
          ]}
        />
        <p>We may remove scores or close accounts over this.</p>
      </>
    ),
  },
  {
    id: 'content',
    title: 'What you can do with it',
    body: (
      <>
        <p>
          Use Overtone to train your ear, and to teach or practise with other people. You can share
          your scores and challenge links wherever you like.
        </p>
        <p>
          {OPERATOR} owns the app’s design, text and code. Don’t copy or resell the app without
          asking. The instrument sounds, fonts and open-source software belong to the people who
          made them, and their own licences apply. You’ll find them on the{' '}
          <PageLink href="/about">About page</PageLink>.
        </p>
      </>
    ),
  },
  {
    id: 'privacy',
    title: 'Your data',
    body: (
      <p>
        The <PageLink href="/privacy">privacy policy</PageLink> explains what we store and how to
        delete it.
      </p>
    ),
  },
  {
    id: 'promises',
    title: 'What we don’t promise',
    body: (
      <>
        <p>
          We provide Overtone as it is. It may have mistakes, go offline or lose data, and we can’t
          promise that it will improve your ear or get you through an exam. It’s a practice tool and
          doesn’t replace a teacher.
        </p>
        <p>Keep your volume at a safe level, above all with headphones.</p>
      </>
    ),
  },
  {
    id: 'liability',
    title: 'If something goes wrong',
    body: (
      <p>
        As far as the law allows, {OPERATOR} isn’t responsible for losses that come from using
        Overtone or from not being able to use it. Some rights can’t be signed away, such as your
        rights as a consumer where you live. These terms don’t change those.
      </p>
    ),
  },
  {
    id: 'ending',
    title: 'Ending your account',
    body: (
      <p>
        You can delete your account at any time in <PageLink href="/settings">Settings</PageLink>.
        We may close an account that breaks these terms, and we may change or shut down Overtone. If
        we plan to shut it down, we’ll try to tell you in the app first.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        When we change these terms we’ll change the date at the top. If a change matters to you as a
        player, we’ll say so in the app before it starts. If you don’t agree with it, you can stop
        using Overtone and delete your account.
      </p>
    ),
  },
  {
    id: 'law',
    title: 'Which law applies',
    body: (
      <p>
        The law of {JURISDICTION} applies to these terms, along with any consumer protections you
        have where you live.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <>
        <p>
          {OPERATOR}, {CONTACT_EMAIL}
        </p>
        <LinkRow
          links={[
            { href: '/privacy', label: 'Privacy policy' },
            { href: '/about', label: 'About Overtone' },
          ]}
        />
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms"
      draft
      contents
      intro={
        <p>
          These are the rules for using Overtone, which {OPERATOR} runs. By using the app you agree
          to them.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
