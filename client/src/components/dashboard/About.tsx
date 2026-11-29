import type { MouseEvent } from "react";
import { ExternalLink } from "lucide-react";
import { DatabaseStatus } from "@/components/DatabaseStatus";
import { ANDROID_APP_URL } from "@/lib/appPrompt";

const SOURCE_URL = "https://github.com/Kv-404/Aayam";

function openPage(event: MouseEvent<HTMLAnchorElement>, path: string, onNavigate: () => void) {
  event.preventDefault();
  onNavigate();
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const row = "flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 text-body hover:bg-muted";

/** What the page footer holds on a wide screen: credits, links, and when the timetable last synced. */
export function About({
  synced,
  error,
  onNavigate,
}: {
  synced: string;
  error?: string;
  /** Closes the sheet before Terms or Privacy opens. */
  onNavigate: () => void;
}) {
  return (
    <div data-testid="settings-about" className="space-y-1">
      <p className="px-3 pb-1 text-body">
        Made by{" "}
        <a href="https://kv404.dev" target="_blank" rel="noopener noreferrer" className="font-semibold underline-offset-4 hover:underline">
          Kv
        </a>
        <span className="text-muted-foreground">, thanks Neel &amp; Somyajeet</span>
      </p>
      <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer" className={row}>
        <span>Android app</span>
        <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
      </a>
      <a href="/terms" onClick={(event) => openPage(event, "/terms", onNavigate)} className={row}>
        Terms
      </a>
      <a href="/privacy" onClick={(event) => openPage(event, "/privacy", onNavigate)} className={row}>
        Privacy
      </a>
      <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className={row}>
        <span>Source code (AGPL)</span>
        <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
      </a>
      <p data-testid="about-synced" className="px-3 pt-2 text-meta text-muted-foreground tabular-nums">{synced}</p>
      {error ? <p role="alert" className="px-3 text-meta text-warning">{error}</p> : null}
      <div className="px-3">
        <DatabaseStatus plain errorOnly />
      </div>
    </div>
  );
}
