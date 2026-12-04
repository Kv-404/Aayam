import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  searchExamStudents,
  type ExamBatchId,
  type ExamBatchResponse,
  type ExamIndexResponse,
  type ExamStudent,
  type ExamStudentSummary,
} from "@shared/exams";
import {
  ArrowLeft,
  Calendar,
  Check,
  ExternalLink,
  GraduationCap,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AayamIcon } from "@/components/AayamLogo";
import { StudentSchedule } from "@/components/exams/StudentSchedule";
import {
  AnimatedList,
  AsciiArt,
  Aurora,
  BlurText,
  ClickSpark,
  CountUp,
  ShinyText,
  SpotlightCard,
} from "@/components/reactbits";
import {
  fetchExamBatch,
  fetchExamIndex,
  formatExamSyncedAgo,
  triggerExamSync,
} from "@/lib/examApi";
import {
  readCachedExamBatch,
  readCachedExamIndex,
  readExamRecent,
  rememberExamStudent,
  themes,
  type ThemeId,
} from "@/lib/prefs";

export interface ExamPortalProps {
  theme: ThemeId;
  onTheme: (theme: ThemeId) => void;
  onBack: () => void;
}

const BATCH_ACCENTS: Record<ExamBatchId, string> = {
  "2026-30": "var(--tone-peacock)",
  "2025-29": "var(--tone-sage)",
  "2024-28": "var(--tone-grape)",
  "2023-27": "var(--tone-tangerine)",
};

function formatRangeShort(start: string, end: string): string {
  if (!start || !end) return "";
  const fmt = (iso: string) => {
    const [, m, d] = iso.split("-").map(Number);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${d} ${months[(m ?? 1) - 1]}`;
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-foreground/15 px-0.5 text-foreground">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function ExamPortal({ theme, onTheme, onBack }: ExamPortalProps) {
  const queryClient = useQueryClient();
  const [syncRequested, setSyncRequested] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const [query, setQuery] = useState("");
  const [batchFilter, setBatchFilter] = useState<"all" | ExamBatchId>("all");
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("student")?.trim() ?? "";
  });
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [themeOpen, setThemeOpen] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>(() => readExamRecent());

  const inputRef = useRef<HTMLInputElement>(null);
  const searchCardRef = useRef<HTMLDivElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  const indexQuery = useQuery<ExamIndexResponse>({
    queryKey: ["exam-index"],
    queryFn: fetchExamIndex,
    initialData: () => readCachedExamIndex<ExamIndexResponse>() ?? undefined,
    refetchInterval: (q) => (q.state.data?.refreshing || syncRequested ? 20_000 : 300_000),
    refetchIntervalInBackground: false,
  });

  const indexData = indexQuery.data ?? null;

  useEffect(() => {
    if (!indexData?.refreshing && syncRequested) {
      const id = window.setTimeout(() => setSyncRequested(false), 60_000);
      return () => window.clearTimeout(id);
    }
  }, [indexData?.refreshing, syncRequested]);

  const prevSyncedAt = useRef<string | undefined>(undefined);
  useEffect(() => {
    const next = indexData?.syncedAt;
    if (prevSyncedAt.current && next && prevSyncedAt.current !== next) {
      void queryClient.invalidateQueries({ queryKey: ["exam-batch"] });
    }
    prevSyncedAt.current = next;
  }, [indexData?.syncedAt, queryClient]);

  // Sync browser back/forward on ?student=
  useEffect(() => {
    function onPopState() {
      const next = new URLSearchParams(window.location.search).get("student")?.trim() ?? "";
      setSelectedId(next);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Close theme menu or dropdown on outside click
  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      if (searchCardRef.current && !searchCardRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const focusSearch = useCallback(() => {
    setDropdownOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 80);
  }, []);

  // Global Cmd+K / / shortcut to focus search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        focusSearch();
        return;
      }
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (!typing && e.key === "/") {
        e.preventDefault();
        focusSearch();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [focusSearch]);

  const summaryMap = useMemo(() => {
    if (!indexData) return new Map<string, ExamStudentSummary>();
    return new Map(indexData.directory.map((s) => [s.id, s]));
  }, [indexData]);

  const activeBatch = useMemo<ExamBatchId | null>(() => {
    if (!selectedId) return null;
    const summary = summaryMap.get(selectedId);
    if (summary) return summary.batch;
    const match = selectedId.match(/^(20\d{2}-\d{2})-/);
    return (match?.[1] as ExamBatchId | undefined) ?? null;
  }, [selectedId, summaryMap]);

  const batchQuery = useQuery<ExamBatchResponse>({
    queryKey: ["exam-batch", activeBatch],
    enabled: Boolean(activeBatch),
    queryFn: () => fetchExamBatch(activeBatch!),
    initialData: () => (activeBatch ? readCachedExamBatch<ExamBatchResponse>(activeBatch) ?? undefined : undefined),
    refetchInterval: () => (indexData?.refreshing || syncRequested ? 20_000 : 300_000),
    refetchIntervalInBackground: false,
  });

  const selectedStudent = useMemo<ExamStudent | null>(() => {
    if (!selectedId || !batchQuery.data) return null;
    return batchQuery.data.students.find((s) => s.id === selectedId) ?? null;
  }, [selectedId, batchQuery.data]);

  const recentStudents = useMemo(() => {
    return recentIds.map((id) => summaryMap.get(id)).filter((s): s is ExamStudentSummary => Boolean(s));
  }, [recentIds, summaryMap]);

  const results = useMemo(() => {
    if (!indexData) return [];
    const matches = searchExamStudents(indexData.directory, query, batchFilter);
    return matches.slice(0, 40);
  }, [indexData, query, batchFilter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, batchFilter]);

  const isSyncing = Boolean(indexData?.refreshing || syncRequested || manualRefreshing);

  const handleRefresh = useCallback(async () => {
    setManualRefreshing(true);
    setSyncRequested(true);
    try {
      await triggerExamSync();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["exam-index"] }),
        queryClient.invalidateQueries({ queryKey: ["exam-batch"] }),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  }, [queryClient]);

  const selectStudent = useCallback((student: ExamStudentSummary | ExamStudent | string) => {
    const id = typeof student === "string" ? student : student.id;
    setSelectedId(id);
    setDropdownOpen(false);
    setRecentIds(rememberExamStudent(id));

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.pathname = "/exams";
      url.searchParams.set("student", id);
      window.history.pushState(null, "", `${url.pathname}${url.search}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const clearStudent = useCallback(() => {
    setSelectedId("");
    setQuery("");
    setDropdownOpen(true);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/exams");
    }
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, []);

  const isLightTheme = theme === "light";

  return (
    <ClickSpark>
      <div className="relative flex min-h-dvh flex-col">
        <Aurora opacity={isLightTheme ? 0.11 : 0.22} />

        {/* Sticky Glass Header */}
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  onBack();
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-1 text-foreground transition-opacity hover:opacity-80 sm:gap-2"
              >
                <AayamIcon size={16} />
                <span className="rounded-md border border-border bg-muted/80 px-1.5 py-0.5 text-badge font-bold uppercase tracking-wider text-foreground sm:px-2">
                  Exams
                </span>
              </a>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                data-testid="exam-refresh-button"
                aria-label={isSyncing ? "Syncing exam schedule" : "Refresh exam schedule"}
                title={isSyncing ? "Syncing live sheet…" : formatExamSyncedAgo(indexData?.syncedAt)}
                onClick={() => void handleRefresh()}
                className="inline-flex size-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card/70 text-meta font-medium text-foreground transition-colors hover:bg-muted md:h-10 md:w-auto md:px-3"
              >
                <RefreshCw
                  className={`size-4 text-muted-foreground ${isSyncing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span className="hidden md:inline">
                  {isSyncing ? "Syncing…" : formatExamSyncedAgo(indexData?.syncedAt)}
                </span>
              </button>

              {indexData?.spreadsheetUrl ? (
                <a
                  href={indexData.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="exam-open-sheet"
                  aria-label="Open live exam Google Sheet"
                  className="inline-flex size-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-card/70 text-meta font-medium text-foreground transition-colors hover:bg-muted md:h-10 md:w-auto md:px-3"
                >
                  <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="hidden md:inline">Sheet</span>
                </a>
              ) : null}

              <div ref={themeMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="exam-theme-button"
                  aria-expanded={themeOpen}
                  aria-haspopup="listbox"
                  aria-label="Theme"
                  onClick={() => setThemeOpen((o) => !o)}
                  className="inline-flex size-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card/70 text-meta font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:w-auto sm:px-3"
                >
                  <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="hidden sm:inline">Theme</span>
                </button>

                {themeOpen && (
                  <div
                    role="listbox"
                    aria-label="Choose color theme"
                    className="menu-pop absolute right-0 mt-2 w-56 rounded-2xl border border-border bg-card p-1.5 shadow-xl"
                  >
                    {themes.map((t) => {
                      const active = t.id === theme;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-testid={`exam-theme-${t.id}`}
                          onClick={() => {
                            onTheme(t.id);
                            setThemeOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-meta transition-colors ${
                            active ? "bg-muted font-semibold text-foreground" : "text-foreground/85 hover:bg-muted/60"
                          }`}
                        >
                          <span className="flex shrink-0 -space-x-1">
                            {t.swatch.map((hex, i) => (
                              <span
                                key={i}
                                className="size-3.5 rounded-full ring-1 ring-border"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </span>
                          <span className="flex-1 truncate">{t.name}</span>
                          {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid="exam-back-timetable"
                aria-label="Back to timetable"
                onClick={onBack}
                className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-border bg-card/70 px-2.5 text-meta font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:gap-1.5 sm:px-3"
              >
                <ArrowLeft className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="sm:hidden">Back</span>
                <span className="hidden sm:inline">Timetable</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
          {/* Hero title (expands when no student is picked; compact when viewing a student) */}
          {!selectedId && (
            <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 space-y-3">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 text-badge font-bold uppercase tracking-wider">
                    <GraduationCap className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <ShinyText text="DEC 2026 · SPRINT 2 EXAM PORTAL" speed={4.5} />
                  </div>
                </div>

                <BlurText
                  text="Find your exam schedule."
                  as="h1"
                  animateBy="words"
                  stepDelay={0.04}
                  className="text-3xl font-bold tracking-tight text-foreground sm:text-5xl"
                />

                <p className="max-w-2xl text-body text-muted-foreground">
                  Search your name or roll number to view every scheduled Viva, IOT evaluation, and Theory exam — with
                  dates, panels, rooms, teammates, and one-tap calendar export.
                </p>
              </div>

              <div className="hidden shrink-0 rounded-2xl border border-border/70 bg-card/60 px-4 py-3 backdrop-blur-sm md:block">
                <AsciiArt />
              </div>
            </div>
          )}

          {/* Search Card */}
          <div ref={searchCardRef} className="exam-no-print relative z-20 mb-6">
            <SpotlightCard spotlightColor="var(--tone-peacock)" className="p-3.5 sm:p-4">
              <div className="flex flex-col gap-3">
                <div className="relative flex items-center">
                  <Search
                    className="pointer-events-none absolute left-3.5 size-4.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    ref={inputRef}
                    type="search"
                    value={query}
                    data-testid="exam-search-input"
                    role="combobox"
                    aria-expanded={dropdownOpen}
                    aria-controls="exam-student-results"
                    aria-activedescendant={dropdownOpen && results[activeIndex] ? `exam-option-${activeIndex}` : undefined}
                    aria-label="Search student name or roll number"
                    placeholder="Search your name or roll number (e.g. Neel, Khushboo, 150096725058)…"
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (!dropdownOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                        setDropdownOpen(true);
                        return;
                      }
                      if (e.key === "Escape") {
                        setDropdownOpen(false);
                        inputRef.current?.blur();
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setActiveIndex((i) => Math.min(i + 1, Math.max(0, results.length - 1)));
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setActiveIndex((i) => Math.max(i - 1, 0));
                      } else if (e.key === "Enter" && results[activeIndex]) {
                        e.preventDefault();
                        selectStudent(results[activeIndex]!);
                      }
                    }}
                    className="h-12 w-full rounded-xl border border-input bg-background/80 pr-20 pl-10 text-[16px] text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none sm:text-body"
                  />
                  <div className="absolute right-2.5 flex items-center gap-1.5">
                    {query && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => {
                          setQuery("");
                          setDropdownOpen(true);
                          inputRef.current?.focus();
                        }}
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    )}
                    <kbd className="hidden rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline-block">
                      ⌘K
                    </kbd>
                  </div>
                </div>

                {/* Batch Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="batch-filter-all"
                    onClick={() => {
                      setBatchFilter("all");
                      setDropdownOpen(true);
                    }}
                    className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-meta font-medium transition-colors ${
                      batchFilter === "all"
                        ? "bg-foreground text-background"
                        : "border border-border bg-background/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <span>All Batches</span>
                    {indexData ? <span className="font-mono text-[11px] opacity-75">{indexData.stats.students}</span> : null}
                  </button>
                  {indexData?.batches.map((b) => {
                    const active = batchFilter === b.batch;
                    return (
                      <button
                        key={b.batch}
                        type="button"
                        data-testid={`batch-filter-${b.batch}`}
                        onClick={() => {
                          setBatchFilter(b.batch);
                          setDropdownOpen(true);
                        }}
                        className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-meta font-medium transition-colors ${
                          active
                            ? "bg-foreground text-background"
                            : "border border-border bg-background/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <span>{b.batch.replace("-", "–")}</span>
                        <span className="font-mono text-[11px] opacity-75">{b.studentCount}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick recent students */}
                {recentStudents.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[12px] text-muted-foreground mr-1">Recent:</span>
                    {recentStudents.map((recent) => (
                      <button
                        key={recent.id}
                        type="button"
                        onClick={() => selectStudent(recent)}
                        className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] transition-colors ${
                          selectedId === recent.id
                            ? "border-foreground/40 bg-muted font-semibold text-foreground"
                            : "border-border bg-background/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <span>{recent.name}</span>
                        <span className="font-mono text-[11px] opacity-70">{recent.batch.slice(0, 4)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </SpotlightCard>

            {/* Live Dropdown Powered by React Bits AnimatedList */}
            {dropdownOpen && indexData && (
              <div
                id="exam-student-results"
                data-testid="exam-search-results"
                className="mt-2 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
              >
                {results.length === 0 ? (
                  <div className="px-4 py-6 text-center text-body text-muted-foreground">
                    No matching students found{batchFilter !== "all" ? ` in ${batchFilter}` : ""}. Try searching by first name or roll number.
                  </div>
                ) : (
                  <AnimatedList
                    items={results}
                    getKey={(item) => item.id}
                    selectedIndex={activeIndex}
                    onSelectedIndexChange={setActiveIndex}
                    onItemSelect={(item) => selectStudent(item)}
                    itemIdPrefix="exam-option"
                    ariaLabel="Matching students"
                    maxHeight="340px"
                    listClassName="p-1.5 space-y-1"
                    renderItem={(student, _idx, isSelected) => (
                      <div
                        className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 transition-colors ${
                          isSelected ? "bg-muted text-foreground" : "text-foreground/90 hover:bg-muted/60"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-body font-semibold">
                              <HighlightMatch text={student.name} query={query} />
                            </span>
                            <span className="rounded-md border border-border bg-background/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              {student.batch.replace("-", "–")} · {student.semester}
                              {student.track ? ` · ${student.track}` : ""}
                            </span>
                          </div>
                          {student.rollNumber && (
                            <p className="mt-0.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                              <HighlightMatch text={student.rollNumber} query={query} />
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 text-right">
                          <span className="inline-flex items-center rounded-full bg-background/70 px-2.5 py-1 font-mono text-[12px] font-medium text-foreground tabular-nums border border-border/70">
                            {student.examCount} exams
                          </span>
                        </div>
                      </div>
                    )}
                  />
                )}
              </div>
            )}
          </div>

          {/* Main Content Area */}
          {!indexData && indexQuery.isError ? (
            <SpotlightCard className="p-8 text-center">
              <p className="text-body font-medium text-danger">Failed to load exam schedule data.</p>
            </SpotlightCard>
          ) : !indexData ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-36 rounded-2xl border border-border bg-card p-5">
                  <div className="load-bar h-4 w-28 rounded" />
                  <div className="load-bar mt-3 h-7 w-40 rounded" />
                  <div className="load-bar mt-4 h-4 w-52 rounded" />
                </div>
              ))}
            </div>
          ) : selectedId && !selectedStudent ? (
            batchQuery.isPending ? (
              <div className="space-y-4">
                <div className="h-36 rounded-2xl border border-border bg-card p-5">
                  <div className="load-bar h-4 w-32 rounded" />
                  <div className="load-bar mt-3 h-8 w-56 rounded" />
                  <div className="load-bar mt-4 h-4 w-72 rounded" />
                </div>
                <div className="h-28 rounded-2xl border border-border bg-card p-5">
                  <div className="load-bar h-5 w-44 rounded" />
                  <div className="load-bar mt-3 h-4 w-64 rounded" />
                </div>
              </div>
            ) : (
              <SpotlightCard className="p-8 text-center space-y-3">
                <p className="text-body font-medium text-foreground">
                  No exam schedule found for <span className="font-mono">{selectedId}</span>.
                </p>
                <button
                  type="button"
                  onClick={clearStudent}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-muted/60 px-4 py-2 text-meta font-medium text-foreground hover:bg-muted"
                >
                  Search another student
                </button>
              </SpotlightCard>
            )
          ) : selectedStudent ? (
            <StudentSchedule
              student={selectedStudent}
              onSelectStudent={(id) => selectStudent(id)}
              onSwitchStudent={clearStudent}
              onFocusSearch={focusSearch}
              onBackToTimetable={onBack}
            />
          ) : (
            <div className="space-y-6">
              {/* Landing Batch Overview Grid */}
              <div className="grid gap-4 sm:grid-cols-2">
                {indexData.batches.map((b, index) => {
                  const accent = BATCH_ACCENTS[b.batch];
                  return (
                    <SpotlightCard
                      key={b.batch}
                      spotlightColor={accent}
                      data-testid={`batch-card-${b.batch}`}
                      onClick={() => {
                        setBatchFilter(b.batch);
                        focusSearch();
                      }}
                      className="cursor-pointer p-5 hover:border-input"
                      style={{ boxShadow: `inset 3px 0 0 ${accent}` }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="rounded-full border border-border bg-muted/70 px-2.5 py-0.5 text-badge font-bold uppercase tracking-wider text-foreground">
                            {b.semester}
                          </span>
                          <h2 className="mt-2 text-headline font-bold text-foreground">{b.label}</h2>
                        </div>
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 text-xl font-bold text-foreground">
                            <Users className="size-4 text-muted-foreground" aria-hidden="true" />
                            <CountUp to={b.studentCount} delay={index * 0.06} />
                          </span>
                          <p className="text-[12px] text-muted-foreground">students</p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="size-3.5" aria-hidden="true" />
                          <span>{formatRangeShort(b.dateRange.start, b.dateRange.end)}</span>
                        </span>
                        <span>·</span>
                        <span>{b.subjectCount} subjects</span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {b.subjects.slice(0, 4).map((subj) => (
                          <span
                            key={subj}
                            className="max-w-[190px] truncate rounded-lg border border-border/70 bg-background/50 px-2 py-0.5 text-[12px] text-muted-foreground"
                          >
                            {subj}
                          </span>
                        ))}
                        {b.subjects.length > 4 && (
                          <span className="rounded-lg border border-border/70 bg-background/50 px-2 py-0.5 text-[12px] text-muted-foreground">
                            +{b.subjects.length - 4} more
                          </span>
                        )}
                      </div>
                    </SpotlightCard>
                  );
                })}
              </div>

              {/* Overall portal stats footer card */}
              <SpotlightCard className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-4 text-meta text-muted-foreground">
                  <div className="flex items-center gap-2 text-foreground font-medium">
                    <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>
                      Covering <CountUp to={indexData.stats.students} /> students across{" "}
                      <CountUp to={indexData.stats.exams} /> scheduled slots (
                      {formatRangeShort(indexData.stats.dateRange.start, indexData.stats.dateRange.end)})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[12px]">
                    <span className="md:hidden">{formatExamSyncedAgo(indexData.syncedAt)}</span>
                    {indexData.spreadsheetUrl ? (
                      <a
                        href={indexData.spreadsheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 hover:text-foreground"
                      >
                        <span>Live Google Sheet</span>
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span>Source: {indexData.sourceFile}</span>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex justify-center border-t border-border/60 pt-3 md:hidden">
                  <AsciiArt compact />
                </div>
              </SpotlightCard>
            </div>
          )}
        </main>
      </div>
    </ClickSpark>
  );
}

export default ExamPortal;
