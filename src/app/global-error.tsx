'use client';

import './globals.css';

/** When the layout itself breaks. It replaces the whole page, so it brings its own. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong — Overtone</title>
        <main className="mx-auto flex max-w-[480px] flex-col items-start gap-4 px-4 pt-10">
          <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
          <p className="text-muted text-sm">
            Overtone couldn’t start. Reloading usually fixes it, and your progress is saved.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="bg-primary text-primary-fg rounded-control flex min-h-11 items-center px-4 font-medium"
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
