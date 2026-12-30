import { PlayIcon } from '@/components/ui/icons';

/**
 * The drill before it can be used. It's in the page as it arrives, so the
 * question is there to read while the rest loads, and nothing moves when it does.
 */
export function DrillSkeleton({ prompt }: { prompt: string }) {
  return (
    <main
      id="main"
      data-wide
      aria-busy="true"
      className="flex min-h-[calc(100dvh-5rem)] flex-col gap-4 pt-1 lg:min-h-0 lg:max-w-[calc(100%-29rem)]"
    >
      <div aria-hidden="true" className="flex min-h-11 items-center px-14">
        <span className="bg-track h-2 w-full rounded-full" />
      </div>
      <p role="status" className="text-muted min-h-6 font-mono text-xs">
        Getting your questions ready…
      </p>
      <div aria-hidden="true" className="flex flex-col items-center py-2">
        <span className="bg-primary text-primary-fg flex size-24 items-center justify-center rounded-full opacity-50">
          <PlayIcon className="size-10" />
        </span>
        <span className="h-[76px]" />
      </div>
      <h1 className="text-center text-lg font-semibold">{prompt}</h1>
    </main>
  );
}
