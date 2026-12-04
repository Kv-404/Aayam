import type { ExamEntry, ExamStudent } from "@shared/exams";
import { CalendarPlus, Download, ExternalLink, Hash, Layers, MapPin, Users } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { ExamCard } from "@/components/exams/ExamCard";
import { ShinyText, SpotlightCard } from "@/components/reactbits";
import { autoTone } from "@/lib/calendarTone";
import { downloadExamsIcs, examGoogleCalendarUrl, examOutlookCalendarUrl } from "@/lib/examCalendar";

export interface ExamViewProps {
  exams: ExamEntry[];
  student: ExamStudent;
  istDate: string;
  istMinutes: number;
  liveId?: string;
  nextId?: string;
  onSelectStudent: (studentId: string) => void;
}

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function examPhase(
  exam: ExamEntry,
  istDate: string,
  istMinutes: number,
  liveId?: string,
  nextId?: string,
): "live" | "next" | "upcoming" | "past" {
  if (exam.id === liveId) return "live";
  if (exam.id === nextId) return "next";
  if (exam.date < istDate || (exam.date === istDate && exam.endMinutes <= istMinutes)) return "past";
  return "upcoming";
}

function addDaysIso(iso: string, delta: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function mondayOfWeek(iso: string): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDaysIso(iso, offset);
}

function sundayOfWeek(iso: string): string {
  return addDaysIso(mondayOfWeek(iso), 6);
}

function shortDateParts(iso: string): { day: number; month: string } {
  const [, m, d] = iso.split("-").map(Number);
  return { day: d ?? 1, month: MONTHS_SHORT[(m ?? 1) - 1] ?? "" };
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function relativeBadge(dateIso: string, todayIso: string): string | null {
  const diff = daysBetweenIso(todayIso, dateIso);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1) return `In ${diff}d`;
  return "Done";
}

/** Monthly / multi-week calendar grid with clickable days + selected day details below. */
export function ExamCalendarView({
  exams,
  student,
  istDate,
  istMinutes,
  liveId,
  nextId,
  onSelectStudent,
}: ExamViewProps) {
  const byDate = useMemo(() => {
    const map = new Map<string, ExamEntry[]>();
    for (const exam of exams) {
      const list = map.get(exam.date) ?? [];
      list.push(exam);
      map.set(exam.date, list);
    }
    return map;
  }, [exams]);

  const calendarDays = useMemo(() => {
    if (exams.length === 0) return [];
    const sortedDates = [...byDate.keys()].sort();
    const start = mondayOfWeek(sortedDates[0]!);
    const end = sundayOfWeek(sortedDates[sortedDates.length - 1]!);
    const days: string[] = [];
    for (let cursor = start; cursor <= end; cursor = addDaysIso(cursor, 1)) {
      days.push(cursor);
    }
    return days;
  }, [byDate, exams.length]);

  const defaultSelected = useMemo(() => {
    const preferred = exams.find((e) => e.id === liveId || e.id === nextId);
    return preferred?.date ?? exams[0]?.date ?? "";
  }, [exams, liveId, nextId]);

  const [selectedDate, setSelectedDate] = useState(defaultSelected);

  useEffect(() => {
    if (!selectedDate || !byDate.has(selectedDate)) {
      setSelectedDate(defaultSelected);
    }
  }, [selectedDate, byDate, defaultSelected]);

  const selectedExams = selectedDate ? (byDate.get(selectedDate) ?? []) : [];
  const rangeLabel = useMemo(() => {
    const dates = [...byDate.keys()].sort();
    if (dates.length === 0) return "";
    const first = shortDateParts(dates[0]!);
    const last = shortDateParts(dates[dates.length - 1]!);
    return first.month === last.month ? `${first.month} 2026` : `${first.month} – ${last.month} 2026`;
  }, [byDate]);

  return (
    <div className="space-y-5" data-testid="exam-calendar-view">
      <SpotlightCard spotlightColor="var(--tone-peacock)" className="p-3 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-card-title font-bold text-foreground">{rangeLabel}</p>
          <p className="text-[12px] text-muted-foreground">Tap any shaded date to inspect slots</p>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {WEEKDAY_HEADERS.map((wd) => (
            <div
              key={wd}
              className="pb-1 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
            >
              {wd}
            </div>
          ))}

          {calendarDays.map((iso) => {
            const list = byDate.get(iso) ?? [];
            const hasExams = list.length > 0;
            const active = selectedDate === iso;
            const isToday = iso === istDate;
            const { day, month } = shortDateParts(iso);
            const showMonth = day === 1 || iso === calendarDays[0];

            return (
              <button
                key={iso}
                type="button"
                disabled={!hasExams}
                data-testid={hasExams ? `cal-day-${iso}` : undefined}
                aria-pressed={hasExams ? active : undefined}
                aria-label={hasExams ? `${day} ${month}, ${list.length} exams` : `${day} ${month}, no exams`}
                onClick={() => hasExams && setSelectedDate(iso)}
                className={`flex min-h-14 flex-col justify-between rounded-xl border p-1.5 text-left transition-all sm:min-h-24 sm:p-2 ${
                  hasExams
                    ? active
                      ? "cursor-pointer border-foreground bg-muted/80 ring-1 ring-foreground/60"
                      : "cursor-pointer border-border bg-background/60 hover:border-input hover:bg-muted/50"
                    : "cursor-default border-border/35 bg-transparent opacity-45"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-mono text-[12px] font-semibold tabular-nums ${
                      isToday ? "text-danger" : hasExams ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {day}
                    {showMonth ? <span className="hidden sm:inline font-sans font-normal text-muted-foreground"> {month}</span> : null}
                  </span>
                  {hasExams && (
                    <span className="hidden rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground tabular-nums sm:inline">
                      {list.length}
                    </span>
                  )}
                </div>

                {/* Compact dots on small screens; rich subject strips on sm+ */}
                {hasExams ? (
                  <>
                    <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                      {list.slice(0, 4).map((e) => (
                        <span
                          key={e.id}
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: `var(--tone-${autoTone(e.subject)})` }}
                        />
                      ))}
                    </div>
                    <div className="mt-1.5 hidden w-full space-y-1 sm:block">
                      {list.slice(0, 2).map((e) => {
                        const toneVar = `var(--tone-${autoTone(e.subject)})`;
                        return (
                          <div
                            key={e.id}
                            className="truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium text-foreground"
                            style={{
                              backgroundColor: `color-mix(in oklab, ${toneVar} 16%, transparent)`,
                              boxShadow: `inset 2.5px 0 0 ${toneVar}`,
                            }}
                          >
                            {e.subject}
                          </div>
                        );
                      })}
                      {list.length > 2 && (
                        <p className="px-1 text-[10px] font-medium text-muted-foreground">+{list.length - 2} more</p>
                      )}
                    </div>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      </SpotlightCard>

      {selectedExams.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-border/70 pb-2">
            <h3 className="text-title font-bold text-foreground tabular-nums">{selectedExams[0]!.dayLabel}</h3>
            <span className="text-meta text-muted-foreground tabular-nums">
              {selectedExams.length} {selectedExams.length === 1 ? "exam" : "exams"}
            </span>
          </div>
          <div className="grid gap-3">
            {selectedExams.map((exam) => (
              <ExamCard
                key={exam.id}
                exam={exam}
                student={student}
                phase={examPhase(exam, istDate, istMinutes, liveId, nextId)}
                onSelectStudent={onSelectStudent}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Dense scannable table view across all filtered exam slots. */
export function ExamTableView({ exams, student, istDate, istMinutes, liveId, nextId }: ExamViewProps) {
  return (
    <SpotlightCard spotlightColor="var(--tone-sage)" className="overflow-hidden p-0" data-testid="exam-table-view">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-collapse text-left">
          <thead>
            <tr className="border-b border-border/80 bg-muted/40 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3">Date &amp; Time</th>
              <th className="px-4 py-3">Subject</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3">Panel / Slot</th>
              <th className="px-4 py-3">Classroom</th>
              <th className="exam-no-print px-4 py-3 text-right">Calendar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-meta">
            {exams.map((exam) => {
              const toneVar = `var(--tone-${autoTone(exam.subject)})`;
              const phase = examPhase(exam, istDate, istMinutes, liveId, nextId);
              const badge = phase === "live" ? "Live Now" : phase === "next" ? "Next Up" : phase === "past" ? "Done" : null;
              return (
                <tr
                  key={exam.id}
                  data-testid="exam-table-row"
                  className={`transition-colors hover:bg-muted/35 ${phase === "past" ? "opacity-65" : ""}`}
                >
                  <td className="px-4 py-3.5 align-top whitespace-nowrap">
                    <div className="font-semibold text-foreground tabular-nums">{exam.dayLabel}</div>
                    <div className="mt-0.5 font-mono text-[12px] text-muted-foreground tabular-nums">{exam.timeLabel}</div>
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <div className="flex items-start gap-2">
                      <span
                        className="mt-1.5 size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: toneVar }}
                      />
                      <div>
                        <div className="font-semibold text-foreground">{exam.subject}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {exam.courseCode && (
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{exam.courseCode}</span>
                          )}
                          {badge && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                phase === "live"
                                  ? "bg-danger-soft text-danger"
                                  : phase === "next"
                                    ? "border border-border bg-muted text-foreground"
                                    : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {badge}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 align-top whitespace-nowrap">
                    <span
                      className="inline-flex rounded-full px-2.5 py-0.5 text-badge font-bold text-foreground"
                      style={{
                        backgroundColor: `color-mix(in oklab, ${toneVar} 16%, transparent)`,
                        border: `1px solid color-mix(in oklab, ${toneVar} 42%, transparent)`,
                      }}
                    >
                      {exam.modeLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 align-top text-foreground">
                    {exam.panel || exam.groupNo || exam.slotNo !== undefined ? (
                      <div className="space-y-0.5">
                        {exam.panel && <div className="font-medium">{exam.panel}</div>}
                        {exam.groupNo && <div className="font-medium">{exam.groupNo}</div>}
                        {exam.slotNo !== undefined && (
                          <div className="font-mono text-[12px] text-muted-foreground tabular-nums">Slot #{exam.slotNo}</div>
                        )}
                      </div>
                    ) : exam.seatingBatch !== undefined ? (
                      <span className="text-muted-foreground">Room Group {exam.seatingBatch}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-top whitespace-nowrap">
                    <span className={exam.classroom ? "font-medium text-foreground" : "text-muted-foreground"}>
                      {exam.classroom ?? "TBA"}
                    </span>
                  </td>
                  <td className="exam-no-print px-4 py-3.5 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <a
                        href={examGoogleCalendarUrl(exam, student)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        <CalendarPlus className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>Google</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadExamsIcs([exam], student)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        <Download className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>.ics</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SpotlightCard>
  );
}

/** Grouped by subject so students can see Viva + Theory + IOT for each course side by side. */
export function ExamSubjectView({
  exams,
  student,
  istDate,
  istMinutes,
  liveId,
  nextId,
  onSelectStudent,
}: ExamViewProps) {
  const reduce = useReducedMotion();

  const subjectGroups = useMemo(() => {
    const map = new Map<string, { subject: string; courseCode?: string; exams: ExamEntry[] }>();
    for (const exam of exams) {
      const key = exam.subject.trim().toLowerCase();
      const existing = map.get(key) ?? {
        subject: exam.subject,
        courseCode: exam.courseCode,
        exams: [],
      };
      if (!existing.courseCode && exam.courseCode) existing.courseCode = exam.courseCode;
      existing.exams.push(exam);
      map.set(key, existing);
    }
    return [...map.values()].sort((a, b) => {
      const fa = a.exams[0];
      const fb = b.exams[0];
      if (!fa || !fb) return 0;
      return fa.date.localeCompare(fb.date) || fa.startMinutes - fb.startMinutes;
    });
  }, [exams]);

  return (
    <div className="space-y-4" data-testid="exam-subject-view">
      {subjectGroups.map((group, idx) => {
        const toneVar = `var(--tone-${autoTone(group.subject)})`;
        return (
          <m.div
            key={group.subject}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0 : 0.22, delay: reduce ? 0 : Math.min(idx * 0.04, 0.16) }}
          >
            <SpotlightCard
              spotlightColor={toneVar}
              className="p-4 sm:p-5"
              style={{ boxShadow: `inset 3.5px 0 0 ${toneVar}` }}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="text-title font-bold text-foreground">{group.subject}</h3>
                  {group.courseCode && (
                    <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                      {group.courseCode}
                    </span>
                  )}
                </div>
                <span className="rounded-full border border-border bg-muted/70 px-2.5 py-0.5 text-badge font-bold text-foreground tabular-nums">
                  {group.exams.length} {group.exams.length === 1 ? "component" : "components"}
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {group.exams.map((exam) => {
                  const phase = examPhase(exam, istDate, istMinutes, liveId, nextId);
                  const rel = relativeBadge(exam.date, istDate);
                  return (
                    <div
                      key={exam.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl border border-border/80 bg-background/55 p-3.5 ${
                        phase === "past" ? "opacity-70" : ""
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-badge font-bold text-foreground"
                            style={{
                              backgroundColor: `color-mix(in oklab, ${toneVar} 16%, transparent)`,
                              border: `1px solid color-mix(in oklab, ${toneVar} 42%, transparent)`,
                            }}
                          >
                            {exam.modeLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {phase === "live" && (
                              <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-bold uppercase text-danger">
                                Live Now
                              </span>
                            )}
                            {phase === "next" && (
                              <span className="rounded-full border border-border bg-muted/80 px-2 py-0.5 text-[10px] font-bold uppercase">
                                <ShinyText text="Next Up" speed={3} className="text-[10px] font-bold uppercase" />
                              </span>
                            )}
                            {rel && phase !== "live" && phase !== "next" && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                {rel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <div className="font-semibold text-foreground tabular-nums">{exam.dayLabel}</div>
                          <div className="font-mono text-meta text-muted-foreground tabular-nums">{exam.timeLabel}</div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                          {exam.panel && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card/70 px-2 py-0.5 font-medium text-foreground">
                              <Layers className="size-3 text-muted-foreground" aria-hidden="true" />
                              <span>{exam.panel}</span>
                            </span>
                          )}
                          {exam.slotNo !== undefined && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card/70 px-2 py-0.5 font-mono text-foreground tabular-nums">
                              <Hash className="size-3 text-muted-foreground" aria-hidden="true" />
                              <span>Slot {exam.slotNo}</span>
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card/70 px-2 py-0.5 text-foreground">
                            <MapPin className="size-3 text-muted-foreground" aria-hidden="true" />
                            <span>{exam.classroom ?? "Classroom TBA"}</span>
                          </span>
                          {exam.groupNo && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card/70 px-2 py-0.5 text-foreground">
                              <Users className="size-3 text-muted-foreground" aria-hidden="true" />
                              <span>{exam.groupNo}</span>
                            </span>
                          )}
                        </div>

                        {exam.teammates && exam.teammates.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {exam.teammates.map((tm) =>
                              tm.studentId ? (
                                <button
                                  key={tm.studentId}
                                  type="button"
                                  onClick={() => onSelectStudent(tm.studentId!)}
                                  className="cursor-pointer rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                                >
                                  {tm.name}
                                </button>
                              ) : (
                                <span
                                  key={tm.name}
                                  className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
                                >
                                  {tm.name}
                                </span>
                              ),
                            )}
                          </div>
                        )}
                      </div>

                      <div className="exam-no-print flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2.5 text-[12px]">
                        <a
                          href={examGoogleCalendarUrl(exam, student)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-card/70 px-2.5 py-1 font-medium text-foreground hover:bg-muted"
                        >
                          <CalendarPlus className="size-3 text-muted-foreground" aria-hidden="true" />
                          <span>Google</span>
                        </a>
                        <a
                          href={examOutlookCalendarUrl(exam, student)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-card/70 px-2.5 py-1 font-medium text-foreground hover:bg-muted"
                        >
                          <span>Outlook</span>
                          <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          onClick={() => downloadExamsIcs([exam], student)}
                          className="ml-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card/70 px-2.5 py-1 font-medium text-foreground hover:bg-muted"
                        >
                          <Download className="size-3 text-muted-foreground" aria-hidden="true" />
                          <span>.ics</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SpotlightCard>
          </m.div>
        );
      })}
    </div>
  );
}
