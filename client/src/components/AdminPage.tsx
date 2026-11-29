import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Copy, Share2 } from "lucide-react";
import { fetchBootstrap } from "@/lib/api";
import { fetchCurrentAuth } from "@/lib/auth";
import {
  changeAdminPassword,
  deactivateFacultyCode,
  fetchFacultyCodes,
  resetFacultyCode,
  type FacultyCodeEntry,
  fetchAdminSession,
  loginAdmin,
  logoutAdmin,
  saveAdminSheet,
  deleteAdminNotice,
  sendAdminNotice,
  setAdminExamMode,
  type AdminNotice,
  type AdminSheet,
} from "@/lib/admin";

function programLabel(course: string) {
  return course.trim().toLowerCase() === "btech" ? "B.Tech" : course;
}

const EXPIRY_CHOICES = [1, 3, 7, 14, 30];

function daysLeft(expiresAt: string | null | undefined) {
  if (!expiresAt) return null;
  return Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000);
}

function batchLabel(batch: string) {
  return batch.replace("-", "–");
}

/** Sheet names that look like visiting faculty ("VF1", "Ms. Rao (VF)") come first in the name list. */
function looksVisiting(name: string) {
  return /^vf\s*\d*\b/i.test(name.trim()) || /\(vf\)/i.test(name);
}

function shortDate(value: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Never" : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

type ConfirmRequest = { title: string; body: string; action: string; danger?: boolean; resolve: (ok: boolean) => void };

/** In-app confirm in place of `window.confirm`: `ask` resolves true on the action, false on Cancel, Escape or the scrim. */
function useConfirm(): [(request: Omit<ConfirmRequest, "resolve">) => Promise<boolean>, ReactNode] {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const ask = useCallback(
    (next: Omit<ConfirmRequest, "resolve">) =>
      new Promise<boolean>((resolve) => {
        setRequest({ ...next, resolve });
      }),
    [],
  );
  const close = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };
  return [ask, request ? <ConfirmSheet request={request} onClose={close} /> : null];
}

/** A bottom sheet on a phone, a centred dialog from `sm`. Focus starts on Cancel, the safe choice. */
function ConfirmSheet({ request, onClose }: { request: ConfirmRequest; onClose: (ok: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
    // onClose changes each render; the sheet only needs this once per request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 animate-in fade-in duration-200 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        data-testid="confirm-sheet"
        className="menu-pop-up w-full max-w-md rounded-t-3xl border border-border bg-card px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:p-6"
      >
        <span className="mx-auto mb-4 block h-1 w-9 rounded-full bg-input sm:hidden" aria-hidden="true" />
        <h2 id="confirm-title" className="text-title">{request.title}</h2>
        <p id="confirm-body" className="mt-2 text-[15px] leading-[22px] text-muted-foreground">{request.body}</p>
        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onClose(false)}
            className="h-12 rounded-xl border border-input text-[15px] font-medium hover:bg-muted active:scale-[0.97]"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-action"
            onClick={() => onClose(true)}
            className={`h-12 rounded-xl text-[15px] font-medium active:scale-[0.97] ${
              request.danger ? "border border-danger/40 bg-danger-soft text-danger" : "bg-foreground text-background"
            }`}
          >
            {request.action}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Visiting faculty codes: add a name, reset (shows the new code once), deactivate. */
function FacultyCodesPanel() {
  const [confirm, confirmSheet] = useConfirm();
  const [shared, setShared] = useState(false);
  const [codes, setCodes] = useState<FacultyCodeEntry[]>([]);
  const [known, setKnown] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<{ name: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void fetchFacultyCodes()
      .then(setCodes)
      .catch((err) => setError(err instanceof Error ? err.message : "Faculty codes could not be loaded."));
    // Names from the published timetable, for the suggestion list. Optional: free text works without it.
    void fetchBootstrap()
      .then((boot) => setKnown(boot.faculties ?? []))
      .catch(() => undefined);
  }, []);

  const suggestions = useMemo(() => {
    const taken = new Set(codes.map((item) => item.name.toLowerCase()));
    const free = known.filter((name) => !taken.has(name.toLowerCase()));
    return [...free.filter(looksVisiting), ...free.filter((name) => !looksVisiting(name))];
  }, [codes, known]);

  async function reset(name: string, existing: boolean) {
    if (
      existing &&
      !(await confirm({
        title: `New code for ${name}?`,
        body: "The old code stops working and they are signed out.",
        action: "Make new code",
      }))
    )
      return;
    setError("");
    setBusy(`reset-${name}`);
    try {
      const result = await resetFacultyCode(name);
      setCodes(result.codes);
      setShown({ name: result.name || name, code: result.code });
      setCopied(false);
      setShared(false);
      if (!existing) setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The code could not be saved.");
    } finally {
      setBusy("");
    }
  }

  async function deactivate(name: string) {
    if (
      !(await confirm({
        title: `Turn off the code for ${name}?`,
        body: "They are signed out everywhere.",
        action: "Turn off",
        danger: true,
      }))
    )
      return;
    setError("");
    setBusy(`off-${name}`);
    try {
      const result = await deactivateFacultyCode(name);
      setCodes(result.codes);
      if (shown?.name.toLowerCase() === name.toLowerCase()) setShown(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The code could not be turned off.");
    } finally {
      setBusy("");
    }
  }

  async function copyCode() {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  /** Sends the name and code through the phone's share sheet; without one, copies the same message. */
  async function shareCode() {
    if (!shown) return;
    const text = `Your Aayam sign-in code is ${shown.code}. Open ${window.location.origin}, choose Faculty, tap "I have a 6-digit code", and enter your name as on the timetable (${shown.name}) and this code.`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Aayam sign-in code", text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShared(true);
    } catch {
      setShared(false);
    }
  }

  const draftName = draft.trim();
  const draftExists = codes.some((item) => item.name.toLowerCase() === draftName.toLowerCase());

  return (
    <section className="grid gap-3" data-testid="faculty-codes">
      <h2 className="text-lg font-medium tracking-tight">Visiting faculty</h2>
      <p className="text-sm text-muted-foreground">
        Faculty without a college email sign in with their name on the sheet and a 6-digit code. The code is shown once.
      </p>

      {shown ? (
        <div className="grid gap-2 rounded-2xl border border-foreground p-4" role="status">
          <p className="text-sm">Code for <span className="font-medium">{shown.name}</span></p>
          <div className="flex items-center gap-3">
            <span className="text-2xl font-bold tracking-[0.3em] tabular-nums">{shown.code}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="share-code"
              onClick={() => void shareCode()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-foreground px-3 text-[15px] font-medium text-background active:scale-[0.97]"
            >
              {shared ? <Check className="size-4" aria-hidden="true" /> : <Share2 className="size-4" aria-hidden="true" />}
              {shared ? "Message copied" : "Share code"}
            </button>
            <button
              type="button"
              onClick={() => void copyCode()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-input px-3 text-[15px] font-medium hover:bg-muted active:scale-[0.97]"
            >
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
          <p className="text-meta text-muted-foreground">Write it down or send it now. It cannot be shown again; reset to make a new one.</p>
          <button type="button" onClick={() => setShown(null)} className="min-h-11 justify-self-start text-meta text-muted-foreground hover:text-foreground">
            Done
          </button>
        </div>
      ) : null}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (draftName) void reset(draftName, draftExists);
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          list="faculty-code-names"
          placeholder="Name on the sheet, e.g. VF1"
          aria-label="Visiting faculty name"
          maxLength={80}
          className="min-w-0 flex-1 rounded-xl border border-border bg-transparent px-3 py-2.5 text-sm outline-none focus:border-foreground"
        />
        <datalist id="faculty-code-names">
          {suggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <button type="submit" disabled={!draftName || busy !== ""} className="rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-40">
          {draftExists ? "Reset code" : "Add"}
        </button>
      </form>

      {codes.length > 0 ? (
        <ul className="grid gap-2">
          {codes.map((item) => (
            <li key={item.name} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border px-3 py-2 text-sm ${item.active ? "" : "opacity-60"}`}>
              <span className="font-medium">{item.name}</span>
              <span className="text-xs text-muted-foreground">{item.active ? `Last sign-in: ${shortDate(item.lastLoginAt)}` : "Off"}</span>
              <span className="ml-auto flex gap-3 text-xs text-muted-foreground">
                <button type="button" onClick={() => void reset(item.name, true)} disabled={busy !== ""} className="hover:text-foreground disabled:opacity-40">
                  {item.active ? "Reset code" : "Turn on with new code"}
                </button>
                {item.active ? (
                  <button type="button" onClick={() => void deactivate(item.name)} disabled={busy !== ""} className="text-danger hover:underline disabled:opacity-40">
                    Deactivate
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No codes yet.</p>
      )}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      {confirmSheet}
    </section>
  );
}

export function AdminPage({ onHome }: { onHome: () => void }) {
  const [confirm, confirmSheet] = useConfirm();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  /** A Google faculty allowed to manage visiting-faculty codes, without the admin password. */
  const [manager, setManager] = useState("");
  const [password, setPassword] = useState("");
  const [sheets, setSheets] = useState<AdminSheet[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<AdminNotice[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("all");
  const [expiresInDays, setExpiresInDays] = useState(3);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [examMode, setExamMode] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");

  async function load() {
    const [session, auth] = await Promise.all([fetchAdminSession(), fetchCurrentAuth()]);
    setManager(auth.authenticated && auth.canManageFaculty ? auth.faculty || "Faculty" : "");
    setSignedIn(session.signedIn);
    setSheets(session.sheets);
    setNotices(session.notices);
    setExamMode(session.examMode);
    setReady(true);
  }

  useEffect(() => {
    void load().catch(() => setReady(true));
  }, []);

  async function signIn() {
    setError("");
    setBusy("signin");
    try {
      await loginAdmin(password);
      setPassword("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That password is not right.");
    } finally {
      setBusy("");
    }
  }

  async function signOut() {
    await logoutAdmin().catch(() => undefined);
    setSignedIn(false);
    setSheets([]);
    setNotices([]);
  }

  async function saveSheet(sheet: AdminSheet) {
    const key = `${sheet.course}\0${sheet.batch}`;
    const url = (drafts[key] ?? "").trim();
    if (!url) return;
    setError("");
    setNote("");
    setBusy(key);
    try {
      const result = await saveAdminSheet(sheet.course, sheet.batch, url);
      if (result.sheets) setSheets(result.sheets);
      setDrafts((prev) => ({ ...prev, [key]: "" }));
      const label = `${programLabel(sheet.course)} ${batchLabel(sheet.batch)}`;
      // The sheet is read by a background job, so the timetable catches up a little later.
      setNote(result.syncing ? `Saved ${label}. The timetable updates within about a minute.` : `Updated ${label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The sheet could not be saved.");
    } finally {
      setBusy("");
    }
  }

  function clearDraft() {
    setTitle("");
    setMessage("");
    setEditingId(null);
  }

  function editNotice(item: AdminNotice) {
    setEditingId(item.id);
    setTitle(item.title);
    setMessage(item.body);
    setAudience(item.course ? `${item.course}|${item.batch ?? ""}` : "all");
    const left = daysLeft(item.expiresAt);
    setExpiresInDays(left && left > 0 ? EXPIRY_CHOICES.find((days) => days >= left) ?? 30 : 3);
    setNote("");
    setError("");
  }

  async function sendNotice(push: boolean) {
    setError("");
    setNote("");
    setBusy("notice");
    const [course, batch] = audience === "all" ? ["", ""] : audience.split("|");
    try {
      const result = await sendAdminNotice({
        id: editingId ?? undefined,
        title: title.trim(),
        body: message.trim(),
        course: course ?? "",
        batch: batch ?? "",
        expiresInDays,
        push,
      });
      if (result.notices) setNotices(result.notices as AdminNotice[]);
      const edited = Boolean(editingId);
      clearDraft();
      // Push is sent by a background job. The notice itself is already live on the timetable.
      setNote(
        result.queued
          ? `${edited ? "Saved" : "Posted"}. Push notifications go out within a minute.`
          : "Saved. Students see the change the next time the timetable is open.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "The message could not be sent.");
    } finally {
      setBusy("");
    }
  }

  async function removeNotice(id: string) {
    if (
      !(await confirm({
        title: "Delete this notice?",
        body: "It is removed for everyone.",
        action: "Delete",
        danger: true,
      }))
    )
      return;
    setError("");
    setNote("");
    setBusy(`delete-${id}`);
    try {
      const result = await deleteAdminNotice(id);
      if (result.notices) setNotices(result.notices as AdminNotice[]);
      if (editingId === id) clearDraft();
      setNote("Notice deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The notice could not be deleted.");
    } finally {
      setBusy("");
    }
  }

  async function toggleExamMode() {
    const next = !examMode;
    setError("");
    setNote("");
    setBusy("exam");
    try {
      await setAdminExamMode(next);
      setExamMode(next);
      setNote(next ? "Exam mode on. The Exam button is red for everyone." : "Exam mode off.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The setting could not be saved.");
    } finally {
      setBusy("");
    }
  }

  async function changePassword() {
    setError("");
    setNote("");
    setBusy("password");
    try {
      await changeAdminPassword(currentPassword, nextPassword);
      setCurrentPassword("");
      setNextPassword("");
      setShowPassword(false);
      setNote("Password changed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The password could not be changed.");
    } finally {
      setBusy("");
    }
  }

  const courses = [...new Set(sheets.map((sheet) => sheet.course))];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-6 py-8">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onHome} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Home
        </button>
        {signedIn ? (
          <button type="button" onClick={() => void signOut()} className="text-xs text-muted-foreground hover:text-foreground">
            Sign out
          </button>
        ) : null}
      </div>

      <h1 className="mt-8 text-3xl font-medium tracking-tight">Admin</h1>

      {!ready ? <p className="mt-6 text-sm text-muted-foreground">Checking the session…</p> : null}

      {ready && !signedIn && manager ? (
        <div className="mt-8 grid gap-4">
          <p className="text-sm text-muted-foreground">Signed in as {manager}. You can manage visiting faculty codes.</p>
          <FacultyCodesPanel />
          <p className="text-xs text-muted-foreground">Sheet links and notices need the admin password.</p>
        </div>
      ) : null}

      {ready && !signedIn ? (
        <form
          className="mt-8 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void signIn();
          }}
        >
          <label className="grid gap-2 text-sm">
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="rounded-xl border border-border bg-transparent px-4 py-3 outline-none focus:border-foreground"
            />
          </label>
          <button type="submit" disabled={!password || busy === "signin"} className="rounded-xl bg-foreground px-4 py-3 text-sm text-background disabled:opacity-40">
            Sign in
          </button>
        </form>
      ) : null}

      {ready && signedIn ? (
        <div className="mt-8 grid gap-10">
          <section className="flex items-center justify-between gap-4 rounded-2xl border border-border p-4">
            <div>
              <h2 className="text-lg font-medium tracking-tight">Exam time</h2>
              <p className="text-sm text-muted-foreground">Turns the Exam button red and shows the exam banner.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={examMode}
              aria-label="Exam time"
              data-testid="exam-mode-toggle"
              onClick={() => void toggleExamMode()}
              disabled={busy === "exam"}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${examMode ? "bg-danger" : "bg-muted"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${examMode ? "left-6" : "left-1"}`} />
            </button>
          </section>

          <FacultyCodesPanel />

          <section className="grid gap-3">
            <h2 className="text-lg font-medium tracking-tight">Sheet links</h2>
            <p className="text-sm text-muted-foreground">Paste the Google Sheet for a year. The timetable reads that sheet from then on.</p>
            <ul className="grid gap-4">
              {sheets.map((sheet) => {
                const key = `${sheet.course}\0${sheet.batch}`;
                return (
                  <li key={key} className="grid gap-2 rounded-2xl border border-border p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-medium">{programLabel(sheet.course)} · {batchLabel(sheet.batch)}</p>
                    </div>
                    <a href={sheet.spreadsheetUrl} target="_blank" rel="noreferrer" className="truncate text-xs text-muted-foreground hover:text-foreground">
                      {sheet.spreadsheetUrl}
                    </a>
                    <input
                      value={drafts[key] ?? ""}
                      onChange={(event) => setDrafts((prev) => ({ ...prev, [key]: event.target.value }))}
                      placeholder="Paste a new sheet link"
                      aria-label={`${programLabel(sheet.course)} ${batchLabel(sheet.batch)} sheet link`}
                      className="rounded-xl border border-border bg-transparent px-3 py-2.5 text-sm outline-none focus:border-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => void saveSheet(sheet)}
                      disabled={!(drafts[key] ?? "").trim() || busy === key}
                      className="justify-self-start rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-40"
                    >
                      Update
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="grid gap-3">
            <h2 className="text-lg font-medium tracking-tight">{editingId ? "Edit notice" : "Notify students"}</h2>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Title"
              aria-label="Notification title"
              maxLength={80}
              className="rounded-xl border border-border bg-transparent px-3 py-2.5 outline-none focus:border-foreground"
            />
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Message"
              aria-label="Notification message"
              maxLength={280}
              rows={3}
              className="resize-none rounded-xl border border-border bg-transparent px-3 py-2.5 outline-none focus:border-foreground"
            />
            <label className="grid gap-2 text-sm">
              Who
              <select
                value={audience}
                onChange={(event) => setAudience(event.target.value)}
                className="rounded-xl border border-border bg-transparent px-3 py-2.5 outline-none"
              >
                <option value="all">All students</option>
                {courses.map((course) => (
                  <option key={course} value={`${course}|`}>
                    {programLabel(course)}
                  </option>
                ))}
                {sheets.map((sheet) => (
                  <option key={`${sheet.course}-${sheet.batch}`} value={`${sheet.course}|${sheet.batch}`}>
                    {programLabel(sheet.course)} {batchLabel(sheet.batch)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm">
              Hide after
              <select
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(Number(event.target.value))}
                className="rounded-xl border border-border bg-transparent px-3 py-2.5 outline-none"
              >
                {EXPIRY_CHOICES.map((days) => (
                  <option key={days} value={days}>
                    {days === 1 ? "1 day" : `${days} days`}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              {editingId ? (
                <>
                  <button
                    type="button"
                    onClick={() => void sendNotice(true)}
                    disabled={!title.trim() || !message.trim() || busy === "notice"}
                    className="rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-40"
                  >
                    Save &amp; push again
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendNotice(false)}
                    disabled={!title.trim() || !message.trim() || busy === "notice"}
                    className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-40"
                  >
                    Save only
                  </button>
                  <button type="button" onClick={clearDraft} className="rounded-lg px-3 py-2 text-sm text-muted-foreground">
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendNotice(true)}
                  disabled={!title.trim() || !message.trim() || busy === "notice"}
                  className="rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-40"
                >
                  Send
                </button>
              )}
            </div>
            {notices.length > 0 ? (
              <ul className="mt-2 grid gap-2">
                {notices.map((item) => {
                  const left = daysLeft(item.expiresAt);
                  const expired = left !== null && left <= 0;
                  return (
                    <li
                      key={item.id}
                      className={`grid gap-1 rounded-xl border px-3 py-2 text-sm ${editingId === item.id ? "border-foreground" : "border-border"} ${expired ? "opacity-60" : ""}`}
                    >
                      <p className="font-medium">{item.title}</p>
                      <p className="text-muted-foreground">{item.body}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{item.course ? `${programLabel(item.course)}${item.batch ? ` ${batchLabel(item.batch)}` : ""}` : "All students"}</span>
                        <span>{left === null ? "No expiry" : expired ? "Expired" : `${left} day${left === 1 ? "" : "s"} left`}</span>
                        <span className="ml-auto flex gap-3">
                          <button type="button" onClick={() => editNotice(item)} className="hover:text-foreground">
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeNotice(item.id)}
                            disabled={busy === `delete-${item.id}`}
                            className="text-danger hover:underline disabled:opacity-40"
                          >
                            Delete
                          </button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          <section>
            {showPassword ? (
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void changePassword();
                }}
              >
                <h2 className="text-lg font-medium tracking-tight">Change password</h2>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder="Current password"
                  aria-label="Current password"
                  className="rounded-xl border border-border bg-transparent px-3 py-2.5 outline-none focus:border-foreground"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={nextPassword}
                  onChange={(event) => setNextPassword(event.target.value)}
                  placeholder="New password, at least 12 characters"
                  aria-label="New password"
                  className="rounded-xl border border-border bg-transparent px-3 py-2.5 outline-none focus:border-foreground"
                />
                <button type="submit" disabled={busy === "password"} className="justify-self-start rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-40">
                  Save password
                </button>
              </form>
            ) : (
              <button type="button" onClick={() => setShowPassword(true)} className="text-sm text-muted-foreground hover:text-foreground">
                Change password
              </button>
            )}
          </section>
        </div>
      ) : null}

      {error ? <p className="mt-6 text-sm text-danger" role="alert">{error}</p> : null}
      {note ? <p className="mt-6 text-sm text-muted-foreground" role="status">{note}</p> : null}
      {confirmSheet}
    </main>
  );
}
