import { Sheet } from "@/components/dashboard/Sheet";
import { shortcutList } from "@/hooks/useShortcuts";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The ? sheet: every timetable key. */
export function ShortcutsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Keyboard shortcuts" centered testId="shortcuts-sheet">
      <dl className="divide-y divide-border">
        {shortcutList.map((item) => (
          <div key={item.label} className="flex min-h-11 items-center justify-between gap-4 py-2">
            <dt className="text-body">{item.label}</dt>
            <dd className="flex shrink-0 gap-1">
              {item.keys.map((key) => (
                <kbd
                  key={key}
                  className="inline-flex min-w-8 items-center justify-center rounded-md border border-border bg-muted px-1.5 py-0.5 text-meta font-semibold text-foreground tabular-nums"
                >
                  {key === "⌘K" && !mac ? "Ctrl K" : key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-meta text-muted-foreground">Keys do nothing while you type in a field.</p>
    </Sheet>
  );
}
