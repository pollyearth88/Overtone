/** Installing the service worker, and noticing when a newer one is waiting. */

/** The build is in the address, so each deploy is a new worker. See public/sw.js. */
export const SERVICE_WORKER_URL = `/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'}`;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register(SERVICE_WORKER_URL, {
    scope: '/',
    updateViaCache: 'none',
  });
}

/** Files this page loaded before the worker was in charge, for it to save as well. */
export function filesAlreadyLoaded(entries: readonly { name: string }[], origin: string): string[] {
  return entries
    .map((entry) => entry.name)
    .filter((name) => name.startsWith(`${origin}/`))
    .filter((name) => /^\/(_next\/static|samples)\//.test(new URL(name).pathname));
}

/**
 * Registers, and calls `onWaiting` when a new version is installed and waiting.
 * Returns a function that stops watching.
 */
export function watchServiceWorker(onWaiting: (worker: ServiceWorker) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined;
  let stopped = false;
  let observer: PerformanceObserver | null = null;
  const { serviceWorker } = navigator;

  const watch = (registration: ServiceWorkerRegistration) => {
    // With no controller this is the first install, which isn't an update.
    if (registration.waiting && serviceWorker.controller) onWaiting(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (!stopped && worker.state === 'installed' && serviceWorker.controller) onWaiting(worker);
      });
    });
  };

  void registerServiceWorker()
    .then(async (registration) => {
      if (stopped) return;
      watch(registration);
      const { active } = await serviceWorker.ready;
      // Watched rather than read once: a sound that was still on its way when the
      // worker took over is only listed after it arrives, and never went through it.
      observer = new PerformanceObserver((list) => {
        const urls = filesAlreadyLoaded(list.getEntries(), location.origin);
        if (urls.length > 0) active?.postMessage({ type: 'save', urls });
      });
      observer.observe({ type: 'resource', buffered: true });
    })
    // Private windows can refuse. The app works as it did, just not offline.
    .catch(() => undefined);

  return () => {
    stopped = true;
    observer?.disconnect();
  };
}

/** Switches to the waiting version and reloads into it. */
export function activateAndReload(worker: ServiceWorker): void {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
    once: true,
  });
  worker.postMessage({ type: 'activate' });
}
