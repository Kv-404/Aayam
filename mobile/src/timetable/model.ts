import { useEffect, useMemo, useState } from "react";
import type { BootstrapResponse, ChangeEvent, PublicLecture } from "@shared/types.ts";
import { cohortChoices, cohortLabel, lectureInCohort, type CohortChoice } from "@shared/cohort.ts";
import { changeMatchesFaculty, lectureMatchesFaculty, listFacultyNames } from "@shared/faculty.ts";
import { coordinatorChoices, findCoordinator } from "@shared/coordinators.ts";
import { zonedNow } from "@web/time.ts";
import type { Who } from "../prefs";
import type { CardLens } from "../cards";

/** Teacher views, same ids as the site's scope menu: own classes, All classes, a coordinator's cohorts, a batch, a cohort, a person. */
export type FacultyLens = "mine" | "all" | "cohorts" | `batch:${string}` | `cohort:${string}` | `faculty:${string}`;

export const lensLabel = { mine: "My classes", cohorts: "My cohorts", all: "All classes" } as const;
export const programName = (course: string) => (course.trim().toLowerCase() === "btech" ? "B.Tech" : course);
export const batchName = (course: string, batch: string) => `${programName(course)} ${batch.replace("-", "–")}`;

export interface TimetableModel {
  /** The lens's lectures, sorted by day, start, cohort. */
  mine: PublicLecture[];
  /** Updates list for the lens. */
  changes: ChangeEvent[];
  /** The person's own classes: reminders and widgets (never All classes). */
  ownLectures: PublicLecture[];
  cardLens: CardLens;
  /** Several cohorts on one grid: no NOW mark. */
  wide: boolean;
  title: string;
  subtitle: string;
  calendarScope: { division?: string; faculty?: string };
  /** The student's own batch sheet; "" for teachers. */
  sheetUrl: string;
  /** "cohorts" for a coordinator, else "mine". */
  defaultLens: FacultyLens;
}

const byTime = (a: PublicLecture, b: PublicLecture) => (a.date ?? "").localeCompare(b.date ?? "") || a.startMinutes - b.startMinutes || a.division.localeCompare(b.division);

/** Every cohort choice the timetable knows, grouped by course and batch. */
export function useScopeLists(data: BootstrapResponse) {
  const allChoices = useMemo(() => (data.choices?.length ? data.choices : cohortChoices(data.lectures)), [data.choices, data.lectures]);
  const facultyNames = useMemo(
    () => (data.faculties?.length ? data.faculties : listFacultyNames(data.lectures.filter((lecture) => lecture.kind !== "break").map((lecture) => lecture.faculty))),
    [data.faculties, data.lectures],
  );
  const batchGroups = useMemo(() => {
    const groups = new Map<string, CohortChoice[]>();
    for (const choice of allChoices) {
      const key = `${choice.course}|${choice.batch}`;
      groups.set(key, [...(groups.get(key) ?? []), choice]);
    }
    return [...groups.entries()];
  }, [allChoices]);
  return { allChoices, facultyNames, batchGroups };
}

/** True when a saved lens still names something in this timetable. */
function lensExists(lens: FacultyLens, allChoices: CohortChoice[], facultyNames: string[], coordinator: boolean) {
  if (lens === "mine" || lens === "all") return true;
  if (lens === "cohorts") return coordinator;
  if (lens.startsWith("batch:")) {
    const [course, batch] = lens.slice("batch:".length).split("|");
    return allChoices.some((choice) => choice.course === course && choice.batch === batch);
  }
  if (lens.startsWith("cohort:")) return allChoices.some((choice) => choice.division === lens.slice("cohort:".length));
  if (lens.startsWith("faculty:")) return facultyNames.includes(lens.slice("faculty:".length));
  return false;
}

/**
 * Everything the screens show for one person and lens, memoised on the bootstrap body (the API keeps the
 * same object on a 304, so polling does not re-render cards). `lens` is ignored for students; an unknown
 * saved lens falls back to `defaultLens`.
 */
export function useTimetableModel(data: BootstrapResponse, who: Who, requested: FacultyLens): TimetableModel {
  const faculty = who.role === "faculty" ? who.faculty : null;
  const coordinator = faculty ? findCoordinator(faculty.faculty) : undefined;
  const { allChoices, facultyNames } = useScopeLists(data);
  const defaultLens: FacultyLens = coordinator ? "cohorts" : "mine";
  const view: FacultyLens = !faculty ? "mine" : lensExists(requested, allChoices, facultyNames, !!coordinator) ? requested : defaultLens;
  const myCohorts = useMemo(() => (coordinator ? coordinatorChoices(allChoices, coordinator) : []), [coordinator, allChoices]);

  const pickedBatch = view.startsWith("batch:") ? view.slice("batch:".length) : "";
  const batchGroup = useMemo(() => {
    if (!pickedBatch) return [];
    const [course, batch] = pickedBatch.split("|");
    return allChoices.filter((choice) => choice.course === course && choice.batch === batch);
  }, [allChoices, pickedBatch]);
  const pickedCohort = view.startsWith("cohort:") ? view.slice("cohort:".length) : "";
  const cohortChoice = pickedCohort ? allChoices.find((choice) => choice.division === pickedCohort) : undefined;
  const pickedFaculty = view.startsWith("faculty:") ? view.slice("faculty:".length) : "";
  const wide = !!faculty && (view === "all" || view === "cohorts" || !!pickedBatch);
  const student = who.role === "student" ? who.student : null;
  const studentKey = student ? `${student.course}|${student.batch}|${student.division}` : "";
  const facultyName = faculty?.faculty ?? "";
  const studentChoice = useMemo(
    () => (student ? data.choices?.find((item) => item.division === student.division && item.course === student.course && item.batch === student.batch) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.choices, studentKey],
  );

  const mine = useMemo(() => {
    let list: PublicLecture[];
    if (student) {
      list = data.lectures.filter((lecture) => lectureInCohort(lecture, studentChoice ?? student));
    } else if (view === "all") {
      list = data.lectures.filter((lecture) => lecture.kind !== "break");
    } else if (view === "cohorts") {
      list = data.lectures.filter((lecture) => lecture.kind !== "break" && myCohorts.some((choice) => lectureInCohort(lecture, choice)));
    } else if (pickedBatch) {
      const [course, batch] = pickedBatch.split("|");
      list = data.lectures.filter(
        (lecture) => lecture.kind !== "break" && (batchGroup.some((choice) => lectureInCohort(lecture, choice)) || (lecture.course === course && lecture.batch === batch)),
      );
    } else if (pickedCohort) {
      list = cohortChoice ? data.lectures.filter((lecture) => lectureInCohort(lecture, cohortChoice)) : data.lectures.filter((lecture) => lecture.division === pickedCohort);
    } else {
      // Lunch and OFF rows carry no faculty, so they never show on a teacher's timetable.
      const name = pickedFaculty || facultyName;
      list = data.lectures.filter((lecture) => lecture.kind !== "break" && lectureMatchesFaculty(lecture.faculty, name));
    }
    return [...list].sort(byTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.lectures, studentChoice, studentKey, view, myCohorts, batchGroup, cohortChoice, facultyName]);

  const changes = useMemo(() => {
    if (student) {
      // The cohort and its shared column, same as the site's watched divisions.
      const divisions = new Set([student.division, ...(studentChoice?.also ?? [])]);
      return data.changes.filter((change) => !change.division || divisions.has(change.division));
    }
    if (view === "all") return data.changes;
    const group = view === "cohorts" ? myCohorts : pickedBatch ? batchGroup : cohortChoice ? [cohortChoice] : null;
    if (group || pickedCohort) {
      const divisions = new Set(group?.length ? group.flatMap((choice) => [choice.division, ...choice.also]) : [pickedCohort]);
      return data.changes.filter((change) => !change.division || divisions.has(change.division));
    }
    const ids = new Set(mine.map((lecture) => lecture.id));
    return data.changes.filter((change) => changeMatchesFaculty(change, pickedFaculty || facultyName, ids));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.changes, studentChoice, studentKey, view, myCohorts, mine, batchGroup, cohortChoice, facultyName]);

  const ownLectures = useMemo(
    () => (faculty ? data.lectures.filter((lecture) => lecture.kind !== "break" && lectureMatchesFaculty(lecture.faculty, facultyName)).sort(byTime) : mine),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.lectures, facultyName, mine],
  );

  // One cohort names the teacher, like a student sees it. One person names the cohort, never their own name.
  const cardLens: CardLens = !faculty || pickedCohort ? "student" : wide ? "all" : "faculty";

  const title = !faculty
    ? cohortLabel(student?.division ?? "")
    : view === "mine"
      ? faculty.faculty
      : view === "all" || view === "cohorts"
        ? lensLabel[view]
        : pickedBatch
          ? batchName(pickedBatch.split("|")[0] ?? "", pickedBatch.split("|")[1] ?? "")
          : pickedCohort
            ? cohortLabel(pickedCohort)
            : pickedFaculty;
  // A code sign-in has no email, so the line falls back to the badge alone.
  const subtitle = student
    ? `${programName(student.course)} · ${student.batch.replace("-", "–")}`
    : faculty
      ? [coordinator ? "Coordinator" : "Faculty", faculty.email.trim()].filter(Boolean).join(" · ")
      : "";
  const calendarScope = faculty ? (pickedCohort ? { division: pickedCohort } : { faculty: pickedFaculty || faculty.faculty }) : { division: student?.division };
  // The picked batch's own workbook; never another batch's (site's `sheetUrlFor`).
  const sheetUrl = student
    ? (data.sheets.find((sheet) => sheet.batch.trim().toLowerCase() === student.batch.trim().toLowerCase() && sheet.course.trim().toLowerCase() === student.course.trim().toLowerCase())?.spreadsheetUrl ?? "")
    : "";

  return { mine, changes, ownLectures, cardLens, wide, title, subtitle, calendarScope, sheetUrl, defaultLens };
}

/**
 * The phone's own clock, ticking every 30 s, in the timetable's zone. `data.now` is frozen while the
 * server answers 304 or the app is offline.
 */
export function useClock(timezone: string) {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return useMemo(() => zonedNow(new Date(clock), timezone), [clock, timezone]);
}

export const stamp = (date: string | null, minutes: number) => `${date ?? ""}${String(minutes).padStart(4, "0")}`;

/**
 * Days the pager and the week board page through: every day the sheet publishes this week, plus any
 * day in the lens. A teacher's free Wednesday is still a page ("Free day"), not a gap.
 */
export function useWeekDays(data: BootstrapResponse, lectures: PublicLecture[]) {
  return useMemo(() => {
    const days = new Set<string>();
    for (const lecture of data.lectures) if (lecture.date) days.add(lecture.date);
    for (const lecture of lectures) if (lecture.date) days.add(lecture.date);
    return [...days].sort();
  }, [data.lectures, lectures]);
}

/** Is this lecture on right now (never in a wide view, where many run at once)? */
export function liveCheck(now: { iso: string; minutes: number }, wide: boolean) {
  return (lecture: PublicLecture) => !wide && lecture.kind !== "break" && lecture.date === now.iso && lecture.startMinutes <= now.minutes && now.minutes < lecture.endMinutes;
}

/** The first class still to come after `stamp` (cancelled and OFF skipped). */
export function nextClass(lectures: PublicLecture[], after: string) {
  return lectures.find((lecture) => lecture.kind === "lecture" && lecture.displayStatus !== "cancelled" && lecture.subject.trim().toUpperCase() !== "OFF" && stamp(lecture.date, lecture.endMinutes) > after);
}
