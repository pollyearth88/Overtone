/**
 * Reminders only. There is deliberately no `fetch` handler, so nothing is cached
 * and pages load exactly as they would without this file. Offline support is
 * Phase 8.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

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
