import { describe, expect, it } from 'vitest';

import { MAX_INDEX_SHORTCUTS, indexFromKeyCode, indexShortcutLabel } from './choiceShortcuts';

describe('positional shortcuts', () => {
  it('labels buttons 1-9, 0, then the top letter row', () => {
    expect(indexShortcutLabel(0)).toBe('1');
    expect(indexShortcutLabel(8)).toBe('9');
    expect(indexShortcutLabel(9)).toBe('0');
    expect(indexShortcutLabel(10)).toBe('Q');
    expect(indexShortcutLabel(MAX_INDEX_SHORTCUTS)).toBeNull();
  });

  it('round-trips every label through its key code', () => {
    for (let index = 0; index < MAX_INDEX_SHORTCUTS; index += 1) {
      const label = indexShortcutLabel(index) ?? '';
      const code = /\d/.test(label) ? `Digit${label}` : `Key${label}`;
      expect(indexFromKeyCode(code)).toBe(index);
    }
  });

  it('never claims the drill’s own keys', () => {
    for (const code of ['KeyC', 'Space', 'Enter', 'Backspace']) {
      expect(indexFromKeyCode(code)).toBeNull();
    }
  });

  it('covers the largest answer grid (18 compound intervals)', () => {
    expect(MAX_INDEX_SHORTCUTS).toBeGreaterThanOrEqual(18);
  });
});
