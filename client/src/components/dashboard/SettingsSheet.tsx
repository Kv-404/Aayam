import { CalendarPlus, ChevronDown, Download, FileSpreadsheet, GraduationCap, LogOut, RefreshCw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ColorEditor } from "@/components/ColorEditor";
import { About } from "@/components/dashboard/About";
import { Sheet } from "@/components/dashboard/Sheet";
import { appleWeekCalendarUrl, calendarFeedUrl, googleWeekCalendarUrl, outlookWeekCalendarUrl } from "@/lib/calendar";
import { themes, type MeetAction, type ThemeId, type ViewerRole } from "@/lib/prefs";

export const EXAM_URL = "/exams";

const rowClass = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-body transition-colors hover:bg-muted disabled:opacity-45";

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="border-t border-border pt-4 pb-4 first:border-t-0 first:pt-1">
      <h3 id={id} className="px-3 pb-2 text-title">{title}</h3>
      {children}
    </section>
  );
}

function SwitchRow({ title, note, on, onChange, testId }: { title: string; note?: string; on: boolean; onChange: (on: boolean) => void; testId: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} onClick={() => onChange(!on)} className={`${rowClass} justify-between py-2`}>
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        {note ? <span className="mt-0.5 block text-meta text-muted-foreground">{note}</span> : null}
      </span>
      <span className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors ${on ? "border-foreground bg-foreground" : "border-input bg-transparent"}`} aria-hidden="true">
        <span className={`absolute top-0.5 size-[18px] rounded-full transition-[left] motion-reduce:transition-none ${on ? "left-[18px] bg-background" : "left-0.5 bg-muted-foreground"}`} />
      </span>
    </button>
  );
}

function CalendarRows({ scope, label }: { scope: { division?: string; faculty?: string }; label: string }) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const feed = calendarFeedUrl(scope, false, true);
  const file = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "timetable"}.ics`;

  async function addToCalendar(url: string) {
    try {
      await navigator.clipboard.writeText(feed);
      setNotice("The calendar link is copied. Paste it if the calendar does not ask for it.");
    } catch {
      setNotice(feed);
    }
    window.open(url, "_blank", "noopener");
  }

  const option = `${rowClass} pl-10`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="calendar-options"
        aria-label={`Add ${label}'s week to a calendar`}
        data-testid="calendar-week"
        onClick={() => setOpen((current) => !current)}
        className={rowClass}
      >
        <CalendarPlus className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="flex-1">Add to calendar</span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div id="calendar-options" className="grid">
          <a data-testid="calendar-download" href={calendarFeedUrl(scope, true)} download={file} className={option}>
            <Download className="size-4 text-muted-foreground" aria-hidden="true" />
            Download the week
          </a>
          <button type="button" data-testid="calendar-google" onClick={() => void addToCalendar(googleWeekCalendarUrl(scope))} className={option}>
            Google Calendar
          </button>
          <a data-testid="calendar-apple" href={appleWeekCalendarUrl(scope)} className={option}>
            Apple Calendar
          </a>
          <a data-testid="calendar-outlook" href={outlookWeekCalendarUrl(scope, label)} target="_blank" rel="noreferrer" className={option}>
            Outlook
          </a>
          <button type="button" data-testid="calendar-proton" onClick={() => void addToCalendar("https://calendar.proton.me")} className={option}>
            Proton Calendar
          </button>
          {notice ? <p role="status" className="break-all px-3 pt-1 pl-10 text-meta text-muted-foreground">{notice}</p> : null}
        </div>
      )}
    </div>
  );
}

export function SettingsSheet({
  open,
  onClose,
  role,
  who,
  theme,
  colors,
  bold,
  meet,
  subjects,
  notifications,
  sheetUrl,
  pending,
  updated,
  syncError,
  examMode,
  calendarScope,
  calendarLabel,
  onTheme,
  onColors,
  onBold,
  onMeet,
  onNotifications,
  onRefresh,
  onStudentLogout,
  onFacultyLogout,
  onOpenExams,
}: {
  open: boolean;
  onClose: () => void;
  role: ViewerRole;
  /** Student: cohort and batch. Teacher: name and email (empty for a code sign-in). */
  who: { name: string; detail: string };
  theme: ThemeId;
  colors: boolean;
  bold: boolean;
  meet: MeetAction;
  subjects: string[];
  notifications: boolean;
  sheetUrl: string;
  pending: boolean;
  /** "Timetable synced 4 min ago". */
  updated: string;
  syncError?: string;
  examMode: boolean;
  calendarScope: { division?: string; faculty?: string };
  calendarLabel: string;
  onTheme: (theme: ThemeId) => void;
  onColors: (on: boolean) => void;
  onBold: (on: boolean) => void;
  onMeet: (action: MeetAction) => void;
  onNotifications: (on: boolean) => void;
  onRefresh: () => void;
  onStudentLogout: () => void;
  onFacultyLogout: () => void;
  onOpenExams?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Settings" testId="settings-sheet">
      <Section title="You">
        <div className="px-3 pb-2">
          <p className="text-body font-bold">{who.name}</p>
          <p className="text-meta text-muted-foreground">{who.detail}</p>
        </div>
        {role === "student" ? (
          <button
            type="button"
            data-testid="student-logout"
            onClick={() => {
              onClose();
              onStudentLogout();
            }}
            className={rowClass}
          >
            <LogOut className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Change batch</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="faculty-logout"
            onClick={() => {
              onClose();
              onFacultyLogout();
            }}
            className={rowClass}
          >
            <LogOut className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        )}
      </Section>

      <Section title="Appearance">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2 px-1 pb-2">
          {themes.map((item) => {
            const selected = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onTheme(item.id)}
                className={`flex min-h-11 flex-col items-start gap-1.5 rounded-2xl border px-3 py-2.5 text-left transition-colors ${
                  selected ? "border-transparent bg-foreground text-background" : "border-border hover:bg-muted"
                }`}
              >
                <span className="flex gap-1" aria-hidden="true">
                  {item.swatch.map((color) => (
                    <span key={color} className="size-3 rounded-full border border-black/10" style={{ background: color }} />
                  ))}
                </span>
                <span className="text-body font-semibold">{item.name}</span>
                <span className={`text-meta ${selected ? "text-background/80" : "text-muted-foreground"}`}>{item.blurb}</span>
              </button>
            );
          })}
        </div>
        <SwitchRow title="Class colours" note={colors ? "Each class has its own colour" : "Plain timetable"} on={colors} onChange={onColors} testId="colors-toggle" />
        {colors && <SwitchRow title="Bold colours" on={bold} onChange={onBold} testId="bold-toggle" />}
        {colors && (
          <div className="px-3 pt-2">
            <ColorEditor theme={theme} subjects={subjects} />
          </div>
        )}
      </Section>

      <Section title="Notifications">
        <SwitchRow
          title="Notifications"
          note="Changes to your classes, and a reminder 10 and 5 minutes before each class."
          on={notifications}
          onChange={onNotifications}
          testId="notify-toggle"
        />
      </Section>

      <Section title="Timetable">
        <CalendarRows scope={calendarScope} label={calendarLabel} />
        {sheetUrl && (
          <a href={sheetUrl} target="_blank" rel="noreferrer" data-testid="open-sheet" className={rowClass}>
            <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Open the sheet</span>
          </a>
        )}
        <button type="button" data-testid="refresh-button" disabled={pending} aria-busy={pending} onClick={onRefresh} className={`${rowClass} py-2`}>
          <RefreshCw className={`size-5 shrink-0 text-muted-foreground ${pending ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block">{pending ? "Refreshing…" : "Refresh now"}</span>
            <span className="block text-meta text-muted-foreground tabular-nums">{updated}</span>
          </span>
        </button>
        <a
          href={EXAM_URL}
          onClick={(event) => {
            if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && onOpenExams) {
              event.preventDefault();
              onClose();
              onOpenExams();
            }
          }}
          data-testid="exam-schedule"
          data-exam-mode={examMode ? "on" : "off"}
          className={`${rowClass} ${examMode ? "text-danger" : ""}`}
        >
          <GraduationCap className={`size-5 shrink-0 ${examMode ? "text-danger" : "text-muted-foreground"}`} aria-hidden="true" />
          <span>Exam timetable</span>
        </a>
        <div className="px-3 pt-3">
          <p id="meet-choice" className="pb-2 text-body font-medium">Google Meet links</p>
          <div role="radiogroup" aria-labelledby="meet-choice" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            {([
              { id: "open", label: "Open" },
              { id: "copy", label: "Copy" },
            ] as const).map((option) => {
              const selected = meet === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`meet-${option.id}`}
                  onClick={() => onMeet(option.id)}
                  className={`min-h-10 rounded-lg text-body font-medium transition-colors ${selected ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section title="About">
        <About synced={updated} error={syncError} onNavigate={onClose} />
      </Section>
    </Sheet>
  );
}
