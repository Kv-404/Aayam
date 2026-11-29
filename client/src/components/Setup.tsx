import { cohortLabel, cohortsInYear, type CohortChoice } from "@shared/cohort";
import { SiteFooter } from "@/components/SiteFooter";
import { coordinatorPreviews } from "@shared/coordinators";
import { AlertCircle, ArrowRight, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FacultyCodeForm } from "@/components/FacultyCodeForm";
import { Input } from "@/components/ui/input";
import { fetchGoogleClientId, loadGoogleScript, loginWithGoogleCredential } from "@/lib/auth";
import { signInFacultyLens } from "@/lib/facultyView";
import {
  readFacultyEmail,
  readFacultySession,
  readStoredCohort,
  readStudentBatch,
  saveCohort,
  saveFaculty,
  saveFacultyEmail,
  saveFacultyLens,
  saveFacultyPreview,
  saveRole,
  saveSetup,
  saveStudentBatch,
  type MeetAction,
  type ThemeId,
  type ViewerRole,
} from "@/lib/prefs";
import { cohortToSlug } from "@/lib/slug";

type StepId = "role" | "batch" | "cohort" | "faculty";

// No theme step: the theme lives in Settings, and a returning user's theme is never reset.
const facultySteps: StepId[] = ["role", "faculty"];
const studentSteps: StepId[] = ["role", "batch", "cohort"];

/**
 * `colors`, `bold`, `meet` and their setters are kept on the props for the caller; setup no longer
 * shows them (Settings does).
 */
export function Setup({
  choices,
  faculties,
  cohort,
  faculty,
  initialRole = "",
  theme,
  onDone,
  onPickCohort,
  onPickFaculty,
  onPickBatch,
}: {
  choices: CohortChoice[];
  faculties: string[];
  cohort: string;
  faculty: string;
  initialRole?: ViewerRole | "";
  theme: ThemeId;
  colors?: boolean;
  bold?: boolean;
  meet?: MeetAction;
  onTheme?: (theme: ThemeId) => void;
  onColors?: (on: boolean) => void;
  onBold?: (on: boolean) => void;
  onMeet?: (action: MeetAction) => void;
  onDone: (choice: { role: ViewerRole; cohort: string; faculty: string }) => void;
  onPickCohort?: (cohort: string) => void;
  onPickFaculty?: (faculty: string) => void;
  onPickBatch?: (course: string, batch: string) => void;
}) {
  const savedBatch = readStudentBatch();
  const saved = choices.find((choice) => choice.division === cohort || choice.division.toLowerCase() === cohort.toLowerCase());
  const [step, setStep] = useState<StepId>(
    initialRole === "faculty"
      ? "faculty"
      : initialRole === "student"
      ? (savedBatch ? "cohort" : "batch")
      : "role"
  );
  const [role, setRole] = useState<ViewerRole | "">(initialRole);
  const [program, setProgram] = useState(savedBatch?.course ?? "");
  const [year, setYear] = useState(savedBatch?.batch ?? "");
  const [picked, setPicked] = useState(savedBatch && saved ? saved.division : "");
  // A code sign-in has no email, so a saved session counts too.
  const [name, setName] = useState((readFacultyEmail() || readFacultySession()) && faculties.includes(faculty) ? faculty : "");
  const [query, setQuery] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string>("");
  const [clientChecked, setClientChecked] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchGoogleClientId().then((id) => {
      setClientId(id);
      setClientChecked(true);
    });
  }, []);

  useEffect(() => {
    if (step !== "faculty" || name) return;

    loadGoogleScript();
    let checkInterval: number | undefined;
    async function init() {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return false;
      const cid = await fetchGoogleClientId();
      if (!cid) return false;
      setClientId(cid);

      window.google.accounts.id.initialize({
        client_id: cid,
        callback: async (response) => {
          if (!response.credential) return;
          try {
            setAuthLoading(true);
            setAuthError(null);
            const result = await loginWithGoogleCredential(response.credential);
            setAuthEmail(result.email);
            saveFacultyEmail(result.email);
            saveFacultyPreview(false);
            saveFacultyLens(signInFacultyLens(result.faculty));
            enterFaculty(result.faculty);
          } catch (err: any) {
            setAuthError(err.message || "Failed to sign in. Only authorized faculty are permitted.");
          } finally {
            setAuthLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        text: "signin_with",
        shape: "rectangular",
        width: 320,
      });
      return true;
    }

    init().then((done) => {
      if (!done) {
        checkInterval = window.setInterval(async () => {
          if (await init()) window.clearInterval(checkInterval);
        }, 200);
      }
    });

    return () => {
      if (checkInterval) window.clearInterval(checkInterval);
    };
  }, [step, name, faculties]);

  const cohorts = cohortsInYear(choices, program, year);
  const steps = role === "faculty" ? facultySteps : studentSteps;
  const index = Math.max(0, steps.indexOf(step));
  const visibleFaculties = faculties.filter((item) => item.toLowerCase().includes(query.trim().toLowerCase()));
  const copy: Record<StepId, [string, string]> = {
    role: ["Who are you?", "Choose whether you are a Student or a Teacher."],
    batch: ["Select your batch", "Choose the year, then your section."],
    cohort: ["Select your cohort", program && year ? `${program} ${year}` : "Choose your section / division."],
    faculty: ["Teacher sign in", "Sign in with your official @itm.edu or @isu.ac.in Google account."],
  };
  const [title, note] = copy[step];

  function enterFaculty(f: string) {
    setName(f);
    saveFaculty(f);
    saveRole("faculty");
    const choice = { role: "faculty" as ViewerRole, cohort, faculty: f };
    saveSetup({ ...choice, theme });
    onPickFaculty?.(f);
    onDone(choice);
  }

  function pickFaculty(f: string) {
    saveFacultyEmail("");
    saveFacultyPreview(false);
    saveFacultyLens(signInFacultyLens(f));
    enterFaculty(f);
  }

  function goBack() {
    if (step === "batch") {
      setStep("role");
      return;
    }
    if (step === "cohort") {
      setProgram("");
      setYear("");
      setPicked("");
      setStep("batch");
      return;
    }
    if (step === "faculty") {
      setStep("role");
      return;
    }
  }

  function goNext() {
    if (step === "role") {
      setStep(role === "faculty" ? "faculty" : "batch");
      return;
    }
    if (step === "batch") {
      if (program && year) setStep("cohort");
      return;
    }
    if (step === "cohort") {
      if (!cohorts.some((choice) => choice.division === picked)) return;
      saveCohort(picked);
      saveRole("student");
      onPickCohort?.(picked);
      finish();
      return;
    }
    if (step === "faculty") {
      if (name) finish();
      return;
    }
  }

  function canAdvance() {
    if (step === "role") return Boolean(role);
    if (step === "batch") return Boolean(program && year);
    if (step === "cohort") return cohorts.some((choice) => choice.division === picked);
    if (step === "faculty") return Boolean(name);
    return true;
  }

  /** Saves role and cohort or faculty. The theme passed in is the saved one, so it is kept as is. */
  function finish() {
    if (!role || !canAdvance()) return;
    saveRole(role);
    const choice = { role, cohort: role === "student" ? picked : cohort, faculty: role === "faculty" ? name : faculty };
    saveSetup({ ...choice, theme });
    onDone(choice);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">
      {/* Phone: anchored to the top third so lists do not jump. Wider: centred. */}
      <div key={step} className="rise flex flex-1 flex-col pt-[10dvh] sm:justify-center sm:pt-0">
        <p className="text-muted-foreground text-meta tabular-nums">
          Step {index + 1} of {steps.length}
        </p>
        <h1 className="text-headline mt-2 tracking-tight sm:text-3xl sm:leading-tight">{title}</h1>
        <p className="text-muted-foreground mt-2 text-[15px] leading-[22px]">{note}</p>
        {step === "role" && (
          <div className="mt-8 flex flex-col gap-3">
            {readStoredCohort() && (
              <div className="rounded-xl border border-border/70 bg-card/60 p-3.5 flex items-center justify-between">
                <div className="flex flex-col text-left">
                  <span className="text-meta text-muted-foreground">
                    Saved timetable
                  </span>
                  <span className="text-sm font-medium text-foreground">
                    {cohortLabel(readStoredCohort())}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const c = readStoredCohort();
                    const slug = cohortToSlug(c);
                    window.history.pushState(null, "", `/${slug}`);
                    onPickCohort?.(c);
                    onDone({ role: "student", cohort: c, faculty: "" });
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-4 text-[15px] font-medium text-background transition-transform active:scale-[0.97] cursor-pointer"
                >
                  <span>Open</span>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            )}
            <ul className="grid gap-2.5">
              {[
                { id: "student", label: "Student", desc: "Pick your batch and section." },
                { id: "faculty", label: "Teacher / Faculty", desc: "Sign in with your ITM Google account" },
              ].map((option) => {
                const selected = role === option.id;
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      data-testid={`role-${option.id}`}
                      onClick={() => {
                        const nextRole = option.id as ViewerRole;
                        setRole(nextRole);
                        saveRole(nextRole);
                        setStep(nextRole === "faculty" ? "faculty" : (savedBatch ? "cohort" : "batch"));
                      }}
                      className={choiceClass(selected, "items-center px-4 py-3.5 text-lg")}
                      aria-pressed={selected}
                    >
                      <div className="flex flex-col text-left">
                        <span className="font-medium text-base sm:text-lg">{option.label}</span>
                        <span className={`text-meta ${selected ? "text-background" : "text-muted-foreground"}`}>{option.desc}</span>
                      </div>
                      <ChoiceMark selected={selected} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {step === "batch" && (
          <ul className="mt-8 grid max-h-[50dvh] gap-2 overflow-y-auto">
            {Array.from(new Map(choices.map((choice) => [`${choice.course}\0${choice.batch}`, choice])).values()).map((choice) => (
              <li key={`${choice.course}-${choice.batch}`}>
                <button
                  type="button"
                  onClick={() => {
                    setProgram(choice.course);
                    setYear(choice.batch);
                    saveRole("student");
                    saveStudentBatch(choice.course, choice.batch);
                    onPickBatch?.(choice.course, choice.batch);
                    setStep("cohort");
                  }}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-left text-base font-medium tracking-tight tabular-nums hover:bg-muted"
                >
                  {choice.course} {choice.batch}
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {step === "cohort" && (
          <div className="mt-8 flex flex-col gap-3">
            {program && year && (
              <div className="flex items-center justify-between px-1 text-meta text-muted-foreground">
                <span className="font-medium text-foreground tabular-nums">{program} {year}</span>
                <button
                  type="button"
                  onClick={() => {
                    setProgram("");
                    setYear("");
                    setPicked("");
                    setStep("batch");
                  }}
                  className="min-h-11 px-2 text-meta text-foreground underline-offset-4 hover:underline"
                >
                  Different batch
                </button>
              </div>
            )}
            <ul className="grid max-h-[50dvh] gap-2 overflow-y-auto">
              {cohorts.map((choice) => {
                const selected = picked === choice.division;
                return (
                  <li key={choice.division}>
                    <button
                      type="button"
                      data-testid={`cohort-${choice.division}`}
                      onClick={() => setPicked(choice.division)}
                      className={choiceClass(selected, "items-center px-4 py-3 text-lg")}
                      aria-pressed={selected}
                    >
                      {cohortLabel(choice.division)}
                      <ChoiceMark selected={selected} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {step === "faculty" && (
          <div className="mt-8 flex flex-col items-center">
            {name ? (
              <div className="flex flex-col items-center gap-3 p-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 w-full max-w-sm text-center">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium text-lg">
                  <Check className="size-5 shrink-0" />
                  <span>{name}</span>
                </div>
                {authEmail && <p className="text-xs text-muted-foreground">{authEmail}</p>}
                <span className="inline-flex items-center rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Verified ITM Faculty
                </span>
                <button
                  type="button"
                  onClick={goNext}
                  className="mt-2 h-12 w-full rounded-xl bg-primary text-[15px] font-medium text-primary-foreground transition-transform active:scale-[0.97]"
                >
                  Continue
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 w-full">
                <div ref={googleBtnRef} className="min-h-11 flex justify-center w-full" />
                {authLoading && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="size-4 animate-spin rounded-full border-2 border-foreground border-t-transparent" />
                    <span>Verifying ITM faculty authorization...</span>
                  </div>
                )}
                {!authLoading && (
                  <FacultyCodeForm
                    onSignedIn={(result) => {
                      setAuthEmail(null);
                      saveFacultyEmail("");
                      saveFacultyPreview(false);
                      saveFacultyLens(signInFacultyLens(result.faculty));
                      enterFaculty(result.faculty);
                    }}
                  />
                )}
                {authError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-left text-xs text-red-500 max-w-sm">
                    <AlertCircle className="size-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}
                {import.meta.env.DEV && (
                  <div className="w-full max-w-md rounded-lg border border-border bg-card/60 p-3 text-left">
                    <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Preview a coordinator</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {coordinatorPreviews().map((person) => (
                        <a
                          key={person.id}
                          href={`/?preview=${person.id}&menu=1`}
                          className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground hover:bg-muted"
                        >
                          {person.name}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                {!import.meta.env.DEV && clientChecked && !clientId && (
                  <p className="text-sm text-muted-foreground">Google sign-in is unavailable right now. Please try again shortly.</p>
                )}
                {import.meta.env.DEV && clientChecked && !clientId && (
                  <div className="mt-4 w-full max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-600 dark:text-amber-400 text-left">
                    <p className="font-semibold mb-1">Development Notice: Google Client ID Not Set</p>
                    <p>Set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env</code> to enable live Google Sign-In.</p>
                    <p className="mt-2 text-muted-foreground">For local preview, choose your faculty name below:</p>
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search your name"
                      aria-label="Search faculty names"
                      className="mt-2 text-foreground"
                    />
                    <ul className="mt-2 grid max-h-40 gap-1 overflow-y-auto">
                      {visibleFaculties.map((item) => (
                        <li key={item}>
                          <button
                            type="button"
                            data-testid="faculty-name"
                            onClick={() => pickFaculty(item)}
                            className="text-left text-xs py-1.5 px-2 hover:bg-muted rounded w-full flex items-center justify-between text-foreground"
                          >
                            <span>{item}</span>
                            <ChoiceMark selected={name === item} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {/* Back and Continue stay on screen; Continue is the primary action. Signed-in faculty use the card's Continue. */}
      <div className="sticky bottom-0 -mx-4 mt-8 flex items-center gap-3 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:px-0">
        <button
          type="button"
          className="min-h-11 px-2 text-[15px] text-muted-foreground hover:text-foreground disabled:invisible"
          disabled={index === 0}
          onClick={goBack}
        >
          Back
        </button>
        {step === "cohort" ? (
          <button
            type="button"
            data-testid="setup-continue"
            className="ml-auto h-12 flex-1 rounded-xl bg-foreground px-5 text-[15px] font-medium text-background transition-transform active:scale-[0.97] disabled:opacity-45 sm:flex-none"
            disabled={!canAdvance()}
            aria-disabled={!canAdvance()}
            onClick={goNext}
          >
            Continue
          </button>
        ) : null}
      </div>
      <SiteFooter className="mt-8" status={false} credits={false} />
    </main>
  );
}

function choiceClass(selected: boolean, extra: string) {
  return `flex min-h-12 w-full justify-between gap-3 rounded-xl border text-left tracking-tight ${extra} ${
    selected ? "border-transparent bg-foreground text-background" : "border-border hover:bg-muted"
  }`;
}

function ChoiceMark({ selected }: { selected: boolean }) {
  if (!selected) return <span className="size-5 shrink-0 rounded-full border border-current opacity-35" aria-hidden="true" />;
  return <Check className="size-5 shrink-0" aria-hidden="true" />;
}
