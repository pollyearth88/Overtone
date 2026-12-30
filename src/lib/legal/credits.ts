/**
 * What docs/CREDITS.md says, for the About page. credits.test.ts fails if a
 * name, licence or link in that file is missing here.
 */

export interface Linked {
  name: string;
  url: string;
}

export interface Credit extends Linked {
  licence: string;
  usedFor: string;
}

export interface SampleCredit {
  instrument: string;
  source: Linked;
  /** The exact pack, where the source is a site with many. */
  pack?: string;
  /** What the original recordings were released under. */
  upstreamTerms: string;
}

/** Where all five sets were collected and edited. */
export const SAMPLE_COLLECTION = {
  name: 'tonejs-instruments',
  author: 'Nick Brosowsky',
  url: 'https://github.com/nbrosowsky/tonejs-instruments',
  licence: { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
} as const;

const VSCO2: Linked = {
  name: 'Versilian Studios Chamber Orchestra 2',
  url: 'https://vis.versilstudios.com/vsco-community.html',
};

export const SAMPLES: readonly SampleCredit[] = [
  { instrument: 'Piano', source: VSCO2, upstreamTerms: 'CC0' },
  {
    instrument: 'Acoustic guitar',
    source: {
      name: 'University of Iowa Electronic Music Studios',
      url: 'https://theremin.music.uiowa.edu/',
    },
    upstreamTerms: 'Free to use with attribution',
  },
  {
    instrument: 'Electric guitar',
    source: { name: 'Karoryfer Samples', url: 'https://www.karoryfer.com/karoryfer-samples' },
    upstreamTerms: 'Permissive, set by the uploader',
  },
  {
    instrument: 'Cello',
    source: { name: 'Freesound', url: 'https://freesound.org/' },
    pack: '12408__flcellogrl__real-cello-notes',
    upstreamTerms: 'Permissive, set by the uploader',
  },
  { instrument: 'Flute', source: VSCO2, upstreamTerms: 'CC0' },
];

/** In CREDITS.md, but not shipped, so the About page leaves it out. */
export const NOT_USED: readonly Linked[] = [
  {
    name: 'Salamander Grand Piano',
    url: 'https://archive.org/details/SalamanderGrandPianoV3',
  },
];

export const LIBRARIES: readonly Credit[] = [
  {
    name: 'Tone.js',
    url: 'https://tonejs.github.io/',
    licence: 'MIT',
    usedFor: 'Playing and timing the sounds',
  },
  {
    name: 'tonal',
    url: 'https://github.com/tonaljs/tonal',
    licence: 'MIT',
    usedFor: 'Notes, intervals, scales, chords and keys',
  },
  { name: 'Next.js', url: 'https://nextjs.org/', licence: 'MIT', usedFor: 'App framework' },
  { name: 'React', url: 'https://react.dev/', licence: 'MIT', usedFor: 'Screens and buttons' },
  { name: 'Tailwind CSS', url: 'https://tailwindcss.com/', licence: 'MIT', usedFor: 'Styling' },
  {
    name: 'next-themes',
    url: 'https://github.com/pacocoursey/next-themes',
    licence: 'MIT',
    usedFor: 'Light and dark themes',
  },
  // The rest are not in CREDITS.md yet. Licences are from each package.json.
  {
    name: 'supabase-js and ssr',
    url: 'https://github.com/supabase/supabase-js',
    licence: 'MIT',
    usedFor: 'Accounts and syncing',
  },
  {
    name: 'Zustand',
    url: 'https://github.com/pmndrs/zustand',
    licence: 'MIT',
    usedFor: 'Keeping track of a session',
  },
  {
    name: 'idb-keyval',
    url: 'https://github.com/jakearchibald/idb-keyval',
    licence: 'Apache 2.0',
    usedFor: 'Saving progress on your device',
  },
  {
    name: 'web-push',
    url: 'https://github.com/web-push-libs/web-push',
    licence: 'MPL 2.0',
    usedFor: 'Sending reminders',
  },
  {
    name: 'clsx',
    url: 'https://github.com/lukeed/clsx',
    licence: 'MIT',
    usedFor: 'Styling',
  },
  {
    name: 'tailwind-merge',
    url: 'https://github.com/dcastil/tailwind-merge',
    licence: 'MIT',
    usedFor: 'Styling',
  },
];

export const FONTS: readonly Credit[] = [
  {
    name: 'Space Grotesk',
    url: 'https://fonts.google.com/specimen/Space+Grotesk',
    licence: 'SIL Open Font License 1.1',
    usedFor: 'Text and headings',
  },
  {
    name: 'JetBrains Mono',
    url: 'https://fonts.google.com/specimen/JetBrains+Mono',
    licence: 'SIL Open Font License 1.1',
    usedFor: 'Labels, levels, timers and scores',
  },
];
