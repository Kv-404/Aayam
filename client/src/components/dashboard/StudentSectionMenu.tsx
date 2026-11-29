import { cohortLabel, type CohortChoice } from "@shared/cohort";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMenuBackdrop } from "@/lib/menuBackdrop";

/** The student's cohort picker: the cohorts of their own batch, plus the way into faculty sign-in. */
export function StudentSectionMenu({
  choices,
  value,
  open,
  onOpenChange,
  onChange,
  onSwitch,
}: {
  choices: CohortChoice[];
  value: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (division: string) => void;
  onSwitch: () => void;
}) {
  const selected = choices.find((choice) => choice.division === value || choice.division.toLowerCase() === value.toLowerCase());
  const [highlight, setHighlight] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useMenuBackdrop(open);

  useEffect(() => {
    if (!open) return;
    const start = Math.max(0, choices.findIndex((choice) => choice.division === selected?.division));
    setHighlight(start);
    listRef.current?.focus();
    function onPointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) onOpenChange(false);
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${highlight}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, highlight]);

  function close() {
    onOpenChange(false);
    buttonRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((current) => Math.min(choices.length - 1, current + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((current) => Math.max(0, current - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setHighlight(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setHighlight(choices.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const pick = choices[highlight];
      if (pick) onChange(pick.division);
      close();
    }
  }

  const optionId = (index: number) => `cohort-option-${index}`;

  return (
    <div ref={menuRef} className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Cohort"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K /"
        data-testid="cohort-menu"
        onClick={() => onOpenChange(!open)}
        className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-1 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted/60 sm:min-h-10"
      >
        <span className="min-w-0">
          <span className="block truncate text-body font-bold leading-5 text-foreground sm:max-w-[220px]">
            {selected ? cohortLabel(selected.division) : "Cohort"}
          </span>
          {selected && (
            <span className="block truncate text-meta text-muted-foreground">
              {selected.course} {selected.batch}
            </span>
          )}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      {open && (
        <div className="menu-pop absolute top-full left-0 z-40 mt-1 flex max-h-[min(26rem,calc(100dvh-6rem))] min-w-64 flex-col overflow-hidden rounded-xl border border-border bg-background shadow-lg max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:mt-0">
          <p id="cohort-menu-title" className="shrink-0 border-b border-border px-3 py-2 text-meta font-medium text-muted-foreground">
            {selected ? `Cohorts in ${selected.course} ${selected.batch}` : "Cohorts in your batch"}
          </p>
          <div
            ref={listRef}
            role="listbox"
            tabIndex={0}
            aria-labelledby="cohort-menu-title"
            aria-activedescendant={choices[highlight] ? optionId(highlight) : undefined}
            onKeyDown={onKeyDown}
            className="min-h-0 flex-1 overflow-y-auto p-1 outline-none"
          >
            {choices.map((choice, index) => {
              const active = choice.division === selected?.division;
              return (
                <div
                  key={choice.division}
                  id={optionId(index)}
                  role="option"
                  aria-selected={active}
                  data-index={index}
                  data-highlight={index === highlight ? "true" : undefined}
                  data-testid={`cohort-${choice.division}`}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => {
                    onChange(choice.division);
                    close();
                  }}
                  className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-body sm:min-h-10 ${
                    index === highlight ? "bg-muted" : ""
                  } ${active ? "font-semibold" : ""}`}
                >
                  <span className="truncate">{cohortLabel(choice.division)}</span>
                  {active && <Check className="size-4 shrink-0" aria-hidden="true" />}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onSwitch();
            }}
            className="min-h-11 shrink-0 border-t border-border px-3 text-left text-meta text-muted-foreground hover:bg-muted hover:text-foreground sm:min-h-10"
          >
            I'm a teacher
          </button>
        </div>
      )}
    </div>
  );
}
