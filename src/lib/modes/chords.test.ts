import { describe, expect, it } from 'vitest';

import { eventNotes } from '../audio/events';
import { INSTRUMENT_IDS, getInstrument } from '../audio/instruments';
import { CHORD_QUALITY_SPECS, triadPitchClasses } from '../theory/chords';
import { MAJOR_TONICS } from '../theory/keys';
import { chromaOf, midiOf } from '../theory/notes';
import {
  CHORD_LEVELS,
  MAX_CHORD_LEVEL,
  chordLevelChoices,
  chordRevealText,
  chordUnlockedChoiceIds,
  chordsGenerator,
  type DrillQuality,
} from './chords';

const settings = { instruments: INSTRUMENT_IDS };

function generate(level: number, seed = 'ch', extra: Record<string, unknown> = {}) {
  return chordsGenerator.generate({ seed, level, count: 40, settings, ...extra }).questions;
}

/** Semitones above the lowest note, sorted — the shape of what was played. */
function shape(notes: readonly string[]): number[] {
  const midis = notes.map(midiOf).sort((a, b) => a - b);
  return midis.map((midi) => midi - (midis[0] ?? 0));
}

describe('the chord ladder', () => {
  it('follows the spec: major vs minor → dim/aug → 7ths → inversions → extended', () => {
    expect(MAX_CHORD_LEVEL).toBe(5);
    expect(chordLevelChoices(1)).toEqual(['maj', 'min']);
    expect(chordLevelChoices(2)).toEqual(['maj', 'min', 'dim', 'aug']);
    expect(chordLevelChoices(3)).toEqual([
      'maj',
      'min',
      'dim',
      'aug',
      'dom7',
      'maj7',
      'min7',
      'm7b5',
    ]);
    expect(chordLevelChoices(4)).toEqual(['root', 'inv1', 'inv2']);
    expect(chordLevelChoices(5)).toEqual(['dom7', 'maj7', 'min7', 'm7b5', 'dom9', 'maj9', 'min9']);
  });

  it('opens level 3 with the four triads plus the dominant 7th when earned', () => {
    expect(chordUnlockedChoiceIds(3, 0, true)).toEqual(['maj', 'min', 'dim', 'aug', 'dom7']);
    expect(chordUnlockedChoiceIds(3, 0, false)).toEqual(['maj', 'min', 'dom7']);
  });

  it('keeps every starter inside its level', () => {
    for (const spec of CHORD_LEVELS) {
      for (const id of spec.starter) expect(chordLevelChoices(spec.level)).toContain(id);
    }
  });
});

describe('the chord generator', () => {
  it('gives the same questions for the same seed', () => {
    expect(generate(3, 'same')).toEqual(generate(3, 'same'));
    expect(generate(3, 'same')).not.toEqual(generate(3, 'other'));
  });

  it('plays the quality it names, in root position', () => {
    for (const level of [1, 2, 3, 5]) {
      for (const question of generate(level, `q-${level}`)) {
        const notes = eventNotes(question.audio);
        const quality = question.correctChoiceId as DrillQuality;
        expect(shape(notes)).toEqual([...CHORD_QUALITY_SPECS[quality].semitones]);
      }
    }
  });

  it('puts the right chord tone in the bass for each inversion', () => {
    for (const question of generate(4, 'inv')) {
      const notes = eventNotes(question.audio);
      const bass = notes.map(midiOf).sort((a, b) => a - b)[0] ?? 0;
      const rootChroma = chromaOf(question.voicing.key.tonic);
      const fromRoot = (((bass - rootChroma) % 12) + 12) % 12;
      const expected = { root: [0], inv1: [3, 4], inv2: [7] }[question.correctChoiceId];
      expect(expected).toContain(fromRoot);
    }
  });

  it('asks only what is unlocked', () => {
    for (const question of generate(2, 'u', {
      settings: { ...settings, unlockedChoiceIds: ['maj', 'min', 'dim'] },
    })) {
      expect(['maj', 'min', 'dim']).toContain(question.correctChoiceId);
      expect(question.choices.find((choice) => choice.id === 'aug')?.locked).toBe(true);
    }
  });

  it('keeps every note inside the instrument’s range', () => {
    for (const spec of CHORD_LEVELS) {
      for (const question of generate(spec.level, `r-${spec.level}`)) {
        const { range } = getInstrument(question.voicing.instrument);
        for (const note of eventNotes([
          ...question.audio,
          ...question.feedbackAudio,
          ...question.reference,
        ])) {
          expect(midiOf(note)).toBeGreaterThanOrEqual(midiOf(range.low));
          expect(midiOf(note)).toBeLessThanOrEqual(midiOf(range.high));
        }
      }
    }
  });

  it('feeds back the chord, then arpeggiates it', () => {
    const [question] = generate(3);
    const kinds = question?.feedbackAudio.map((event) => event.kind) ?? [];
    expect(kinds[0]).toBe('chord');
    expect(kinds.slice(1).every((kind) => kind === 'note')).toBe(true);
    expect(kinds.length - 1).toBe(eventNotes(question?.audio ?? []).length);
  });

  it('offers the root as the reference', () => {
    for (const question of generate(1)) {
      expect(question.reference).toHaveLength(1);
      const [reference] = eventNotes(question.reference);
      expect(chromaOf(reference ?? '')).toBe(chromaOf(question.voicing.key.tonic));
      expect(question.autoPlayReference).toBe(false);
    }
  });

  it('favours due items', () => {
    const due = ['chords:aug'];
    const count = (list: ReturnType<typeof generate>) =>
      list.filter((question) => question.correctChoiceId === 'aug').length;
    expect(count(generate(2, 'd', { dueItemKeys: due }))).toBeGreaterThan(count(generate(2, 'd')));
  });
});

describe('chord spelling', () => {
  it('spells triads exactly as the flashcards do', () => {
    for (const root of MAJOR_TONICS) {
      for (const quality of ['maj', 'min', 'dim', 'aug'] as const) {
        const reveal = chordRevealText(root, quality);
        const tones = triadPitchClasses(root, quality)
          .join(' ')
          .replace(/b/g, '♭')
          .replace(/#/g, '♯');
        expect(reveal.endsWith(tones.replace(/♯♯/g, '𝄪').replace(/♭♭/g, '𝄫'))).toBe(true);
      }
    }
  });

  it('spells sevenths and ninths by the letter rule', () => {
    expect(chordRevealText('C', 'm7b5')).toBe('Cm7♭5 — C E♭ G♭ B♭');
    expect(chordRevealText('Eb', 'maj7')).toBe('E♭maj7 — E♭ G B♭ D');
    expect(chordRevealText('F#', 'dom7')).toBe('F♯7 — F♯ A♯ C♯ E');
    expect(chordRevealText('Db', 'min9')).toBe('D♭m9 — D♭ F♭ A♭ C♭ E♭');
  });

  it('names the inversion and lists tones bass first', () => {
    expect(chordRevealText('C', 'maj', 1)).toBe('C, 1st inversion — E G C');
    expect(chordRevealText('A', 'min', 2)).toBe('Am, 2nd inversion — E A C');
  });
});
