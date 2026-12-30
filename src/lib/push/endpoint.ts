/**
 * Push services browsers actually use. The server POSTs to whatever endpoint is
 * stored, and that value comes from a client, so without this list anyone could
 * have the server send requests to an address of their choosing.
 */
const HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
const SUFFIXES = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '') return false;
  return HOSTS.includes(url.hostname) || SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}
