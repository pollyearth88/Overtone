/**
 * Positional keyboard shortcuts, for modes whose answers have no natural
 * number (intervals, chord qualities, Roman numerals).
 *
 * The nth button on screen is the nth key in `1 2 … 9 0 Q W E R T Y U I`, so
 * the badge in each button's corner is the whole explanation. Scale degrees
 * and dictation use `degreeShortcuts.ts` instead, where `3` means the degree 3.
 *
 * `C`, Space, Enter and Backspace are taken by the drill itself and never
 * appear here.
 */

const CODES = [
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'Digit0',
  'KeyQ',
  'KeyW',
  'KeyE',
  'KeyR',
  'KeyT',
  'KeyY',
  'KeyU',
  'KeyI',
] as const;

/** How many buttons can have a positional shortcut. */
export const MAX_INDEX_SHORTCUTS = CODES.length;

/** The badge for the button at `index`, or `null` past the last key. */
export function indexShortcutLabel(index: number): string | null {
  const code = CODES[index];
  if (!code) return null;
  return code.startsWith('Digit') ? code.slice(5) : code.slice(3);
}

/**
 * The button index a key press means, or `null`. Reads `event.code` (the
 * physical key) for the same reason `degreeShortcuts` does: layout- and
 * Shift-independent.
 */
export function indexFromKeyCode(code: string): number | null {
  const index = (CODES as readonly string[]).indexOf(code);
  return index < 0 ? null : index;
}
