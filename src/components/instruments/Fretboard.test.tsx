import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Fretboard } from './Fretboard';

describe('Fretboard', () => {
  it('has a button for every string and fret 0–12', () => {
    render(<Fretboard onPlay={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(6 * 13);
  });

  it('reports the note at a tapped position', () => {
    const onPlay = vi.fn();
    render(<Fretboard onPlay={onPlay} />);
    fireEvent.click(screen.getByRole('button', { name: 'String 6, fret 5: A2' }));
    expect(onPlay).toHaveBeenCalledWith('A2', 45, { string: 6, fret: 5 });
  });

  it('moves along a string and across strings with the arrows', () => {
    const onPlay = vi.fn();
    render(<Fretboard onPlay={onPlay} />);
    const open = screen.getByRole('button', { name: 'String 1, open: E4' });
    expect(open).toHaveAttribute('tabindex', '0');
    open.focus();
    fireEvent.keyDown(open, { key: 'ArrowRight' });
    const fret1 = screen.getByRole('button', { name: 'String 1, fret 1: F4' });
    expect(fret1).toHaveFocus();
    fireEvent.keyDown(fret1, { key: 'ArrowDown' });
    const below = screen.getByRole('button', { name: 'String 2, fret 1: C4' });
    expect(below).toHaveFocus();
    fireEvent.keyDown(below, { key: ' ' });
    expect(onPlay).toHaveBeenCalledWith('C4', 60, { string: 2, fret: 1 });
  });

  it('shows labels and marks', () => {
    const { container } = render(
      <Fretboard
        onPlay={() => {}}
        positionLabel={(midi) => (midi % 12 === 0 ? 'Do' : null)}
        marks={[{ string: 2, fret: 1, tone: 'success' }]}
      />,
    );
    expect(screen.getByRole('button', { name: 'String 2, fret 1: C4, Do' })).toBeInTheDocument();
    expect(container.querySelectorAll('circle.fill-success')).toHaveLength(1);
  });

  it('keeps every position at least 44px by never shrinking below its width', () => {
    const { container } = render(<Fretboard onPlay={() => {}} />);
    const svg = container.querySelector('svg');
    const width = Number(svg?.getAttribute('viewBox')?.split(' ')[2]);
    expect(svg?.style.minWidth).toBe(`${width}px`);
    // 13 positions per string across that width.
    expect(width / 13).toBeGreaterThanOrEqual(44);
  });
});
