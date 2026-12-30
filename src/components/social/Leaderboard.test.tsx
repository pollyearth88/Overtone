import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LeaderboardFull } from './LeaderboardFull';
import { LeaderboardSection } from './LeaderboardSection';
import type * as SocialClient from '@/lib/social/client';
import {
  blockUser,
  fetchFriends,
  fetchLeaderboard,
  fetchMyPlace,
  type LeaderboardRow,
  type MyPlace,
} from '@/lib/social/client';

const auth = vi.hoisted(() => ({ hidden: false }));
vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'signedIn',
    ready: true,
    profile: { username: 'me_myself', hideFromLeaderboards: auth.hidden },
  }),
}));

vi.mock('@/lib/social/client', async (original) => ({
  ...(await original<typeof SocialClient>()),
  blockUser: vi.fn(),
  fetchFriends: vi.fn(),
  fetchLeaderboard: vi.fn(),
  fetchMyPlace: vi.fn(),
}));

// Next's router keeps useSearchParams in step with the history API. So does this.
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const listeners = new Set<() => void>();
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args) => {
      original(...args);
      listeners.forEach((listener) => listener());
    };
  }
  return {
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          () => window.location.search,
        ),
      ),
  };
});

function player(rank: number, extra: Partial<LeaderboardRow> = {}): LeaderboardRow {
  return { username: `player_${rank}`, score: 2000 - rank, rank, isMe: false, ...extra };
}
const players = (count: number) => Array.from({ length: count }, (_, i) => player(i + 1));

function serve(rows: LeaderboardRow[], place: Partial<MyPlace> = {}) {
  vi.mocked(fetchLeaderboard).mockImplementation(async (_board, _friends, page) =>
    rows.slice(page * 50, page * 50 + 50),
  );
  const me = rows.find((row) => row.isMe);
  vi.mocked(fetchMyPlace).mockResolvedValue({
    score: me?.score ?? null,
    rank: me?.rank ?? null,
    players: rows.length,
    ...place,
  });
}

const place = () => screen.findByRole('group', { name: 'Your place' });
const open = (search = '') => {
  window.history.replaceState(null, '', `/leaderboard${search}`);
  return render(<LeaderboardFull />);
};

beforeEach(() => {
  vi.resetAllMocks();
  auth.hidden = false;
  window.history.replaceState(null, '', '/');
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  vi.mocked(fetchFriends).mockResolvedValue({
    friends: ['player_2'],
    incoming: [],
    outgoing: [],
    blocked: [],
  });
});

describe('on the Play tab', () => {
  it('shows the top five, and my place under them when I’m further down', async () => {
    serve([...players(7), player(8, { username: 'me_myself', score: 1234, isMe: true })]);
    render(<LeaderboardSection />);
    expect(screen.getByTestId('leaderboard-loading')).toBeInTheDocument();

    const table = await screen.findByRole('table', { name: 'Today’s scores, everyone' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Rank', 'Player', 'Score']);
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(await place()).toHaveTextContent('#8 of 8');
    expect(await place()).toHaveTextContent('1,234');
  });

  it('marks my row in words, and doesn’t repeat it underneath', async () => {
    serve([
      player(1, { username: 'ann', score: 900 }),
      player(1, { username: 'me_myself', score: 900, isMe: true }),
      player(3),
    ]);
    render(<LeaderboardSection />);
    const mine = await screen.findByRole('row', { name: '1 @me_myself You 900' });
    expect(within(mine).queryByRole('button')).toBeNull();
    // The tie: both first, then third.
    expect(
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.firstElementChild?.textContent),
    ).toEqual(['1', '1', '3']);
    expect(screen.queryByRole('group', { name: 'Your place' })).toBeNull();
  });

  it('asks for what’s picked, and links to the same full board', async () => {
    serve(players(2));
    render(<LeaderboardSection />);
    await screen.findByRole('table');
    expect(screen.getByRole('radio', { name: 'Today' })).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: 'This week' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Friends' }));
    expect(
      await screen.findByRole('table', { name: 'This week’s scores, friends' }),
    ).toBeInTheDocument();
    expect(fetchLeaderboard).toHaveBeenLastCalledWith('week', true, 0);
    expect(fetchMyPlace).toHaveBeenLastCalledWith('week', true);
    expect(screen.getByRole('link', { name: 'See the full board' })).toHaveAttribute(
      'href',
      '/leaderboard?board=week&filter=friends',
    );
  });

  it('ignores a slow answer to an earlier choice', async () => {
    const waiting = new Map<string, (rows: LeaderboardRow[]) => void>();
    serve([], { players: 1 });
    vi.mocked(fetchLeaderboard).mockImplementation(
      (board) => new Promise((resolve) => waiting.set(board, resolve)),
    );
    render(<LeaderboardSection />);
    fireEvent.click(screen.getByRole('radio', { name: 'All time' }));

    await act(async () => waiting.get('all')!([player(1, { username: 'all_time' })]));
    expect(await screen.findByRole('button', { name: /@all_time/ })).toBeInTheDocument();
    await act(async () => waiting.get('today')!([player(1, { username: 'too_late' })]));
    expect(screen.getByRole('button', { name: /@all_time/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /@too_late/ })).toBeNull();
  });

  it.each([
    ['Today', 'You haven’t played yet today.'],
    ['This week', 'You haven’t played yet this week.'],
    ['All time', 'You haven’t played a daily challenge yet.'],
  ])('says so when I have no score: %s', async (label, words) => {
    serve(players(2));
    render(<LeaderboardSection />);
    fireEvent.click(screen.getByRole('radio', { name: label }));
    expect(await place()).toHaveTextContent(words);
    expect(screen.getByRole('link', { name: 'Play the daily' })).toHaveAttribute('href', '/daily');
  });

  it('offers a next step on an empty board', async () => {
    serve([]);
    render(<LeaderboardSection />);
    expect(await screen.findByText(/No scores today yet/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Play the daily' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('radio', { name: 'Friends' }));
    expect(await screen.findByText(/You can add friends just above/)).toBeInTheDocument();
  });

  it('says when it fails, and tries again', async () => {
    serve(players(1));
    vi.mocked(fetchLeaderboard).mockRejectedValueOnce(new Error('offline'));
    render(<LeaderboardSection />);
    expect(await screen.findByRole('alert')).toHaveTextContent('didn’t load');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('tells me when I’m hidden, on Everyone only', async () => {
    auth.hidden = true;
    serve(players(2), { score: 1500, rank: 2, players: 2 });
    render(<LeaderboardSection />);
    expect(await place()).toHaveTextContent(
      'You’re hidden from this board. Only you can see your rank.',
    );
    expect(await place()).toHaveTextContent('#2');
    expect(within(await place()).getByRole('link')).toHaveAttribute('href', '/settings');
    fireEvent.click(screen.getByRole('radio', { name: 'Friends' }));
    await screen.findByRole('table', { name: /friends/ });
    expect(screen.queryByText(/You’re hidden/)).toBeNull();
  });
});

describe('the full board', () => {
  const crowd = () => [
    ...players(119),
    player(120, { username: 'me_myself', score: 7, isMe: true }),
  ];

  it('turns pages, keeping my place in view and the page in the address', async () => {
    serve(crowd());
    open();
    expect(await screen.findByText('1–50 of 120', { selector: 'nav *' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('51–100 of 120', { selector: 'nav *' })).toBeInTheDocument();
    expect(window.location.search).toBe('?board=today&filter=everyone&page=2');
    expect(screen.getByRole('group', { name: 'Scores' })).toHaveFocus();
    expect(await place()).toHaveTextContent('#120 of 120');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('101–120 of 120', { selector: 'nav *' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(await place()).toHaveTextContent('#120 of 120');
  });

  it('jumps to my page', async () => {
    serve(crowd());
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Go to my page' }));
    expect(await screen.findByText('@me_myself')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Go to my page' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('51–100 of 120', { selector: 'nav *' })).toBeInTheDocument();
  });

  it('opens what the address says, and goes back to page one for a new choice', async () => {
    serve(crowd());
    open('?board=week&filter=friends&page=2');
    await screen.findByRole('table', { name: 'This week’s scores, friends' });
    expect(fetchLeaderboard).toHaveBeenCalledWith('week', true, 1);
    fireEvent.click(screen.getByRole('radio', { name: 'All time' }));
    expect(window.location.search).toBe('?board=all&filter=friends');
    await waitFor(() => expect(fetchLeaderboard).toHaveBeenLastCalledWith('all', true, 0));
  });

  it('suggests adding someone when it’s only me on Friends', async () => {
    serve([player(1, { username: 'me_myself', isMe: true })]);
    open('?filter=friends');
    expect(await screen.findByText(/It’s just you here today so far/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a friend' })).toHaveAttribute(
      'href',
      '/play#friends',
    );
  });

  it('doesn’t offer to add someone who’s already a friend', async () => {
    serve(players(2));
    open();
    fireEvent.click(await screen.findByRole('button', { name: /@player_1,/ }));
    expect(screen.getByRole('button', { name: 'Add friend' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: /@player_2,/ }));
    expect(screen.getByRole('button', { name: 'Report' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull();
  });

  it('reloads after a block once the menu is closed, so its message can be read', async () => {
    serve(players(2));
    open('?filter=friends');
    fireEvent.click(await screen.findByRole('button', { name: /@player_1,/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    serve([player(2)]);
    fireEvent.click(screen.getByRole('button', { name: 'Block @player_1' }));
    expect(await screen.findByText(/@player_1 is blocked/)).toBeInTheDocument();
    expect(blockUser).toHaveBeenCalledWith('player_1');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('@player_1')).toBeNull());
    expect(screen.getByText('@player_2', { selector: 'button *' })).toBeInTheDocument();
  });
});
