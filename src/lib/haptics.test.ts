import { afterEach, describe, expect, it, vi } from 'vitest';

import { buzz, supportsHaptics } from './haptics';

const device = (coarse: boolean, vibrate?: () => boolean) => {
  vi.stubGlobal('navigator', vibrate ? { vibrate } : {});
  vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
};

afterEach(() => vi.unstubAllGlobals());

describe('buzz', () => {
  it('buzzes on a phone that can', () => {
    const vibrate = vi.fn(() => true);
    device(true, vibrate);
    buzz('right');
    expect(vibrate).toHaveBeenCalledWith(12);
  });

  it('does nothing on a desktop, or a phone that can’t', () => {
    const vibrate = vi.fn(() => true);
    device(false, vibrate);
    buzz('wrong');
    expect(vibrate).not.toHaveBeenCalled();
    device(true);
    expect(supportsHaptics()).toBe(false);
    expect(() => buzz('wrong')).not.toThrow();
  });
});
