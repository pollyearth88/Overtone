/**
 * The level-ladder rules every Phase 5 mode shares, lifted from the shape
 * `scaleDegrees.ts` established in Phase 3:
 *
 *  - A level **carries forward** what the level below ended with, plus its own
 *    new items in unlock order. Earning level N's test means level N+1 opens
 *    with everything N had in play plus N+1's first new item.
 *  - Opening a level **cold** (without having mastered the one below) gives its
 *    `starter` set instead — chosen per level so the opening pair is never two
 *    things that are hard to tell apart.
 *  - How many are unlocked is stored as a count; which ones is derived here, so
 *    one place decides what a given amount of progress means.
 *
 * `scaleDegrees.ts` predates this file and keeps its own copy of the same
 * rules (with its tests); the newer modes all go through here.
 */

/** Never fewer than two choices: a question needs something to choose between. */
export const MIN_CHOICES = 2;

export interface LadderLevel<Id extends string = string> {
  level: number;
  /** Short name for the ladder row, e.g. `P5 vs P8`. */
  label: string;
  /** One line under it, e.g. `rising · 2 intervals`. */
  detail: string;
  /** Carried in from the level below, in the order they were earned there. */
  carried: readonly Id[];
  /** New at this level, easiest first. */
  introduces: readonly Id[];
  /** What a cold open starts with. Must be a subset of carried + introduces. */
  starter: readonly Id[];
}

export function clampLevel(levels: readonly LadderLevel[], level: number): number {
  const parsed = Number.isFinite(level) ? Math.trunc(level) : 1;
  return Math.max(1, Math.min(levels.length, parsed));
}

export function ladderLevel<Id extends string>(
  levels: readonly LadderLevel<Id>[],
  level: number,
): LadderLevel<Id> {
  const spec = levels[clampLevel(levels, level) - 1];
  if (!spec) throw new Error(`No level ${level} on this ladder`);
  return spec;
}

/** Everything the level can ask, de-duplicated, in unlock (earned) order. */
export function levelItems<Id extends string>(spec: LadderLevel<Id>): Id[] {
  return [...new Set<Id>([...spec.carried, ...spec.introduces])];
}

/** Whether arriving at this level carries the previous level's items forward. */
export function carriesForward(level: number, masteredLevels: readonly number[]): boolean {
  return level <= 1 || masteredLevels.includes(level - 1);
}

/**
 * The order items become available. Carried forward: everything carried, then
 * the new items. Cold: the starter set, then the rest in earned order.
 */
export function unlockOrder<Id extends string>(
  spec: LadderLevel<Id>,
  carriedForward: boolean,
): Id[] {
  const full = levelItems(spec);
  if (carriedForward) return full;
  const starter = spec.starter.filter((id) => full.includes(id));
  return [...starter, ...full.filter((id) => !starter.includes(id))];
}

/**
 * How many choices the level opens with. A level that carries nothing in (it
 * asks a different kind of question from the one below) opens with its
 * starter set however it was reached — earning your way there should never
 * mean starting with less than opening it cold.
 */
export function starterCount(spec: LadderLevel, carriedForward: boolean): number {
  const total = levelItems(spec).length;
  const wanted =
    carriedForward && spec.carried.length > 0
      ? spec.carried.length + (spec.introduces.length > 0 ? 1 : 0)
      : spec.starter.length;
  return Math.max(Math.min(MIN_CHOICES, total), Math.min(total, wanted));
}

/** The first `unlockedChoices` of the unlock order, never below the starter count. */
export function unlockedIds<Id extends string>(
  spec: LadderLevel<Id>,
  unlockedChoices: number | undefined,
  carriedForward: boolean,
): Id[] {
  const order = unlockOrder(spec, carriedForward);
  if (unlockedChoices === undefined) return order;
  const floor = starterCount(spec, carriedForward);
  const count = Math.max(floor, Math.min(order.length, Math.trunc(unlockedChoices)));
  return order.slice(0, count);
}

/**
 * Picks one item, leaning toward ones spaced review says are due: with
 * probability `weight`, from the due subset (when it is non-empty), otherwise
 * from everything. Always draws the `bool` first so the stream stays aligned
 * whether or not anything is due.
 */
export function pickFavouringDue<T>(
  rng: { bool(p?: number): boolean; pick<U>(items: readonly U[]): U },
  available: readonly T[],
  isDue: (item: T) => boolean,
  weight: number,
): T {
  const lean = rng.bool(weight);
  const due = available.filter(isDue);
  return rng.pick(lean && due.length > 0 ? due : available);
}
