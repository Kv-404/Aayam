import { GraduationCap, Settings, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { AayamLogo } from "@/components/AayamLogo";
import { EXAM_URL } from "@/components/dashboard/SettingsSheet";

/**
 * Sticky top bar. Phone: logo, cohort or scope menu, Search; the Now line (or the weekday picker in Day view)
 * runs full width under it. From `lg` it is one line: menu, Now line or days, the view segment, Search, Settings.
 * Between `sm` and `lg` the Now line or days drop to a slim second row.
 */
export function Header({
  scopeMenu,
  status,
  segment,
  search,
  examMode,
  settingsOpen,
  onSettings,
  onHome,
  onAdmin,
  adminOpen = false,
  onOpenExams,
}: {
  scopeMenu: ReactNode;
  /** The Now or Next line, or the weekday picker in Day view. */
  status: ReactNode;
  segment: ReactNode;
  search: ReactNode;
  examMode: boolean;
  settingsOpen: boolean;
  onSettings: () => void;
  onHome: () => void;
  /** Set only for an admin: shows the Admin button. */
  onAdmin?: () => void;
  adminOpen?: boolean;
  onOpenExams?: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md short:relative">
      <div className="flex flex-col gap-1.5 px-2 py-1.5 sm:gap-2 sm:px-5 sm:py-2">
        <div className="flex w-full min-w-0 items-center gap-1 sm:gap-2">
          <a
            href="/"
            onClick={(event) => {
              event.preventDefault();
              onHome();
            }}
            title="Aayam home"
            aria-label="Aayam home"
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg px-1 text-foreground/80 transition-colors hover:bg-muted hover:text-foreground sm:h-10"
          >
            <AayamLogo size={16} className="sm:scale-110 sm:origin-left" />
          </a>
          <div className="flex min-w-0 flex-1 items-center lg:flex-none">{scopeMenu}</div>

          <div className="hidden min-w-0 flex-1 items-center justify-center px-3 lg:flex">{status}</div>

          <div className="relative z-30 ml-auto flex shrink-0 items-center gap-1">
            <div className="hidden sm:block">{segment}</div>
            <a
              href={EXAM_URL}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && onOpenExams) {
                  event.preventDefault();
                  onOpenExams();
                }
              }}
              data-testid="exam-chip"
              aria-label="Exam timetable"
              title="Exam timetable"
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-meta font-semibold transition-colors sm:min-h-9 ${
                examMode
                  ? "bg-danger-soft text-danger ring-1 ring-danger/40 hover:bg-danger/20"
                  : "border border-border bg-card/70 text-foreground hover:bg-muted"
              }`}
            >
              <GraduationCap className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden xs:inline">Exams</span>
            </a>
            {search}
            {onAdmin && (
              <button
                type="button"
                aria-label="Admin"
                title="Admin"
                aria-expanded={adminOpen}
                aria-haspopup="dialog"
                data-testid="admin-button"
                onClick={onAdmin}
                className={`inline-flex size-11 items-center justify-center rounded-lg sm:size-10 ${
                  adminOpen ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="Settings"
              title="Settings"
              aria-expanded={settingsOpen}
              aria-haspopup="dialog"
              data-testid="appearance-button"
              onClick={onSettings}
              className={`hidden size-10 items-center justify-center rounded-lg sm:inline-flex ${
                settingsOpen ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Settings className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex w-full min-w-0 items-center px-1 lg:hidden">{status}</div>
      </div>
    </header>
  );
}
