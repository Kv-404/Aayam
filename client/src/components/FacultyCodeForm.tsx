import { useState } from "react";
import { AlertCircle, KeyRound } from "lucide-react";
import { requestCodeSession, type FacultySignIn } from "@/lib/auth";

/**
 * Visiting faculty sign-in: the name on the sheet and the 6-digit code an admin gave them. Folded
 * behind a full-width secondary button under Google, which stays the main path. `save: false` keeps nothing in this browser.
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
        data-testid="faculty-code-open"
        className={`inline-flex h-11 w-full max-w-[320px] items-center justify-center gap-2 rounded-xl border border-input bg-transparent px-4 text-[15px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] ${className}`}
      >
        <KeyRound className="size-4" aria-hidden="true" />
        I have a 6-digit code
      </button>
    );
  }

  const ready = name.trim().length > 0 && /^\d{6}$/.test(code);

  return (
    <form
      className={`grid w-full max-w-[320px] gap-2 text-left ${className}`}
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
      <p className="text-meta text-muted-foreground">Sign in with the code an admin gave you.</p>
      <input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Your name as on the timetable"
        aria-label="Faculty name"
        autoComplete="username"
        maxLength={80}
        className="h-11 rounded-xl border border-input bg-transparent px-3 text-base outline-none focus:border-foreground sm:text-[15px]"
      />
      <input
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="6-digit code"
        aria-label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        className="h-11 rounded-xl border border-input bg-transparent px-3 text-base tracking-[0.3em] tabular-nums outline-none focus:border-foreground sm:text-[15px]"
      />
      <button
        type="submit"
        disabled={!ready || busy}
        aria-disabled={!ready || busy}
        className="h-11 rounded-xl bg-foreground px-4 text-[15px] font-medium text-background transition-transform active:scale-[0.97] disabled:opacity-45"
      >
        {busy ? "Checking…" : "Sign in"}
      </button>
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-meta text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
    </form>
  );
}
