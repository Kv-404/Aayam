import type { ExamEntry, ExamStudent } from "@shared/exams";
import { CalendarPlus, Download, ExternalLink, Hash, Layers, MapPin, Users } from "lucide-react";
import { Magnet, ShinyText, SpotlightCard } from "@/components/reactbits";
import { autoTone } from "@/lib/calendarTone";
import { downloadExamsIcs, examGoogleCalendarUrl, examOutlookCalendarUrl } from "@/lib/examCalendar";

export interface ExamCardProps {
  exam: ExamEntry;
  student: ExamStudent;
  phase?: "live" | "next" | "upcoming" | "past";
  onSelectStudent?: (studentId: string) => void;
}

function durationLabel(startMinutes: number, endMinutes: number): string {
  const diff = endMinutes - startMinutes;
  if (diff < 60) return `${diff} min`;
  const hours = Math.floor(diff / 60);
  const rem = diff % 60;
  return rem === 0 ? `${hours} hr${hours > 1 ? "s" : ""}` : `${hours}h ${rem}m`;
}

export function ExamCard({ exam, student, phase = "upcoming", onSelectStudent }: ExamCardProps) {
  const tone = autoTone(exam.subject);
  const toneVar = `var(--tone-${tone})`;
  const isLive = phase === "live";
  const isNext = phase === "next";
  const isPast = phase === "past";

  const googleUrl = examGoogleCalendarUrl(exam, student);
  const outlookUrl = examOutlookCalendarUrl(exam, student);

  return (
    <SpotlightCard
      spotlightColor={toneVar}
      data-testid="exam-card"
      className={`group transition-all duration-200 ${isPast ? "opacity-70" : ""} ${
        isLive ? "ring-1 ring-danger/50" : isNext ? "ring-1 ring-ring/50" : "hover:border-input"
      }`}
      style={{
        boxShadow: `inset 3.5px 0 0 ${toneVar}`,
      }}
    >
      <div className="flex flex-col gap-3 p-4 sm:p-5">
        {/* Top row: time, mode pill, status indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-meta font-semibold text-foreground tabular-nums">
              {exam.timeLabel}
            </span>
            <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
              {durationLabel(exam.startMinutes, exam.endMinutes)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isLive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-0.5 text-badge font-bold uppercase tracking-wider text-danger ring-1 ring-danger/35">
                <span className="size-1.5 rounded-full bg-danger animate-pulse" />
                Live Now
              </span>
            )}
            {isNext && (
              <span className="inline-flex items-center rounded-full border border-border bg-muted/80 px-2.5 py-0.5 text-badge font-bold uppercase tracking-wider">
                <ShinyText text="Next Up" speed={3} className="text-badge font-bold uppercase tracking-wider" />
              </span>
            )}
            {isPast && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-badge font-medium text-muted-foreground">
                Done
              </span>
            )}
            <span
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-badge font-bold text-foreground"
              style={{
                backgroundColor: `color-mix(in oklab, ${toneVar} 16%, transparent)`,
                border: `1px solid color-mix(in oklab, ${toneVar} 42%, transparent)`,
              }}
            >
              {exam.modeLabel}
            </span>
          </div>
        </div>

        {/* Subject heading + course code */}
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="text-title font-bold leading-snug text-foreground">{exam.subject}</h3>
          {exam.courseCode && (
            <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-[12px] text-muted-foreground tabular-nums">
              {exam.courseCode}
            </span>
          )}
        </div>

        {/* Metadata pills: panel, slot, classroom, seating batch / roll range */}
        <div className="flex flex-wrap items-center gap-2 text-meta">
          {exam.panel && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/55 px-2.5 py-1 font-medium text-foreground">
              <Layers className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{exam.panel}</span>
              {exam.examiner ? <span className="text-muted-foreground">· {exam.examiner}</span> : null}
            </span>
          )}

          {exam.groupNo && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/55 px-2.5 py-1 font-medium text-foreground">
              <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                {exam.groupNo}
                {exam.groupName ? ` · ${exam.groupName}` : ""}
              </span>
            </span>
          )}

          {exam.slotNo !== undefined && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-background/55 px-2.5 py-1 font-mono text-foreground tabular-nums">
              <Hash className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Slot {exam.slotNo}</span>
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
              exam.classroom
                ? "border-border bg-background/55 font-medium text-foreground"
                : "border-dashed border-border/80 bg-transparent text-muted-foreground"
            }`}
          >
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{exam.classroom ?? "Classroom TBA"}</span>
          </span>

          {exam.seatingBatch !== undefined && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/55 px-2.5 py-1 text-foreground tabular-nums">
              <span className="font-medium">Room Group {exam.seatingBatch}</span>
              {exam.roomStudentCount ? (
                <span className="text-muted-foreground">({exam.roomStudentCount} students)</span>
              ) : null}
            </span>
          )}
        </div>

        {/* Roll range allocation bar for Theory exams */}
        {exam.rollRange && (
          <div className="rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-meta text-muted-foreground">
            <span className="font-medium text-foreground">Roll allocation:</span>{" "}
            <span className="font-mono text-[12px] tabular-nums">{exam.rollRange}</span>
            {exam.roomStudentCount && exam.seatingBatch === undefined ? (
              <span className="ml-1.5">({exam.roomStudentCount} students)</span>
            ) : null}
          </div>
        )}

        {/* Teammates for IOT & Team Vivas */}
        {exam.teammates && exam.teammates.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-meta text-muted-foreground mr-1">Teammates:</span>
            {exam.teammates.map((tm) =>
              tm.studentId && onSelectStudent ? (
                <button
                  key={tm.studentId}
                  type="button"
                  onClick={() => onSelectStudent(tm.studentId!)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span>{tm.name}</span>
                  {tm.rollNumber ? (
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {tm.rollNumber.slice(-3)}
                    </span>
                  ) : null}
                </button>
              ) : (
                <span
                  key={tm.name}
                  className="inline-flex items-center rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[12px] text-foreground"
                >
                  {tm.name}
                </span>
              ),
            )}
          </div>
        )}

        {/* Calendar Export Row */}
        <div className="exam-no-print flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <span className="mr-auto text-[12px] font-medium text-muted-foreground">Add exam to calendar:</span>
          <Magnet padding={18} magnetStrength={7}>
            <a
              href={googleUrl}
              target="_blank"
              rel="noreferrer"
              data-testid="exam-add-google"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background/70 px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <CalendarPlus className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Google</span>
              <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
            </a>
          </Magnet>
          <Magnet padding={18} magnetStrength={7}>
            <a
              href={outlookUrl}
              target="_blank"
              rel="noreferrer"
              data-testid="exam-add-outlook"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background/70 px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <span>Outlook</span>
              <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
            </a>
          </Magnet>
          <Magnet padding={18} magnetStrength={7}>
            <button
              type="button"
              data-testid="exam-download-ics"
              onClick={() => downloadExamsIcs([exam], student)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background/70 px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Download className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>.ics</span>
            </button>
          </Magnet>
        </div>
      </div>
    </SpotlightCard>
  );
}

export default ExamCard;
