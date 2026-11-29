import type { PublicLecture } from "@shared/types";
import { cohortLabel } from "@shared/cohort";
import { LectureRoom } from "@/components/MeetLink";
import type { MeetAction } from "@/lib/prefs";
import { formatCompactRange } from "@/lib/time";
import { slotPhase } from "@/lib/view";

/** Now or Next: one truncated line with the subject, time and room. */
export function HeaderStatus({
  lecture,
  today,
  minutes,
  showCohort,
  meet,
  clockLabel,
  emptyNote,
}: {
  lecture: PublicLecture | undefined;
  today: string;
  minutes: number;
  showCohort: boolean;
  meet: MeetAction;
  clockLabel: string;
  emptyNote: string;
}) {
  if (!lecture) {
    return (
      <div className="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border/40 bg-muted/20 px-2.5 py-1 text-meta text-muted-foreground">
        <span className="truncate tabular-nums">{clockLabel}</span>
        {emptyNote && <span className="truncate">{emptyNote}</span>}
      </div>
    );
  }
  const live = slotPhase(lecture, today, minutes) === "now";
  const range = formatCompactRange(lecture.startLabel, lecture.endLabel);
  const when = lecture.date && lecture.date !== today ? `${lecture.weekday.slice(0, 3)} ${range}` : range;
  return (
    <div
      data-testid={live ? "now-banner" : "next-banner"}
      className="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border/50 bg-muted/30 px-2.5 py-1 text-meta transition-colors"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-badge ${
            live ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground"
          }`}
        >
          {live && <span className="size-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" aria-hidden="true" />}
          {live ? "Now" : "Next"}
        </span>
        <span className="min-w-0 truncate font-medium text-foreground">{lecture.subject}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
        {showCohort && <span className="hidden xs:inline">{cohortLabel(lecture.division)} ·</span>}
        <span className="tabular-nums">{when}</span>
        {lecture.room && <LectureRoom room={lecture.room} action={meet} variant="inline" />}
      </div>
    </div>
  );
}
