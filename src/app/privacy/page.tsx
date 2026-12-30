import type { Metadata } from 'next';

import {
  Bullets,
  Facts,
  LegalPage,
  LinkRow,
  OutLink,
  PageLink,
  type LegalSection,
} from '@/components/legal/LegalPage';
import { ACCOUNT_DATA, DEVICE_DATA } from '@/lib/legal/data';
import { CONTACT_EMAIL, MINIMUM_AGE, OPERATOR } from '@/lib/legal/placeholders';

export const metadata: Metadata = {
  title: 'Privacy policy — Overtone',
  description:
    'What Overtone stores, who handles it, what other players see, and how to delete it.',
};

const SECTIONS: readonly LegalSection[] = [
  {
    id: 'device',
    title: 'What’s kept on your device',
    body: (
      <>
        <p>
          Your browser stores these. If you don’t have an account, your practice stays here and we
          never receive it.
        </p>
        <Facts items={DEVICE_DATA} />
        <p>
          If you connect a MIDI keyboard, the app reads the notes in your browser to work out your
          answer. It doesn’t save or send the notes themselves.
        </p>
      </>
    ),
  },
  {
    id: 'account',
    title: 'What’s kept in your account',
    body: (
      <>
        <p>If you sign in, we store this in our database.</p>
        <Facts
          items={[
            {
              title: 'Your sign-in details',
              what: 'Your email address, when you signed up and when you last signed in. There’s no password. Our sign-in provider, Supabase, also records the IP address and browser behind each sign-in. If you use Google, Google sends your name, email address and a link to your profile picture. The app doesn’t use the picture.',
            },
            ...ACCOUNT_DATA,
          ]}
        />
      </>
    ),
  },
  {
    id: 'others',
    title: 'What other players can see',
    body: (
      <>
        <p>
          Other players know you by your username. The app never shows them your email address or
          your Google name.
        </p>
        <Bullets
          items={[
            {
              id: 'boards',
              text: 'Leaderboards show your username, daily challenge score and rank to anyone signed in with a username. To leave the Everyone boards, open Settings and turn on “Hide me from the Everyone leaderboards”. Friends still see you on the Friends boards.',
            },
            {
              id: 'link',
              text: 'A challenge link shows your username, your score, the skill and the level to anyone who has the link, signed in or not.',
            },
            {
              id: 'opponents',
              text: 'When you play a friend challenge, the person who made it sees your username, score, accuracy and typical answer time. You see theirs. Other people who play it see the maker’s result and their own.',
            },
            {
              id: 'names',
              text: 'Anyone can check whether a username is taken, and players can send you a friend request if they know yours.',
            },
          ]}
        />
        <p>Nobody else sees your practice sessions, levels, streak or individual answers.</p>
      </>
    ),
  },
  {
    id: 'not-collected',
    title: 'What we don’t collect',
    body: (
      <>
        <p>
          Overtone has no ads, no analytics and no tracking tools, and we don’t sell your data. It
          takes no payments, so we hold no card details. The app doesn’t ask for your microphone,
          location or contacts. Fonts and sounds come from our own site.
        </p>
      </>
    ),
  },
  {
    id: 'who',
    title: 'Who handles it',
    body: (
      <>
        <p>
          {OPERATOR} runs Overtone and is responsible for your data. These companies handle some of
          it for us:
        </p>
        <Facts
          items={[
            {
              title: 'Supabase',
              what: (
                <>
                  Runs the database and sign-in, and sends the sign-in emails. Our database is on
                  the west coast of the United States.{' '}
                  <OutLink href="https://supabase.com/privacy">Supabase’s privacy policy</OutLink>
                </>
              ),
            },
            {
              title: 'Vercel',
              what: (
                <>
                  Hosts the site and marks challenge answers. Like most web hosts it logs each
                  request, including your IP address, your browser and the page you asked for. This
                  happens whether or not you sign in.{' '}
                  <OutLink href="https://vercel.com/legal/privacy-policy">
                    Vercel’s privacy policy
                  </OutLink>
                </>
              ),
            },
            {
              title: 'Google, if you sign in with it',
              what: (
                <>
                  Confirms who you are, and so knows you use Overtone.{' '}
                  <OutLink href="https://policies.google.com/privacy">
                    Google’s privacy policy
                  </OutLink>
                </>
              ),
            },
            {
              title: 'Your browser’s notification service, if you turn on reminders',
              what: 'Google, Apple, Mozilla or Microsoft, depending on your browser. We send it the reminder and it passes that to your device. Everyone gets the same message, with nothing about you in it.',
            },
          ]}
        />
        <p>
          If you live outside the United States, using an account means your data goes there. We may
          also have to share data if the law requires it.
        </p>
      </>
    ),
  },
  {
    id: 'why',
    title: 'Why we use it',
    body: (
      <>
        <p>Some laws ask us to name a reason for each use. Ours are:</p>
        <Facts
          items={[
            {
              title: 'To give you the service you asked for',
              what: 'Signing you in, saving and syncing practice, choosing what you hear next, scoring challenges and connecting you with friends.',
            },
            {
              title: 'Because you said yes',
              what: 'Reminders. You can say no again at any time.',
            },
            {
              title: 'To keep Overtone fair and working',
              what: 'Leaderboards, reports, blocks, request limits, and the logs we use to fix faults and stop abuse. The law calls this a legitimate interest, and you can object to it.',
            },
          ]}
        />
      </>
    ),
  },
  {
    id: 'how-long',
    title: 'How long we keep it',
    body: (
      <>
        <p>
          We keep account data until you delete it. Nothing clears out old practice, old results or
          unused accounts on a timer.
        </p>
        <Bullets
          items={[
            {
              id: 'challenges',
              text: 'You can play a friend challenge for seven days after its maker does. After that nobody new can play, but the challenge and its scores stay, and the link still shows the maker’s username and score.',
            },
            {
              id: 'push',
              text: 'We delete a reminder address when you turn reminders off, when you sign out in that browser, or when the notification service tells us it no longer works.',
            },
            {
              id: 'logs',
              text: 'Supabase and Vercel decide how long to keep their own logs and backups.',
            },
          ]}
        />
      </>
    ),
  },
  {
    id: 'delete',
    title: 'How to delete it',
    body: (
      <>
        <h3 className="font-medium">Delete your account</h3>
        <ol className="marker:text-muted flex list-decimal flex-col gap-1.5 pl-5">
          <li>
            Open <PageLink href="/settings">Settings</PageLink> while signed in and scroll to
            “Delete”.
          </li>
          <li>Choose “Delete my account”.</li>
          <li>Type DELETE, then press “Delete my account” again.</li>
        </ol>
        <p>
          Your account goes straight away, and so does everything listed under “What’s kept in your
          account”, apart from the items below. You can’t undo it. Challenges you made go too, along
          with other people’s scores in them. Someone else can then take your username.
        </p>
        <p>A few things stay:</p>
        <Bullets
          items={[
            {
              id: 'reports',
              text: 'Reports you sent about other players, without a link to you. Reports about you are deleted.',
            },
            {
              id: 'logs',
              text: 'Entries in Supabase’s and Vercel’s logs and backups, until those companies remove them. Supabase’s sign-in log can include your email address.',
            },
            {
              id: 'here',
              text: 'Small items on the device you used: settings, flashcard scores, challenges in progress and the notes about questions we’ve asked.',
            },
            {
              id: 'elsewhere',
              text: 'The copy of your progress on any other device you signed in on.',
            },
          ]}
        />
        <p>To remove what’s on a device, clear this site’s data in your browser’s settings.</p>

        <h3 className="mt-2 font-medium">Reset your progress</h3>
        <p>
          Settings → Delete → “Reset my progress” removes your levels, sessions, answers, review
          list and practice days, from this device and from your account if you’re signed in. Your
          daily and friend challenge results stay, and so do your settings and flashcard scores.
        </p>

        <h3 className="mt-2 font-medium">Turn off reminders</h3>
        <p>
          Settings → Daily reminder → “Turn off reminders”. Do this in each browser where you turned
          them on.
        </p>

        <h3 className="mt-2 font-medium">Sign out on a shared device</h3>
        <p>
          Signing out leaves a copy of your progress on the device, and the next person to use it
          can see it. To remove it, sign out first and then use “Reset my progress”. Once you’re
          signed out, that clears the device and leaves your account alone.
        </p>
      </>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: (
      <>
        <p>
          You must be at least {MINIMUM_AGE} to make an account. The app doesn’t ask your age. If
          you think a younger child has an account, write to {CONTACT_EMAIL} and we’ll delete it.
        </p>
        <p>Anyone can practise without an account, and that practice stays on the device.</p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your rights',
    body: (
      <>
        <p>Depending on where you live, the law may let you:</p>
        <Bullets
          items={[
            { id: 'access', text: 'ask for a copy of your data' },
            { id: 'correct', text: 'have mistakes corrected' },
            { id: 'delete', text: 'have your data deleted' },
            { id: 'object', text: 'object to how we use it, or ask us to limit that' },
            { id: 'complain', text: 'complain to your local data protection authority' },
          ]}
        />
        <p>
          Write to {CONTACT_EMAIL} from the address you sign in with. The app has no download button
          and no way to change a username, so ask us for those as well.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        When we change this page we’ll change the date at the top. If a change affects what we
        collect or who sees it, we’ll say so in the app before it starts.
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
            { href: '/terms', label: 'Terms' },
            { href: '/about', label: 'About Overtone' },
          ]}
        />
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      draft
      contents
      intro={
        <>
          <h2 className="text-lg font-semibold tracking-tight">The short version</h2>
          <Bullets
            items={[
              {
                id: 'local',
                text: 'You can practise without an account. Your progress then stays on your device.',
              },
              {
                id: 'account',
                text: 'With an account, we store your email address, your username and your practice history.',
              },
              {
                id: 'others',
                text: 'Other players see your username and your challenge results. They never see your email address.',
              },
              { id: 'ads', text: 'No ads, no tracking, and we don’t sell your data.' },
              { id: 'delete', text: 'You can delete your account in Settings at any time.' },
            ]}
          />
        </>
      }
      sections={SECTIONS}
    />
  );
}
