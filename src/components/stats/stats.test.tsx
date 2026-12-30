import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StatsScreen } from './StatsScreen';
import { resetDataStore, setDataStore } from '@/lib/data/activeStore';
import type { DataStore, HistoryAnswer } from '@/lib/data/types';
import { addDays, localDay } from '@/lib/streaks/streak';

const auth = vi.hoisted(() => ({
  value: {} as {
    status: string;
    storeReady: boolean;
    userId: string | null;
    sync: { pending: number } | null;
    can: () => boolean;
  },
}));
const search = vi.hoisted(() => ({ value: '' }));

vi.mock('@/components/auth/AuthProvider', () => ({ useAuth: () => auth.value }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));

function answer(daysAgo: number, extra: Partial<HistoryAnswer> = {}): HistoryAnswer {
  return {
    itemKey: 'scaleDegrees:b7',
    chosenId: 'b7',
    correctId: 'b7',
    correct: true,
    responseMs: 2100,
    answeredAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    ...extra,
  };
}
const MISSED = { correct: false, chosenId: '6' };

function use(answers: Partial<Record<string, HistoryAnswer[]>>, days: string[] = []) {
  const store = {
    listAnswers: vi.fn(async ({ mode }: { mode: string }) => answers[mode] ?? []),
    getRecentAnswers: vi.fn(async ({ mode }: { mode: string }) => (answers[mode] ?? []).slice(-1)),
    listActiveDays: vi.fn(async () => days),
  };
  setDataStore(store as unknown as DataStore);
  return store;
}

beforeEach(() => {
  auth.value = { status: 'signedOut', storeReady: true, userId: null, sync: null, can: () => true };
  search.value = '';
});
afterEach(resetDataStore);

describe('Stats', () => {
  it('waits for the right store before reading', () => {
    auth.value.storeReady = false;
    const store = use({});
    render(<StatsScreen />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your stats');
    expect(store.listActiveDays).not.toHaveBeenCalled();
  });

  it('tells someone new what will be here and where to start', async () => {
    use({});
    render(<StatsScreen />);
    expect(await screen.findByRole('heading', { name: /will show up here/ })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Start with scale degrees' })).toHaveAttribute(
      'href',
      '/drill/scale-degrees',
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.body).not.toHaveTextContent(/NaN|0%/);
  });

  it('shows the numbers, both charts with tables, and the weakest items', async () => {
    use({
      scaleDegrees: [answer(3), answer(2, MISSED), answer(2, MISSED), answer(1)],
    });
    render(<StatsScreen />);

    expect(await screen.findByText('50%', { selector: 'dd' })).toBeVisible();
    expect(screen.getByText('2.1s', { selector: 'dd' })).toBeVisible();
    expect(screen.getByText(/From 4 answers in practice and level tests/)).toBeVisible();

    expect(
      screen.getByRole('img', { name: /^Line chart of accuracy by day, 50% overall\. .*100%/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Line chart of answer time/ })).toBeInTheDocument();
    const [accuracy] = screen.getAllByRole('table', { hidden: true });
    // Three days practised out of thirty, and a heading.
    expect(within(accuracy!).getAllByRole('row', { hidden: true })).toHaveLength(4);

    expect(screen.getByText('♭7 · Te')).toBeVisible();
    expect(screen.getByText('heard as 6 · La')).toBeVisible();
    expect(screen.getByText('of 4')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Practice these' })).toHaveAttribute(
      'href',
      '/drill/focus?mode=scale-degrees&items=scaleDegrees%3Ab7',
    );
  });

  it('makes sense with a single answer', async () => {
    use({ scaleDegrees: [answer(0)] });
    render(<StatsScreen />);
    expect(await screen.findByText(/From 1 answer in/)).toBeVisible();
    expect(screen.getByRole('img', { name: /accuracy.*One day of practice/ })).toBeInTheDocument();
    expect(screen.getByText(/Once something has come up 4 times/)).toBeVisible();
    expect(document.body).not.toHaveTextContent('NaN');
    expect(screen.queryByRole('link', { name: 'Practice these' })).toBeNull();
  });

  it('names what is timed in modes that ask several things at once', async () => {
    search.value = 'mode=progressions';
    use({ progressions: [answer(0, { itemKey: 'progressions:vi', correctId: 'vi' })] });
    render(<StatsScreen />);
    expect(await screen.findByText('Time per chord (median)')).toBeVisible();
  });

  it('shows a point’s value where the chart is touched', async () => {
    use({ scaleDegrees: [answer(20, MISSED), answer(0)] });
    render(<StatsScreen />);
    const chart = await screen.findByRole('img', { name: /^Line chart of accuracy/ });
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 324, 156));
    fireEvent.pointerDown(chart, { clientX: 60 });
    const day = new Date(Date.now() - 20 * 86_400_000).getDate();
    expect(screen.getByText(new RegExp(` ${day}(, \\d{4})?, 1 answer$`))).toHaveTextContent(/^0% /);
  });

  it('says when a mode has nothing in this range, and offers more', async () => {
    search.value = 'mode=chords&range=30d';
    use({ chords: [answer(200, { itemKey: 'chords:maj' })] });
    render(<StatsScreen />);
    expect(await screen.findByText('No chords practice in the last 30 days')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Show all time' })).toHaveAttribute(
      'href',
      '/stats?mode=chords&range=all',
    );
    expect(screen.getByRole('link', { name: 'Practise chords' })).toHaveAttribute(
      'href',
      '/drill/chords',
    );
    expect(screen.queryByRole('img', { name: /Line chart/ })).toBeNull();
  });

  it('says when a mode has never been practised', async () => {
    search.value = 'mode=chords&range=all';
    use({ scaleDegrees: [answer(0)] });
    render(<StatsScreen />);
    expect(await screen.findByText('You haven’t practised chords yet')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Show all time' })).toBeNull();
  });

  it('keeps the last view up while another range loads', async () => {
    const store = use({ scaleDegrees: [answer(0)] });
    const { rerender } = render(<StatsScreen />);
    await screen.findByText(/From 1 answer in/);
    store.listAnswers.mockReturnValueOnce(new Promise(() => undefined));
    search.value = 'range=all';
    rerender(<StatsScreen />);
    expect(screen.getByText(/From 1 answer in/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'true');
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('can try again after failing', async () => {
    const store = use({ scaleDegrees: [answer(0)] });
    store.listAnswers.mockRejectedValueOnce(new Error('no'));
    render(<StatsScreen />);
    expect(await screen.findByRole('alert')).toHaveTextContent('didn’t load');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/From 1 answer in/)).toBeVisible();
  });

  it('owns up to showing only this device while answers wait to sync', async () => {
    Object.assign(auth.value, { status: 'signedIn', userId: 'me', sync: { pending: 2 } });
    use({ scaleDegrees: [answer(0)] });
    const { rerender } = render(<StatsScreen />);
    expect(await screen.findByText(/saved on this device/)).toBeVisible();
    auth.value = { ...auth.value, sync: { pending: 0 } };
    rerender(<StatsScreen />);
    await waitFor(() => expect(screen.queryByText(/saved on this device/)).toBeNull());
  });

  it('shows practice days and streaks for every mode together', async () => {
    const today = localDay();
    const run = [0, 1, 2].map((ago) => addDays(today, -ago));
    use({}, [...run, addDays(today, -30), addDays(today, -31)]);
    render(<StatsScreen />);
    const section = await screen.findByRole('region', { name: 'All your practice' });
    expect(
      within(section).getByRole('img', {
        name: 'Calendar of the last 12 weeks: 5 days with practice.',
      }),
    ).toBeInTheDocument();
    expect(within(section).getByText(/^Since /)).toBeVisible();
    expect(within(section).getAllByText('3 days')).toHaveLength(3);
    expect(within(section).getByText('2 days')).toBeVisible();
  });
});
