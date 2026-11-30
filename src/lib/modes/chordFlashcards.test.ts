import { describe, expect, it } from 'vitest';

import {
  EMPTY_SCORE,
  FLASHCARD_MODES,
  FLASHCARD_ROOTS,
  MISS_RETURN_AFTER,
  buildCard,
  cardFromItemKey,
  cardsForMode,
  createDeck,
  dealNext,
  flashcardModeLevel,
  gradeScore,
  hearItEvents,
  isFlashcardModeId,
  parseScore,
  reinsertCurrent,
  scorePercent,
  type DeckState,
  type FlashcardScore,
} from './chordFlashcards';
import { midiOf } from '../theory/notes';
import type { TriadQuality } from '../theory/chords';

/**
 * Written out by hand from the letter rule, not generated: the point is to
 * catch the spelling code (or `tonal`) being wrong, so the expectation must not
 * come from either.
 */
const EXPECTED: Record<TriadQuality, Record<string, string>> = {
  maj: {
    C: 'C E G',
    Db: 'Db F Ab',
    D: 'D F# A',
    Eb: 'Eb G Bb',
    E: 'E G# B',
    F: 'F A C',
    'F#': 'F# A# C#',
    G: 'G B D',
    Ab: 'Ab C Eb',
    A: 'A C# E',
    Bb: 'Bb D F',
    B: 'B D# F#',
  },
  min: {
    C: 'C Eb G',
    'C#': 'C# E G#',
    D: 'D F A',
    Eb: 'Eb Gb Bb',
    E: 'E G B',
    F: 'F Ab C',
    'F#': 'F# A C#',
    G: 'G Bb D',
    'G#': 'G# B D#',
    A: 'A C E',
    Bb: 'Bb Db F',
    B: 'B D F#',
  },
  dim: {
    C: 'C Eb Gb',
    'C#': 'C# E G',
    D: 'D F Ab',
    'D#': 'D# F# A',
    E: 'E G Bb',
    F: 'F Ab Cb',
    'F#': 'F# A C',
    G: 'G Bb Db',
    'G#': 'G# B D',
    A: 'A C Eb',
    'A#': 'A# C# E',
    B: 'B D F',
  },
  aug: {
    C: 'C E G#',
    Db: 'Db F A',
    D: 'D F# A#',
    Eb: 'Eb G B',
    E: 'E G# B#',
    F: 'F A C#',
    Gb: 'Gb Bb D',
    G: 'G B D#',
    Ab: 'Ab C E',
    A: 'A C# E#',
    Bb: 'Bb D F#',
    B: 'B D# F##',
  },
};

const QUALITIES = Object.keys(EXPECTED) as TriadQuality[];

describe('root lists', () => {
  it('match the spec, twelve per quality', () => {
    expect(FLASHCARD_ROOTS.maj.join(' ')).toBe('C Db D Eb E F F# G Ab A Bb B');
    expect(FLASHCARD_ROOTS.min.join(' ')).toBe('C C# D Eb E F F# G G# A Bb B');
    expect(FLASHCARD_ROOTS.dim.join(' ')).toBe('C C# D D# E F F# G G# A A# B');
    expect(FLASHCARD_ROOTS.aug.join(' ')).toBe('C Db D Eb E F Gb G Ab A Bb B');
  });

  it('covers every root in the expected table and nothing else', () => {
    for (const quality of QUALITIES) {
      expect([...FLASHCARD_ROOTS[quality]].sort()).toEqual(Object.keys(EXPECTED[quality]).sort());
    }
  });
});

describe('spelling — all 48 triads', () => {
  for (const quality of QUALITIES) {
    for (const [root, tones] of Object.entries(EXPECTED[quality])) {
      it(`${root} ${quality} = ${tones}`, () => {
        expect(buildCard(quality, root).tones.join(' ')).toBe(tones);
      });
    }
  }

  it('keeps the awkward-but-correct ones', () => {
    expect(buildCard('dim', 'F').spelling).toBe('F – A♭ – C♭');
    expect(buildCard('aug', 'E').spelling).toBe('E – G♯ – B♯');
    expect(buildCard('aug', 'A').spelling).toBe('A – C♯ – E♯');
    expect(buildCard('aug', 'B').spelling).toBe('B – D♯ – F𝄪');
  });

  it('places every tone at the right pitch above the root', () => {
    const steps: Record<TriadQuality, [number, number]> = {
      maj: [4, 7],
      min: [3, 7],
      dim: [3, 6],
      aug: [4, 8],
    };
    for (const quality of QUALITIES) {
      for (const root of FLASHCARD_ROOTS[quality]) {
        const [r, third, fifth] = buildCard(quality, root).notes.map(midiOf) as [
          number,
          number,
          number,
        ];
        expect([third - r, fifth - r], `${root} ${quality}`).toEqual(steps[quality]);
        expect(r).toBeGreaterThanOrEqual(midiOf('C4'));
        expect(r).toBeLessThanOrEqual(midiOf('B4'));
      }
    }
  });

  it('octaves follow the pitch, not the letter: C♭ above F4 is Cb5 = B4', () => {
    expect(buildCard('dim', 'F').notes).toEqual(['F4', 'Ab4', 'Cb5']);
    expect(midiOf('Cb5')).toBe(midiOf('B4'));
    expect(buildCard('aug', 'E').notes).toEqual(['E4', 'G#4', 'B#4']);
    expect(midiOf('B#4')).toBe(midiOf('C5'));
    expect(buildCard('aug', 'B').notes).toEqual(['B4', 'D#5', 'F##5']);
  });
});

describe('card text', () => {
  it('names and symbols use real glyphs and the four symbol rules', () => {
    expect(buildCard('min', 'Eb')).toMatchObject({ name: 'E♭ minor', symbol: 'E♭m' });
    expect(buildCard('maj', 'F#')).toMatchObject({ name: 'F♯ major', symbol: 'F♯' });
    expect(buildCard('dim', 'A#')).toMatchObject({ name: 'A♯ diminished', symbol: 'A♯°' });
    expect(buildCard('aug', 'Gb')).toMatchObject({ name: 'G♭ augmented', symbol: 'G♭+' });
  });

  it('no ASCII accidentals leak into anything displayed', () => {
    for (const card of cardsForMode('all')) {
      for (const text of [card.name, card.symbol, card.spelling]) {
        expect(text, card.itemKey).not.toMatch(/[A-G](b|#)/);
      }
    }
  });

  it('gives the formula per quality', () => {
    expect(buildCard('maj', 'C').formula).toBe('root + 4 + 3 half steps');
    expect(buildCard('min', 'C').formula).toBe('root + 3 + 4 half steps');
    expect(buildCard('dim', 'C').formula).toBe('root + 3 + 3 half steps');
    expect(buildCard('aug', 'C').formula).toBe('root + 4 + 4 half steps');
  });

  it('item keys look like maj:Eb and round-trip', () => {
    expect(buildCard('maj', 'Eb').itemKey).toBe('maj:Eb');
    for (const card of cardsForMode('all')) {
      expect(cardFromItemKey(card.itemKey)).toEqual(card);
    }
    expect(cardFromItemKey('maj:D#')).toBeNull();
    expect(cardFromItemKey('sus4:C')).toBeNull();
    expect(cardFromItemKey('nonsense')).toBeNull();
  });
});

describe('modes', () => {
  it('has the seven modes with the right deck sizes', () => {
    const sizes = Object.fromEntries(FLASHCARD_MODES.map((m) => [m.id, cardsForMode(m.id).length]));
    expect(sizes).toEqual({
      major: 12,
      minor: 12,
      diminished: 12,
      augmented: 12,
      'major-minor': 24,
      'dim-aug': 24,
      all: 48,
    });
    expect(FLASHCARD_MODES.map((m) => m.label)).toEqual([
      'Major',
      'Minor',
      'Diminished',
      'Augmented',
      'Major/Minor',
      'Dim/Aug',
      'All 4',
    ]);
  });

  it('maps each mode to a distinct level 1–7', () => {
    expect(FLASHCARD_MODES.map((m) => flashcardModeLevel(m.id))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('validates stored ids', () => {
    expect(isFlashcardModeId('dim-aug')).toBe(true);
    expect(isFlashcardModeId('chords')).toBe(false);
    expect(isFlashcardModeId(3)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Deck
// ---------------------------------------------------------------------------

function keys(mode: Parameters<typeof cardsForMode>[0] = 'major') {
  return cardsForMode(mode).map((card) => card.itemKey);
}

/** Deals `count` cards and returns them in order, plus the final deck. */
function dealMany(deck: DeckState, count: number): { dealt: string[]; deck: DeckState } {
  const dealt: string[] = [];
  let current = deck;
  for (let i = 0; i < count; i += 1) {
    current = dealNext(current);
    dealt.push(current.current as string);
  }
  return { dealt, deck: current };
}

describe('deck', () => {
  it('deals every chord exactly once per pass', () => {
    for (const mode of ['major', 'dim-aug', 'all'] as const) {
      const all = keys(mode);
      const { dealt } = dealMany(createDeck(all, 'seed-a'), all.length * 4);
      for (let pass = 0; pass < 4; pass += 1) {
        const slice = dealt.slice(pass * all.length, (pass + 1) * all.length);
        expect([...slice].sort(), `${mode} pass ${pass}`).toEqual([...all].sort());
      }
    }
  });

  it('never deals the same chord twice in a row across a reshuffle', () => {
    const all = keys('major');
    for (let s = 0; s < 200; s += 1) {
      const { dealt } = dealMany(createDeck(all, `seed-${s}`), all.length * 3);
      for (let i = 1; i < dealt.length; i += 1) {
        expect(dealt[i], `seed-${s} at ${i}`).not.toBe(dealt[i - 1]);
      }
    }
  });

  it('is seeded: same seed, same order; different seed, different order', () => {
    const all = keys('all');
    const a = dealMany(createDeck(all, 'x'), 60).dealt;
    expect(dealMany(createDeck(all, 'x'), 60).dealt).toEqual(a);
    expect(dealMany(createDeck(all, 'y'), 60).dealt).not.toEqual(a);
  });

  it('brings a missed chord back as the third card after it', () => {
    let { deck } = dealMany(createDeck(keys('all'), 'miss'), 5);
    const missed = deck.current;
    deck = reinsertCurrent(deck);

    const after = dealMany(deck, MISS_RETURN_AFTER).dealt;
    expect(after.slice(0, MISS_RETURN_AFTER - 1)).not.toContain(missed);
    expect(after[MISS_RETURN_AFTER - 1]).toBe(missed);
  });

  it('a missed chord comes back once, not as well as in its normal slot', () => {
    const all = keys('major');
    let { deck } = dealMany(createDeck(all, 'once'), 1);
    const missed = deck.current;
    deck = reinsertCurrent(deck);
    const rest = dealMany(deck, deck.queue.length).dealt;
    expect(rest.filter((key) => key === missed)).toHaveLength(1);
    // The eleven not yet dealt, plus the missed one once.
    expect(rest).toHaveLength(all.length);
  });

  it('goes to the end when fewer than three cards remain', () => {
    const all = keys('major');
    // Deal to the second-to-last card: one card left in the queue.
    let { deck } = dealMany(createDeck(all, 'end'), all.length - 1);
    expect(deck.queue).toHaveLength(1);
    const missed = deck.current;
    deck = reinsertCurrent(deck);
    expect(deck.queue).toHaveLength(2);
    expect(deck.queue[1]).toBe(missed);
  });

  it('on the very last card of a pass, still comes back three cards later', () => {
    const all = keys('major');
    let { deck } = dealMany(createDeck(all, 'last'), all.length);
    expect(deck.queue).toHaveLength(0);
    const missed = deck.current;
    deck = reinsertCurrent(deck);
    const after = dealMany(deck, MISS_RETURN_AFTER).dealt;
    expect(after.slice(0, 2)).not.toContain(missed);
    expect(after[2]).toBe(missed);
  });

  it('never puts a reinserted card next to itself, over a long run of misses', () => {
    const all = keys('major');
    let deck = createDeck(all, 'stress');
    const dealt: string[] = [];
    for (let i = 0; i < 400; i += 1) {
      deck = dealNext(deck);
      dealt.push(deck.current as string);
      if (i % 3 === 0) deck = reinsertCurrent(deck);
    }
    for (let i = 1; i < dealt.length; i += 1) {
      expect(dealt[i], `at ${i}`).not.toBe(dealt[i - 1]);
    }
  });

  it('reinserting with nothing dealt does nothing', () => {
    const deck = createDeck(keys(), 'none');
    expect(reinsertCurrent(deck)).toBe(deck);
  });
});

// ---------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------

function play(results: boolean[]): FlashcardScore {
  return results.reduce(gradeScore, EMPTY_SCORE);
}

describe('score', () => {
  it('counts correct over total', () => {
    expect(play([true, false, true, true])).toMatchObject({ correct: 3, total: 4 });
  });

  it('tracks the current streak, reset by a miss', () => {
    expect(play([true, true, false]).streak).toBe(0);
    expect(play([true, true, false, true]).streak).toBe(1);
    expect(play([true, true, true]).streak).toBe(3);
  });

  it('keeps the best streak through misses', () => {
    expect(play([true, true, true, false, true]).best).toBe(3);
    expect(play([true, false, true, true, true, true]).best).toBe(4);
    expect(play([false, false]).best).toBe(0);
  });

  it('gives a rounded percent, or null before any grades', () => {
    expect(scorePercent(EMPTY_SCORE)).toBeNull();
    expect(scorePercent(play([true, true, false]))).toBe(67);
    expect(scorePercent(play([true]))).toBe(100);
    expect(scorePercent(play([false]))).toBe(0);
  });

  it('parses stored scores defensively', () => {
    expect(parseScore({ correct: 3, total: 4, streak: 1, best: 2 })).toEqual({
      correct: 3,
      total: 4,
      streak: 1,
      best: 2,
    });
    expect(parseScore(null)).toEqual(EMPTY_SCORE);
    expect(parseScore({ correct: -1, total: 'x' })).toEqual(EMPTY_SCORE);
    // Impossible combinations are clamped rather than shown.
    expect(parseScore({ correct: 9, total: 4, streak: 9, best: 9 })).toEqual({
      correct: 4,
      total: 4,
      streak: 4,
      best: 4,
    });
  });
});

describe('hear it', () => {
  it('arpeggiates root, 3rd, 5th, then plays the block chord', () => {
    const events = hearItEvents(buildCard('aug', 'B'));
    expect(events.map((event) => event.kind)).toEqual(['note', 'note', 'note', 'chord']);
    const times = events.map((event) => event.time);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const chord = events[3];
    expect(chord?.kind === 'chord' && chord.notes).toEqual(['B4', 'Eb5', 'G5']);
  });

  it('names no instrument, so the engine plays its current one', () => {
    for (const event of hearItEvents(buildCard('maj', 'C'))) {
      expect('instrument' in event).toBe(false);
    }
  });
});
