import { useState } from "react";
import { AlertCircle, KeyRound } from "lucide-react";
import { requestCodeSession, type FacultySignIn } from "@/lib/auth";

/**
 * Visiting faculty sign-in: the name on the sheet and the 6-digit code an admin gave them. Folded
 * behind a link so the Google button stays the main path. `save: false` keeps nothing in this browser.
 */
export function FacultyCodeForm({
  onSignedIn,
  save = true,
  className = "",
}: {
  onSignedIn: (result: FacultySignIn) => void | Promise<void>;
  save?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground ${className}`}
      >
        <KeyRound className="size-3.5" aria-hidden="true" />
        Visiting faculty? Sign in with a code
      </button>
    );
  }

  const ready = name.trim().length > 0 && /^\d{6}$/.test(code);

  return (
    <form
      className={`grid w-full max-w-xs gap-2 text-left ${className}`}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        setError(null);
        try {
          const result = await requestCodeSession(name, code, { save });
          setCode("");
          await onSignedIn(result);
        } catch (err) {
          setError(err instanceof Error ? err.message : "That name and code do not match.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Sign in with a code</p>
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Your name on the timetable, e.g. VF1"
        aria-label="Faculty name"
        autoComplete="username"
        maxLength={80}
        className="rounded-lg border border-border bg-transparent px-3 py-2.5 text-sm outline-none focus:border-foreground"
      />
      <input
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="6-digit code"
        aria-label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        className="rounded-lg border border-border bg-transparent px-3 py-2.5 text-sm tracking-[0.3em] outline-none focus:border-foreground"
      />
      <button type="submit" disabled={!ready || busy} className="rounded-lg bg-foreground px-3 py-2.5 text-sm text-background disabled:opacity-40">
        {busy ? "Checking…" : "Sign in"}
      </button>
      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
    </form>
  );
}
