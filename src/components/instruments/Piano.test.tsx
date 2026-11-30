import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Piano } from './Piano';

function keys(container: HTMLElement) {
  return [...container.querySelectorAll('rect')];
}

describe('Piano', () => {
  it('draws two octaves from C by default: 14 white keys and 10 black', () => {
    const { container } = render(<Piano />);
    const all = keys(container);
    expect(all).toHaveLength(24);
    expect(all.filter((key) => key.getAttribute('class')?.includes('fill-text'))).toHaveLength(10);
  });

  it('draws one octave when asked', () => {
    const { container } = render(<Piano octaves={1} />);
    expect(keys(container)).toHaveLength(12);
  });

  it('lights keys by pitch and labels them by spelling', () => {
    // F diminished: C♭ lights the B4 key but is written C♭.
    const { container } = render(
      <Piano
        highlights={[
          { note: 'F4', label: 'F' },
          { note: 'Ab4', label: 'A♭' },
          { note: 'Cb5', label: 'C♭' },
        ]}
      />,
    );
    const lit = keys(container).filter((key) =>
      key.getAttribute('class')?.includes('fill-accent-strong'),
    );
    expect(lit).toHaveLength(3);
    expect([...container.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
      'F',
      'C♭',
      'A♭',
    ]);
    expect(screen.queryByText('B')).toBeNull();
  });

  it('is one labelled image to assistive tech', () => {
    render(<Piano label="Piano from C4, E♭ minor highlighted" />);
    expect(
      screen.getByRole('img', { name: 'Piano from C4, E♭ minor highlighted' }),
    ).toBeInTheDocument();
  });

  it('stays backward compatible: no highlights means no labels', () => {
    const { container } = render(<Piano />);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });
});
