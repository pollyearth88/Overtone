import { afterEach, describe, expect, it, vi } from 'vitest';

import { INSTRUMENTS, INSTRUMENT_IDS, type InstrumentId } from '../audio/instruments';
import { playableInstruments } from './instruments';

const files = (id: InstrumentId) =>
  INSTRUMENTS[id].samples.map((note) => `/samples/${id}/${note.replace('#', 's')}.mp3`);

function device(onLine: boolean, saved: string[]) {
  vi.stubGlobal('navigator', { onLine });
  vi.stubGlobal('caches', {
    open: async () => ({
      keys: async () => saved.map((path) => ({ url: `https://x.test${path}` })),
    }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('playableInstruments', () => {
  it('changes nothing online', async () => {
    device(true, []);
    expect(await playableInstruments(INSTRUMENT_IDS)).toBe(INSTRUMENT_IDS);
  });

  it('offline, keeps only instruments saved in full', async () => {
    device(false, [...files('piano'), ...files('cello'), ...files('flute').slice(1)]);
    expect(await playableInstruments(INSTRUMENT_IDS)).toEqual(['piano', 'cello']);
  });

  it('uses the piano when none of the chosen ones are saved', async () => {
    device(false, files('piano'));
    expect(await playableInstruments(['flute'])).toEqual(['piano']);
  });

  it('leaves the list alone when nothing is saved', async () => {
    device(false, []);
    expect(await playableInstruments(['flute'])).toEqual(['flute']);
  });
});
