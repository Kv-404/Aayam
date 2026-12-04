import { googleStamp } from "@shared/calendar.ts";
import type { ExamEntry, ExamStudent } from "@shared/exams.ts";

const EXAM_TZ = "Asia/Kolkata";

function examTitle(entry: ExamEntry): string {
  return entry.courseCode
    ? `${entry.subject} (${entry.courseCode}) – ${entry.modeLabel}`
    : `${entry.subject} – ${entry.modeLabel}`;
}

function examDescription(entry: ExamEntry, student: ExamStudent): string {
  const lines = [
    `Student: ${student.name}${student.rollNumber ? ` (${student.rollNumber})` : ""}`,
    `Batch: ${student.batch} (${student.semester})`,
    `Mode: ${entry.modeLabel}`,
  ];
  if (entry.panel) lines.push(`Panel: ${entry.panel}`);
  if (entry.examiner) lines.push(`Examiner: ${entry.examiner}`);
  if (entry.classroom) lines.push(`Room: ${entry.classroom}`);
  if (entry.slotNo) lines.push(`Slot #${entry.slotNo}`);
  if (entry.groupNo || entry.groupName) {
    lines.push(`Team: ${[entry.groupNo, entry.groupName].filter(Boolean).join(" – ")}`);
  }
  if (entry.teammates && entry.teammates.length > 0) {
    lines.push(`Teammates: ${entry.teammates.map((t) => t.name).join(", ")}`);
  }
  return lines.join("\n");
}

function isoWithOffset(dateIso: string, minutes: number): string {
  const hrs = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mins = String(minutes % 60).padStart(2, "0");
  return `${dateIso}T${hrs}:${mins}:00+05:30`;
}

export function examGoogleCalendarUrl(entry: ExamEntry, student: ExamStudent): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: examTitle(entry),
    dates: `${googleStamp(entry.date, entry.startMinutes, EXAM_TZ)}/${googleStamp(entry.date, entry.endMinutes, EXAM_TZ)}`,
    ctz: EXAM_TZ,
    details: examDescription(entry, student),
  });
  if (entry.classroom) params.set("location", `Classroom ${entry.classroom}`);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function examOutlookCalendarUrl(entry: ExamEntry, student: ExamStudent): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: examTitle(entry),
    startdt: isoWithOffset(entry.date, entry.startMinutes),
    enddt: isoWithOffset(entry.date, entry.endMinutes),
    body: examDescription(entry, student),
  });
  if (entry.classroom) params.set("location", `Classroom ${entry.classroom}`);
  return `https://outlook.live.com/calendar/0/action/compose?${params.toString()}`;
}

export function examShareText(student: ExamStudent): string {
  const header = `${student.name}${student.rollNumber ? ` · ${student.rollNumber}` : ""} (${student.batch} ${student.semester})`;
  const lines = student.exams.map((e) => {
    const place = [e.classroom ? `Room ${e.classroom}` : "", e.panel ? `Panel ${e.panel}` : ""].filter(Boolean).join(", ");
    return `${e.date} · ${e.timeLabel} · ${e.subject} [${e.modeLabel}]${place ? ` · ${place}` : ""}`;
  });
  return [header, "", ...lines].join("\n");
}
