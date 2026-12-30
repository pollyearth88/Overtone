import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ACCOUNT_DATA, DEVICE_DATA, LIBRARY_KEYS, TABLES_WITHOUT_PERSONAL_DATA } from './data';

const root = process.cwd();

function tablesInMigrations(): string[] {
  const folder = join(root, 'supabase', 'migrations');
  const sql = readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(folder, name), 'utf8'))
    .join('\n');
  const names = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)];
  return [...new Set(names.map((match) => match[1] ?? ''))].sort();
}

/** Every quoted `overtone:…` or `overtone-…` name, up to its first variable part. */
function keysInCode(): string[] {
  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .filter((name) => !name.startsWith('lib/legal/') && !name.startsWith('lib/testing/'))
    .map((name) => join(root, 'src', name));
  const code = [...files, join(root, 'public', 'sw.js')]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n')
    // A notification's tag. The browser uses it to replace an old one; it isn't storage.
    .replace("tag: 'overtone-daily'", '');
  const names = [...code.matchAll(/['"`](overtone[:-][\w:-]*)/g)];
  return [...new Set(names.map((match) => match[1] ?? ''))].sort();
}

describe('the privacy policy', () => {
  it('accounts for every table in the database', () => {
    const covered = [
      ...ACCOUNT_DATA.flatMap((item) => item.tables),
      ...Object.keys(TABLES_WITHOUT_PERSONAL_DATA),
    ].sort();
    expect(covered).toEqual(tablesInMigrations());
  });

  it('accounts for everything the app stores on a device', () => {
    const covered = DEVICE_DATA.flatMap((item) => item.keys)
      .filter((key) => !LIBRARY_KEYS.includes(key))
      .sort();
    expect(covered).toEqual(keysInCode());
  });
});
