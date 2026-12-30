import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DrillBody } from './Drill';
import { getMidi, resetMidi } from '@/lib/midi/controller';
import { FakeAccess, FakeInput, installFakeMidi, removeFakeMidi } from '@/lib/midi/testing';
import { getMode } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';
import { useDrillStore } from '@/lib/session/drillStore';
import { useSettingsStore } from '@/lib/settings/store';
import { chromaOf } from '@/lib/theory/notes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: async () => undefined,
  set: async () => {},
}));

const playNote = vi.fn(async (..._: unknown[]) => {});
vi.mock('@/lib/audio/ToneAudioEngine', () => ({
  getAudioEngine: () => ({
    unlock: async () => {},
    loadInstrument: async () => {},
    playSequence: async () => {},
    playNote,
    stopAll: () => {},
  }),
}));

const input = new FakeInput('a', 'Keystation');
const drill = () => useDrillStore.getState();

/** Renders a level 1 question from `mode`; returns the MIDI number of its tonic nearest C4. */
async function ask(mode: ModeId, answerable = true): Promise<number> {
  const { generator, unlockedChoiceIds } = getMode(mode);
  const { questions } = generator.generate({
    seed: 'midi',
    level: 1,
    count: 3,
    kind: 'practice',
    dueItemKeys: [],
    settings: { instruments: ['piano'], unlockedChoiceIds: unlockedChoiceIds(1, undefined, false) },
  });
  useDrillStore.setState({ phase: 'asking', questions, index: 0, total: 3, pending: [] });
  render(
    <DrillBody
      title="Drill"
      level={1}
      kind="practice"
      maxLevel={null}
      shake={{ id: null, nonce: 0 }}
      setShake={() => {}}
      onClose={() => {}}
      onRestart={() => {}}
    />,
  );
  await act(() => getMidi().enable());
  act(() => useDrillStore.setState({ answerable }));
  return 60 + chromaOf(questions[0]!.voicing.key.tonic);
}

/** Notes at given times in ms, each on its own turn. */
async function play(...notes: [midi: number, at: number][]) {
  for (const [midi, at] of notes) await act(async () => input.press(midi, at));
}

beforeEach(() => {
  localStorage.clear();
  playNote.mockClear();
  drill().reset();
  resetMidi();
  installFakeMidi({ access: new FakeAccess([input]) });
  useSettingsStore.getState().update({ answerInput: 'buttons', autoAdvance: false });
});
afterEach(removeFakeMidi);

describe('a MIDI keyboard in the drill', () => {
  it.each([-36, 0, 36])('answers a scale degree %i semitones from the middle', async (shift) => {
    const tonic = await ask('scaleDegrees');
    expect(screen.getByText('MIDI: Keystation')).toBeVisible();
    await play([tonic + shift, 1000]);
    expect(drill().phase).toBe('feedback');
    expect(drill().lastAnswer?.chosenId).toBe('1');

    // In feedback, notes sound and nothing else.
    await play([tonic + 4, 2000]);
    expect(playNote).toHaveBeenCalledTimes(2);
    expect(drill().results).toHaveLength(1);
  });

  it('says so under the buttons when a note isn’t one of the answers', async () => {
    const tonic = await ask('scaleDegrees');
    await play([tonic + 1, 1000]);
    expect(screen.getByText(/^♭2 isn't/)).toBeVisible();
    expect(drill().phase).toBe('asking');
  });

  it.each(['buttons', 'piano', 'fretboard'] as const)(
    'fills dictation slots with %s showing, one per press and none past the last',
    async (answerInput) => {
      useSettingsStore.getState().update({ answerInput });
      const tonic = await ask('dictation');
      const slots = drill().questions[0]!.parts!.length;

      // A chord, then a key that bounces: one slot each.
      await play([tonic, 1000], [tonic + 12, 1010], [tonic - 12, 1025]);
      expect(drill().pending).toEqual(['1']);
      await play([tonic, 1400], [tonic, 1430]);
      expect(drill().pending).toEqual(['1', '1']);

      for (let extra = 0; extra < slots; extra += 1) await play([tonic, 2000 + extra * 150]);
      expect(drill().pending).toHaveLength(slots);
      expect(playNote).toHaveBeenCalledTimes(5 + slots);
      expect(screen.getByRole('button', { name: 'Check' })).toBeEnabled();
    },
  );

  it('doesn’t answer before a timed question can be answered', async () => {
    const tonic = await ask('scaleDegrees', false);
    await play([tonic, 1000]);
    expect(drill().phase).toBe('asking');
    act(() => useDrillStore.setState({ answerable: true }));
    await play([tonic, 2000]);
    expect(drill().phase).toBe('feedback');
  });

  it('answers silently with the sound off', async () => {
    const tonic = await ask('scaleDegrees');
    act(() => getMidi().setSound(false));
    await play([tonic, 1000]);
    expect(drill().phase).toBe('feedback');
    expect(playNote).not.toHaveBeenCalled();
  });

  it('is left out of modes that don’t take played notes', async () => {
    await ask('intervals');
    expect(screen.queryByText(/^MIDI:/)).toBeNull();
    await play([60, 1000]);
    expect(playNote).not.toHaveBeenCalled();
    expect(drill().phase).toBe('asking');
  });
});
