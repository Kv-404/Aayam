export const themeIds = ["dark", "light", "nord", "catppuccin", "dracula", "rose", "ocean", "matcha", "sunset"] as const;
export type ThemeId = (typeof themeIds)[number];

export const themes: { id: ThemeId; name: string; dark: boolean; blurb: string; swatch: [string, string, string] }[] = [
  { id: "dark", name: "Dark", dark: true, blurb: "Black and white", swatch: ["#111111", "#f4f4f5", "#3f3f46"] },
  { id: "light", name: "Light", dark: false, blurb: "Clean paper", swatch: ["#ffffff", "#171717", "#e4e4e7"] },
  { id: "nord", name: "Nord", dark: true, blurb: "Cool arctic", swatch: ["#2e3440", "#eceff4", "#88c0d0"] },
  { id: "catppuccin", name: "Catppuccin", dark: true, blurb: "Soft mocha", swatch: ["#1e1e2e", "#cdd6f4", "#cba6f7"] },
  { id: "dracula", name: "Dracula", dark: true, blurb: "Purple night", swatch: ["#282a36", "#f8f8f2", "#bd93f9"] },
  { id: "rose", name: "Rosé Pine", dark: true, blurb: "Dusty rose", swatch: ["#191724", "#e0def4", "#ebbcba"] },
  { id: "ocean", name: "Ocean", dark: true, blurb: "Deep blue", swatch: ["#0b1d36", "#e7f0ff", "#38bdf8"] },
  { id: "matcha", name: "Matcha", dark: true, blurb: "Green night", swatch: ["#121a14", "#e7f5ea", "#86efac"] },
  { id: "sunset", name: "Sunset", dark: true, blurb: "Warm pop", swatch: ["#1c1214", "#ffe8dc", "#fb7185"] },
];

const setupKey = "timetable-setup";
const cohortKey = "timetable-cohort";
const roleKey = "timetable-role";
const facultyKey = "timetable-faculty";
const themeKey = "timetable-theme";
const colorsKey = "timetable-colors";
const boldKey = "timetable-bold";
const meetKey = "timetable-meet";
/** Left by the removed "can see all" flag. Faculty sign-out still clears it. */
const canSeeAllKey = "timetable-can-see-all-faculty";
const facultyEmailKey = "timetable-faculty-email";
const facultyLensKey = "timetable-faculty-lens";
const facultyPreviewKey = "timetable-faculty-preview";
const facultySessionKey = "timetable-faculty-session";
/** Left by the removed batch PIN gate. Student logout still clears it. */
const unlockedBatchesKey = "timetable-unlocked-batches";
const studentBatchKey = "timetable-student-batch";
const notifyHintKey = "timetable-notify-hint";
const examNoticeKey = "timetable-exam-notice";
const pushSyncedKey = "timetable-push-synced";
const appPromptKey = "timetable-app-prompt";

export type MeetAction = "open" | "copy";

function storageGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Choices still apply for this visit when storage is blocked.
  }
}

const changesSeenKey = "timetable-changes-seen";

/** Highest change id the Updates tab has shown. `null` when the device has never opened it. */
export function readChangesSeen(): number | null {
  const raw = storageGet(changesSeenKey);
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function saveChangesSeen(id: number) {
  storageSet(changesSeenKey, String(id));
}

/** The push subscription last sent to the server, with the day it was sent. Re-sent at most once a day. */
export function readPushSynced() {
  return storageGet(pushSyncedKey) ?? "";
}

export function savePushSynced(signature: string) {
  storageSet(pushSyncedKey, signature);
}

export function readSetup() {
  return storageGet(setupKey) === "1";
}

export function hasChosenRole() {
  const role = storageGet(roleKey);
  return role === "student" || role === "faculty";
}

export type ViewerRole = "student" | "faculty";

export function readRole(): ViewerRole {
  return storageGet(roleKey) === "faculty" ? "faculty" : "student";
}

export function readNotifyHintClosed() {
  return storageGet(notifyHintKey) === "1";
}

export function closeNotifyHint() {
  storageSet(notifyHintKey, "1");
}

export function readExamNoticeClosed() {
  return storageGet(examNoticeKey) === "1";
}

export function closeExamNotice() {
  storageSet(examNoticeKey, "1");
}

/** "Get the Aayam app" stays hidden until this time (ms since epoch), set by Dismiss or Download. */
export function readAppPromptSnoozed(now = Date.now()) {
  const until = Number(storageGet(appPromptKey));
  return Number.isFinite(until) && until > now;
}

export function snoozeAppPrompt(days = 14, now = Date.now()) {
  storageSet(appPromptKey, String(now + days * 24 * 60 * 60 * 1000));
}

/** Exam time ended: the banner shows again next exam time. */
export function reopenExamNotice() {
  storageSet(examNoticeKey, "0");
}

export function readStoredCohort() {
  return storageGet(cohortKey) ?? "";
}

export function readStoredFaculty() {
  return storageGet(facultyKey) ?? "";
}

export type FacultyLens =
  | { kind: "self" }
  | { kind: "all" }
  | { kind: "cohorts" }
  | { kind: "cohort"; division: string }
  | { kind: "batch"; course: string; batch: string }
  | { kind: "faculty"; name: string };

export function readFacultyEmail() {
  return storageGet(facultyEmailKey) ?? "";
}

export function saveFacultyEmail(email: string) {
  if (email) storageSet(facultyEmailKey, email);
  else {
    try {
      localStorage.removeItem(facultyEmailKey);
    } catch {
      // A blocked store still drops the address for this visit.
    }
  }
}

export function readFacultyPreview() {
  return storageGet(facultyPreviewKey) === "1";
}

export function saveFacultyPreview(on: boolean) {
  storageSet(facultyPreviewKey, on ? "1" : "0");
}

export function readFacultyLens(): FacultyLens | null {
  const raw = storageGet(facultyLensKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FacultyLens;
    if (!parsed || typeof parsed !== "object" || !("kind" in parsed)) return null;
    if (parsed.kind === "self" || parsed.kind === "all" || parsed.kind === "cohorts") return { kind: parsed.kind };
    if (parsed.kind === "cohort" && typeof parsed.division === "string" && parsed.division) return parsed;
    if (parsed.kind === "faculty" && typeof parsed.name === "string" && parsed.name) return parsed;
    if (parsed.kind === "batch" && typeof parsed.course === "string" && typeof parsed.batch === "string" && parsed.course && parsed.batch) return parsed;
  } catch {
    return null;
  }
  return null;
}

export function saveFacultyLens(lens: FacultyLens) {
  storageSet(facultyLensKey, JSON.stringify(lens));
}

export function clearFacultyBrowse() {
  saveFacultyEmail("");
  saveFacultyPreview(false);
  try {
    localStorage.removeItem(canSeeAllKey);
    localStorage.removeItem(facultyLensKey);
    localStorage.removeItem(facultyKey);
    if (storageGet(roleKey) === "faculty") localStorage.removeItem(roleKey);
  } catch {
    // The sign-out still leaves faculty mode.
  }
}

export function saveStudentBatch(course: string, batch: string) {
  storageSet(studentBatchKey, JSON.stringify({ course, batch }));
}

export function readStudentBatch(): { course: string; batch: string } | null {
  const raw = storageGet(studentBatchKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.course === "string" && typeof parsed.batch === "string") {
      return parsed;
    }
  } catch {}
  return null;
}

export function clearStudentAuth() {
  try {
    localStorage.removeItem(studentBatchKey);
    localStorage.removeItem(unlockedBatchesKey);
    localStorage.removeItem(cohortKey);
    localStorage.removeItem(roleKey);
    localStorage.removeItem(setupKey);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("timetable-snapshot:division:") || k.startsWith("timetable-snapshot:batch:"))) {
        localStorage.removeItem(k);
      }
    }
  } catch {}
}

const snapshotPrefix = "timetable-snapshot:";

export function scopeSnapshotKey(scope: { division?: string; faculty?: string; course?: string; batch?: string; all?: boolean }): string {
  if (scope.all) return `${snapshotPrefix}all`;
  if (scope.faculty) return `${snapshotPrefix}faculty:${scope.faculty.toLowerCase().trim()}`;
  if (scope.division) return `${snapshotPrefix}division:${scope.division.toLowerCase().trim()}`;
  if (scope.course || scope.batch) return `${snapshotPrefix}batch:${(scope.course ?? "").toLowerCase().trim()}:${(scope.batch ?? "").toLowerCase().trim()}`;
  return `${snapshotPrefix}default`;
}

export function readCachedBootstrap<T = any>(scope: { division?: string; faculty?: string; course?: string; batch?: string; all?: boolean }): T | undefined {
  if (typeof window === "undefined") return undefined;
  const key = scopeSnapshotKey(scope);
  const raw = storageGet(key);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.lectures) && parsed.lectures.length > 0) {
      return parsed as T;
    }
  } catch {}
  return undefined;
}

export function saveCachedBootstrap(scope: { division?: string; faculty?: string; course?: string; batch?: string; all?: boolean }, data: any) {
  if (typeof window === "undefined" || !data || !Array.isArray(data.lectures) || data.lectures.length === 0) return;
  const key = scopeSnapshotKey(scope);
  try {
    storageSet(key, JSON.stringify(data));
  } catch {}
}

export function readStoredTheme(): ThemeId {
  const stored = storageGet(themeKey);
  if (stored === "calendar") {
    storageSet(themeKey, "light");
    return "light";
  }
  if (themeIds.includes(stored as ThemeId)) return stored as ThemeId;
  if (storageGet("theme") === "light") return "light";
  return "dark";
}

export function readStoredColors() {
  return storageGet(colorsKey) !== "0";
}

export function readStoredBold() {
  return storageGet(boldKey) === "1";
}

/** Absent key stays "open" so a saved theme and cohort are left alone. */
export function readStoredMeet(): MeetAction {
  return storageGet(meetKey) === "copy" ? "copy" : "open";
}

export function themeMeta(id: ThemeId) {
  return themes.find((theme) => theme.id === id) ?? themes[0]!;
}

export function applyTheme(id: ThemeId) {
  const theme = themeMeta(id);
  document.documentElement.dataset.theme = theme.id;
  document.documentElement.classList.toggle("dark", theme.dark);
  document.documentElement.style.colorScheme = theme.dark ? "dark" : "light";
  storageSet(themeKey, theme.id);
  storageSet("theme", theme.dark ? "dark" : "light");
}

export function applyColors(on: boolean) {
  document.documentElement.dataset.colors = on ? "on" : "off";
  storageSet(colorsKey, on ? "1" : "0");
}

export function applyBold(on: boolean) {
  document.documentElement.dataset.bold = on ? "on" : "off";
  storageSet(boldKey, on ? "1" : "0");
}

export function saveMeet(action: MeetAction) {
  storageSet(meetKey, action);
}

export function saveCohort(division: string) {
  if (division) {
    storageSet(cohortKey, division);
    storageSet(roleKey, "student");
  }
}

export function saveFaculty(name: string) {
  if (name) {
    storageSet(facultyKey, name);
    storageSet(roleKey, "faculty");
  }
}

const deviceCookie = "timetable_faculty_device";
const sessionDb = "aayam-faculty";
const sessionStore = "session";

function writeDeviceCookie(token: string) {
  if (typeof document === "undefined") return;
  const maxAge = token ? 7 * 24 * 60 * 60 : 0;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${deviceCookie}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

export function readDeviceFacultySession() {
  if (typeof document === "undefined") return "";
  const prefix = `${deviceCookie}=`;
  const item = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  if (!item) return "";
  try {
    return decodeURIComponent(item.slice(prefix.length));
  } catch {
    return "";
  }
}

function sessionDatabase() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise<IDBDatabase | null>((resolve) => {
    const request = indexedDB.open(sessionDb, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(sessionStore)) db.createObjectStore(sessionStore);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

function mirrorFacultySession(token: string) {
  void sessionDatabase().then((db) => {
    if (!db) return;
    const tx = db.transaction(sessionStore, "readwrite");
    const store = tx.objectStore(sessionStore);
    if (token) store.put(token, "token");
    else store.delete("token");
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  }).catch(() => {
    // The local copy and the device cookie still hold the sign-in.
  });
}

export function readMirroredFacultySession() {
  return sessionDatabase().then((db) => {
    if (!db) return "";
    return new Promise<string>((resolve) => {
      const tx = db.transaction(sessionStore, "readonly");
      const request = tx.objectStore(sessionStore).get("token");
      request.onsuccess = () => {
        db.close();
        resolve(typeof request.result === "string" ? request.result : "");
      };
      request.onerror = () => {
        db.close();
        resolve("");
      };
    });
  }).catch(() => "");
}

export function readFacultySession() {
  return storageGet(facultySessionKey) ?? "";
}

export function saveFacultySession(token: string) {
  if (!token) return;
  storageSet(facultySessionKey, token);
  writeDeviceCookie(token);
  mirrorFacultySession(token);
}

export function clearFacultySession() {
  try {
    localStorage.removeItem(facultySessionKey);
  } catch {
    // The cookie clear still signs the browser out.
  }
  writeDeviceCookie("");
  mirrorFacultySession("");
}

export function saveRole(role: ViewerRole) {
  storageSet(roleKey, role);
}

export function saveSetup(choices: { role: ViewerRole; cohort: string; faculty: string; theme: ThemeId }) {
  storageSet(roleKey, choices.role);
  if (choices.role === "student" && choices.cohort) {
    saveCohort(choices.cohort);
  } else if (choices.role === "faculty" && choices.faculty) {
    saveFaculty(choices.faculty);
  } else {
    if (choices.cohort) storageSet(cohortKey, choices.cohort);
    if (choices.faculty) storageSet(facultyKey, choices.faculty);
  }
  applyTheme(choices.theme);
  storageSet(setupKey, "1");
}

const searchHistoryKey = "timetable-search-history";
const searchHistoryLimit = 8;

function normalizeSearchHistory(items: unknown[]) {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(trimmed);
    if (next.length === searchHistoryLimit) break;
  }
  return next;
}

export function readSearchHistory(): string[] {
  try {
    const raw = storageGet(searchHistoryKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalizeSearchHistory(parsed);
  } catch {
    return [];
  }
}

export function rememberSearch(query: string) {
  const trimmed = query.trim();
  if (!trimmed) return readSearchHistory();
  const next = normalizeSearchHistory([trimmed, ...readSearchHistory()]);
  storageSet(searchHistoryKey, JSON.stringify(next));
  return next;
}

export function forgetSearch(query: string) {
  const key = query.trim().toLowerCase();
  const next = readSearchHistory().filter((item) => item.toLowerCase() !== key);
  storageSet(searchHistoryKey, JSON.stringify(next));
  return next;
}

export function clearSearchHistory() {
  storageSet(searchHistoryKey, "[]");
  return [];
}

const examRecentKey = "aayam-exam-recent";
const examRecentLimit = 6;

export function readExamRecent(): string[] {
  try {
    const raw = storageGet(examRecentKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, examRecentLimit);
  } catch {
    return [];
  }
}

export function rememberExamStudent(studentId: string): string[] {
  const id = studentId.trim();
  if (!id) return readExamRecent();
  const next = [id, ...readExamRecent().filter((item) => item !== id)].slice(0, examRecentLimit);
  storageSet(examRecentKey, JSON.stringify(next));
  return next;
}

const examIndexCacheKey = "aayam-exams-cache:index";
const examBatchCachePrefix = "aayam-exams-cache:b:";

export function readCachedExamIndex<T = unknown>(): T | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = storageGet(examIndexCacheKey);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { directory?: unknown[] };
    if (parsed && Array.isArray(parsed.directory)) return parsed as T;
  } catch {}
  return undefined;
}

export function saveCachedExamIndex(data: unknown) {
  if (typeof window === "undefined" || !data) return;
  storageSet(examIndexCacheKey, JSON.stringify(data));
}

export function readCachedExamBatch<T = unknown>(batch: string): T | undefined {
  if (typeof window === "undefined" || !batch) return undefined;
  const raw = storageGet(`${examBatchCachePrefix}${batch}`);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { students?: unknown[] };
    if (parsed && Array.isArray(parsed.students)) return parsed as T;
  } catch {}
  return undefined;
}

export function saveCachedExamBatch(batch: string, data: unknown) {
  if (typeof window === "undefined" || !batch || !data) return;
  storageSet(`${examBatchCachePrefix}${batch}`, JSON.stringify(data));
}

export type ExamViewId = "timeline" | "calendar" | "table" | "subject";
const examViewKey = "aayam-exam-view";
const examViews: ExamViewId[] = ["timeline", "calendar", "table", "subject"];

export function readExamView(): ExamViewId {
  const raw = storageGet(examViewKey);
  return examViews.includes(raw as ExamViewId) ? (raw as ExamViewId) : "timeline";
}

export function saveExamView(view: ExamViewId) {
  storageSet(examViewKey, view);
}
