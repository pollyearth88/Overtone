import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DataStore } from '../data/types';
import { newSkillProgress } from '../learning/progress';
import { hasOnboarded, markOnboarded, needsOnboarding } from './onboarding';

const kv = new Map<string, string>();

function store(over: Partial<DataStore> = {}): DataStore {
  return {
    getAllSkillProgress: async () => [],
    listSessions: async () => [],
    ...over,
  } as unknown as DataStore;
}

beforeEach(() => {
  kv.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kv.get(key) ?? null,
    setItem: (key: string, value: string) => void kv.set(key, value),
  });
});

describe('needsOnboarding', () => {
  it('is true on a first launch', async () => {
    expect(await needsOnboarding(store())).toBe(true);
  });

  it('is false once shown or skipped', async () => {
    markOnboarded();
    expect(await needsOnboarding(store())).toBe(false);
  });

  it('skips anyone with skill progress, and remembers', async () => {
    const withProgress = store({ getAllSkillProgress: async () => [newSkillProgress('chords')] });
    expect(await needsOnboarding(withProgress)).toBe(false);
    expect(hasOnboarded()).toBe(true);
  });

  it('skips someone who has only used flashcards', async () => {
    const sessions = [{ id: 'x' }] as unknown as Awaited<ReturnType<DataStore['listSessions']>>;
    expect(await needsOnboarding(store({ listSessions: async () => sessions }))).toBe(false);
  });

  it('stays out of the way when progress cannot be read', async () => {
    const broken = store({
      getAllSkillProgress: async () => {
        throw new Error('down');
      },
    });
    expect(await needsOnboarding(broken)).toBe(false);
    expect(hasOnboarded()).toBe(false);
  });
});
