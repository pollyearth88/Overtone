/** What a leaderboard screen asks for, and how the answer is put together. */

import {
  BOARDS,
  PAGE_SIZE,
  fetchFriends,
  fetchLeaderboard,
  fetchMyPlace,
  type Board,
  type LeaderboardRow,
  type MyPlace,
} from './client';

export const BOARD_FILTERS = ['everyone', 'friends'] as const;
export type BoardFilter = (typeof BOARD_FILTERS)[number];

export interface BoardChoice {
  board: Board;
  filter: BoardFilter;
}

export interface BoardQuery extends BoardChoice {
  /** Counted from 1. `me` is whichever page I'm on. */
  page: number | 'me';
}

export interface LoadedBoard {
  rows: LeaderboardRow[];
  /** The page these rows are from, which isn't always the one asked for. */
  page: number;
  pages: number;
  place: MyPlace;
  /** My friends, by username. Empty if they couldn't be read. */
  friends: ReadonlySet<string>;
}

/** Reads the address bar, falling back to the first page of Today for anything unknown. */
export function parseBoardQuery(params: { get(name: string): string | null }): BoardQuery {
  const page = params.get('page') ?? '';
  return {
    board: BOARDS.find((board) => board === params.get('board')) ?? 'today',
    filter: BOARD_FILTERS.find((filter) => filter === params.get('filter')) ?? 'everyone',
    page: page === 'me' ? 'me' : /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

export function boardHref({ board, filter, page }: BoardQuery): string {
  return `/leaderboard?board=${board}&filter=${filter}${page === 1 ? '' : `&page=${page}`}`;
}

const NUMBER = new Intl.NumberFormat('en');
export const formatNumber = (value: number) => NUMBER.format(value);

/** "51–100 of 230". */
export function rangeLabel({ rows, page, place }: LoadedBoard): string {
  const before = (page - 1) * PAGE_SIZE;
  return `${formatNumber(before + 1)}–${formatNumber(before + rows.length)} of ${formatNumber(place.players)}`;
}

/**
 * The page my row is on. My rank only says where my tie starts, so a big tie can
 * put me on a later page.
 */
async function findMyPage(board: Board, friendsOnly: boolean, { rank, score }: MyPlace) {
  if (rank === null || score === null) return null;
  for (let page = Math.ceil(rank / PAGE_SIZE); ; page += 1) {
    const rows = await fetchLeaderboard(board, friendsOnly, page - 1);
    if (rows.some((row) => row.isMe)) return { page, rows };
    const last = rows.at(-1);
    if (rows.length < PAGE_SIZE || !last || last.score < score) return null;
  }
}

export async function loadBoard({ board, filter, page }: BoardQuery): Promise<LoadedBoard> {
  const friendsOnly = filter === 'friends';
  const wanted = page === 'me' ? 1 : page;
  const [place, friends, firstTry] = await Promise.all([
    fetchMyPlace(board, friendsOnly),
    // Only decides whether a menu offers "Add friend", so the board can do without.
    fetchFriends().then(
      (found) => found.friends,
      () => [],
    ),
    page === 'me' ? null : fetchLeaderboard(board, friendsOnly, wanted - 1),
  ]);
  const pages = Math.max(1, Math.ceil(place.players / PAGE_SIZE));

  let shown = firstTry ? { page: wanted, rows: firstTry } : null;
  if (page === 'me') shown = await findMyPage(board, friendsOnly, place);
  // Past the end, from an old link, or not on the board at all.
  if (!shown || (shown.rows.length === 0 && shown.page > pages)) {
    const fallback = Math.min(wanted, pages);
    shown = { page: fallback, rows: await fetchLeaderboard(board, friendsOnly, fallback - 1) };
  }
  return { ...shown, pages, place, friends: new Set(friends) };
}
