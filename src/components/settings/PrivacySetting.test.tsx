import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PrivacySetting } from './PrivacySetting';
import { setHiddenFromLeaderboards } from '@/lib/social/client';

const auth = {
  ready: true,
  userId: 'user-1',
  profile: { hideFromLeaderboards: false },
  refreshProfile: vi.fn(),
};
vi.mock('@/components/auth/AuthProvider', () => ({ useAuth: () => ({ ...auth }) }));
vi.mock('@/lib/social/client', () => ({ setHiddenFromLeaderboards: vi.fn() }));

const toggle = () => screen.getByRole('switch', { name: 'Hide me from the Everyone leaderboards' });

beforeEach(() => {
  vi.resetAllMocks();
  auth.ready = true;
  auth.profile = { hideFromLeaderboards: false };
  auth.refreshProfile.mockImplementation(async () => {
    auth.profile = { hideFromLeaderboards: true };
  });
});

describe('PrivacySetting', () => {
  it('saves the choice and re-reads the profile', async () => {
    render(<PrivacySetting />);
    expect(toggle()).not.toBeChecked();
    expect(toggle()).toHaveAccessibleDescription(/Friends still see you/);
    await userEvent.click(toggle());
    expect(setHiddenFromLeaderboards).toHaveBeenCalledWith('user-1', true);
    expect(auth.refreshProfile).toHaveBeenCalledOnce();
    expect(toggle()).toBeChecked();
    expect(screen.getByText('On')).toBeVisible();
  });

  it('switches at once, ignores a second press, and goes back if it doesn’t save', async () => {
    let fail = (_: Error) => {};
    vi.mocked(setHiddenFromLeaderboards).mockReturnValueOnce(
      new Promise((_, reject) => (fail = reject)),
    );
    render(<PrivacySetting />);
    await userEvent.click(toggle());
    expect(toggle()).toBeChecked();
    await userEvent.click(toggle());
    expect(setHiddenFromLeaderboards).toHaveBeenCalledOnce();

    await act(async () => fail(new Error('offline')));
    expect(toggle()).not.toBeChecked();
    expect(screen.getByRole('alert')).toHaveTextContent('That didn’t save');
    expect(auth.refreshProfile).not.toHaveBeenCalled();

    await userEvent.click(toggle());
    expect(toggle()).toBeChecked();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays switched when it saved but the profile couldn’t be re-read', async () => {
    auth.refreshProfile.mockRejectedValue(new Error('offline'));
    render(<PrivacySetting />);
    await userEvent.click(toggle());
    expect(toggle()).toBeChecked();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('isn’t there without a signed-in username', () => {
    auth.ready = false;
    const { container } = render(<PrivacySetting />);
    expect(container).toBeEmptyDOMElement();
  });
});
