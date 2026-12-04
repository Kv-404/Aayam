import type { ExamEntry, ExamStudent } from "@shared/exams";
import { m, useReducedMotion } from "motion/react";
import {
  ArrowLeftRight,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  Layers3,
  List,
  Printer,
  Search,
  Share2,
  Table2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  BlurText,
  CountUp,
  DecryptedText,
  Dock,
  Magnet,
  SpotlightCard,
  StarBorder,
  type DockItemData,
} from "@/components/reactbits";
import { ExamCard } from "@/components/exams/ExamCard";
import { ExamCalendarView, ExamSubjectView, ExamTableView } from "@/components/exams/ExamViews";
import { downloadExamsIcs } from "@/lib/examCalendar";
import { readExamView, saveExamView, type ExamViewId } from "@/lib/prefs";

export interface StudentScheduleProps {
  student: ExamStudent;
  onSelectStudent: (studentId: string) => void;
  onSwitchStudent: () => void;
  onFocusSearch: () => void;
  onBackToTimetable: () => void;
}

type ModeFilter = "all" | "viva" | "theory" | "iot";

function currentIstNow(): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const val = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const date = `${val("year")}-${val("month")}-${val("day")}`;
  const minutes = Number(val("hour")) * 60 + Number(val("minute"));
  return { date, minutes };
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function relativeDayBadge(dateIso: string, todayIso: string): string | null {
  const diff = daysBetweenIso(todayIso, dateIso);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1) return `In ${diff} days`;
  return "Past";
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function StudentSchedule({
  student,
  onSelectStudent,
  onSwitchStudent,
  onFocusSearch,
  onBackToTimetable,
}: StudentScheduleProps) {
  const reduce = useReducedMotion();
  const [filter, setFilter] = useState<ModeFilter>("all");
  const [view, setView] = useState<ExamViewId>(() => readExamView());
  const [copiedRoll, setCopiedRoll] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [clockTick, setClockTick] = useState(0);

  function selectView(next: ExamViewId) {
    setView(next);
    saveExamView(next);
  }

  useEffect(() => {
    setFilter("all");
    setCopiedRoll(false);
    setCopiedLink(false);
  }, [student.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((t) => t + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const ist = useMemo(() => {
    void clockTick;
    return currentIstNow();
  }, [clockTick]);

  const counts = useMemo(() => {
    let viva = 0;
    let theory = 0;
    let iot = 0;
    for (const exam of student.exams) {
      if (exam.mode === "iot") iot += 1;
      else if (exam.mode === "viva") viva += 1;
      else theory += 1;
    }
    return { total: student.exams.length, viva, theory, iot };
  }, [student.exams]);

  const filteredExams = useMemo(() => {
    if (filter === "all") return student.exams;
    if (filter === "iot") return student.exams.filter((e) => e.mode === "iot");
    if (filter === "viva") return student.exams.filter((e) => e.mode === "viva");
    return student.exams.filter((e) => e.mode === "theory" || e.mode === "theory_mcq");
  }, [filter, student.exams]);

  // Identify live / next exam across the full schedule
  const { liveId, nextId, countdownLabel, countdownSub } = useMemo(() => {
    let live: ExamEntry | undefined;
    let next: ExamEntry | undefined;
    for (const exam of student.exams) {
      if (exam.date === ist.date && ist.minutes >= exam.startMinutes && ist.minutes < exam.endMinutes) {
        live = exam;
        break;
      }
      if (!next && (exam.date > ist.date || (exam.date === ist.date && exam.startMinutes > ist.minutes))) {
        next = exam;
      }
    }

    if (live) {
      return {
        liveId: live.id,
        nextId: undefined,
        countdownLabel: "Live now",
        countdownSub: live.subject,
      };
    }
    if (next) {
      const days = daysBetweenIso(ist.date, next.date);
      const label =
        days === 0
          ? `Today · ${next.timeLabel.split("–")[0]?.trim()}`
          : days === 1
            ? "Tomorrow"
            : `In ${days} days`;
      return {
        liveId: undefined,
        nextId: next.id,
        countdownLabel: label,
        countdownSub: `${next.dayLabel.split(",")[0]} · ${next.subject}`,
      };
    }
    return {
      liveId: undefined,
      nextId: undefined,
      countdownLabel: "Completed",
      countdownSub: "All exams finished",
    };
  }, [ist.date, ist.minutes, student.exams]);

  const groupedDays = useMemo(() => {
    const map = new Map<string, { date: string; dayLabel: string; exams: ExamEntry[] }>();
    for (const exam of filteredExams) {
      const group = map.get(exam.date) ?? { date: exam.date, dayLabel: exam.dayLabel, exams: [] };
      group.exams.push(exam);
      map.set(exam.date, group);
    }
    return [...map.values()];
  }, [filteredExams]);

  async function handleCopyRoll() {
    const target = student.rollNumber ?? student.batchRollRange;
    if (!target) return;
    const ok = await copyText(target);
    if (ok) {
      setCopiedRoll(true);
      window.setTimeout(() => setCopiedRoll(false), 2000);
    }
  }

  async function handleCopyShareLink() {
    const url = new URL(window.location.href);
    url.pathname = "/exams";
    url.searchParams.set("student", student.id);
    const ok = await copyText(url.toString());
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  }

  const dockItems: DockItemData[] = [
    {
      id: "search",
      label: "Search (⌘K)",
      testId: "dock-search",
      icon: <Search className="size-4.5" aria-hidden="true" />,
      onClick: onFocusSearch,
    },
    ...(student.rollNumber || student.batchRollRange
      ? [
          {
            id: "copy-roll",
            label: copiedRoll ? "Roll No. Copied!" : student.rollNumber ? "Copy Roll No." : "Copy Batch Range",
            testId: "dock-copy-roll",
            active: copiedRoll,
            icon: copiedRoll ? <Check className="size-4.5 text-tone-basil" aria-hidden="true" /> : <Copy className="size-4.5" aria-hidden="true" />,
            onClick: () => void handleCopyRoll(),
          } satisfies DockItemData,
        ]
      : []),
    {
      id: "download-ics",
      label: "Export Calendar (.ics)",
      testId: "dock-export-ics",
      icon: <Download className="size-4.5" aria-hidden="true" />,
      onClick: () => downloadExamsIcs(filteredExams, student),
    },
    {
      id: "print",
      label: "Print / Save PDF",
      testId: "dock-print",
      icon: <Printer className="size-4.5" aria-hidden="true" />,
      onClick: () => window.print(),
    },
    {
      id: "timetable",
      label: "Timetable",
      testId: "dock-timetable",
      icon: <ArrowLeftRight className="size-4.5" aria-hidden="true" />,
      onClick: onBackToTimetable,
    },
  ];

  const filterTabs: Array<{ id: ModeFilter; label: string; count: number }> = [
    { id: "all", label: "All Exams", count: counts.total },
    ...(counts.iot > 0 ? [{ id: "iot" as const, label: "IOT Project", count: counts.iot }] : []),
    { id: "viva", label: "Viva / Practical", count: counts.viva },
    { id: "theory", label: "Theory", count: counts.theory },
  ];

  const viewOptions: Array<{ id: ExamViewId; label: string; Icon: typeof List }> = [
    { id: "timeline", label: "Timeline", Icon: List },
    { id: "calendar", label: "Calendar", Icon: CalendarDays },
    { id: "table", label: "Table", Icon: Table2 },
    { id: "subject", label: "Subjects", Icon: Layers3 },
  ];

  return (
    <div className="space-y-6 pb-24">
      {/* Student Identity Hero Card */}
      <SpotlightCard spotlightColor="var(--tone-peacock)" className="p-5 sm:p-6">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-border bg-muted/70 px-3 py-0.5 text-badge font-bold uppercase tracking-wider text-foreground">
                  {student.batch.replace("-", "–")} · {student.semester}
                </span>
                {student.track && (
                  <span className="rounded-full bg-accent px-3 py-0.5 text-badge font-bold text-accent-foreground">
                    {student.track}
                  </span>
                )}
              </div>

              <BlurText
                key={student.id}
                text={student.name}
                as="h2"
                animateBy="words"
                stepDelay={0.04}
                className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
              />

              {/* Roll number copy badge */}
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                {student.rollNumber ? (
                  <Magnet padding={20} magnetStrength={6}>
                    <button
                      type="button"
                      data-testid="copy-roll-button"
                      onClick={() => void handleCopyRoll()}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-input bg-background/80 px-3.5 py-1.5 font-mono text-meta font-semibold text-foreground transition-colors hover:bg-muted"
                    >
                      <span className="text-muted-foreground font-sans font-medium">Roll No.</span>
                      <DecryptedText key={student.rollNumber} text={student.rollNumber} speed={26} />
                      {copiedRoll ? (
                        <span className="inline-flex items-center gap-1 font-sans text-[12px] font-semibold text-foreground">
                          <Check className="size-3.5" aria-hidden="true" />
                          Copied!
                        </span>
                      ) : (
                        <Copy className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      )}
                    </button>
                  </Magnet>
                ) : student.batchRollRange ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Magnet padding={20} magnetStrength={6}>
                      <button
                        type="button"
                        data-testid="copy-roll-button"
                        onClick={() => void handleCopyRoll()}
                        className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-input bg-background/80 px-3.5 py-1.5 font-mono text-meta text-foreground transition-colors hover:bg-muted"
                      >
                        <span className="font-sans font-medium text-muted-foreground">Batch Range</span>
                        <span>{student.batchRollRange}</span>
                        {copiedRoll ? (
                          <span className="inline-flex items-center gap-1 font-sans text-[12px] font-semibold">
                            <Check className="size-3.5" aria-hidden="true" />
                            Copied!
                          </span>
                        ) : (
                          <Copy className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        )}
                      </button>
                    </Magnet>
                    <span className="text-[12px] text-muted-foreground">
                      Individual roll no. not listed in workbook
                    </span>
                  </div>
                ) : (
                  <span className="text-meta text-muted-foreground">
                    Roll number not listed in workbook — theory seating shows full batch schedule
                  </span>
                )}
              </div>
            </div>

            {/* Primary Calendar & Share Actions */}
            <div className="exam-no-print flex flex-wrap items-center gap-2.5">
              <StarBorder
                as="button"
                data-testid="export-all-ics"
                onClick={() => downloadExamsIcs(filteredExams, student)}
                color="var(--tone-peacock)"
              >
                <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {filter === "all" ? "Add All to Calendar (.ics)" : `Export ${filteredExams.length} (.ics)`}
                </span>
              </StarBorder>

              <Magnet padding={18} magnetStrength={7}>
                <button
                  type="button"
                  data-testid="copy-share-link"
                  onClick={() => void handleCopyShareLink()}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background/70 px-3.5 py-2 text-body font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {copiedLink ? <Check className="size-4" aria-hidden="true" /> : <Share2 className="size-4 text-muted-foreground" aria-hidden="true" />}
                  <span>{copiedLink ? "Link copied" : "Share"}</span>
                </button>
              </Magnet>

              <button
                type="button"
                data-testid="switch-student"
                onClick={onSwitchStudent}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-body font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <span>Switch</span>
              </button>
            </div>
          </div>

          {/* 4 Summary Metric Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border/80 bg-background/50 p-3.5">
              <p className="text-meta text-muted-foreground">Total Scheduled</p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                <CountUp key={`${student.id}-total`} to={counts.total} />
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-background/50 p-3.5">
              <p className="text-meta text-muted-foreground">
                {counts.iot > 0 ? "IOT + Viva" : "Viva / Practical"}
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                <CountUp key={`${student.id}-viva`} to={counts.viva + counts.iot} />
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-background/50 p-3.5">
              <p className="text-meta text-muted-foreground">Theory Exams</p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                <CountUp key={`${student.id}-theory`} to={counts.theory} />
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-background/50 p-3.5">
              <p className="flex items-center gap-1 text-meta text-muted-foreground">
                <Clock className="size-3.5" aria-hidden="true" />
                <span>Next Exam</span>
              </p>
              <p className="mt-1 truncate text-lg font-bold text-foreground tabular-nums">{countdownLabel}</p>
              <p className="truncate text-[12px] text-muted-foreground" title={countdownSub}>
                {countdownSub}
              </p>
            </div>
          </div>
        </div>
      </SpotlightCard>

      {/* Mode Filter Pills & Schedule View Switcher */}
      <div className="exam-no-print flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Filter exams by mode" className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card/70 p-1">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`filter-tab-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-meta font-medium transition-colors ${
                  active ? "bg-foreground text-background shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{tab.label}</span>
                <span className={`font-mono text-[11px] tabular-nums ${active ? "opacity-80" : "text-muted-foreground"}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Choose schedule view" className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card/70 p-1">
            {viewOptions.map(({ id, label, Icon }) => {
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`exam-view-${id}`}
                  onClick={() => selectView(id)}
                  className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-meta font-medium transition-colors ${
                    active ? "bg-foreground text-background shadow-xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <p className="text-meta text-muted-foreground tabular-nums">
            Showing {filteredExams.length} {filteredExams.length === 1 ? "exam" : "exams"} · IST (UTC+5:30)
          </p>
        </div>
      </div>

      {/* Exam schedule body across views */}
      {filteredExams.length === 0 ? (
        <SpotlightCard className="p-8 text-center">
          <p className="text-body font-medium text-foreground">No exams in this category.</p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mt-3 inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-border px-4 py-2 text-meta font-medium hover:bg-muted"
          >
            Show all exams
          </button>
        </SpotlightCard>
      ) : view === "calendar" ? (
        <ExamCalendarView
          exams={filteredExams}
          student={student}
          istDate={ist.date}
          istMinutes={ist.minutes}
          liveId={liveId}
          nextId={nextId}
          onSelectStudent={onSelectStudent}
        />
      ) : view === "table" ? (
        <ExamTableView
          exams={filteredExams}
          student={student}
          istDate={ist.date}
          istMinutes={ist.minutes}
          liveId={liveId}
          nextId={nextId}
          onSelectStudent={onSelectStudent}
        />
      ) : view === "subject" ? (
        <ExamSubjectView
          exams={filteredExams}
          student={student}
          istDate={ist.date}
          istMinutes={ist.minutes}
          liveId={liveId}
          nextId={nextId}
          onSelectStudent={onSelectStudent}
        />
      ) : (
        <div className="space-y-7" data-testid="exam-timeline-view">
          {groupedDays.map((group) => {
            const rel = relativeDayBadge(group.date, ist.date);
            const isToday = group.date === ist.date;
            return (
              <section key={group.date} aria-labelledby={`day-${group.date}`} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                  <div className="flex items-center gap-2.5">
                    <h3 id={`day-${group.date}`} className="text-title font-bold text-foreground tabular-nums">
                      {group.dayLabel}
                    </h3>
                    {rel && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-badge font-bold ${
                          isToday
                            ? "bg-danger-soft text-danger ring-1 ring-danger/40"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {rel}
                      </span>
                    )}
                  </div>
                  <span className="text-meta text-muted-foreground tabular-nums">
                    {group.exams.length} {group.exams.length === 1 ? "exam" : "exams"}
                  </span>
                </div>

                <div className="grid gap-3">
                  {group.exams.map((exam, idx) => {
                    const phase =
                      exam.id === liveId
                        ? "live"
                        : exam.id === nextId
                          ? "next"
                          : exam.date < ist.date || (exam.date === ist.date && exam.endMinutes <= ist.minutes)
                            ? "past"
                            : "upcoming";
                    return (
                      <m.div
                        key={exam.id}
                        initial={reduce ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: reduce ? 0 : 0.22, delay: reduce ? 0 : Math.min(idx * 0.04, 0.16) }}
                      >
                        <ExamCard
                          exam={exam}
                          student={student}
                          phase={phase}
                          onSelectStudent={onSelectStudent}
                        />
                      </m.div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Floating React Bits Action Dock */}
      <Dock items={dockItems} />
    </div>
  );
}

export default StudentSchedule;
