import { describe, expect, it } from 'vitest';

import { FRET_COUNT, allPositions, fretMidi, positionsOfChroma } from './fretboard';
import { midiOf } from './notes';

describe('fretboard', () => {
  it('is standard tuning, high E as string 1', () => {
    expect(fretMidi({ string: 1, fret: 0 })).toBe(midiOf('E4'));
    expect(fretMidi({ string: 6, fret: 0 })).toBe(midiOf('E2'));
    expect(fretMidi({ string: 3, fret: 0 })).toBe(midiOf('G3'));
  });

  it('adds a semitone per fret', () => {
    expect(fretMidi({ string: 6, fret: 5 })).toBe(midiOf('A2'));
    expect(fretMidi({ string: 1, fret: 12 })).toBe(midiOf('E5'));
  });

  it('has six strings of frets 0–12', () => {
    expect(allPositions()).toHaveLength(6 * (FRET_COUNT + 1));
  });

  it('finds every position of a pitch class', () => {
    const cs = positionsOfChroma(0);
    expect(cs.every((position) => fretMidi(position) % 12 === 0)).toBe(true);
    // Middle C is on string 2 fret 1, string 3 fret 5, string 4 fret 10.
    expect(cs).toEqual(
      expect.arrayContaining([
        { string: 2, fret: 1 },
        { string: 3, fret: 5 },
        { string: 4, fret: 10 },
      ]),
    );
    expect(positionsOfChroma(-12)).toEqual(cs);
  });

  it('rejects a string that does not exist', () => {
    expect(() => fretMidi({ string: 7, fret: 0 })).toThrow();
  });
});
