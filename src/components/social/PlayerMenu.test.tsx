import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SocialClient from '@/lib/social/client';
import { installDialog } from './FriendTestDialog';
import { PlayerMenu } from './PlayerMenu';
import { blockUser, reportUser, sendFriendRequest } from '@/lib/social/client';

vi.mock('@/lib/social/client', async (original) => ({
  ...(await original<typeof SocialClient>()),
  sendFriendRequest: vi.fn(),
  blockUser: vi.fn(),
  reportUser: vi.fn(),
}));

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

async function open(props: Partial<Parameters<typeof PlayerMenu>[0]> = {}) {
  render(<PlayerMenu username="sam" {...props} />);
  await press('@sam, player options');
}

beforeEach(() => {
  vi.resetAllMocks();
  installDialog();
});

describe('PlayerMenu', () => {
  it('sends a request, and tells the list only once the message has been read', async () => {
    vi.mocked(sendFriendRequest).mockResolvedValue('sent');
    const onChange = vi.fn();
    await open({ onChange });
    await press('Add friend');

    expect(screen.getByRole('status')).toHaveTextContent('Request sent to @sam.');
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();

    await press('Close');
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('still tells the list when it was closed before the answer came', async () => {
    let finish = (_: 'sent') => {};
    vi.mocked(sendFriendRequest).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onChange = vi.fn();
    await open({ onChange });
    await press('Add friend');
    await press('Cancel');
    expect(onChange).not.toHaveBeenCalled();
    finish('sent');
    await waitFor(() => expect(onChange).toHaveBeenCalledOnce());
  });

  it('has no Add friend for a friend', async () => {
    await open({ isFriend: true });
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Block' })).toBeVisible();
  });

  it('asks before blocking, with focus on the question', async () => {
    const onChange = vi.fn();
    await open({ onChange });
    await press('Block');
    expect(blockUser).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Block @sam' })).toHaveFocus();

    await press('Block');
    expect(blockUser).toHaveBeenCalledWith('sam');
    expect(screen.getByRole('status')).toHaveTextContent('@sam is blocked');
    await press('Close');
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('reports with the reason picked, and leaves the list alone', async () => {
    vi.mocked(reportUser).mockResolvedValue('reported');
    const onChange = vi.fn();
    await open({ onChange });
    await press('Report');
    expect(screen.getByRole('heading', { name: 'Report @sam' })).toHaveFocus();
    await userEvent.click(screen.getByRole('radio', { name: 'Cheating' }));
    await press('Send report');
    expect(reportUser).toHaveBeenCalledWith('sam', 'cheating');
    expect(screen.getByRole('status')).toHaveTextContent('Thanks.');
    await press('Close');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['limit', /a lot of reports today/],
    ['not-found', /nobody called @sam/],
  ] as const)('doesn’t say thanks for a report that wasn’t saved: %s', async (outcome, text) => {
    vi.mocked(reportUser).mockResolvedValue(outcome);
    await open();
    await press('Report');
    await press('Send report');
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('keeps the choice and the focus when it fails, so it can be tried again', async () => {
    vi.mocked(blockUser).mockRejectedValueOnce(new Error('offline'));
    await open();
    await press('Block');
    await press('Block');
    expect(await screen.findByRole('alert')).toHaveTextContent('That didn’t work');
    expect(screen.getByRole('button', { name: 'Block' })).toHaveFocus();
    await press('Block');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('@sam is blocked');
  });
});
