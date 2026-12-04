import type { BootstrapResponse, ChangeEvent, PublicLecture, SheetLink } from "@shared/types";
import { cohortChoices, lectureInCohort } from "@shared/cohort";
import { changeMatchesFaculty, listFacultyNames } from "@shared/faculty";
import { useEffect, useMemo, useState } from "react";
import { canOfferAndroidApp } from "@/lib/appPrompt";
import { fetchCurrentAuth, logoutFaculty } from "@/lib/auth";
import { lensFromScopeId, resolveFacultyView, signInFacultyLens } from "@/lib/facultyView";
import { syncPushSubscription, useChangeNotifications } from "@/hooks/useNotifications";
import { useLectureReminders } from "@/hooks/useLectureReminders";
import {
  clearFacultyBrowse,
  clearStudentAuth,
  hasChosenRole,
  readAppPromptSnoozed,
  readChangesSeen,
  readDeviceFacultySession,
  readExamNoticeClosed,
  readFacultyEmail,
  readFacultyLens,
  readFacultyPreview,
  readFacultySession,
  readNotifyHintClosed,
  readRole,
  readSetup,
  readStoredCohort,
  readStoredFaculty,
  readStudentBatch,
  reopenExamNotice,
  saveChangesSeen,
  saveCohort,
  saveFaculty,
  saveFacultyEmail,
  saveFacultyLens,
  saveFacultyPreview,
  saveSetup,
  type FacultyLens,
  type MeetAction,
  type ThemeId,
  type ViewerRole,
} from "@/lib/prefs";
import { zonedNow } from "@/lib/time";
import { applyFilters, collapseFullOffDays, defaultFilters, slotPhase, splitByLatestWeek, unique, type Filters } from "@/lib/view";

const dayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export type DashboardView = "today" | "week" | "updates";

export interface DashboardProps {
  data: BootstrapResponse;
  now: Date;
  pending: boolean;
  onRefresh: () => void;
  theme: ThemeId;
  colors: boolean;
  bold: boolean;
  meet: MeetAction;
  onTheme: (theme: ThemeId) => void;
  onColors: (on: boolean) => void;
  onBold: (on: boolean) => void;
  onMeet: (action: MeetAction) => void;
  onReset?: () => void;
  onScopeChange?: (scope: { division?: string; faculty?: string; all?: boolean }) => void;
  scopeAll?: boolean;
  onOpenExams?: () => void;
}

function sheetUrlFor(
  sheets: SheetLink[],
  active: { course?: string; batch?: string } | undefined,
  fallback: string,
) {
  const course = active?.course?.trim().toLowerCase() ?? "";
  const batch = active?.batch?.trim().toLowerCase() ?? "";
  if (!batch) return fallback;
  const match = sheets.find((sheet) =>
    sheet.batch.trim().toLowerCase() === batch &&
    (!course || sheet.course.trim().toLowerCase() === course),
  );
  // Never send one batch to another batch's workbook.
  return match?.spreadsheetUrl ?? "";
}

/** Everything the dashboard knows: who is looking, what they picked, and the lectures that follow from it. */
export function useDashboardState({ data, now, theme, onReset, onScopeChange, scopeAll = false }: DashboardProps) {
  const [ready, setReady] = useState(() => readSetup() && hasChosenRole());
  const [role, setRole] = useState<ViewerRole>(readRole);
  const [cohort, setCohort] = useState(readStoredCohort);
  const [faculty, setFaculty] = useState(readStoredFaculty);
  const [authEmail, setAuthEmail] = useState<string | undefined>(() => readFacultyEmail() || undefined);
  /** A Google faculty with `canManageFaculty`: gets the Admin button. Read from /me each visit. */
  const [isAdmin, setIsAdmin] = useState(false);
  const [lens, setLens] = useState<FacultyLens | null>(() => readFacultyLens());
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [setupSeed, setSetupSeed] = useState(0);
  const [seedRole, setSeedRole] = useState<ViewerRole | "">("");
  const [filters, setFilters] = useState<Filters>(() => {
    const stored = readRole() === "faculty" ? "" : readStoredCohort();
    const initial = cohortChoices(data.lectures).find((choice) => choice.division === stored);
    const base = defaultFilters(data.lectures, data.today);
    return {
      ...base,
      division: stored,
      course: initial?.course || base.course,
      batch: initial?.batch || base.batch,
      semester: initial?.semester || base.semester,
      faculty: "",
    };
  });
  // Desktop opens on the week. A phone opens on the day. Faculty always open on the week.
  const [view, setView] = useState<DashboardView>(() => {
    if (readRole() === "faculty") return "week";
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches) return "week";
    return "today";
  });
  const [notifyHintClosed, setNotifyHintClosed] = useState(readNotifyHintClosed);
  const [examNoticeClosed, setExamNoticeClosed] = useState(readExamNoticeClosed);
  const [appPromptOpen, setAppPromptOpen] = useState(() => canOfferAndroidApp() && !readAppPromptSnoozed());
  const [fadeIn, setFadeIn] = useState(false);
  // Admin toggle in the Admin sheet, read live with the bootstrap (no extra request).
  const examMode = data.examMode === true;
  useEffect(() => {
    if (examMode || !examNoticeClosed) return;
    reopenExamNotice();
    setExamNoticeClosed(false);
  }, [examMode, examNoticeClosed]);
  const zone = zonedNow(now, data.timezone);
  const choices = data.choices && data.choices.length > 0 ? data.choices : cohortChoices(data.lectures);
  const facultyNames = data.faculties && data.faculties.length > 0 ? data.faculties : listFacultyNames(data.lectures.filter((lecture) => lecture.kind !== "break").map((lecture) => lecture.faculty));
  const choice = choices.find(
    (item) =>
      item.division === cohort ||
      item.division.toLowerCase() === cohort.toLowerCase() ||
      (cohort.toLowerCase() === "andrew" && item.division.toLowerCase().startsWith("andrew")),
  );
  const selected = choice ? choice.division : cohort;

  // Bootstrap carries the published week. Older dated rows, if any, never reach the grid.
  const lectureFeed = useMemo(() => splitByLatestWeek(data.lectures).latest, [data.lectures]);
  const board = resolveFacultyView({
    lectures: lectureFeed,
    choices,
    facultyNames,
    signedInName: faculty,
    lens,
  });
  const selectedFaculty = board.signedInName;
  useEffect(() => {
    if (import.meta.env.DEV && readFacultyPreview()) {
      setAuthEmail(readFacultyEmail() || undefined);
      setLens(readFacultyLens());
      return;
    }
    // A student with no faculty sign-in on this device has nothing to check. Saves a request per visit.
    if (readRole() === "student" && !readFacultySession() && !readDeviceFacultySession()) return;
    let cancelled = false;
    fetchCurrentAuth().then((auth) => {
      if (cancelled || auth.offline) return;
      if (auth.authenticated && auth.faculty) {
        setAuthEmail(auth.email);
        setIsAdmin(Boolean(auth.canManageFaculty));
        saveFacultyEmail(auth.email ?? "");
        saveFacultyPreview(false);
        if (!readFacultyLens()) {
          const next = signInFacultyLens(auth.faculty);
          saveFacultyLens(next);
          setLens(next);
        }
        if (role === "faculty") {
          const stored = readStoredFaculty();
          if (stored) {
            setFaculty(stored);
          } else {
            setFaculty(auth.faculty);
            saveFaculty(auth.faculty);
          }
        }
      } else {
        setAuthEmail(undefined);
        setIsAdmin(false);
        setLens(null);
        const wasFaculty = readRole() === "faculty";
        clearFacultyBrowse();
        if (wasFaculty) onReset?.();
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Every teacher's view filters every sheet on the client, so any narrower download would hide lectures.
    if (role !== "faculty" || !selectedFaculty || scopeAll) return;
    onScopeChange?.({ all: true, faculty: selectedFaculty });
  }, [role, selectedFaculty, scopeAll]);

  useEffect(() => {
    const nextRole = readRole();
    setRole(nextRole);
    if (nextRole === "faculty") {
      setFaculty(readStoredFaculty());
    } else {
      setCohort(readStoredCohort());
    }
  }, [data]);
  const studentBatch = readStudentBatch();
  const availableChoices = useMemo(() => {
    if (role === "student" && studentBatch) {
      const match = choices.filter(
        (c) => c.course === studentBatch.course && c.batch === studentBatch.batch
      );
      if (match.length > 0) return match;
    }
    if (role === "student" && selected) {
      const current = choices.find((c) => c.division === selected);
      if (current) {
        return choices.filter((c) => c.course === current.course && c.batch === current.batch);
      }
    }
    return choices;
  }, [choices, role, studentBatch, selected]);
  const facultyPool = board.lectures;
  const facultyChoice = choices.find((item) => item.division === filters.division) ?? board.sheet;
  const inPickedCohort = (list: PublicLecture[]) => {
    if (!filters.division) return list;
    const picked = choices.find((item) => item.division === filters.division);
    return list.filter((lecture) => (picked ? lectureInCohort(lecture, picked) : lecture.division === filters.division));
  };
  const facultyVisible = inPickedCohort(facultyPool);
  const studentPool = choice ? lectureFeed.filter((lecture) => lectureInCohort(lecture, choice)) : [];
  const watchedDivisions = new Set(choice ? [choice.division, ...choice.also] : selected ? [selected] : []);
  const lectureIds = (list: PublicLecture[]) => new Set(list.map((lecture) => lecture.id));
  const facultyFilter = board.facultyFilter;
  const facultyDivisions = board.watchedDivisions;
  const visibleChanges = (list: ChangeEvent[], facultyIds: Set<string>) =>
    role === "faculty"
      ? facultyFilter
        ? list.filter((change) => changeMatchesFaculty(change, facultyFilter, facultyIds))
        : facultyDivisions
          ? list.filter((change) => !change.division || facultyDivisions.has(change.division))
          : list
      : list.filter((change) => watchedDivisions.size === 0 || !change.division || watchedDivisions.has(change.division));
  const liveChanges = visibleChanges(data.changes, lectureIds(board.lectures));
  const notifications = useChangeNotifications(liveChanges);
  // Students and teachers both register for admin notices once they opt in.
  useEffect(() => {
    if (!notifications.optedIn) return;
    void syncPushSubscription(role);
  }, [role, notifications.optedIn]);

  const courses = [...new Set(choices.map((item) => item.course))];
  const batches = [...new Set(choices.filter((item) => item.course === filters.course).map((item) => item.batch))];
  const semesters = [...new Set(choices.filter((item) => item.course === filters.course && item.batch === filters.batch).map((item) => item.semester))];
  const scope = role === "faculty" ? facultyVisible : studentPool.filter((lecture) => lecture.kind !== "break");
  const days = dayOrder.filter((day) => scope.some((lecture) => lecture.weekday === day));
  const subjects = unique(scope.map((lecture) => lecture.subject));
  const faculties = unique(scope.map((lecture) => lecture.faculty));
  const rooms = unique(scope.map((lecture) => lecture.room));
  const pool = role === "faculty" ? facultyVisible : studentPool;
  const effective = { ...filters, course: "", batch: "", semester: "", division: "", faculty: role === "faculty" ? "" : filters.faculty };
  // Fold whole OFF days before filtering, so a filter that leaves one OFF slot cannot turn a teaching day into a day off.
  const foldedPool = collapseFullOffDays(pool);
  const dayLectures = applyFilters(foldedPool, effective);
  const weekLectures = applyFilters(foldedPool, effective, { ignoreDay: true });
  const pinnedDay = filters.day;
  const todayPack = useMemo(
    () => resolveToday(dayLectures, zone.iso, pinnedDay, data.weekStart, data.weekEnd),
    [dayLectures, zone.iso, pinnedDay, data.weekStart, data.weekEnd],
  );
  const batchCounts = useMemo(() => {
    if (role !== "faculty" || !board.facultyFilter || filters.division) return [];
    const counts = new Map<string, number>();
    for (const lecture of facultyVisible) {
      if (lecture.kind !== "lecture") continue;
      counts.set(lecture.batch, (counts.get(lecture.batch) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
  }, [role, board.facultyFilter, filters.division, facultyVisible]);
  const requestedDay = filters.day || todayPack.lectures[0]?.weekday || zone.weekday;
  const activeDay = days.includes(requestedDay) ? requestedDay : days[0] ?? "";
  const liveScope = scope;
  // All classes has many lectures at once, so "the current class" means nothing there until one cohort is filtered.
  const liveMarks = role !== "faculty" || board.showLive || Boolean(filters.division);
  // All classes, one batch, or My cohorts with no cohort picked: one column per cohort.
  const byCohortBoard = role === "faculty" && board.byCohort && !filters.division;
  const upcoming = liveMarks ? nextClass(liveScope, zone.iso, zone.minutes) : undefined;
  const filtersOn = Boolean(filters.subject || filters.faculty || filters.room || filters.status !== "all" || (role === "faculty" && filters.division));
  const changes = liveChanges;
  const failing = Boolean(data.sync.lastError);
  const activeSheet = role === "student" ? choice : facultyChoice;
  const sheetUrl = sheetUrlFor(data.sheets, activeSheet, data.spreadsheetUrl);

  // Unread Updates: change ids above the last one shown. A first visit counts what is there as read.
  const newestChange = changes.reduce((top, change) => Math.max(top, change.id), 0);
  const [seenChange, setSeenChange] = useState<number | null>(readChangesSeen);
  const [seenAtOpen, setSeenAtOpen] = useState<number | null>(null);
  useEffect(() => {
    if (seenChange !== null || newestChange === 0) return;
    saveChangesSeen(newestChange);
    setSeenChange(newestChange);
  }, [seenChange, newestChange]);
  useEffect(() => {
    if (view !== "updates") {
      setSeenAtOpen(null);
      return;
    }
    // Keep the mark from before this visit, so new entries stay marked while the tab is open.
    setSeenAtOpen((current) => current ?? seenChange ?? newestChange);
    if (newestChange > (seenChange ?? 0)) {
      saveChangesSeen(newestChange);
      setSeenChange(newestChange);
    }
  }, [view, newestChange, seenChange]);
  const unread = seenChange === null || view === "updates" ? 0 : changes.filter((change) => change.id > seenChange).length;

  function navigateDay(direction: -1 | 1) {
    if (days.length <= 1) return;
    const idx = days.indexOf(activeDay);
    const validIdx = idx === -1 ? 0 : idx;
    const nextIdx = (validIdx + direction + days.length) % days.length;
    const nextDay = days[nextIdx];
    if (nextDay) {
      patch({ day: nextDay });
      if (view !== "today") setView("today");
    }
  }

  /** The Day view. `today` drops a picked day and goes back to today. */
  function showDay(today = false) {
    if (today || view !== "today") patch({ day: "" });
    setView("today");
  }

  function choose(division: string) {
    const next = choices.find((item) => item.division === division || item.division.toLowerCase() === division.toLowerCase());
    const targetDivision = next?.division ?? division;
    saveCohort(targetDivision);
    setCohort(targetDivision);
    setRole("student");
    onScopeChange?.({ division: targetDivision });
    setFilters((current) => ({
      ...current,
      division: targetDivision,
      course: next?.course ?? current.course,
      batch: next?.batch ?? current.batch,
      semester: next?.semester ?? current.semester,
      day: "",
      subject: "",
      faculty: "",
      room: "",
      query: "",
      status: "all",
    }));
  }

  function handleFacultyLoginSuccess(facultyName: string, email: string) {
    const nextLens = signInFacultyLens(facultyName);
    setAuthEmail(email || undefined);
    setLens(nextLens);
    saveFacultyEmail(email);
    saveFacultyPreview(false);
    saveFacultyLens(nextLens);
    setRole("faculty");

    setFaculty(facultyName);
    saveFaculty(facultyName);
    saveSetup({ role: "faculty", cohort: selected, faculty: facultyName, theme });
    onScopeChange?.({ all: true, faculty: facultyName });
    setFilters((current) => ({ ...current, division: "", day: "", subject: "", faculty: "", room: "", query: "", status: "all" }));
    setView("week");
    setLoginModalOpen(false);
  }

  async function handleFacultyLogout() {
    await logoutFaculty();
    setAuthEmail(undefined);
    setLens(null);
    setFaculty("");
    clearFacultyBrowse();
    const targetDivision = readStoredCohort();
    if (targetDivision) {
      choose(targetDivision);
    } else {
      onReset?.();
    }
  }

  function handleStudentLogout() {
    clearStudentAuth();
    setCohort("");
    setRole("student");
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/");
    }
    onScopeChange?.({});
    onReset?.();
    openSetup("");
  }

  function chooseLens(id: string) {
    const next = lensFromScopeId(id);
    saveFacultyLens(next);
    setLens(next);
    setRole("faculty");
    setFilters((current) => ({ ...current, division: "", day: "", subject: "", faculty: "", room: "", query: "", status: "all" }));
  }

  function handleSwitchToFaculty() {
    // A code sign-in has no email: the saved session (or a dev preview's email) is what counts.
    const signedIn = Boolean(readFacultySession() || readDeviceFacultySession() || authEmail);
    if (signedIn && faculty) {
      setRole("faculty");
      saveFaculty(faculty);
      onScopeChange?.({ all: true, faculty });
      setFilters((current) => ({ ...current, division: "", day: "", subject: "", faculty: "", room: "", query: "", status: "all" }));
    } else {
      setLoginModalOpen(true);
    }
  }

  function handleSwitchToStudent() {
    const fallback = readStoredCohort();
    if (fallback) {
      choose(fallback);
    } else {
      setRole("student");
      openSetup("student");
    }
  }

  function openSetup(next: ViewerRole | "") {
    setSeedRole(next);
    setSetupSeed((current) => current + 1);
    setReady(false);
  }

  function applyIdentity(choice: { role: ViewerRole; cohort: string; faculty: string }) {
    saveSetup({ ...choice, theme });
    setRole(choice.role);
    if (choice.cohort) setCohort(choice.cohort);
    if (choice.faculty) setFaculty(choice.faculty);
    if (choice.role === "faculty") {
      const email = readFacultyEmail();
      const nextLens = readFacultyLens() ?? signInFacultyLens(choice.faculty);
      setAuthEmail(email || undefined);
      setLens(nextLens);
      onScopeChange?.({ all: true, faculty: choice.faculty });
    } else onScopeChange?.({ division: choice.cohort });
    const next = choices.find((item) => item.division === choice.cohort);
    setFilters((current) => ({
      ...current,
      division: choice.role === "student" ? choice.cohort : "",
      course: next?.course ?? current.course,
      batch: next?.batch ?? current.batch,
      semester: next?.semester ?? current.semester,
      faculty: "",
      day: "",
      subject: "",
      room: "",
      query: "",
      status: "all",
    }));
    setReady(true);
    setFadeIn(true);
    setView(choice.role === "faculty" ? "week" : "today");
  }

  function patch(partial: Partial<Filters>) {
    if (role === "student" && partial.course && partial.course !== filters.course) {
      const next = choices.find((item) => item.course === partial.course);
      if (next) {
        saveCohort(next.division);
        setCohort(next.division);
        setRole("student");
        onScopeChange?.({ division: next.division });
        setFilters((current) => ({ ...current, ...partial, course: next.course, batch: next.batch, semester: next.semester, division: next.division, subject: "", faculty: "", room: "" }));
        return;
      }
    }
    if (role === "student" && partial.batch && partial.batch !== filters.batch) {
      const next = choices.find((item) => item.course === filters.course && item.batch === partial.batch);
      if (next) {
        saveCohort(next.division);
        setCohort(next.division);
        setRole("student");
        onScopeChange?.({ division: next.division });
        setFilters((current) => ({ ...current, batch: next.batch, semester: next.semester, division: next.division, subject: "", faculty: "", room: "" }));
        return;
      }
    }
    setFilters((current) => {
      const next = {
        ...current,
        ...partial,
        division: role === "faculty" ? ("division" in partial ? partial.division || "" : current.division) : selected,
      };
      if (partial.course || partial.batch || partial.semester !== undefined) {
        next.subject = "";
        next.faculty = "";
        next.room = "";
      }
      return next;
    });
  }

  const missingIdentity = role === "faculty" ? !selectedFaculty : !selected;
  const reminders = useLectureReminders({
    lectures: liveScope,
    today: zone.iso,
    minutes: zone.minutes,
    enabled: ready && !missingIdentity && notifications.optedIn && liveMarks,
    showCohort: role === "faculty" && board.showDivision,
  });

  return {
    ready,
    role,
    faculty,
    authEmail,
    isAdmin,
    loginModalOpen,
    setLoginModalOpen,
    setupSeed,
    seedRole,
    filters,
    view,
    setView,
    notifyHintClosed,
    setNotifyHintClosed,
    examNoticeClosed,
    setExamNoticeClosed,
    appPromptOpen,
    setAppPromptOpen,
    fadeIn,
    examMode,
    zone,
    choices,
    facultyNames,
    selected,
    board,
    selectedFaculty,
    availableChoices,
    studentBatch,
    facultyPool,
    notifications,
    reminders,
    courses,
    batches,
    semesters,
    days,
    subjects,
    faculties,
    rooms,
    effective,
    weekLectures,
    todayPack,
    batchCounts,
    activeDay,
    liveMarks,
    byCohortBoard,
    upcoming,
    filtersOn,
    changes,
    unread,
    seenAtOpen,
    failing,
    sheetUrl,
    missingIdentity,
    navigateDay,
    showDay,
    choose,
    chooseLens,
    patch,
    applyIdentity,
    handleFacultyLoginSuccess,
    handleFacultyLogout,
    handleStudentLogout,
    handleSwitchToFaculty,
    handleSwitchToStudent,
  };
}

function nextClass(lectures: PublicLecture[], today: string, minutes: number) {
  const classes = lectures
    .filter((lecture) => lecture.kind === "lecture" && lecture.displayStatus !== "cancelled" && lecture.date)
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.startMinutes - b.startMinutes);
  return (
    classes.find((lecture) => slotPhase(lecture, today, minutes) === "now") ??
    classes.find((lecture) => {
      const phase = slotPhase(lecture, today, minutes);
      return phase === "upcoming" || phase === "later";
    })
  );
}

function resolveToday(lectures: PublicLecture[], today: string, day: string, weekStart: string | null, weekEnd: string | null) {
  if (day) {
    return { lectures: lectures.filter((lecture) => lecture.weekday === day), note: undefined as string | undefined };
  }
  const todays = lectures.filter((lecture) => lecture.date === today);
  if (todays.length > 0) return { lectures: todays, note: undefined };
  const dated = lectures.map((lecture) => lecture.date).filter((date): date is string => Boolean(date));
  const gap = (date: string) => Math.abs(Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`));
  const nearest = dated.reduce<string | undefined>((best, date) => (best === undefined || gap(date) < gap(best) ? date : best), undefined);
  if (!nearest) return { lectures: [], note: "This sheet has no dated lectures." };
  // Inside the published week, an empty today just means no class for this person or cohort.
  if (weekStart && weekEnd && today >= weekStart && today <= weekEnd) {
    const next = dated.filter((date) => date > today).sort()[0];
    return {
      lectures: lectures.filter((lecture) => lecture.date === (next ?? nearest)),
      note: next ? "No classes today. Showing the next day with classes." : "No more classes this week. Showing the last day with classes.",
    };
  }
  return {
    lectures: lectures.filter((lecture) => lecture.date === nearest),
    note: "Today is outside the dates in the sheet. Showing the nearest day.",
  };
}

/** "Timetable synced 4 min ago". */
export function syncedLabel(iso: string | null, now: Date) {
  if (!iso) return "Timetable not synced yet";
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "Timetable synced just now";
  if (minutes < 60) return `Timetable synced ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `Timetable synced ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}
