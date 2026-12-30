export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** The native share sheet where there is one, otherwise the clipboard. */
export async function shareOrCopy(data: { text: string; url?: string }): Promise<ShareOutcome> {
  try {
    if (navigator.share) {
      await navigator.share(data);
      return 'shared';
    }
    await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join('\n'));
    return 'copied';
  } catch (cause) {
    // Closing the share sheet is not a failure.
    return cause instanceof DOMException && cause.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}
