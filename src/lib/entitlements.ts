/**
 * `can(user, feature)` — the single place that decides whether someone may use
 * something.
 *
 * The spec: *"every feature checks can(user, feature) against profiles.plan.
 * In v1 everything returns true; a paid tier is a one-line change per feature
 * later."*
 *
 * So this returns true for everything today — but it is a real implementation
 * that happens to return true, not a stub that returns true. The difference
 * matters: `FEATURE_PLAN` below is a complete table of every gateable feature
 * mapped to the plan it needs, and all of them currently say `free`. Turning
 * one into `pro` is the one-line change the spec promises, and nothing else in
 * the app has to move, because nothing else in the app knows what a plan is.
 *
 * A `return true` stub would have had none of that: the call sites would still
 * need finding and the feature list would still need inventing, on the day
 * there is a paid tier and pressure to ship it.
 *
 * Signed-out users are `free`, same as signed-in free users. Phase 4 does not
 * paywall anything behind an account — progress syncs when you have one, and
 * stays on the device when you do not.
 */

export const PLANS = ['free', 'pro'] as const;

/** Mirrors the `user_plan` enum in the database. */
export type Plan = (typeof PLANS)[number];

/**
 * Everything that could plausibly become paid. Modes are listed individually
 * because "the first mode is free, the rest are paid" is the most likely shape
 * a paid tier would take.
 */
export const FEATURES = [
  'mode:scaleDegrees',
  'mode:intervals',
  'mode:chords',
  'mode:progressions',
  'mode:dictation',
  /** Self-graded triad flashcards. Not a `mode:` feature: it has no generator. */
  'chord-flashcards',
  'listen',
  'levelTest',
  'mixedReview',
  'placementTest',
  'dailyChallenge',
  'challenges',
  'friends',
  'leaderboards',
  'stats',
  'midi',
  /** Keeping progress on the server rather than only on this device. */
  'cloudSync',
] as const;

export type Feature = (typeof FEATURES)[number];

/**
 * Plans are ordered, so a feature requiring `free` is available to `pro` too.
 * An unordered set of plan names would need `can` to enumerate which plans
 * include a feature, which is the same table written less usefully.
 */
const PLAN_RANK: Record<Plan, number> = {
  free: 0,
  pro: 1,
};

/**
 * The plan each feature requires. **Everything is `free` in v1** — this is the
 * table the spec says to change one line of when there is a paid tier.
 */
const FEATURE_PLAN: Record<Feature, Plan> = {
  'mode:scaleDegrees': 'free',
  'mode:intervals': 'free',
  'mode:chords': 'free',
  'mode:progressions': 'free',
  'mode:dictation': 'free',
  'chord-flashcards': 'free',
  listen: 'free',
  levelTest: 'free',
  mixedReview: 'free',
  placementTest: 'free',
  dailyChallenge: 'free',
  challenges: 'free',
  friends: 'free',
  leaderboards: 'free',
  stats: 'free',
  midi: 'free',
  cloudSync: 'free',
};

/**
 * The only thing `can` needs from a user. Deliberately not the whole `Profile`
 * — a narrow input keeps this module free of auth and database imports, which
 * is what lets it be called from anywhere and tested without either.
 */
export interface EntitledUser {
  plan: Plan;
}

/**
 * May this user use this feature?
 *
 * `null` means signed out, which is treated as `free` rather than as "no".
 */
export function can(user: EntitledUser | null | undefined, feature: Feature): boolean {
  const held = PLAN_RANK[user?.plan ?? 'free'];
  const needed = PLAN_RANK[FEATURE_PLAN[feature]];
  return held >= needed;
}

/** The plan a feature requires. For "Upgrade to unlock" copy, when there is a plan to upgrade to. */
export function planFor(feature: Feature): Plan {
  return FEATURE_PLAN[feature];
}

/** Narrowing helper for a plan string coming out of the database. */
export function isPlan(value: string): value is Plan {
  return (PLANS as readonly string[]).includes(value);
}

/** The feature id gating a mode's drill. Keeps the `mode:` prefix in one place. */
export function modeFeature(mode: string): Feature {
  const feature = `mode:${mode}`;
  return (FEATURES as readonly string[]).includes(feature)
    ? (feature as Feature)
    : // An unknown mode is a programming error, not a paywall. Fail toward the
      // core mode rather than throwing inside a render.
      'mode:scaleDegrees';
}
