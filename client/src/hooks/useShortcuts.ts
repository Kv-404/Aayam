import { useEffect, useRef } from "react";

export interface ShortcutActions {
  /** ⌘K, Ctrl+K or /: the cohort or scope switcher. */
  switcher: () => void;
  search: () => void;
  day: () => void;
  week: () => void;
  updates: () => void;
  today: () => void;
  previousDay: () => void;
  nextDay: () => void;
  help: () => void;
}

function typing(target: EventTarget | null) {
  const node = target as HTMLElement | null;
  return (
    node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement ||
    Boolean(node?.isContentEditable)
  );
}

/**
 * Page keys for the timetable. Nothing fires while typing in a field, while a sheet or menu is open
 * (`blocked`), or for a key a focused control already handled. ⌘K / Ctrl+K works from a field too.
 */
export function useShortcuts(actions: ShortcutActions, blocked: boolean) {
  const latest = useRef(actions);
  latest.current = actions;
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const run = latest.current;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        run.switcher();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (typing(event.target) || blockedRef.current) return;
      const key = event.key;
      const action =
        key === "/" ? run.switcher
        : key === "?" ? run.help
        : key === "s" || key === "S" ? run.search
        : key === "d" || key === "D" ? run.day
        : key === "w" || key === "W" ? run.week
        : key === "u" || key === "U" ? run.updates
        : key === "t" || key === "T" ? run.today
        : key === "ArrowLeft" ? run.previousDay
        : key === "ArrowRight" ? run.nextDay
        : null;
      if (!action) return;
      // Arrows inside a tablist or slider belong to that control.
      if ((key === "ArrowLeft" || key === "ArrowRight") && (event.target as HTMLElement | null)?.closest?.('[role="tablist"], [role="slider"], [role="radiogroup"], [role="listbox"]')) return;
      event.preventDefault();
      action();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

export const shortcutList: { keys: string[]; label: string }[] = [
  { keys: ["⌘K", "/"], label: "Switch cohort or view" },
  { keys: ["S"], label: "Search" },
  { keys: ["D"], label: "Day view" },
  { keys: ["W"], label: "Week view" },
  { keys: ["U"], label: "Updates" },
  { keys: ["T"], label: "Today" },
  { keys: ["←", "→"], label: "Previous or next day" },
  { keys: ["?"], label: "These shortcuts" },
  { keys: ["Esc"], label: "Close a menu or sheet" },
];
