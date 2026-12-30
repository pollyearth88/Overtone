import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => kv.get(key)),
  set: vi.fn(async (key: string, value: unknown) => void kv.set(key, value)),
  del: vi.fn(async (key: string) => void kv.delete(key)),
  clear: vi.fn(async () => kv.clear()),
}));

const { LocalStore } = await import('../data/LocalStore');
const { newSkillProgress } = await import('../learning/progress');
const { getMode } = await import('./registry');
const { loadSkillView } = await import('./skillView');

beforeEach(() => kv.clear());

describe('the level bar', () => {
  // Level 1 opens with both of its answers.
  const chords = getMode('chords');

  it('starts empty for someone who has never practised', async () => {
    const view = await loadSkillView(new LocalStore(), chords);
    expect(view).toMatchObject({ percent: 0, testLeft: false, started: false });
  });

  it('waits at 70% for the level test once practice is going well', async () => {
    const store = new LocalStore();
    const progress = newSkillProgress('chords', new Date('2026-12-01'));
    await store.saveSkillProgress(progress);
    for (let i = 0; i < 20; i += 1) {
      await store.recordAnswer({
        sessionId: 's',
        mode: 'chords',
        level: 1,
        itemKey: 'chords:maj',
        chosenId: 'maj',
        correctId: 'maj',
        correct: true,
        responseMs: 1200,
        instrument: 'piano',
        octave: 4,
        keyId: 'C-major',
      });
    }
    expect(await loadSkillView(store, chords)).toMatchObject({ percent: 70, testLeft: true });
  });
});
