import type { MouseEvent } from "react";
import { DatabaseStatus } from "@/components/DatabaseStatus";
import { ANDROID_APP_URL } from "@/lib/appPrompt";

function openPage(event: MouseEvent<HTMLAnchorElement>, path: string) {
  event.preventDefault();
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const link = "underline-offset-4 hover:text-foreground hover:underline";

// One thin full-width row for the gate, setup, and a wide timetable (a phone timetable has this in Settings, About).
// The database line shows only when the database cannot be reached.
export function SiteFooter({ status = true, credits = true, className = "" }: { status?: boolean; credits?: boolean; className?: string }) {
  const split = status || credits;
  return (
    <footer className={`flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-border/40 py-3 text-meta text-muted-foreground ${split ? "sm:justify-between" : ""} ${className}`}>
      {split ? (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {status ? <DatabaseStatus plain errorOnly /> : null}
          {credits ? (
            <p>
              Made by{" "}
              <a href="https://kv404.dev" target="_blank" rel="noopener noreferrer" className={`font-medium text-foreground ${link}`}>
                Kv
              </a>
              <span className="text-muted-foreground/75"> · thanks Neel &amp; Somyajeet</span>
            </p>
          ) : null}
        </div>
      ) : null}
      <nav aria-label="Links" className="flex items-center gap-3">
        <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer" className={`font-medium text-foreground ${link}`}>
          Android app
        </a>
        <a href="/terms" onClick={(event) => openPage(event, "/terms")} className={link}>
          Terms
        </a>
        <a href="/privacy" onClick={(event) => openPage(event, "/privacy")} className={link}>
          Privacy
        </a>
      </nav>
    </footer>
  );
}

export default SiteFooter;
