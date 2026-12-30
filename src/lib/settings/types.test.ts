import { describe, expect, it } from 'vitest';

import {
  AUTO_ADVANCE_MS_RANGE,
  CADENCE_GAP_MS_RANGE,
  DEFAULT_USER_SETTINGS,
  parseUserSettings,
  sameUserSettings,
  serialiseUserSettings,
} from './types';
import { INSTRUMENT_IDS } from '../audio/instruments';
import { DEFAULT_CADENCE_GAP_SECONDS } from '../modes/scaleDegrees';

describe('DEFAULT_USER_SETTINGS', () => {
  /**
   * The cadence gap is written as milliseconds here and as seconds in
   * `scaleDegrees.ts`, which is where it was tuned by ear. Two copies of a
   * number that has to agree is exactly the kind of thing that drifts, so this
   * is the test that catches it rather than a comment asking nicely.
   */
  it('matches the cadence gap the generator was tuned with', () => {
    expect(DEFAULT_USER_SETTINGS.cadenceGapMs).toBe(DEFAULT_CADENCE_GAP_SECONDS * 1000);
  });

  it('allows every instrument by default', () => {
    expect(DEFAULT_USER_SETTINGS.instruments).toEqual(INSTRUMENT_IDS);
  });

  it('has timings inside the ranges the sliders offer', () => {
    expect(DEFAULT_USER_SETTINGS.autoAdvanceMs).toBeGreaterThanOrEqual(AUTO_ADVANCE_MS_RANGE.min);
    expect(DEFAULT_USER_SETTINGS.autoAdvanceMs).toBeLessThanOrEqual(AUTO_ADVANCE_MS_RANGE.max);
    expect(DEFAULT_USER_SETTINGS.cadenceGapMs).toBeGreaterThanOrEqual(CADENCE_GAP_MS_RANGE.min);
    expect(DEFAULT_USER_SETTINGS.cadenceGapMs).toBeLessThanOrEqual(CADENCE_GAP_MS_RANGE.max);
  });
});

describe('parseUserSettings', () => {
  it('round-trips its own output', () => {
    const settings = {
      instruments: ['piano', 'cello'] as const,
      autoAdvance: false,
      autoAdvanceMs: 2000,
      cadenceGapMs: 700,
      instrumentLabels: 'solfege' as const,
      answerInput: 'fretboard' as const,
      haptics: false,
      plays: 'guitar' as const,
      experience: 'some' as const,
    };
    expect(parseUserSettings(serialiseUserSettings(settings))).toEqual(settings);
  });

  it('defaults the instrument label and answer input when missing or unknown', () => {
    const parsed = parseUserSettings({ instrumentLabels: 'colours', answerInput: 42 });
    expect(parsed.instrumentLabels).toBe('degrees');
    expect(parsed.answerInput).toBe('buttons');
    // An older client's settings, written before these two existed, still parse.
    const legacy = parseUserSettings({ autoAdvance: false });
    expect(legacy.instrumentLabels).toBe('degrees');
    expect(legacy.autoAdvance).toBe(false);
  });

  it('accepts every label mode and every answer input', () => {
    for (const instrumentLabels of ['degrees', 'solfege', 'notes', 'none']) {
      expect(parseUserSettings({ instrumentLabels }).instrumentLabels).toBe(instrumentLabels);
    }
    for (const answerInput of ['buttons', 'piano', 'fretboard']) {
      expect(parseUserSettings({ answerInput }).answerInput).toBe(answerInput);
    }
  });

  it('defaults anything that is not an object', () => {
    for (const input of [null, undefined, 42, 'nope', [], true]) {
      expect(parseUserSettings(input)).toEqual(DEFAULT_USER_SETTINGS);
    }
  });

  it('defaults a brand-new account with an empty settings object', () => {
    expect(parseUserSettings({})).toEqual(DEFAULT_USER_SETTINGS);
  });

  /**
   * The one rule with teeth. A drill with no instruments cannot generate a
   * question at all, so "unchecked everything" has to mean "no preference"
   * rather than a session that fails to start.
   */
  it('replaces an empty instrument list with the full one', () => {
    expect(parseUserSettings({ instruments: [] }).instruments).toEqual(INSTRUMENT_IDS);
  });

  it('drops unknown instrument ids but keeps the known ones', () => {
    // What a newer client, or a hand-edited localStorage, could produce.
    expect(parseUserSettings({ instruments: ['piano', 'theremin', 'cello'] }).instruments).toEqual([
      'piano',
      'cello',
    ]);
  });

  it('falls back when every instrument id is unknown', () => {
    expect(parseUserSettings({ instruments: ['theremin'] }).instruments).toEqual(INSTRUMENT_IDS);
  });

  it('clamps timings into range rather than rejecting the whole object', () => {
    expect(parseUserSettings({ autoAdvanceMs: 1 }).autoAdvanceMs).toBe(AUTO_ADVANCE_MS_RANGE.min);
    expect(parseUserSettings({ autoAdvanceMs: 999_999 }).autoAdvanceMs).toBe(
      AUTO_ADVANCE_MS_RANGE.max,
    );
    expect(parseUserSettings({ cadenceGapMs: -5 }).cadenceGapMs).toBe(CADENCE_GAP_MS_RANGE.min);
    expect(parseUserSettings({ cadenceGapMs: 10_000 }).cadenceGapMs).toBe(CADENCE_GAP_MS_RANGE.max);
  });

  it('rounds a fractional timing', () => {
    expect(parseUserSettings({ cadenceGapMs: 612.7 }).cadenceGapMs).toBe(613);
  });

  it('ignores NaN and Infinity', () => {
    expect(parseUserSettings({ autoAdvanceMs: Number.NaN }).autoAdvanceMs).toBe(
      DEFAULT_USER_SETTINGS.autoAdvanceMs,
    );
    expect(parseUserSettings({ cadenceGapMs: Number.POSITIVE_INFINITY }).cadenceGapMs).toBe(
      DEFAULT_USER_SETTINGS.cadenceGapMs,
    );
  });

  it('ignores a non-boolean autoAdvance', () => {
    expect(parseUserSettings({ autoAdvance: 'yes' }).autoAdvance).toBe(
      DEFAULT_USER_SETTINGS.autoAdvance,
    );
  });

  it('keeps the valid fields when one is junk', () => {
    const parsed = parseUserSettings({ autoAdvance: false, autoAdvanceMs: 'soon' });
    expect(parsed.autoAdvance).toBe(false);
    expect(parsed.autoAdvanceMs).toBe(DEFAULT_USER_SETTINGS.autoAdvanceMs);
  });
});

describe('serialiseUserSettings', () => {
  it('copies the instrument array, so the frozen default is not shared', () => {
    const serialised = serialiseUserSettings(DEFAULT_USER_SETTINGS);
    expect(serialised.instruments).not.toBe(DEFAULT_USER_SETTINGS.instruments);
    expect(serialised.instruments).toEqual([...DEFAULT_USER_SETTINGS.instruments]);
  });

  it('produces something JSON can hold', () => {
    const serialised = serialiseUserSettings(DEFAULT_USER_SETTINGS);
    expect(JSON.parse(JSON.stringify(serialised))).toEqual(serialised);
  });
});

describe('sameUserSettings', () => {
  it('is true for identical settings', () => {
    expect(sameUserSettings(DEFAULT_USER_SETTINGS, { ...DEFAULT_USER_SETTINGS })).toBe(true);
  });

  it('ignores instrument order', () => {
    // Toggling an instrument off and back on appends it, so order changes
    // without anything meaningful changing. Treating that as a difference
    // would push a pointless write to the database.
    expect(
      sameUserSettings(
        { ...DEFAULT_USER_SETTINGS, instruments: ['piano', 'cello'] },
        { ...DEFAULT_USER_SETTINGS, instruments: ['cello', 'piano'] },
      ),
    ).toBe(true);
  });

  it('notices a changed field', () => {
    expect(
      sameUserSettings(DEFAULT_USER_SETTINGS, { ...DEFAULT_USER_SETTINGS, autoAdvance: false }),
    ).toBe(false);
    expect(
      sameUserSettings(DEFAULT_USER_SETTINGS, { ...DEFAULT_USER_SETTINGS, cadenceGapMs: 600 }),
    ).toBe(false);
  });

  it('notices a changed instrument set of the same size', () => {
    expect(
      sameUserSettings(
        { ...DEFAULT_USER_SETTINGS, instruments: ['piano', 'cello'] },
        { ...DEFAULT_USER_SETTINGS, instruments: ['piano', 'flute'] },
      ),
    ).toBe(false);
  });

  it('notices a different number of instruments', () => {
    expect(
      sameUserSettings(
        { ...DEFAULT_USER_SETTINGS, instruments: ['piano'] },
        { ...DEFAULT_USER_SETTINGS, instruments: ['piano', 'flute'] },
      ),
    ).toBe(false);
  });
});
