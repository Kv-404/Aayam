import { cohortLabel, lectureInCohort, type CohortChoice } from "@shared/cohort";
import { coordinatorChoices, divisionMatchesAssigned, findCoordinator } from "@shared/coordinators";
import { lectureMatchesFaculty } from "@shared/faculty";
import type { PublicLecture } from "@shared/types";
import type { ScopeSection } from "@/components/FacultyScopeMenu";
import type { FacultyLens } from "@/lib/prefs";

export interface FacultyBoard {
  label: string;
  badge: "Coordinator" | "Faculty";
  showDivision: boolean;
  /** Cards name the teacher too. Set when the grid mixes several teachers across cohorts. */
  showFaculty: boolean;
  /** Mark the class running now. Off for All classes, where many run at once. */
  showLive: boolean;
  /** Several cohorts at once (All classes, one batch, My cohorts): the grid is one column per cohort, one day at a time. */
  byCohort: boolean;
  lectures: PublicLecture[];
  calendar: { division?: string; faculty?: string } | null;
  sheet?: CohortChoice;
  /** Set when the grid is one person's lectures. */
  facultyFilter: string | null;
  /** Set when the grid is one or more cohorts. Null means every change. */
  watchedDivisions: Set<string> | null;
  sections: ScopeSection[];
  activeId: string;
  signedInName: string;
}

function notBreak(lecture: PublicLecture) {
  return lecture.kind !== "break";
}

function lensId(lens: FacultyLens) {
  if (lens.kind === "cohort") return `cohort:${lens.division}`;
  if (lens.kind === "faculty") return `faculty:${lens.name}`;
  if (lens.kind === "batch") return `batch:${lens.course}|${lens.batch}`;
  return lens.kind;
}

/** Every teacher may open any lens. Only "My cohorts" needs a coordinator. */
function activeLens(lens: FacultyLens | null, hasCohorts: boolean, choices: CohortChoice[]): FacultyLens {
  const fallback: FacultyLens = hasCohorts ? { kind: "cohorts" } : { kind: "self" };
  const stored = lens ?? fallback;
  if (stored.kind === "all" || stored.kind === "self") return stored;
  if (stored.kind === "cohorts") return hasCohorts ? stored : fallback;
  if (stored.kind === "cohort") return choices.some((choice) => choice.division === stored.division) ? stored : fallback;
  if (stored.kind === "faculty") return stored.name ? stored : fallback;
  if (stored.kind === "batch") {
    return choices.some((choice) => choice.course === stored.course && choice.batch === stored.batch) ? stored : fallback;
  }
  return fallback;
}

/** "BTech", "2025-29" becomes "B.Tech 2025–29". */
export function batchName(course: string, batch: string) {
  const program = course.trim().toLowerCase() === "btech" ? "B.Tech" : course;
  return `${program} ${batch.replace("-", "–")}`;
}

function cohortItems(list: CohortChoice[]) {
  return list.map((choice) => ({
    id: `cohort:${choice.division}`,
    label: cohortLabel(choice.division),
    hint: choice.batch,
  }));
}

export function resolveFacultyView({
  lectures,
  choices,
  facultyNames,
  signedInName,
  lens,
}: {
  lectures: PublicLecture[];
  choices: CohortChoice[];
  facultyNames: string[];
  signedInName: string;
  lens: FacultyLens | null;
}): FacultyBoard {
  const person = findCoordinator(signedInName);
  const signed =
    facultyNames.find(
      (name) => name === signedInName || name.toLowerCase() === signedInName.toLowerCase() || lectureMatchesFaculty(name, signedInName),
    ) ?? signedInName;
  const mine = person ? coordinatorChoices(choices, person) : [];
  const ownLectures = lectures.filter((lecture) => notBreak(lecture) && lectureMatchesFaculty(lecture.faculty, signed));

  const active = activeLens(lens, mine.length > 0, choices);
  const sections: ScopeSection[] = [
    {
      title: "Classes",
      items: [
        { id: "self", label: "My classes" },
        { id: "all", label: "All classes" },
      ],
    },
  ];
  if (mine.length > 0) {
    sections.push({
      title: "Your cohorts",
      items: [{ id: "cohorts", label: "All my cohorts" }, ...cohortItems(mine)],
    });
  }
  const groups = new Map<string, CohortChoice[]>();
  for (const choice of choices) {
    const key = `${choice.course} · ${choice.batch}`;
    groups.set(key, [...(groups.get(key) ?? []), choice]);
  }
  for (const [title, group] of groups) {
    const first = group[0]!;
    sections.push({
      title,
      items: [{ id: `batch:${first.course}|${first.batch}`, label: "Whole batch" }, ...cohortItems(group)],
    });
  }
  sections.push({
    title: "All faculty",
    items: facultyNames.map((name) => ({ id: `faculty:${name}`, label: name })),
  });

  let viewLectures = ownLectures;
  let label = signed;
  let showDivision = true;
  let calendar: FacultyBoard["calendar"] = signed ? { faculty: signed } : null;
  let sheet: CohortChoice | undefined;
  let facultyFilter: string | null = signed;
  let watchedDivisions: Set<string> | null = null;

  if (active.kind === "all") {
    viewLectures = lectures.filter(notBreak);
    label = "All classes";
    calendar = null;
    facultyFilter = null;
  } else if (active.kind === "cohorts" && person) {
    viewLectures = lectures.filter(
      (lecture) => notBreak(lecture) && person.cohorts.some((assigned) => divisionMatchesAssigned(lecture.division, assigned)),
    );
    label = "My cohorts";
    calendar = null;
    facultyFilter = null;
    watchedDivisions = new Set(mine.flatMap((choice) => [choice.division, ...choice.also]));
  } else if (active.kind === "cohort") {
    const choice = choices.find((item) => item.division === active.division);
    viewLectures = choice
      ? lectures.filter((lecture) => lectureInCohort(lecture, choice))
      : lectures.filter((lecture) => lecture.division === active.division);
    label = cohortLabel(active.division);
    showDivision = false;
    calendar = { division: active.division };
    sheet = choice;
    facultyFilter = null;
    watchedDivisions = new Set(choice ? [choice.division, ...choice.also] : [active.division]);
  } else if (active.kind === "batch") {
    const group = choices.filter((choice) => choice.course === active.course && choice.batch === active.batch);
    viewLectures = lectures.filter(
      (lecture) => notBreak(lecture) && (group.some((choice) => lectureInCohort(lecture, choice)) || (lecture.course === active.course && lecture.batch === active.batch)),
    );
    label = batchName(active.course, active.batch);
    calendar = null;
    sheet = group[0];
    facultyFilter = null;
    watchedDivisions = new Set(group.flatMap((choice) => [choice.division, ...choice.also]));
  } else if (active.kind === "faculty") {
    viewLectures = lectures.filter((lecture) => notBreak(lecture) && lectureMatchesFaculty(lecture.faculty, active.name));
    label = active.name;
    calendar = { faculty: active.name };
    facultyFilter = active.name;
  }

  return {
    label,
    badge: person ? "Coordinator" : "Faculty",
    showDivision,
    showFaculty: active.kind === "all" || active.kind === "cohorts" || active.kind === "batch",
    showLive: active.kind !== "all" && active.kind !== "batch",
    byCohort: active.kind === "all" || active.kind === "cohorts" || active.kind === "batch",
    lectures: viewLectures,
    calendar,
    sheet,
    facultyFilter,
    watchedDivisions,
    sections,
    activeId: lensId(active),
    signedInName: signed,
  };
}

/** First lens after sign-in: a coordinator opens on their cohorts, everyone else on their own classes. */
export function signInFacultyLens(name: string): FacultyLens {
  return findCoordinator(name) ? { kind: "cohorts" } : { kind: "self" };
}

export function lensFromScopeId(id: string): FacultyLens {
  if (id === "all") return { kind: "all" };
  if (id === "cohorts") return { kind: "cohorts" };
  if (id.startsWith("cohort:")) return { kind: "cohort", division: id.slice("cohort:".length) };
  if (id.startsWith("faculty:")) return { kind: "faculty", name: id.slice("faculty:".length) };
  if (id.startsWith("batch:")) {
    const [course = "", batch = ""] = id.slice("batch:".length).split("|");
    if (course && batch) return { kind: "batch", course, batch };
  }
  return { kind: "self" };
}
