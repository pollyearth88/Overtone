import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FONTS, LIBRARIES, NOT_USED, SAMPLE_COLLECTION, SAMPLES } from './credits';

const FILE = readFileSync(join(process.cwd(), 'docs', 'CREDITS.md'), 'utf8').replace(/\r\n/g, '\n');

/** `[ref]: https://…` at the foot of the file. */
const LINKS = new Map(
  [...FILE.matchAll(/^\[([^\]]+)\]: (\S+)$/gm)].map((match) => [match[1] ?? '', match[2] ?? '']),
);

/** The body rows of the table whose first heading is `heading`, as cells. */
function table(heading: string): string[][] {
  const lines = FILE.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`| ${heading} `));
  if (start === -1) throw new Error(`No "${heading}" table in CREDITS.md`);
  const rows: string[][] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  }
  return rows;
}

/** `[Name][ref]` → the name and where it points. */
function linked(cell: string | undefined): { name: string; url: string } {
  const match = /\[([^\]]+)\]\[([^\]]+)\]/.exec(cell ?? '');
  const url = LINKS.get(match?.[2] ?? '');
  if (!match?.[1] || !url) throw new Error(`No link in "${cell}"`);
  return { name: match[1], url };
}

describe('the About page credits', () => {
  it('has every instrument, with its source', () => {
    const rows = table('Instrument in Overtone');
    expect(rows).toHaveLength(SAMPLES.length);
    for (const [instrument, source] of rows) {
      const credit = SAMPLES.find((sample) => sample.instrument === instrument);
      expect(credit?.source, instrument).toEqual(linked(source));
      const pack = /`([^`]+)`/.exec(source ?? '')?.[1];
      expect(credit?.pack, instrument).toBe(pack);
    }
  });

  it.each([
    ['Library', LIBRARIES],
    ['Font', FONTS],
  ] as const)('has every row of the %s table, with its licence', (heading, credits) => {
    const rows = table(heading);
    expect(rows.length).toBeGreaterThan(0);
    for (const [name, licence] of rows) {
      expect(credits).toContainEqual(expect.objectContaining({ ...linked(name), licence }));
    }
  });

  it('credits the collection the way its licence asks', () => {
    const { name, author, url, licence } = SAMPLE_COLLECTION;
    expect(FILE).toContain(`[${name}][tji]`);
    expect(LINKS.get('tji')).toBe(url);
    expect(FILE.replace(/\s+/g, ' ')).toContain(`by ${author}`);
    expect(FILE).toContain(`[${licence.name}][ccby3]`);
    expect(LINKS.get('ccby3')).toBe(licence.url);
  });

  it('has every link in the file', () => {
    const urls = [
      SAMPLE_COLLECTION.url,
      SAMPLE_COLLECTION.licence.url,
      ...SAMPLES.map((sample) => sample.source.url),
      ...[...LIBRARIES, ...FONTS, ...NOT_USED].map((credit) => credit.url),
    ];
    expect(LINKS.size).toBeGreaterThan(0);
    for (const url of LINKS.values()) expect(urls).toContain(url);
  });
});
