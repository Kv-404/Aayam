import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { themeIds, type ThemeId } from "./themes";

// Same key names and value shapes as client/src/lib/prefs.ts.
const ROLE = "timetable-role";
const COHORT = "timetable-cohort"; // division string, year included
const BATCH = "timetable-student-batch"; // JSON { course, batch }
const SETUP = "timetable-setup";
const FACULTY = "timetable-faculty";
const FACULTY_EMAIL = "timetable-faculty-email";
// Left by the removed "can see all" flag. Log out still clears it.
const CAN_SEE_ALL = "timetable-can-see-all-faculty";
const THEME = "timetable-theme";
const COLORS = "timetable-colors";
const BOLD = "timetable-bold";
const MEET = "timetable-meet";
const SEARCH = "timetable-search-history";
// Phone app only: the last tab picked in the nav bar.
const VIEW = "timetable-app-view";
// Same key and JSON shape as the site: a teacher's last view.
const FACULTY_LENS = "timetable-faculty-lens";
// `detectedAt` of the newest change the person has seen on the Updates tab. Drives the unread badge.
const CHANGES_SEEN = "timetable-changes-seen";
const EXAM_RECENT = "timetable-exam-recent";
const EXAM_SELECTED = "timetable-exam-selected";
const EXAM_VIEW = "timetable-exam-view";
const SESSION = "timetable-faculty-session";
// Phone app only: the one-time `state` of a Google sign-in in progress. Survives Android killing the app.
const PENDING_AUTH = "timetable-app-auth-state";
const PENDING_AUTH_MS = 10 * 60 * 1000;

export interface StudentPick {
  division: string;
  course: string;
  batch: string;
}

export interface FacultyPick {
  faculty: string;
  email: string;
}

export type Who = { role: "student"; student: StudentPick } | { role: "faculty"; faculty: FacultyPick };

export interface Look {
  theme: ThemeId;
  colors: boolean;
  bold: boolean;
  meet: "open" | "copy";
}

export const defaultLook: Look = { theme: "dark", colors: true, bold: false, meet: "open" };

export async function readWho(): Promise<Who | null> {
  try {
    const values = Object.fromEntries(await AsyncStorage.multiGet([SETUP, ROLE, COHORT, BATCH, FACULTY, FACULTY_EMAIL]));
    if (values[SETUP] !== "1") return null;
    if (values[ROLE] === "student" && values[COHORT] && values[BATCH]) {
      const { course, batch } = JSON.parse(values[BATCH]) as { course: string; batch: string };
      return { role: "student", student: { division: values[COHORT], course, batch } };
    }
    if (values[ROLE] === "faculty" && values[FACULTY] && (await readSession())) {
      return { role: "faculty", faculty: { faculty: values[FACULTY], email: values[FACULTY_EMAIL] ?? "" } };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveStudent(pick: StudentPick) {
  await AsyncStorage.multiSet([
    [ROLE, "student"],
    [COHORT, pick.division],
    [BATCH, JSON.stringify({ course: pick.course, batch: pick.batch })],
    [SETUP, "1"],
  ]);
}

export async function saveFaculty(pick: FacultyPick, token: string) {
  await SecureStore.setItemAsync(SESSION, token);
  await AsyncStorage.multiSet([
    [ROLE, "faculty"],
    [FACULTY, pick.faculty],
    [FACULTY_EMAIL, pick.email],
    [SETUP, "1"],
  ]);
}

export async function readSession() {
  try {
    return await SecureStore.getItemAsync(SESSION);
  } catch {
    return null;
  }
}

/** Remember the sign-in `state` before the browser opens. A newer sign-in replaces an older one. */
export async function savePendingAuth(state: string) {
  await SecureStore.setItemAsync(PENDING_AUTH, JSON.stringify({ state, createdAt: Date.now() }));
}

/**
 * True once for the saved `state`, if it is under 10 min old; the saved state is then deleted.
 * A link with another state leaves the pending sign-in alone.
 */
export async function takePendingAuth(state: string) {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_AUTH);
    if (!raw) return false;
    const saved = JSON.parse(raw) as { state?: string; createdAt?: number };
    const expired = !saved.createdAt || Date.now() - saved.createdAt > PENDING_AUTH_MS;
    if (expired) await SecureStore.deleteItemAsync(PENDING_AUTH).catch(() => undefined);
    if (expired || !state || saved.state !== state) return false;
    await SecureStore.deleteItemAsync(PENDING_AUTH);
    return true;
  } catch {
    return false;
  }
}

/** Log out: the same keys the site clears. Theme, colours and Meet choice stay. */
export async function clearWho() {
  await AsyncStorage.multiRemove([BATCH, ROLE, COHORT, SETUP, FACULTY, FACULTY_EMAIL, FACULTY_LENS, CAN_SEE_ALL, "timetable-unlocked-batches"]);
  await SecureStore.deleteItemAsync(SESSION).catch(() => undefined);
}

export async function readLook(): Promise<Look> {
  try {
    const values = Object.fromEntries(await AsyncStorage.multiGet([THEME, COLORS, BOLD, MEET]));
    const stored = values[THEME] === "calendar" ? "light" : values[THEME];
    return {
      theme: themeIds.includes(stored as ThemeId) ? (stored as ThemeId) : "dark",
      colors: values[COLORS] !== "0",
      bold: values[BOLD] === "1",
      meet: values[MEET] === "copy" ? "copy" : "open",
    };
  } catch {
    return defaultLook;
  }
}

export async function saveLook(look: Look) {
  await AsyncStorage.multiSet([
    [THEME, look.theme],
    [COLORS, look.colors ? "1" : "0"],
    [BOLD, look.bold ? "1" : "0"],
    [MEET, look.meet],
  ]).catch(() => undefined);
}

export async function readSearchHistory(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(SEARCH);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

export async function saveSearchHistory(list: string[]) {
  await AsyncStorage.setItem(SEARCH, JSON.stringify(list.slice(0, 8))).catch(() => undefined);
}

export type TimetableView = "day" | "week" | "exams" | "updates" | "settings";
const views: TimetableView[] = ["day", "week", "exams", "updates", "settings"];

export async function readView(): Promise<TimetableView | null> {
  try {
    const value = await AsyncStorage.getItem(VIEW);
    return views.includes(value as TimetableView) ? (value as TimetableView) : null;
  } catch {
    return null;
  }
}

export async function saveView(view: TimetableView) {
  await AsyncStorage.setItem(VIEW, view).catch(() => undefined);
}

/**
 * A teacher's view as the app names it (same ids as the scope list):
 * own classes, All classes, a coordinator's cohorts, a batch, a cohort, a person.
 */
export type LensId = "mine" | "all" | "cohorts" | `batch:${string}` | `cohort:${string}` | `faculty:${string}`;

/** Reads the site's JSON shape (`{ kind: "self" }`, `{ kind: "batch", course, batch }`, …) as a lens id. */
export async function readFacultyLens(): Promise<LensId | null> {
  try {
    const raw = await AsyncStorage.getItem(FACULTY_LENS);
    const lens = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    switch (lens?.kind) {
      case "self":
        return "mine";
      case "all":
      case "cohorts":
        return lens.kind;
      case "cohort":
        return text(lens.division) ? `cohort:${text(lens.division)}` : null;
      case "faculty":
        return text(lens.name) ? `faculty:${text(lens.name)}` : null;
      case "batch":
        return text(lens.course) && text(lens.batch) ? `batch:${text(lens.course)}|${text(lens.batch)}` : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export async function saveFacultyLens(lens: LensId) {
  const [kind, ...rest] = lens.split(":");
  const value = rest.join(":");
  const shape =
    kind === "mine"
      ? { kind: "self" }
      : kind === "cohort"
        ? { kind, division: value }
        : kind === "faculty"
          ? { kind, name: value }
          : kind === "batch"
            ? { kind, course: value.split("|")[0] ?? "", batch: value.split("|")[1] ?? "" }
            : { kind };
  await AsyncStorage.setItem(FACULTY_LENS, JSON.stringify(shape)).catch(() => undefined);
}

export async function readChangesSeen() {
  try {
    return (await AsyncStorage.getItem(CHANGES_SEEN)) ?? "";
  } catch {
    return "";
  }
}

export async function saveChangesSeen(detectedAt: string) {
  await AsyncStorage.setItem(CHANGES_SEEN, detectedAt).catch(() => undefined);
}

export async function readExamRecent(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(EXAM_RECENT);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string").slice(0, 6);
  } catch {
    return [];
  }
}

export async function rememberExamStudent(studentId: string): Promise<string[]> {
  const prev = await readExamRecent();
  const next = [studentId, ...prev.filter((id) => id !== studentId)].slice(0, 6);
  await AsyncStorage.setItem(EXAM_RECENT, JSON.stringify(next)).catch(() => undefined);
  return next;
}

export async function readExamSelected(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(EXAM_SELECTED)) ?? "";
  } catch {
    return "";
  }
}

export async function saveExamSelected(studentId: string) {
  if (!studentId) await AsyncStorage.removeItem(EXAM_SELECTED).catch(() => undefined);
  else await AsyncStorage.setItem(EXAM_SELECTED, studentId).catch(() => undefined);
}

export type ExamViewId = "timeline" | "compact" | "subject";
const examViews: ExamViewId[] = ["timeline", "compact", "subject"];

export async function readExamView(): Promise<ExamViewId> {
  try {
    const raw = await AsyncStorage.getItem(EXAM_VIEW);
    return examViews.includes(raw as ExamViewId) ? (raw as ExamViewId) : "timeline";
  } catch {
    return "timeline";
  }
}

export async function saveExamView(view: ExamViewId) {
  await AsyncStorage.setItem(EXAM_VIEW, view).catch(() => undefined);
}
