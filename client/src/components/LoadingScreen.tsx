// Four skeleton lecture cards in the shape of the real list: time column, then a card with a left bar,
// a subject line and a foot line. The pulse stops when the user prefers reduced motion.
const cards = [
  ["62%", "40%"],
  ["78%", "52%"],
  ["54%", "36%"],
  ["70%", "46%"],
] as const;

export function LoadingScreen() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[18dvh] sm:justify-center sm:pt-0" role="status" aria-live="polite" aria-busy="true" data-testid="loading-screen">
      <h1 className="text-headline tracking-tight">Reading the sheet</h1>
      <p className="mt-2 text-[15px] leading-[22px] text-muted-foreground">The timetable will show as soon as it loads.</p>
      <ol className="mt-8 grid gap-2" aria-hidden="true">
        {cards.map(([title, foot], index) => (
          <li key={title} className="flex gap-3" data-testid="loading-card">
            <span className="mt-2 grid w-12 shrink-0 justify-items-end gap-1.5">
              <span className="load-bar h-3 w-10 rounded" style={{ animationDelay: `${index * 120}ms` }} />
              <span className="load-bar h-3 w-8 rounded" style={{ animationDelay: `${index * 120 + 40}ms` }} />
            </span>
            <span className="relative grid min-h-16 flex-1 content-center gap-2 overflow-hidden rounded-xl bg-card py-3 pr-3 pl-4">
              <span className="absolute inset-y-0 left-0 w-[3px] bg-border" />
              <span className="load-bar h-3.5 rounded" style={{ width: title, animationDelay: `${index * 120 + 80}ms` }} />
              <span className="load-bar h-3 rounded" style={{ width: foot, animationDelay: `${index * 120 + 120}ms` }} />
            </span>
          </li>
        ))}
      </ol>
    </main>
  );
}
