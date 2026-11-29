import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, KeyRound } from "lucide-react";
import { AayamIcon } from "@/components/AayamLogo";
import CodeSlots, { type CodeStatus } from "@/components/CodeSlots";
import { requestCodeSession, type FacultySignIn } from "@/lib/auth";

/**
 * Visiting faculty sign-in with the 6-digit code an admin gave them; the code alone picks the person.
 * A full-width secondary button under Google (which stays the main path) opens a full-screen code page.
 * It signs in as soon as the sixth digit lands. Back, Escape or the phone's back gesture closes it.
 * `save: false` keeps nothing in this browser.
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

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="faculty-code-open"
        className={`inline-flex h-11 w-full max-w-[320px] items-center justify-center gap-2 rounded-full border border-input bg-transparent px-4 text-[15px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] ${className}`}
      >
        <KeyRound className="size-4" aria-hidden="true" />
        I have a 6-digit code
      </button>
      {open ? <CodePage save={save} onSignedIn={onSignedIn} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function CodePage({ save, onSignedIn, onClose }: { save: boolean; onSignedIn: (result: FacultySignIn) => void | Promise<void>; onClose: () => void }) {
  const [status, setStatus] = useState<CodeStatus>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slotSize, setSlotSize] = useState(() => (typeof window !== "undefined" && window.innerWidth < 380 ? 42 : 50));
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Its own history entry, so the phone's back gesture closes the page instead of leaving the site.
  useEffect(() => {
    window.history.pushState({ aayamCode: true }, "");
    const onPop = () => closeRef.current();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") window.history.back();
    };
    const onResize = () => setSlotSize(window.innerWidth < 380 ? 42 : 50);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  async function submit(code: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await requestCodeSession(code, { save });
      setStatus("success");
      // Let the check land before the page goes.
      await new Promise((resolve) => setTimeout(resolve, 650));
      // The code page's history entry stays as a plain step of the page it was opened from.
      if (window.history.state?.aayamCode) window.history.replaceState(null, "");
      await onSignedIn(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code is not right.");
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="code-page-title" data-testid="code-page" className="rise fixed inset-0 z-[60] flex flex-col bg-background px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => window.history.back()}
          className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[15px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </button>
        <AayamIcon size={26} />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center pb-[12dvh] text-center">
        <h1 id="code-page-title" className="text-3xl font-medium tracking-tight sm:text-4xl">
          Enter your code
        </h1>
        <p className="mt-2 max-w-xs text-[15px] leading-[22px] text-muted-foreground">The 6-digit code an admin gave you. No name needed.</p>
        <CodeSlots
          className="mt-8"
          autoFocus
          slotSize={slotSize}
          gap={slotSize < 46 ? 6 : 8}
          radius={14}
          status={status}
          disabled={busy && status !== "success"}
          ariaLabel="6-digit code"
          onChange={() => {
            if (status === "error") setStatus("idle");
          }}
          onComplete={(code) => void submit(code)}
        />
        <p role="status" aria-live="polite" className={`mt-5 min-h-[22px] text-[15px] ${error ? "text-danger" : "text-muted-foreground"}`}>
          {status === "success" ? "Signed in" : busy ? "Checking…" : error ?? ""}
        </p>
      </div>
    </div>,
    document.body,
  );
}
