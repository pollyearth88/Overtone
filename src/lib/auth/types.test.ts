import { describe, expect, it } from 'vitest';

import {
  displayNameFor,
  initialsFor,
  normaliseUsername,
  toProfile,
  usernameProblem,
  type ProfileRow,
} from './types';

function row(overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    username: null,
    display_name: null,
    plan: 'free',
    settings: {},
    hide_from_leaderboards: false,
    created_at: '2026-10-13T12:00:00.000Z',
    updated_at: '2026-10-13T12:00:00.000Z',
    ...overrides,
  };
}

describe('usernameProblem', () => {
  it('accepts a well-formed name', () => {
    expect(usernameProblem('micah')).toBeNull();
    expect(usernameProblem('abc')).toBeNull();
    expect(usernameProblem('a'.repeat(20))).toBeNull();
    expect(usernameProblem('ear_trainer_99')).toBeNull();
  });

  it('accepts uppercase, since it is lowercased before storing', () => {
    expect(usernameProblem('Micah')).toBeNull();
  });

  it('rejects the boundaries the database CHECK also rejects', () => {
    expect(usernameProblem('')).not.toBeNull();
    expect(usernameProblem('ab')).not.toBeNull();
    expect(usernameProblem('a'.repeat(21))).not.toBeNull();
  });

  it('rejects characters outside the pattern', () => {
    expect(usernameProblem('bad name')).not.toBeNull();
    expect(usernameProblem('bad-name')).not.toBeNull();
    expect(usernameProblem('bad.name')).not.toBeNull();
    expect(usernameProblem('bad!')).not.toBeNull();
    expect(usernameProblem('émile')).not.toBeNull();
  });

  it('measures the trimmed value, so spaces cannot pad a short name to length', () => {
    expect(usernameProblem('  ab  ')).not.toBeNull();
  });

  /**
   * The checks here only exist to save a round trip; `claim_username()` is the
   * authority. This asserts they agree on the rule, so the UI never says yes
   * to something the database will refuse.
   */
  it('agrees with the pattern the migration enforces', () => {
    const dbPattern = /^[a-z0-9_]{3,20}$/;
    const candidates = ['micah', 'ab', 'a'.repeat(21), 'ok_1', 'no-dash', 'Mixed', ''];

    for (const candidate of candidates) {
      const uiAccepts = usernameProblem(candidate) === null;
      const dbAccepts = dbPattern.test(normaliseUsername(candidate));
      expect(uiAccepts, candidate).toBe(dbAccepts);
    }
  });
});

describe('normaliseUsername', () => {
  it('lowercases and trims, matching what claim_username stores', () => {
    expect(normaliseUsername('  Micah  ')).toBe('micah');
    expect(normaliseUsername('EAR_Trainer')).toBe('ear_trainer');
  });
});

describe('toProfile', () => {
  it('maps a row to camelCase', () => {
    const profile = toProfile(row({ username: 'micah', display_name: 'Micah John', plan: 'pro' }));

    expect(profile).toMatchObject({
      username: 'micah',
      displayName: 'Micah John',
      plan: 'pro',
      hideFromLeaderboards: false,
    });
  });

  it('keeps a null username null — the trigger leaves it unset', () => {
    expect(toProfile(row()).username).toBeNull();
  });

  it('falls back to free for a plan this build does not know', () => {
    // Only reachable if the enum gains a value ahead of the client. Treating
    // it as `free` is the right way to be wrong: it never grants anything.
    const unknown = { ...row(), plan: 'enterprise' } as unknown as ProfileRow;
    expect(toProfile(unknown).plan).toBe('free');
  });

  it('passes settings through unparsed, for lib/settings to deal with', () => {
    const settings = { autoAdvance: false, nonsense: 1 };
    expect(toProfile(row({ settings })).settings).toEqual(settings);
  });
});

describe('displayNameFor', () => {
  it('prefers the display name', () => {
    expect(displayNameFor(toProfile(row({ display_name: 'Micah John', username: 'mj' })))).toBe(
      'Micah John',
    );
  });

  it('falls back to the username', () => {
    expect(displayNameFor(toProfile(row({ username: 'mj' })))).toBe('mj');
  });

  it('falls back again when there is neither', () => {
    expect(displayNameFor(null)).toBe('there');
    expect(displayNameFor(toProfile(row()))).toBe('there');
  });

  it('ignores a whitespace-only display name', () => {
    expect(displayNameFor(toProfile(row({ display_name: '   ', username: 'mj' })))).toBe('mj');
  });
});

describe('initialsFor', () => {
  it('takes the first letter of the first and last word', () => {
    expect(initialsFor(toProfile(row({ display_name: 'Micah John' })))).toBe('MJ');
    expect(initialsFor(toProfile(row({ display_name: 'Ada Byron Lovelace' })))).toBe('AL');
  });

  it('takes the first two letters of a single word', () => {
    expect(initialsFor(toProfile(row({ display_name: 'Micah' })))).toBe('MI');
    expect(initialsFor(toProfile(row({ username: 'mj_99' })))).toBe('MJ');
  });

  it('has a placeholder when there is no name at all', () => {
    expect(initialsFor(null)).toBe('··');
    expect(initialsFor(toProfile(row()))).toBe('··');
  });

  it('does not crash on a one-character name', () => {
    // `noUncheckedIndexedAccess` is on, so parts[0]?.[1] is undefined here.
    expect(initialsFor(toProfile(row({ display_name: 'X' })))).toBe('X');
  });
});
