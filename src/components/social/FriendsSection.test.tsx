import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SocialClient from '@/lib/social/client';
import { installDialog } from './FriendTestDialog';
import { FriendsSection } from './FriendsSection';
import {
  blockUser,
  fetchFriends,
  removeFriend,
  respondToRequest,
  sendFriendRequest,
  unblockUser,
  type Friends,
} from '@/lib/social/client';

vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { username: 'me_myself' } }),
}));

vi.mock('@/lib/social/client', async (original) => ({
  ...(await original<typeof SocialClient>()),
  fetchFriends: vi.fn(),
  sendFriendRequest: vi.fn(),
  respondToRequest: vi.fn(),
  removeFriend: vi.fn(),
  blockUser: vi.fn(),
  unblockUser: vi.fn(),
}));

/** What the database holds. Actions change it; the screen has to go and look. */
let stored: Friends;
const without = (list: string[], name: string) => list.filter((other) => other !== name);

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));
const box = () => screen.getByLabelText('Add a friend by username');

async function show(lists: Partial<Friends> = {}) {
  stored = { friends: [], incoming: [], outgoing: [], blocked: [], ...lists };
  render(<FriendsSection />);
  await waitFor(() => expect(screen.queryByTestId('friends-loading')).toBeNull());
}

beforeEach(() => {
  vi.resetAllMocks();
  installDialog();
  vi.mocked(fetchFriends).mockImplementation(async () => ({ ...stored }));
  vi.mocked(respondToRequest).mockImplementation(async (name, accept) => {
    stored.incoming = without(stored.incoming, name);
    if (accept) stored.friends = [...stored.friends, name];
    return true;
  });
  vi.mocked(removeFriend).mockImplementation(async (name) => {
    stored.friends = without(stored.friends, name);
    stored.outgoing = without(stored.outgoing, name);
  });
  vi.mocked(unblockUser).mockImplementation(async (name) => {
    stored.blocked = without(stored.blocked, name);
  });
  vi.mocked(blockUser).mockImplementation(async (name) => {
    stored.friends = without(stored.friends, name);
    stored.blocked = [...stored.blocked, name];
  });
});

describe('adding someone', () => {
  it('tidies up the name, sends it, clears the box and shows the request', async () => {
    vi.mocked(sendFriendRequest).mockImplementation(async (name) => {
      stored.outgoing = [name];
      return 'sent';
    });
    await show();
    await userEvent.type(box(), ' @Sam_99{Enter}');
    expect(sendFriendRequest).toHaveBeenCalledWith('sam_99');
    expect(await screen.findByText('Request sent to @sam_99.')).toBeVisible();
    expect(box()).toHaveValue('');
    expect(await screen.findByRole('button', { name: 'Cancel @sam_99' })).toBeVisible();
  });

  it.each([
    ['', 'Type a username first.'],
    ['ab', 'At least 3 characters.'],
    ['sam smith', 'Letters, numbers and underscores only.'],
    ['a'.repeat(21), 'At most 20 characters.'],
  ])('says what is wrong with "%s" without sending it', async (typed, problem) => {
    await show();
    if (typed) await userEvent.type(box(), typed);
    await press('Send');
    expect(screen.getByText(problem)).toBeVisible();
    expect(box()).toBeInvalid();
    expect(sendFriendRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['not-found', /nobody called @sam/],
    ['unavailable', /can’t send @sam/],
    ['limit', /20 requests today/],
  ] as const)('keeps the name when the answer is %s', async (outcome, text) => {
    vi.mocked(sendFriendRequest).mockResolvedValue(outcome);
    await show();
    await userEvent.type(box(), 'sam{Enter}');
    expect(await screen.findByText(text)).toBeVisible();
    expect(box()).toHaveValue('sam');
  });

  it('sends once however often it is pressed, and recovers from a failure', async () => {
    let fail = (_: Error) => {};
    vi.mocked(sendFriendRequest).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await show();
    await userEvent.type(box(), 'sam{Enter}');
    await press('Sending…');
    await userEvent.type(box(), '{Enter}');
    expect(sendFriendRequest).toHaveBeenCalledOnce();

    fail(new Error('offline'));
    expect(await screen.findByText(/That didn’t send/)).toBeVisible();
    expect(box()).toHaveValue('sam');
    vi.mocked(sendFriendRequest).mockResolvedValue('sent');
    await press('Send');
    expect(await screen.findByText('Request sent to @sam.')).toBeVisible();
  });
});

describe('the lists', () => {
  it('says how to start, with my own name to share', async () => {
    await show();
    expect(screen.getByText(/exact username/)).toHaveTextContent('@me_myself');
  });

  it('accepts, and moves focus to the next request', async () => {
    await show({ incoming: ['ana', 'ben'] });
    await press('Accept @ana');
    expect(respondToRequest).toHaveBeenCalledWith('ana', true);
    expect(await screen.findByText('You and @ana are friends now.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Challenge @ana' })).toHaveAttribute(
      'href',
      '/challenge/new?opponent=ana',
    );
    expect(button('Accept @ben').closest('li')).toHaveFocus();
  });

  it('doesn’t claim a friendship when the request had been taken back', async () => {
    vi.mocked(respondToRequest).mockImplementation(async () => {
      stored.incoming = [];
      return false;
    });
    await show({ incoming: ['ana'] });
    await press('Accept @ana');
    expect(await screen.findByText('@ana took that request back.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Challenge @ana' })).toBeNull();
  });

  it('declines the last request, and moves focus to the heading', async () => {
    await show({ incoming: ['ana'] });
    await press('Decline @ana');
    expect(respondToRequest).toHaveBeenCalledWith('ana', false);
    expect(await screen.findByText('Request from @ana declined.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Friends' })).toHaveFocus();
  });

  it('asks before removing, and Keep goes back', async () => {
    await show({ friends: ['ana'] });
    await press('Remove @ana');
    const group = screen.getByRole('group', { name: 'Remove @ana as a friend?' });
    expect(within(group).getByRole('button', { name: 'Keep' })).toHaveFocus();
    await press('Keep');
    expect(button('Remove @ana')).toHaveFocus();
    expect(removeFriend).not.toHaveBeenCalled();

    await press('Remove @ana');
    await press('Remove @ana');
    expect(removeFriend).toHaveBeenCalledWith('ana');
    expect(await screen.findByText('@ana is no longer a friend.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Challenge @ana' })).toBeNull();
  });

  it('cancels a request and offers no way to accept it', async () => {
    await show({ outgoing: ['ana'] });
    expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull();
    await press('Cancel @ana');
    expect(removeFriend).toHaveBeenCalledWith('ana');
    expect(await screen.findByText('Request to @ana cancelled.')).toBeVisible();
  });

  it('unblocks', async () => {
    await show({ blocked: ['ana'] });
    await userEvent.click(screen.getByText('Blocked (1)'));
    await press('Unblock @ana');
    expect(await screen.findByText('@ana is unblocked.')).toBeVisible();
    expect(screen.queryByText(/^Blocked/)).toBeNull();
  });

  it('keeps the block message up, then moves them to Blocked', async () => {
    await show({ friends: ['ana'] });
    await press('@ana, player options');
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Block' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Block' }));
    expect(await within(dialog).findByText(/@ana is blocked/)).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Blocked (1)')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Challenge @ana' })).toBeNull();
  });

  it('puts a failure beside the row, keeps the row, and takes one press at a time', async () => {
    let fail = (_: Error) => {};
    vi.mocked(respondToRequest).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await show({ incoming: ['ana', 'ben'] });
    await press('Accept @ana');
    await press('Accept @ana');
    await press('Decline @ben');
    expect(respondToRequest).toHaveBeenCalledOnce();

    fail(new Error('offline'));
    const alert = await screen.findByRole('alert');
    expect(alert.closest('li')).toContainElement(button('Accept @ana'));
    await press('Accept @ana');
    expect(await screen.findByText('You and @ana are friends now.')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps what it has on screen while it reloads', async () => {
    await show({ incoming: ['ana'], friends: ['ben'] });
    let finish = (_: Friends) => {};
    vi.mocked(fetchFriends).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await press('Accept @ana');
    expect(screen.queryByTestId('friends-loading')).toBeNull();
    expect(screen.getByRole('link', { name: 'Challenge @ben' })).toBeVisible();
    finish({ ...stored });
    expect(await screen.findByRole('link', { name: 'Challenge @ana' })).toBeVisible();
  });

  it('offers another go when loading fails', async () => {
    vi.mocked(fetchFriends).mockRejectedValueOnce(new Error('offline'));
    await show({ friends: ['ana'] });
    expect(await screen.findByRole('alert')).toHaveTextContent('didn’t load');
    expect(screen.queryByText(/No friends yet/)).toBeNull();
    await press('Try again');
    expect(await screen.findByRole('link', { name: 'Challenge @ana' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
