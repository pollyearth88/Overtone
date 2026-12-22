import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SlotRow } from './SlotRow';

const describeId = (id: string) => ({ label: id.replace(/^b/, '♭'), sublabel: `name ${id}` });

describe('SlotRow', () => {
  it('shows what has been entered and which slots are still empty', () => {
    render(
      <SlotRow
        count={4}
        entered={['I', 'V']}
        correct={null}
        describe={describeId}
        partName="Chord"
      />,
    );
    expect(screen.getByLabelText('Chord 1: I')).toBeInTheDocument();
    expect(screen.getByLabelText('Chord 2: V')).toBeInTheDocument();
    expect(screen.getByLabelText('Chord 3: empty')).toBeInTheDocument();
    // Nothing is a button while asking: slots are filled from the grid.
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('marks each graded slot in words, not just colour', () => {
    render(
      <SlotRow
        count={4}
        entered={['I', 'V', 'IV', 'I']}
        correct={['I', 'V', 'vi', 'I']}
        describe={describeId}
        partName="Chord"
      />,
    );
    expect(screen.getByLabelText('Chord 2: V, correct')).toBeInTheDocument();
    expect(screen.getByLabelText('Chord 3: vi, you entered IV')).toBeInTheDocument();
  });

  it('replays a single part when a graded slot is tapped', () => {
    const onPlayPart = vi.fn();
    render(
      <SlotRow
        count={3}
        entered={['1', '2', '3']}
        correct={['1', '2', '4']}
        describe={describeId}
        onPlayPart={onPlayPart}
        partName="Note"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Note 3: 4, you entered 3, play it/ }));
    expect(onPlayPart).toHaveBeenCalledWith(2);
  });
});
