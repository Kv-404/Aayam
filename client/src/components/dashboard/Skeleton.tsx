const cards = ["72%", "58%", "84%", "64%"] as const;

/** The timetable's shape while the first bootstrap loads: header, then four card outlines. No spinner. */
export function DashboardSkeleton() {
  const block = "rounded-lg bg-muted motion-safe:animate-pulse";
  return (
    <div className="flex min-h-dvh flex-col" role="status" aria-live="polite" aria-busy="true" data-testid="dashboard-skeleton">
      <span className="sr-only">Loading the timetable</span>
      <div className="flex items-center gap-2 border-b border-border px-3 py-3 sm:px-5" aria-hidden="true">
        <span className={`${block} size-8`} />
        <span className={`${block} h-5 w-36`} />
        <span className="ml-auto flex gap-2">
          <span className={`${block} hidden h-8 w-52 sm:block`} />
          <span className={`${block} size-8`} />
        </span>
      </div>
      <div className="grid gap-3 px-4 py-5 sm:px-6" aria-hidden="true">
        {cards.map((width, index) => (
          <div key={width} className="flex gap-3 rounded-xl border border-border p-3" style={{ animationDelay: `${index * 120}ms` }}>
            <span className={`${block} w-1 self-stretch rounded-full`} />
            <span className="grid flex-1 gap-2">
              <span className={`${block} h-4`} style={{ width }} />
              <span className={`${block} h-3 w-1/3`} />
            </span>
          </div>
        ))}
      </div>
      <div className="fixed inset-x-0 bottom-0 h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-border bg-background sm:hidden" aria-hidden="true" />
    </div>
  );
}

/** First load failed and nothing is cached. */
export function DashboardError({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-16" role="alert">
      <h1 className="text-headline">Couldn't load the timetable. Check your connection.</h1>
      <button
        type="button"
        className="mt-6 min-h-12 w-full rounded-xl bg-foreground px-4 text-body font-semibold text-background hover:opacity-90"
        onClick={onRetry}
      >
        Try again
      </button>
    </main>
  );
}
