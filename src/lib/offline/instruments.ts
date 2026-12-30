/** Which instruments can be heard right now. */

import { getInstrument, type InstrumentId } from '../audio/instruments';

/** The service worker's name for it. See public/sw.js. */
const SAMPLES = 'overtone-samples';

/** The instruments with every sound saved, given the paths that are. */
export function savedInstruments(
  ids: readonly InstrumentId[],
  savedPaths: ReadonlySet<string>,
): InstrumentId[] {
  return ids.filter((id) =>
    getInstrument(id).samples.every((note) =>
      savedPaths.has(`/samples/${id}/${note.replace('#', 's')}.mp3`),
    ),
  );
}

/**
 * The same list online. Offline, only the ones used before, since the rest have
 * no sounds on this device. If that leaves none, the list as it was: the drill
 * then says the sound didn't load, which is the truth.
 *
 * Only for sessions of one person's own. A daily or friend challenge has to use
 * the same instruments for everybody.
 */
export async function playableInstruments(
  ids: readonly InstrumentId[],
): Promise<readonly InstrumentId[]> {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return ids;
  if (typeof caches === 'undefined') return ids;
  try {
    const saved = await (await caches.open(SAMPLES)).keys();
    const paths = new Set(saved.map((request) => new URL(request.url).pathname));
    const playable = savedInstruments(ids, paths);
    // Any saved instrument beats a preferred one that would be silent.
    const others = savedInstruments(['piano'], paths);
    return playable.length > 0 ? playable : others.length > 0 ? others : ids;
  } catch {
    return ids;
  }
}
