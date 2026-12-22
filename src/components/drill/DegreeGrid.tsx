'use client';

import { shortcutForDegree, shortcutLabel } from '@/lib/modes/degreeShortcuts';
import type { KeyMode } from '@/lib/theory/keys';
import { ChoiceGrid, type ChoiceGridProps } from './ChoiceGrid';

export interface DegreeGridProps extends Omit<ChoiceGridProps, 'shortcutFor'> {
  /** Which key the question is in — decides what the number keys mean. */
  keyMode: KeyMode;
}

/**
 * Scale-degree answer buttons: a `ChoiceGrid` whose shortcut badges come from
 * `degreeShortcuts` (`3` is the degree 3 as the key writes it, `⇧3` the
 * altered one) rather than from position.
 */
export function DegreeGrid({ keyMode, ...props }: DegreeGridProps) {
  return (
    <ChoiceGrid
      {...props}
      shortcutFor={(choice) => {
        const shortcut = shortcutForDegree(choice.id, keyMode);
        return shortcut ? shortcutLabel(shortcut) : null;
      }}
    />
  );
}
