import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Piano } from './Piano';

function keys(container: HTMLElement) {
  return [...container.querySelectorAll('rect')];
}

function withClass(container: HTMLElement, name: string) {
  return keys(container).filter((key) => key.getAttribute('class')?.split(' ').includes(name));
}

describe('Piano', () => {
  it('draws two octaves from C by default: 14 white keys and 10 black', () => {
    const { container } = render(<Piano />);
    expect(keys(container)).toHaveLength(24);
    expect(withClass(container, 'fill-key-black')).toHaveLength(10);
    expect(withClass(container, 'fill-key-white')).toHaveLength(14);
  });

  it('draws black keys with the key-black token, never with the text colour', () => {
    // `text` is cream in dark mode, which drew the keyboard inverted.
    const { container } = render(<Piano />);
    expect(withClass(container, 'fill-text')).toHaveLength(0);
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
    expect(withClass(container, 'fill-accent-strong')).toHaveLength(3);
    expect([...container.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
      'F',
      'C♭',
      'A♭',
    ]);
    expect(screen.queryByText('B')).toBeNull();
  });

  it('is one labelled image to assistive tech when display-only', () => {
    render(<Piano label="Piano from C4, E♭ minor highlighted" />);
    expect(
      screen.getByRole('img', { name: 'Piano from C4, E♭ minor highlighted' }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('stays backward compatible: no highlights means no labels', () => {
    const { container } = render(<Piano />);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });

  describe('as an input', () => {
    it('gives black keys 44px to touch on a phone, without overlapping', () => {
      const { container } = render(<Piano octaves={1} onKeyPress={vi.fn()} />);
      const areas = [...container.querySelectorAll('[data-hit]')].map((path) => {
        const [, x, width] = /^M([\d.]+) 0h([\d.]+)/.exec(path.getAttribute('d') ?? '') ?? [];
        return { x: Number(x), width: Number(width) };
      });
      expect(areas).toHaveLength(5);
      // 16px gutters, seven white keys of 24 units.
      for (const screen of [360, 390]) {
        const pixels = (screen - 32) / (7 * 24);
        for (const area of areas) expect(area.width * pixels).toBeGreaterThanOrEqual(44);
      }
      areas.reduce((previous, area) => {
        expect(area.x).toBeGreaterThanOrEqual(previous.x + previous.width);
        return area;
      });
    });

    it('makes every key a button that reports its note when tapped', () => {
      const onKeyPress = vi.fn();
      render(<Piano octaves={1} onKeyPress={onKeyPress} />);
      expect(screen.getAllByRole('button')).toHaveLength(12);
      fireEvent.click(screen.getByRole('button', { name: 'E♭4' }));
      expect(onKeyPress).toHaveBeenCalledWith('Eb4', 63);
    });

    it('has one tab stop and moves between keys with the arrows', () => {
      const onKeyPress = vi.fn();
      render(<Piano octaves={1} onKeyPress={onKeyPress} />);
      const focusable = screen
        .getAllByRole('button')
        .filter((key) => key.getAttribute('tabindex') === '0');
      expect(focusable).toHaveLength(1);

      const first = screen.getByRole('button', { name: 'C4' });
      first.focus();
      fireEvent.keyDown(first, { key: 'ArrowRight' });
      const second = screen.getByRole('button', { name: 'D♭4' });
      expect(second).toHaveFocus();
      fireEvent.keyDown(second, { key: 'Enter' });
      expect(onKeyPress).toHaveBeenCalledWith('Db4', 61);
      fireEvent.keyDown(second, { key: 'End' });
      expect(screen.getByRole('button', { name: 'B4' })).toHaveFocus();
    });

    it('prints labels on the keys and names them for screen readers', () => {
      render(
        <Piano
          octaves={1}
          onKeyPress={() => {}}
          keyLabel={(midi) => (midi === 60 ? 'Do' : null)}
        />,
      );
      expect(screen.getByRole('button', { name: 'C4, Do' })).toBeInTheDocument();
      expect(screen.getByText('Do')).toBeInTheDocument();
    });

    it('marks right and wrong keys', () => {
      const { container } = render(
        <Piano
          octaves={1}
          onKeyPress={() => {}}
          marks={[
            { midi: 64, tone: 'success' },
            { midi: 63, tone: 'danger' },
          ]}
        />,
      );
      expect(withClass(container, 'fill-success')).toHaveLength(1);
      expect(withClass(container, 'fill-danger')).toHaveLength(1);
    });

    it('does not report presses while disabled', () => {
      const onKeyPress = vi.fn();
      render(<Piano octaves={1} onKeyPress={onKeyPress} disabled />);
      fireEvent.click(screen.getByRole('button', { name: 'C4' }));
      expect(onKeyPress).not.toHaveBeenCalled();
    });
  });
});
