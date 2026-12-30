import type { Metadata } from 'next';

import {
  Facts,
  LegalPage,
  LinkRow,
  OutLink,
  type LegalSection,
} from '@/components/legal/LegalPage';
import { FONTS, LIBRARIES, SAMPLE_COLLECTION, SAMPLES, type Credit } from '@/lib/legal/credits';
import { CONTACT_EMAIL } from '@/lib/legal/placeholders';

export const metadata: Metadata = {
  title: 'About — Overtone',
  description: 'What Overtone is, how it teaches, and who made the sounds and software it uses.',
};

function credits(list: readonly Credit[]) {
  return list.map(({ name, url, licence, usedFor }) => ({
    title: name,
    what: (
      <>
        {usedFor}. {licence}. <OutLink href={url}>{name} website</OutLink>
      </>
    ),
  }));
}

const SECTIONS: readonly LegalSection[] = [
  {
    id: 'how-it-teaches',
    title: 'How it teaches',
    body: (
      <>
        <p>
          You hear a key first, then a note, and you name the note’s place in that key. Musicians
          call this functional ear training. You learn how each note feels against home, so what you
          learn in C also works in E♭.
        </p>
        <p>
          Intervals, chords, progressions and short melodies build on that. A new level starts with
          a few choices and adds more as you get them right. Notes you miss come back sooner.
        </p>
      </>
    ),
  },
  {
    id: 'sounds',
    title: 'Sounds',
    body: (
      <>
        <p>
          The instruments are recordings from{' '}
          <OutLink href={SAMPLE_COLLECTION.url}>{SAMPLE_COLLECTION.name}</OutLink> by{' '}
          {SAMPLE_COLLECTION.author}, used under{' '}
          <OutLink href={SAMPLE_COLLECTION.licence.url}>{SAMPLE_COLLECTION.licence.name}</OutLink>.
        </p>
        <p>
          {SAMPLE_COLLECTION.author} collected them from the sources below and edited them: trimming
          silence, smoothing starts and ends, matching volume, removing noise and correcting some
          pitches.
        </p>
        <Facts
          items={SAMPLES.map(({ instrument, source, pack, upstreamTerms }) => ({
            title: instrument,
            what: (
              <>
                <OutLink href={source.url}>{source.name}</OutLink>
                {pack ? (
                  <>
                    , pack <span className="font-mono text-xs">{pack}</span>
                  </>
                ) : null}
                . Original terms: {upstreamTerms}. Edited set: {SAMPLE_COLLECTION.licence.name}.
              </>
            ),
          }))}
        />
      </>
    ),
  },
  { id: 'software', title: 'Software', body: <Facts items={credits(LIBRARIES)} /> },
  { id: 'fonts', title: 'Fonts', body: <Facts items={credits(FONTS)} /> },
  {
    id: 'contact',
    title: 'Contact and small print',
    body: (
      <>
        <p>Questions, problems or a missing credit: {CONTACT_EMAIL}</p>
        <LinkRow
          links={[
            { href: '/privacy', label: 'Privacy policy' },
            { href: '/terms', label: 'Terms' },
          ]}
        />
      </>
    ),
  },
];

export default function AboutPage() {
  return (
    <LegalPage
      title="About Overtone"
      intro={
        <p>
          Overtone is an ear-training app for musicians, from first-timers to people who transcribe.
          You practise in sessions of about five minutes, see how you’re doing, and can play a daily
          challenge with the same questions as everyone else. It’s free and has no ads.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
