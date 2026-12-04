import { googleStamp } from "@shared/calendar";
import type { ExamEntry, ExamStudent } from "@shared/exams";

const EXAM_TIMEZONE = "Asia/Kolkata";

export function examEventTitle(exam: ExamEntry): string {
  if (exam.mode === "iot") return `${exam.subject} (${exam.groupNo ?? "IOT"})`;
  if (exam.mode === "theory_mcq") return `${exam.subject} · Theory (MCQ)`;
  if (exam.mode === "theory") return `${exam.subject} · Theory Exam`;
  return `${exam.subject} · ${exam.modeLabel}`;
}

export function examEventLocation(exam: ExamEntry): string {
  if (exam.classroom) return `${exam.classroom} · ITM Skills University`;
  if (exam.panel) return `${exam.panel} · ITM Skills University`;
  return "ITM Skills University";
}

export function examEventDetails(exam: ExamEntry, student: ExamStudent): string {
  const lines = [
    `Student: ${student.name}${student.rollNumber ? ` (${student.rollNumber})` : ""}`,
    `Batch: ${student.batch} · ${student.semester}${student.track ? ` · ${student.track}` : ""}`,
    `Mode: ${exam.modeLabel}`,
    exam.courseCode ? `Course Code: ${exam.courseCode}` : "",
    exam.panel ? `Panel: ${exam.panel}` : "",
    exam.slotNo !== undefined ? `Slot No: #${exam.slotNo}` : "",
    exam.examiner ? `Examiner: ${exam.examiner}` : "",
    exam.classroom ? `Classroom: ${exam.classroom}` : "Classroom: To be announced",
    exam.groupNo ? `Group: ${exam.groupNo}${exam.groupName ? ` — ${exam.groupName}` : ""}` : "",
    exam.seatingBatch !== undefined ? `Seating Group: Room Group ${exam.seatingBatch}` : "",
    exam.rollRange ? `Roll Range: ${exam.rollRange}${exam.roomStudentCount ? ` (${exam.roomStudentCount} students)` : ""}` : "",
    exam.teammates && exam.teammates.length > 0
      ? `Teammates: ${exam.teammates.map((t) => (t.rollNumber ? `${t.name} (${t.rollNumber})` : t.name)).join(", ")}`
      : "",
    `Source Tab: ${exam.sourceSheet}`,
  ];
  return lines.filter(Boolean).join("\n");
}

export function examGoogleCalendarUrl(exam: ExamEntry, student: ExamStudent): string {
  const start = googleStamp(exam.date, exam.startMinutes, EXAM_TIMEZONE);
  const end = googleStamp(exam.date, exam.endMinutes, EXAM_TIMEZONE);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: examEventTitle(exam),
    dates: `${start}/${end}`,
    ctz: EXAM_TIMEZONE,
    location: examEventLocation(exam),
    details: examEventDetails(exam, student),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function isoOffsetStamp(dateIso: string, minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const min = minutes % 60;
  return `${dateIso}T${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}:00+05:30`;
}

export function examOutlookCalendarUrl(exam: ExamEntry, student: ExamStudent): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    startdt: isoOffsetStamp(exam.date, exam.startMinutes),
    enddt: isoOffsetStamp(exam.date, exam.endMinutes),
    subject: examEventTitle(exam),
    location: examEventLocation(exam),
    body: examEventDetails(exam, student),
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

export function examsToIcs(exams: ExamEntry[], student: ExamStudent): string {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const calName = `${student.name} — Aayam Exams`;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Aayam//Exam Portal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(calName)}`,
    `X-WR-TIMEZONE:${EXAM_TIMEZONE}`,
  ];

  for (const exam of exams) {
    const dtStart = googleStamp(exam.date, exam.startMinutes, EXAM_TIMEZONE);
    const dtEnd = googleStamp(exam.date, exam.endMinutes, EXAM_TIMEZONE);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${icsEscape(exam.id)}@aayam-exams`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${icsEscape(examEventTitle(exam))}`,
      `LOCATION:${icsEscape(examEventLocation(exam))}`,
      `DESCRIPTION:${icsEscape(examEventDetails(exam, student))}`,
      "STATUS:CONFIRMED",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(`${exam.subject} starts in 30 minutes`)}`,
      "TRIGGER:-PT30M",
      "END:VALARM",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(`${exam.subject} starts in 10 minutes`)}`,
      "TRIGGER:-PT10M",
      "END:VALARM",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function downloadExamsIcs(exams: ExamEntry[], student: ExamStudent, filename?: string): void {
  if (typeof window === "undefined" || exams.length === 0) return;
  const content = examsToIcs(exams, student);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeName = student.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  anchor.href = url;
  anchor.download = filename ?? `aayam-exams-${safeName || "schedule"}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
