/**
 * The interval generator.
 *
 * The spec's ladder, one rung per level:
 *
 * | Level | Drills                                   | Played    |
 * | ----- | ---------------------------------------- | --------- |
 * | 1     | `P5` vs `P8`                             | rising    |
 * | 2     | add `M3`, `P4`                           | rising    |
 * | 3     | all twelve within an octave              | rising    |
 * | 4     | the same twelve                          | falling   |
 * | 5     | the same twelve                          | together  |
 * | 6     | compound intervals (9ths to the 12th)    | any       |
 *
 * Levels 4 and 5 introduce nothing: the new difficulty is direction, not
 * vocabulary, exactly as scale degrees' "two octaves" rung does with range.
 *
 * No key reference: the first note *is* the reference, so `reference` is empty
 * and the drill hides its reference button. The key is still rolled — it picks
 * the lower note's pitch class — but it is not a musical key here.
 */

import { concatEvents, type AudioEvent } from '../audio/events';
import { MAJOR_KEYS } from '../theory/keys';
import {
  INTERVAL_LABELS,
  intervalNotes,
  intervalSemitones,
  isIntervalId,
  type IntervalDirection,
  type IntervalId,
} from '../theory/intervals';
import { noteLabel } from '../theory/notes';
import { createSubRng } from '../rng';
import { clampLevel, levelItems, pickFavouringDue, unlockedIds, type LadderLevel } from './ladder';
import { rollVoicing, separatorEvents } from './sound';
import {
  DEFAULT_DUE_WEIGHT,
  type AnswerChoice,
  type GeneratedSession,
  type Generator,
  type GeneratorInput,
  type Question,
} from './types';

/** The twelve simple intervals in the order they are earned: most distinct first. */
const SIMPLE_EARNED: readonly IntervalId[] = [
  'P5',
  'P8',
  'M3',
  'P4',
  'm3',
  'M6',
  'M2',
  'm7',
  'm6',
  'M7',
  'A4',
  'm2',
];

/** Compound intervals, easiest first: the 12th is just a fifth plus an octave. */
const COMPOUND_EARNED: readonly IntervalId[] = ['P12', 'M10', 'm10', 'P11', 'M9', 'm9'];

export interface IntervalLevel extends LadderLevel<IntervalId> {
  /** How the two notes are played. More than one means "rolled per question". */
  directions: readonly IntervalDirection[];
}

export const INTERVAL_LEVELS: readonly IntervalLevel[] = [
  {
    level: 1,
    label: 'P5 vs P8',
    detail: 'rising',
    carried: [],
    introduces: ['P5', 'P8'],
    starter: ['P5', 'P8'],
    directions: ['up'],
  },
  {
    level: 2,
    label: 'Add M3 and P4',
    detail: 'rising',
    carried: ['P5', 'P8'],
    introduces: ['M3', 'P4'],
    starter: ['P5', 'P8', 'M3'],
    directions: ['up'],
  },
  {
    level: 3,
    label: 'All within an octave',
    detail: 'rising',
    carried: ['P5', 'P8', 'M3', 'P4'],
    introduces: SIMPLE_EARNED.slice(4),
    starter: ['P5', 'P8', 'm3'],
    directions: ['up'],
  },
  {
    level: 4,
    label: 'Falling',
    detail: 'falling',
    carried: SIMPLE_EARNED,
    introduces: [],
    starter: ['P5', 'P8'],
    directions: ['down'],
  },
  {
    level: 5,
    label: 'Harmonic',
    detail: 'both notes together',
    carried: SIMPLE_EARNED,
    introduces: [],
    starter: ['P5', 'P8'],
    directions: ['harmonic'],
  },
  {
    level: 6,
    label: 'Compound',
    detail: 'past the octave · rising, falling or together',
    carried: SIMPLE_EARNED,
    introduces: COMPOUND_EARNED,
    starter: ['P5', 'P8', 'P12'],
    directions: ['up', 'down', 'harmonic'],
  },
];

export const MAX_INTERVAL_LEVEL = INTERVAL_LEVELS.length;

/** One line on what each interval sounds like — shown in feedback. */
export const INTERVAL_FEEL: Record<IntervalId, string> = {
  P1: 'The same note twice.',
  m2: 'A half step. Tight and tense, almost a smear.',
  M2: 'A whole step — the next note up a scale.',
  m3: 'Small and dark: the bottom of a minor chord.',
  M3: 'Bright and sweet: the bottom of a major chord.',
  P4: 'Open, a little unresolved. Sounds like a beginning.',
  A4: 'The tritone. Restless, sitting exactly between.',
  P5: 'Open and hollow. Stable, like a power chord.',
  m6: 'Wide and bittersweet. A major third turned upside down.',
  M6: 'Wide and warm, with a lift to it.',
  m7: 'Bluesy and unfinished — wants to fall a step.',
  M7: 'A half step short of the octave. Bright and pulling.',
  P8: 'The same note, higher. Pure, with nothing to resolve.',
  m9: 'A half step past the octave. Harsh.',
  M9: 'A whole step past the octave. Airy, jazzy.',
  m10: 'A minor third, spread out past the octave.',
  M10: 'A major third, spread out. Rich and full.',
  P11: 'A fourth past the octave. Open and wide.',
  P12: 'A fifth past the octave. Hollow and huge.',
};

const DIRECTION_LABEL: Record<IntervalDirection, string> = {
  up: 'Rising',
  down: 'Falling',
  harmonic: 'Together',
};

const NOTE_DURATION = 1.0;
const SECOND_NOTE_DURATION = 1.25;
const HARMONIC_DURATION = 1.6;

export function intervalLevelSpec(level: number): IntervalLevel {
  const spec = INTERVAL_LEVELS[clampLevel(INTERVAL_LEVELS, level) - 1];
  if (!spec) throw new Error(`No interval level ${level}`);
  return spec;
}

/** Everything a level can ask, in ascending size — the answer grid's order. */
export function intervalLevelChoices(level: number): IntervalId[] {
  return levelItems(intervalLevelSpec(level)).sort(
    (a, b) => intervalSemitones(a) - intervalSemitones(b),
  );
}

export function directionLabel(direction: IntervalDirection): string {
  return DIRECTION_LABEL[direction];
}

/**
 * `intervals:M6` for a rising M6, `intervals:M6:down` for a falling one. A
 * falling sixth is a different skill from a rising one, so it gets its own
 * Leitner box; the answer itself is still just `M6`.
 */
export function intervalItemKey(id: IntervalId, direction: IntervalDirection): string {
  return direction === 'up' ? `intervals:${id}` : `intervals:${id}:${direction}`;
}

export function intervalFromItemKey(itemKey: string): IntervalId | null {
  const match = /^intervals:([^:]+)/.exec(itemKey);
  const id = match?.[1];
  return id && isIntervalId(id) ? id : null;
}

export function buildIntervalChoices(level: number, unlocked?: readonly string[]): AnswerChoice[] {
  return intervalLevelChoices(level).map((id) => ({
    id,
    label: id,
    sublabel: INTERVAL_LABELS[id],
    ...(unlocked === undefined || unlocked.includes(id) ? {} : { locked: true }),
  }));
}

/** The two notes as events. Melodic plays them in the order heard. */
function intervalEvents(
  low: string,
  high: string,
  direction: IntervalDirection,
  instrument: Question['voicing']['instrument'],
): AudioEvent[] {
  if (direction === 'harmonic') {
    return [
      { kind: 'chord', notes: [low, high], duration: HARMONIC_DURATION, time: 0, instrument },
    ];
  }
  const [first, second] = direction === 'down' ? [high, low] : [low, high];
  return [
    { kind: 'note', note: first, duration: NOTE_DURATION, time: 0, instrument },
    {
      kind: 'note',
      note: second,
      duration: SECOND_NOTE_DURATION,
      time: NOTE_DURATION,
      instrument,
    },
  ];
}

export const intervalsGenerator: Generator = {
  mode: 'intervals',
  maxLevel: MAX_INTERVAL_LEVEL,

  levelLabel(level: number): string {
    return intervalLevelSpec(level).label;
  },

  generate(input: GeneratorInput): GeneratedSession {
    const { seed, count, settings } = input;
    const spec = intervalLevelSpec(input.level);
    const level = spec.level;

    const all = intervalLevelChoices(level);
    const unlocked = settings.unlockedChoiceIds;
    const available = unlocked ? all.filter((id) => unlocked.includes(id)) : all;
    if (available.length === 0) throw new Error(`Interval level ${level} has nothing unlocked`);

    const due = new Set(input.dueItemKeys ?? []);
    const weight = input.dueWeight ?? DEFAULT_DUE_WEIGHT;
    const choices = buildIntervalChoices(level, unlocked);
    const questions: Question[] = [];

    for (let index = 0; index < count; index += 1) {
      const rng = createSubRng(seed, `q${index}`);

      // Direction first, so "is this item due" can be asked about the exact
      // direction-qualified item this question will test.
      const direction = rng.pick(spec.directions);
      const id = pickFavouringDue(
        rng,
        available,
        (candidate) => due.has(intervalItemKey(candidate, direction)),
        weight,
      );
      const semitones = intervalSemitones(id);

      // Falling questions start on the top note, so the range check reaches
      // down from it; rising and harmonic ones reach up from the bottom.
      const voicing = rollVoicing(
        rng,
        settings,
        direction === 'down' ? { below: semitones, above: 0 } : { above: semitones },
        MAJOR_KEYS,
      );
      const anchor = `${voicing.key.tonic}${voicing.octave}`;
      const [low, high] = intervalNotes(anchor, id, direction);

      const audio = intervalEvents(low, high, direction, voicing.instrument);

      // Feedback: both notes again one at a time, low then high, then
      // together — the spec's "plays both notes again, then together".
      const feedbackAudio = concatEvents(
        intervalEvents(low, high, 'up', voicing.instrument),
        intervalEvents(low, high, 'harmonic', voicing.instrument),
        0.2,
      );

      const heard = direction === 'down' ? `${high} → ${low}` : `${low} → ${high}`;

      questions.push({
        id: `q${index}`,
        mode: 'intervals',
        level,
        promptText:
          direction === 'harmonic' ? 'Which interval is that chord?' : 'Which interval is that?',
        audio,
        reference: [],
        autoPlayReference: false,
        separator: separatorEvents(settings.separator),
        feedbackAudio,
        revealText: `${directionLabel(direction)} · ${noteLabel(direction === 'harmonic' ? `${low} + ${high}` : heard)}`,
        choices,
        correctChoiceId: id,
        itemKey: intervalItemKey(id, direction),
        voicing,
      });
    }

    return { mode: 'intervals', level, seed, questions };
  },
};

/** The ids a session should treat as unlocked. */
export function intervalUnlockedChoiceIds(
  level: number,
  unlockedChoices: number | undefined,
  carriedForward: boolean,
): string[] {
  return unlockedIds(intervalLevelSpec(level), unlockedChoices, carriedForward);
}

export function parseIntervalLevel(value: string | undefined): number {
  return clampLevel(INTERVAL_LEVELS, Number(value));
}
