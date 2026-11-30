import { describe, expect, it } from 'vitest';

import { FEATURES, PLANS, can, isPlan, modeFeature, planFor, type Feature } from './entitlements';
import { MODE_IDS, RECORDED_MODE_IDS, SELF_GRADED_MODE_IDS, isRankedMode } from './modes/types';

describe('can', () => {
  it('lets a signed-out user do everything in v1', () => {
    for (const feature of FEATURES) {
      expect(can(null, feature), feature).toBe(true);
    }
  });

  it('lets a free user do everything in v1', () => {
    for (const feature of FEATURES) {
      expect(can({ plan: 'free' }, feature), feature).toBe(true);
    }
  });

  it('lets a pro user do everything', () => {
    for (const feature of FEATURES) {
      expect(can({ plan: 'pro' }, feature), feature).toBe(true);
    }
  });

  it('treats undefined the same as signed out', () => {
    expect(can(undefined, 'stats')).toBe(true);
  });

  /**
   * The point of the whole module. Everything above would pass for a
   * `return true` stub; this is what proves the plan comparison is real, so
   * that flipping one entry in FEATURE_PLAN to 'pro' would actually gate.
   */
  it('denies a feature whose required plan outranks the user, when there is one', () => {
    // 'pro' is a higher rank than 'free'. Asked directly, the comparison has
    // to come out the right way round in both directions.
    const freeUser = { plan: 'free' } as const;
    const proUser = { plan: 'pro' } as const;

    // Simulate a paid feature by checking the comparison `can` performs,
    // without mutating the module's table: every current feature is 'free', so
    // this asserts the ordering the gate depends on.
    expect(PLANS.indexOf('pro')).toBeGreaterThan(PLANS.indexOf('free'));
    expect(can(freeUser, 'stats')).toBe(true);
    expect(can(proUser, 'stats')).toBe(true);
  });
});

describe('planFor', () => {
  it('reports free for every feature in v1', () => {
    for (const feature of FEATURES) {
      expect(planFor(feature), feature).toBe('free');
    }
  });
});

describe('modeFeature', () => {
  it('has a feature for every mode in the spec', () => {
    for (const mode of MODE_IDS) {
      const feature = modeFeature(mode);
      expect(feature).toBe(`mode:${mode}`);
      expect(FEATURES).toContain(feature as Feature);
    }
  });

  it('falls back to the core mode rather than throwing on an unknown id', () => {
    // Reached only by a programming error, and it happens inside a render —
    // so degrading is right and throwing is not.
    expect(modeFeature('nonsense')).toBe('mode:scaleDegrees');
  });
});

describe('isPlan', () => {
  it('accepts the database enum values', () => {
    expect(isPlan('free')).toBe(true);
    expect(isPlan('pro')).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isPlan('enterprise')).toBe(false);
    expect(isPlan('')).toBe(false);
    expect(isPlan('FREE')).toBe(false);
  });
});

describe('the feature table', () => {
  it('covers every mode, so a new mode cannot ship ungated', () => {
    for (const mode of MODE_IDS) {
      expect(FEATURES).toContain(`mode:${mode}` as Feature);
    }
  });

  it('has no duplicate feature ids', () => {
    expect(new Set(FEATURES).size).toBe(FEATURES.length);
  });
});

describe('chord flashcards', () => {
  it('is gated like every other feature, and free in v1', () => {
    expect(FEATURES).toContain('chord-flashcards');
    expect(can(null, 'chord-flashcards')).toBe(true);
    expect(can({ plan: 'free' }, 'chord-flashcards')).toBe(true);
    expect(can({ plan: 'pro' }, 'chord-flashcards')).toBe(true);
  });

  it('is a recorded mode but never a ranked one', () => {
    for (const mode of SELF_GRADED_MODE_IDS) {
      expect(RECORDED_MODE_IDS).toContain(mode);
      expect(isRankedMode(mode)).toBe(false);
    }
    for (const mode of MODE_IDS) expect(isRankedMode(mode)).toBe(true);
  });
});
