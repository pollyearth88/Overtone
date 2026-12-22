import { describe, expect, it } from 'vitest';

import { INSTRUMENT_IDS } from '../audio/instruments';
import { midiOf } from '../theory/notes';
import { dictationGenerator } from './dictation';
import { answerMarks, instrumentLabel } from './instrumentLabels';
import { scaleDegreesGenerator } from './scaleDegrees';

const F_MAJOR = { tonic: 'F', mode: 'major' } as const;
const C_MINOR = { tonic: 'C', mode: 'minor' } as const;

describe('instrumentLabel', () => {
  it('labels by degree, relative to the key', () => {
    expect(instrumentLabel(midiOf('F4'), F_MAJOR, 'degrees')).toBe('1');
    expect(instrumentLabel(midiOf('A4'), F_MAJOR, 'degrees')).toBe('3');
    expect(instrumentLabel(midiOf('Ab4'), F_MAJOR, 'degrees')).toBe('♭3');
  });

  it('labels by solfège', () => {
    expect(instrumentLabel(midiOf('C5'), F_MAJOR, 'solfege')).toBe('Sol');
    expect(instrumentLabel(midiOf('B4'), F_MAJOR, 'solfege')).toBe('Fi');
  });

  it('spells note names the way the key does', () => {
    expect(instrumentLabel(midiOf('A#4'), F_MAJOR, 'notes')).toBe('B♭');
    expect(instrumentLabel(midiOf('D#4'), C_MINOR, 'notes')).toBe('E♭');
  });

  it('shows nothing when asked to', () => {
    expect(instrumentLabel(60, F_MAJOR, 'none')).toBeNull();
  });
});

describe('answerMarks', () => {
  const [single] = scaleDegreesGenerator.generate({
    seed: 'marks',
    level: 4,
    count: 1,
    settings: { instruments: INSTRUMENT_IDS, fixedKey: { tonic: 'C', mode: 'major' } },
  }).questions;

  it('marks the target, and the pick when it was wrong', () => {
    expect(single).toBeDefined();
    const target = single!.correctChoiceId;
    const right = answerMarks(single!, { chosenId: target, correct: true }, null);
    expect(right).toHaveLength(1);
    expect(right[0]?.tone).toBe('success');

    const other = target === '1' ? '5' : '1';
    const wrong = answerMarks(single!, { chosenId: other, correct: false }, null);
    expect(wrong.map((mark) => mark.tone)).toEqual(['success', 'danger']);
    expect(wrong[1]?.chroma).toBe(other === '1' ? 0 : 7);
  });

  it('marks one note of a melody at a time', () => {
    const [melody] = dictationGenerator.generate({
      seed: 'marks',
      level: 1,
      count: 1,
      settings: { instruments: INSTRUMENT_IDS },
    }).questions;
    const result = {
      chosenId: '',
      correct: false,
      parts: melody!.parts!.map((part) => ({ chosenId: part.correctChoiceId, correct: true })),
    };
    expect(answerMarks(melody!, result, null)).toEqual([]);
    const marks = answerMarks(melody!, result, 1);
    expect(marks).toHaveLength(1);
    expect(marks[0]?.chroma).toBe(midiOf(melody!.parts![1]!.note!) % 12);
  });
});
