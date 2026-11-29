import { coordinatorPreviews } from "@shared/coordinators";
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useMenuBackdrop } from "@/lib/menuBackdrop";

export interface ScopeItem {
  id: string;
  label: string;
  hint?: string;
}

export interface ScopeSection {
  title: string;
  items: ScopeItem[];
}

const isFacultySection = (section: ScopeSection) => section.items[0]?.id.startsWith("faculty:") ?? false;
const optionId = (id: string) => `scope-option-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

function wideScreen() {
  return typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches;
}

/**
 * The teacher's switcher: a dialog with a search field and two listboxes (Batches, Faculty).
 * Arrow keys move through every visible row, Enter picks it, Escape closes. ⌘K, Ctrl+K and / open it.
 */
export function FacultyScopeMenu({
  label,
  badge,
  sections,
  activeId,
  open,
  onOpenChange,
  onPick,
  onSwitchToStudent,
}: {
  label: string;
  badge: string;
  sections: ScopeSection[];
  activeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (id: string) => void;
  onSwitchToStudent: () => void;
}) {
  const [filterQuery, setFilterQuery] = useState("");
  const [highlight, setHighlight] = useState(activeId);
  const [phonePane, setPhonePane] = useState<"faculty" | "batches">(() => (activeId.startsWith("faculty:") ? "faculty" : "batches"));
  const [wide, setWide] = useState(wideScreen);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useMenuBackdrop(open);
  const badgeClass = badge === "Coordinator"
    ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
    : "bg-muted text-muted-foreground";

  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("menu") === "1") onOpenChange(true);
  }, []);

  useEffect(() => {
    if (!open) {
      setFilterQuery("");
      return;
    }
    const isWide = wideScreen();
    setWide(isWide);
    setHighlight(activeId);
    // A phone keeps the list in view. Focusing the field there would raise the keyboard over it.
    if (isWide) searchRef.current?.focus();
    else dialogRef.current?.focus();
    dialogRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    function onPointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) onOpenChange(false);
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [open]);

  const visible = useMemo(() => {
    const query = filterQuery.trim().toLowerCase();
    return sections
      .map((section) => ({
        ...section,
        items: query ? section.items.filter((item) => `${item.label} ${section.title} ${item.hint ?? ""}`.toLowerCase().includes(query)) : section.items,
      }))
      .filter((section) => section.items.length > 0);
  }, [filterQuery, sections]);
  const facultySections = visible.filter(isFacultySection);
  const batchSections = visible.filter((section) => !isFacultySection(section));
  const count = (list: ScopeSection[]) => list.reduce((total, section) => total + section.items.length, 0);
  const facultyCount = count(facultySections);
  // Counts real cohorts, not the "All classes" or "All my cohorts" rows.
  const batchCount = batchSections.flatMap((section) => section.items).filter((item) => item.id.startsWith("cohort:")).length;
  // A search with results only in the other pane should not look empty on a phone.
  const shownPane =
    filterQuery.trim() && phonePane === "faculty" && facultyCount === 0 && batchSections.length > 0
      ? "batches"
      : filterQuery.trim() && phonePane === "batches" && batchSections.length === 0 && facultyCount > 0
        ? "faculty"
        : phonePane;
  // Arrow order follows the screen: Batches, then Faculty. A phone moves inside the pane it shows.
  const flat = useMemo(() => {
    const batchItems = batchSections.flatMap((section) => section.items);
    const facultyItems = facultySections.flatMap((section) => section.items);
    if (wide) return [...batchItems, ...facultyItems];
    return shownPane === "faculty" ? facultyItems : batchItems;
  }, [batchSections, facultySections, wide, shownPane]);
  const current = flat.some((item) => item.id === highlight) ? highlight : flat[0]?.id ?? "";

  useEffect(() => {
    if (!open || !current) return;
    document.getElementById(optionId(current))?.scrollIntoView({ block: "nearest" });
  }, [open, current]);

  function close() {
    onOpenChange(false);
    buttonRef.current?.focus();
  }

  function pick(id: string) {
    onPick(id);
    close();
  }

  function move(by: number | "start" | "end") {
    if (flat.length === 0) return;
    const index = flat.findIndex((item) => item.id === current);
    const next =
      by === "start" ? 0 : by === "end" ? flat.length - 1 : Math.min(flat.length - 1, Math.max(0, (index === -1 ? 0 : index) + by));
    setHighlight(flat[next]!.id);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "PageDown") {
      event.preventDefault();
      move(8);
    } else if (event.key === "PageUp") {
      event.preventDefault();
      move(-8);
    } else if ((event.key === "Home" || event.key === "End") && event.target !== searchRef.current) {
      event.preventDefault();
      move(event.key === "Home" ? "start" : "end");
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (current) pick(current);
    }
  }

  function renderSection(section: ScopeSection, grouped: boolean) {
    const headingId = `scope-group-${section.title.replace(/[^a-zA-Z0-9]+/g, "-")}`;
    return (
      <div
        key={section.title}
        role="group"
        aria-labelledby={grouped ? headingId : undefined}
        aria-label={grouped ? undefined : section.title}
        className={grouped ? "mb-1.5 rounded-xl border border-border/50 bg-muted/20 p-1" : "mb-1"}
      >
        {grouped && (
          <p id={headingId} role="presentation" className="px-2 pt-1 pb-1 text-meta font-semibold text-muted-foreground">
            {section.title}
          </p>
        )}
        {section.items.map((item) => {
          const active = item.id === activeId;
          const lit = item.id === current;
          return (
            <div
              key={item.id}
              id={optionId(item.id)}
              role="option"
              aria-selected={active}
              data-active={active ? "true" : undefined}
              data-highlight={lit ? "true" : undefined}
              data-testid={`scope-${item.id}`}
              onMouseEnter={() => setHighlight(item.id)}
              onClick={() => pick(item.id)}
              className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-left text-body sm:min-h-9 sm:text-sm ${
                lit ? "bg-muted" : ""
              } ${active ? "font-semibold" : ""}`}
            >
              <span className="min-w-0 truncate">{item.label}</span>
              {active ? (
                <Check className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                item.hint && !section.title.includes(item.hint) && <span className="shrink-0 text-meta font-normal text-muted-foreground">{item.hint}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={menuRef} className="relative flex min-w-0 items-center gap-1.5">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Faculty scope: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K /"
        data-testid="faculty-scope"
        onClick={() => onOpenChange(!open)}
        className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted/60 sm:min-h-10"
      >
        <span data-testid="faculty-scope-label" className="min-w-0 truncate text-body font-bold text-foreground sm:max-w-[240px]">
          {label}
        </span>
        <span className={`hidden shrink-0 items-center rounded-full px-2 py-0.5 text-badge sm:inline-flex ${badgeClass}`}>
          {badge}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Choose a cohort or faculty"
          tabIndex={-1}
          data-testid="faculty-scope-menu"
          onKeyDown={onKeyDown}
          className="menu-pop absolute top-full left-0 z-40 mt-1 flex max-h-[min(38rem,calc(100dvh-5rem))] w-[min(46rem,calc(100vw-9rem))] flex-col rounded-xl border border-border bg-background p-1.5 shadow-lg outline-none max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:mt-0 max-sm:max-h-[calc(100dvh-8rem)] max-sm:w-auto"
        >
          <div className="relative shrink-0 p-1 pb-2">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-[calc(50%+2px)] text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="scope-batches scope-faculty"
              aria-activedescendant={current ? optionId(current) : undefined}
              aria-autocomplete="list"
              value={filterQuery}
              onChange={(event) => setFilterQuery(event.target.value)}
              placeholder="Search faculty or batches"
              aria-label="Search faculty or batches"
              className="min-h-11 w-full rounded-xl border border-border bg-muted/40 pr-3 pl-9 text-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring sm:min-h-10 sm:text-sm"
            />
          </div>

          <div role="tablist" aria-label="Lists" className="mb-1.5 grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1 sm:hidden">
            {(["batches", "faculty"] as const).map((pane) => (
              <button
                key={pane}
                type="button"
                role="tab"
                aria-selected={shownPane === pane}
                data-testid={`scope-pane-${pane}`}
                onClick={() => setPhonePane(pane)}
                className={`min-h-10 rounded-lg px-2 text-meta font-medium transition-colors ${shownPane === pane ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}
              >
                {pane === "faculty" ? `Faculty (${facultyCount})` : `Batches (${batchCount})`}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 gap-1.5 overflow-hidden">
            <section data-testid="scope-batch-pane" className={`min-h-0 min-w-0 flex-1 flex-col sm:flex ${shownPane === "batches" ? "flex" : "hidden"}`}>
              <p id="scope-batches-title" className="hidden shrink-0 px-2.5 pt-1 pb-1.5 text-meta font-semibold text-foreground sm:block">Batches <span className="font-normal text-muted-foreground tabular-nums">{batchCount}</span></p>
              <div id="scope-batches" role="listbox" aria-label="Batches" className="grid min-h-0 flex-1 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 lg:grid-cols-2">
                {batchSections.map((section) => renderSection(section, true))}
                {batchSections.length === 0 && <p className="px-2.5 py-2 text-meta text-muted-foreground">No matches.</p>}
              </div>
            </section>
            <section data-testid="scope-faculty-pane" className={`min-h-0 w-full flex-col sm:flex sm:w-[38%] sm:shrink-0 sm:border-l sm:border-border sm:pl-1.5 ${shownPane === "faculty" ? "flex" : "hidden"}`}>
              <p className="hidden shrink-0 px-2.5 pt-1 pb-1.5 text-meta font-semibold text-foreground sm:block">Faculty <span className="font-normal text-muted-foreground tabular-nums">{facultyCount}</span></p>
              <div id="scope-faculty" role="listbox" aria-label="Faculty" className="min-h-0 flex-1 overflow-y-auto">
                {facultySections.map((section) => renderSection(section, false))}
                {facultyCount === 0 && <p className="px-2.5 py-2 text-meta text-muted-foreground">No matches.</p>}
              </div>
            </section>
          </div>

          <div className="my-1 shrink-0 border-t border-border" />
          <div className="flex shrink-0 items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                onSwitchToStudent();
              }}
              className="min-h-11 rounded-lg px-3 text-left text-meta text-muted-foreground hover:bg-muted hover:text-foreground sm:min-h-9"
            >
              Switch to Student view
            </button>
            <p className="hidden px-3 text-meta text-muted-foreground sm:block" aria-hidden="true">
              ↑↓ to move, Enter to open, Esc to close
            </p>
          </div>

          {import.meta.env.DEV && (
            <div className="mt-1 shrink-0 border-t border-border px-2 py-2">
              <p className="px-1 pb-1 text-meta font-semibold text-muted-foreground">Local preview</p>
              <div className="flex flex-wrap gap-1">
                {coordinatorPreviews().map((person) => (
                  <a
                    key={person.id}
                    href={`/?preview=${person.id}&menu=1`}
                    className="rounded-md bg-muted px-2 py-1 text-meta text-foreground hover:bg-muted/70"
                  >
                    {person.name.split(" ")[0]}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
