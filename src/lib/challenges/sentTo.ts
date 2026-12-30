/**
 * Who a new challenge was made for, so the screen after playing it can say it
 * has gone to them. The server knows but doesn't tell, and it's only worth
 * remembering for as long as the tab is open.
 */

const key = (challengeId: string) => `overtone:challenge-for:${challengeId}`;

export function rememberSentTo(challengeId: string, username: string): void {
  try {
    sessionStorage.setItem(key(challengeId), username);
  } catch {
    // Then the screen just doesn't mention them.
  }
}

export function sentTo(challengeId: string): string | null {
  try {
    return sessionStorage.getItem(key(challengeId));
  } catch {
    return null;
  }
}
