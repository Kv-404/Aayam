import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal sheet. A phone gets a full-height sheet from the bottom; a wide screen gets a panel on the right,
 * or a centred card with `centered`. Escape and the scrim close it, Tab stays inside, and focus returns
 * to whatever opened it.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  centered = false,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  centered?: boolean;
  testId?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const nodes = [...panelRef.current.querySelectorAll<HTMLElement>(focusable)].filter((node) => node.offsetParent !== null);
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  const placement = centered
    ? "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[min(28rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
    : "sm:inset-y-3 sm:right-3 sm:left-auto sm:top-3 sm:w-[min(28rem,calc(100vw-1.5rem))] sm:rounded-3xl";
  return createPortal(
    <div className="settings-glass fixed inset-0 z-50 motion-reduce:[animation:none]" data-testid={testId}>
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Close ${title.toLowerCase()}`}
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`menu-pop-up motion-reduce:[animation:none] absolute inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] bottom-0 flex flex-col overflow-hidden rounded-t-3xl border border-border bg-background shadow-2xl outline-none ${placement} ${centered ? "sm:bottom-auto sm:max-h-[min(40rem,calc(100dvh-2rem))]" : ""}`}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-muted-foreground/40 sm:hidden" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-2 pb-2 sm:px-5 sm:pt-4">
          <h2 id={titleId} className="text-headline">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="-mr-1.5 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-5">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
