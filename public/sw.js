/**
 * Offline support and reminders.
 *
 * Written by hand because `@serwist/next` doesn't support Turbopack, which is
 * what builds this app. Registered by src/lib/offline/register.ts as
 * `/sw.js?v=<build>`, so every deploy installs a new one.
 *
 * What is kept, and what never is:
 *
 *   pages     the app's own screens, fetched fresh when online. They hold no
 *             personal data: every screen loads that in the browser.
 *   static    hashed build files, which never change under the same name
 *   samples   instrument sounds, once each has been used
 *
 *   never     /api, /auth, /dev, anything on another origin (Supabase), and
 *             anything that isn't a GET
 */

const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const PAGES = `overtone-pages-${VERSION}`;
const STATIC = 'overtone-static';
const SAMPLES = 'overtone-samples';

/** Shown for a page that was never saved. */
const FALLBACK = '/offline';

/** Everything that works, or explains itself, without a connection. */
const APP_SHELL = [
  '/',
  FALLBACK,
  '/learn',
  '/practice',
  '/stats',
  '/play',
  '/settings',
  '/chord-flashcards',
  '/daily',
  '/placement',
  '/welcome',
  '/leaderboard',
  '/challenge/new',
  '/listen/scale-degrees',
  '/drill/scale-degrees',
  '/drill/intervals',
  '/drill/chords',
  '/drill/progressions',
  '/drill/dictation',
  '/drill/mixed',
  '/drill/focus',
  '/about',
  '/privacy',
  '/terms',
];

/** Old builds' files, beyond what one build uses. Oldest go first. */
const MAX_STATIC = 400;

const isStatic = (path) => path.startsWith('/_next/static/') || path.startsWith('/icons/');
const isSample = (path) => path.startsWith('/samples/');

/** Saves a page under its path alone: the query is read in the browser. */
async function savePage(path, response) {
  const type = response.headers.get('Content-Type') || '';
  // A redirect here would mean saving one page under another's name.
  if (!response.ok || response.redirected || !type.includes('text/html')) return false;
  await (await caches.open(PAGES)).put(path, response);
  return true;
}

async function saveFile(cacheName, url) {
  const cache = await caches.open(cacheName);
  if (await cache.match(url)) return;
  const response = await fetch(url);
  if (response.status === 200) await cache.put(url, response);
}

/** The build files a page's HTML names. */
function filesIn(html) {
  return [...new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || [])];
}

async function saveShell() {
  const files = new Set();
  await Promise.all(
    APP_SHELL.map(async (path) => {
      const response = await fetch(path, { cache: 'reload', credentials: 'omit' });
      const html = await response.clone().text();
      const saved = await savePage(path, response);
      if (saved) for (const file of filesIn(html)) files.add(file);
      // Without these two there is nothing to fall back to, so don't take over.
      else if (path === '/' || path === FALLBACK) throw new Error(`Couldn't save ${path}`);
    }),
  );
  await Promise.all([...files].map((file) => saveFile(STATIC, file).catch(() => undefined)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await saveShell();
      // The first one starts right away. A later one waits until the page asks,
      // so nobody's drill changes version underneath them.
      if (!self.registration.active) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('overtone-pages-') && name !== PAGES)
          .map((name) => caches.delete(name)),
      );
      const cache = await caches.open(STATIC);
      const kept = await cache.keys();
      await Promise.all(
        kept
          .slice(0, Math.max(0, kept.length - MAX_STATIC))
          .map((request) => cache.delete(request)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const message = event.data || {};
  if (message.type === 'activate') void self.skipWaiting();
  // Files the page fetched before this worker was in charge of it.
  if (message.type === 'save' && Array.isArray(message.urls)) {
    event.waitUntil(
      Promise.all(
        message.urls.map((address) => {
          const url = new URL(address, self.location.origin);
          if (url.origin !== self.location.origin) return undefined;
          if (isStatic(url.pathname)) return saveFile(STATIC, url.pathname).catch(() => undefined);
          if (isSample(url.pathname)) return saveFile(SAMPLES, url.pathname).catch(() => undefined);
          return undefined;
        }),
      ),
    );
  }
});

async function fromCacheFirst(event, cacheName, path) {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(path);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.status === 200) event.waitUntil(cache.put(path, response.clone()));
  return response;
}

async function page(event, path) {
  try {
    const response = await fetch(event.request);
    if (APP_SHELL.includes(path)) event.waitUntil(savePage(path, response.clone()));
    return response;
  } catch (error) {
    const cache = await caches.open(PAGES);
    const saved = (await cache.match(path)) || (await cache.match(FALLBACK));
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (/^\/(api|auth|dev)(\/|$)/.test(path)) return;

  if (isStatic(path)) event.respondWith(fromCacheFirst(event, STATIC, path));
  else if (isSample(path)) event.respondWith(fromCacheFirst(event, SAMPLES, path));
  // Moving between screens asks for data rather than a page. When that fails
  // Next loads the page instead, which comes back through here.
  else if (request.mode === 'navigate') event.respondWith(page(event, path));
});

// --- reminders -------------------------------------------------------------

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Show the default below: browsers penalise a push that shows nothing.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Overtone', {
      body: data.body || 'Today’s challenge is ready.',
      icon: '/icons/icon-192.png',
      // Replaces yesterday's instead of stacking up.
      tag: 'overtone-daily',
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // Never navigate an open window: it could be in the middle of a drill.
      const open = windows.find((client) => new URL(client.url).pathname === url.pathname);
      if (open) return open.focus();
      return self.clients.openWindow(url.href);
    })(),
  );
});
