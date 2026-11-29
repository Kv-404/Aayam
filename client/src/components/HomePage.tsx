import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { cohortLabel, cohortPrograms, cohortYears, cohortsInYear, type CohortChoice, DEFAULT_COHORT_CHOICES } from "@shared/cohort";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { AayamIcon } from "@/components/AayamLogo";
import { readStoredCohort, saveRole, saveSetup, saveStudentBatch, type MeetAction, type ThemeId } from "@/lib/prefs";
import { cohortToSlug } from "@/lib/slug";


// No theme step: the theme lives in Settings, so a returning student's theme is never reset.
type Step = "role" | "program" | "batch" | "cohort";

export interface HomePageProps {
  onNavigateCohort: (slug: string) => void;
  choices?: CohortChoice[];
  onOpenFacultyLogin?: () => void;
  onNavigateUrl?: (url: string) => void;
  /** Starts that batch's sheet while the section list is still on screen. */
  onPrefetchBatch?: (course: string, batch: string) => void;
  /** The saved theme; setup keeps it as is. The look props below are no longer shown here. */
  theme: ThemeId;
  onTheme?: (theme: ThemeId) => void;
  colors?: boolean;
  bold?: boolean;
  meet?: MeetAction;
  onColors?: (on: boolean) => void;
  onBold?: (on: boolean) => void;
  onMeet?: (action: MeetAction) => void;
}

function programLabel(course: string) {
  return course.trim().toLowerCase() === "btech" ? "B.Tech" : course;
}

function batchLabel(batch: string) {
  return batch.replace("-", "–");
}

export function HomePage({
  onNavigateCohort,
  choices = DEFAULT_COHORT_CHOICES,
  onOpenFacultyLogin,
  onNavigateUrl,
  onPrefetchBatch,
  theme,
}: HomePageProps) {
  const calm = useReducedMotion();
  const savedCohort = readStoredCohort();
  const [enter] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("enter") ?? ""));
  const [step, setStep] = useState<Step>(enter === "student" ? "program" : "role");
  const [program, setProgram] = useState("");
  const [batch, setBatch] = useState("");
  const [cohort, setCohort] = useState("");

  useEffect(() => {
    if (enter === "faculty") onOpenFacultyLogin?.();
    if (enter) window.history.replaceState(null, "", "/");
  }, [enter, onOpenFacultyLogin]);

  const programs = useMemo(() => cohortPrograms(choices), [choices]);
  const batches = useMemo(() => (program ? cohortYears(choices, program) : []), [choices, program]);
  const cohorts = useMemo(() => (program && batch ? cohortsInYear(choices, program, batch) : []), [choices, program, batch]);

  function openPage(event: MouseEvent, url: string) {
    event.preventDefault();
    if (onNavigateUrl) {
      onNavigateUrl(url);
      return;
    }
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  function openAdmin(event: MouseEvent) {
    openPage(event, "/admin");
  }

  function chooseProgram(course: string) {
    setProgram(course);
    setBatch("");
    setStep("batch");
  }

  function chooseBatch(next: string) {
    setBatch(next);
    saveRole("student");
    saveStudentBatch(program, next);
    onPrefetchBatch?.(program, next);
    setStep("cohort");
  }

  function chooseCohort(division: string) {
    setCohort(division);
    saveRole("student");
    saveStudentBatch(program, batch);
  }

  function finish() {
    if (!cohorts.some((choice) => choice.division === cohort)) return;
    saveRole("student");
    saveStudentBatch(program, batch);
    saveSetup({ role: "student", cohort, faculty: "", theme });
    onNavigateCohort(cohortToSlug(cohort));
  }

  function goBack() {
    if (step === "cohort") {
      setCohort("");
      setStep("batch");
      return;
    }
    if (step === "batch") {
      setStep("program");
      return;
    }
    setStep("role");
  }

  const heading =
    step === "role" ? "I am" : step === "program" ? "Which course?" : step === "batch" ? "Which batch?" : "Which cohort?";
  const note =
    step === "program"
      ? "B.Tech or MCA."
      : step === "batch"
        ? programLabel(program)
        : step === "cohort"
          ? `${programLabel(program)} ${batchLabel(batch)}`
          : "";

  return (
    <div className="flex min-h-dvh flex-col">
    <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-20 pb-4 sm:px-6 sm:pt-24 sm:pb-8">
      <div className="fixed inset-x-0 top-0 z-10 flex items-center justify-between px-5 pt-[max(0.85rem,env(safe-area-inset-top))]">
        <AayamIcon size={26} />
        <div className="flex items-center gap-2">
          <a
            href="/admin"
            onClick={openAdmin}
            className="-mr-2 inline-flex min-h-11 items-center px-2 text-meta text-muted-foreground hover:text-foreground"
          >
            Admin
          </a>
        </div>
      </div>

      {/* Phone: anchored near the top so the list does not jump between steps. Wider: centred. */}
      <div className="flex flex-1 flex-col pt-[8dvh] sm:justify-center sm:pt-0">
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={step}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={calm ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: calm ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <h1 className="text-4xl font-medium tracking-tight">{heading}</h1>
            {note ? <p className="mt-2 text-[15px] leading-[22px] text-muted-foreground tabular-nums">{note}</p> : null}

            {step === "role" && (
              <div className="mt-8 grid gap-3">
                <Choice label="Student" onClick={() => setStep("program")} />
                <Choice label="Faculty" onClick={() => onOpenFacultyLogin?.()} />
                {savedCohort ? (
                  <button
                    type="button"
                    onClick={() => onNavigateCohort(cohortToSlug(savedCohort))}
                    className="mt-1 min-h-11 text-left text-[15px] text-muted-foreground hover:text-foreground"
                  >
                    Continue to {cohortLabel(savedCohort)}
                  </button>
                ) : null}
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-muted-foreground">
                  <a href="https://exam.somyacodes.in/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline">
                    Exam schedule
                  </a>
                </div>
              </div>
            )}

            {step === "program" && (
              <ul className="mt-8 grid gap-3">
                {programs.map((course) => (
                  <li key={course}>
                    <Choice label={programLabel(course)} onClick={() => chooseProgram(course)} />
                  </li>
                ))}
              </ul>
            )}

            {step === "batch" && (
              <ul className="mt-8 grid gap-3">
                {batches.map((item) => (
                  <li key={item}>
                    <Choice label={batchLabel(item)} onClick={() => chooseBatch(item)} />
                  </li>
                ))}
              </ul>
            )}

            {step === "cohort" && (
              <ul className="mt-8 grid max-h-[50dvh] gap-3 overflow-y-auto">
                {cohorts.length > 0 ? (
                  cohorts.map((choice) => (
                    <li key={choice.division}>
                      <Choice
                        label={cohortLabel(choice.division)}
                        selected={cohort === choice.division}
                        onClick={() => chooseCohort(choice.division)}
                      />
                    </li>
                  ))
                ) : (
                  <li className="rounded-2xl border border-border px-5 py-4 text-sm text-muted-foreground">No sections for this year yet.</li>
                )}
              </ul>
            )}
          </m.div>
        </AnimatePresence>
      </div>

      {step !== "role" && (
        <div className="sticky bottom-0 -mx-4 mt-6 flex items-center gap-3 bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:px-0">
          <button type="button" onClick={goBack} className="inline-flex min-h-11 items-center gap-1.5 px-1 text-[15px] text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </button>
          {step === "cohort" ? (
            <button
              type="button"
              data-testid="home-continue"
              onClick={finish}
              disabled={!cohort}
              aria-disabled={!cohort}
              className="ml-auto h-12 flex-1 rounded-xl bg-foreground px-5 text-[15px] font-medium text-background transition-transform active:scale-[0.97] disabled:opacity-45 sm:flex-none"
            >
              Continue
            </button>
          ) : null}
        </div>
      )}

    </main>
    <SiteFooter className="px-5 pb-[max(1rem,env(safe-area-inset-bottom))]" />
    </div>
  );
}

/** A step choice. With `selected` it is a pick (cohort) that Continue confirms; without it, tapping moves on. */
function Choice({ label, onClick, selected }: { label: string; onClick: () => void; selected?: boolean }) {
  const pick = selected !== undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pick ? selected : undefined}
      className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-left text-lg font-medium tracking-tight tabular-nums transition-colors duration-200 ${
        selected ? "border-transparent bg-foreground text-background" : "border-border hover:bg-muted"
      }`}
    >
      {label}
      {pick ? (
        selected ? (
          <Check className="size-5 shrink-0" aria-hidden="true" />
        ) : (
          <span className="size-5 shrink-0 rounded-full border border-input" aria-hidden="true" />
        )
      ) : (
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </button>
  );
}

export default HomePage;
