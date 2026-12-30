import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SocialClient from './client';
import { fetchFriends, fetchLeaderboard, fetchMyPlace, type LeaderboardRow } from './client';
import { boardHref, loadBoard, parseBoardQuery, rangeLabel } from './leaderboard';

vi.mock('./client', async (original) => ({
  ...(await original<typeof SocialClient>()),
  fetchFriends: vi.fn(),
  fetchLeaderboard: vi.fn(),
  fetchMyPlace: vi.fn(),
}));

/** A board of `scores`, best first, with me at `mine`. */
function serve(scores: number[], mine: number | null) {
  const rows = scores.map((score, index): LeaderboardRow => ({
    username: `player_${index}`,
    score,
    rank: scores.indexOf(score) + 1,
    isMe: index === mine,
  }));
  vi.mocked(fetchLeaderboard).mockImplementation(async (_board, _friends, page) =>
    rows.slice(page * 50, page * 50 + 50),
  );
  const me = mine === null ? undefined : rows[mine];
  vi.mocked(fetchMyPlace).mockResolvedValue({
    score: me?.score ?? null,
    rank: me?.rank ?? null,
    players: rows.length,
  });
}

const falling = (count: number) => Array.from({ length: count }, (_, index) => 1000 - index);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchFriends).mockResolvedValue({
    friends: ['bob'],
    incoming: [],
    outgoing: [],
    blocked: [],
  });
});

describe('parseBoardQuery', () => {
  const parse = (search: string) => parseBoardQuery(new URLSearchParams(search));

  it('reads what boardHref writes', () => {
    for (const query of [
      { board: 'week', filter: 'friends', page: 3 },
      { board: 'all', filter: 'everyone', page: 'me' },
      { board: 'today', filter: 'everyone', page: 1 },
    ] as const) {
      expect(parse(boardHref(query).split('?')[1]!)).toEqual(query);
    }
  });

  it('falls back to the start for anything it doesn’t know', () => {
    const start = { board: 'today', filter: 'everyone', page: 1 };
    expect(parse('')).toEqual(start);
    for (const page of ['0', '-1', '1.5', 'x', '1e9', '99999999']) {
      expect(parse(`board=month&filter=enemies&page=${page}`)).toEqual(start);
    }
  });
});

describe('loadBoard', () => {
  const ask = (page: number | 'me') => loadBoard({ board: 'all', filter: 'everyone', page });

  it('counts pages from 1', async () => {
    serve(falling(120), 0);
    const loaded = await ask(2);
    expect(loaded).toMatchObject({ page: 2, pages: 3 });
    expect(rangeLabel(loaded)).toBe('51–100 of 120');
    expect(loaded.friends).toEqual(new Set(['bob']));
  });

  it('shows the last page when asked for one past the end', async () => {
    serve(falling(60), 0);
    const loaded = await ask(9);
    expect(loaded.page).toBe(2);
    expect(rangeLabel(loaded)).toBe('51–60 of 60');
  });

  it('finds my page, even when a tie pushes me past the one my rank names', async () => {
    serve(falling(120), 57);
    expect((await ask('me')).page).toBe(2);
    // Ranked 41st along with 80 others, but listed 111th.
    serve([...falling(40), ...Array<number>(80).fill(5)], 110);
    expect((await ask('me')).page).toBe(3);
  });

  it('starts from the top when I’m not on the board', async () => {
    serve(falling(60), null);
    expect((await ask('me')).page).toBe(1);
  });

  it('stops looking when I have a rank but no row, as when I’m hidden', async () => {
    serve(falling(200), null);
    vi.mocked(fetchMyPlace).mockResolvedValue({ score: 945, rank: 56, players: 200 });
    expect((await ask('me')).page).toBe(1);
    expect(fetchLeaderboard).toHaveBeenCalledTimes(2);
  });

  it('does without the friends list if that’s all that failed', async () => {
    serve(falling(3), 0);
    vi.mocked(fetchFriends).mockRejectedValue(new Error('no'));
    const loaded = await ask(1);
    expect(loaded.rows).toHaveLength(3);
    expect(loaded.friends.size).toBe(0);
  });
});
