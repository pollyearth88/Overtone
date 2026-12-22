import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChoiceGrid } from './ChoiceGrid';
import { indexShortcutLabel } from '@/lib/modes/choiceShortcuts';

const choices = [
  { id: 'P5', label: 'P5', sublabel: 'Perfect 5th' },
  { id: 'P8', label: 'P8', sublabel: 'Octave' },
  { id: 'M3', label: 'M3', sublabel: 'Major 3rd', locked: true },
];

describe('ChoiceGrid', () => {
  it('answers with the choice id', () => {
    const onAnswer = vi.fn();
    render(<ChoiceGrid choices={choices} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole('button', { name: /P8, Octave/ }));
    expect(onAnswer).toHaveBeenCalledWith('P8');
  });

  it('puts positional shortcut badges in the corners', () => {
    render(
      <ChoiceGrid
        choices={choices}
        onAnswer={() => {}}
        shortcutFor={(_, index) => indexShortcutLabel(index)}
      />,
    );
    expect(screen.getByRole('button', { name: 'P5, Perfect 5th, shortcut 1' })).toBeInTheDocument();
    // Locked choices show a lock, not a shortcut.
    expect(screen.getByRole('button', { name: 'M3, Major 3rd, locked' })).toBeDisabled();
  });

  it('hides shortcut badges on touch devices', () => {
    const { container } = render(
      <ChoiceGrid choices={choices} onAnswer={() => {}} shortcutFor={() => 'X'} />,
    );
    const badges = [...container.querySelectorAll('[data-shortcut-badge]')];
    expect(badges).toHaveLength(2);
    for (const badge of badges) expect(badge.className).toContain('touch:hidden');
  });
});
