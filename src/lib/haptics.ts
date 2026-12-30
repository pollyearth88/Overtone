/** A small buzz on answering, on phones that have one. iPhones don't let websites. */

export type HapticKind =
  /** Taken in, with nothing said about it. For tests, which give no feedback. */
  'answered' | 'right' | 'wrong';

const PATTERNS: Record<HapticKind, number | number[]> = {
  answered: 8,
  right: 12,
  wrong: [18, 50, 18],
};

export function supportsHaptics(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'vibrate' in navigator &&
    // Desktop Chrome has the function and nothing to shake.
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
  );
}

export function buzz(kind: HapticKind): void {
  if (supportsHaptics()) navigator.vibrate(PATTERNS[kind]);
}
