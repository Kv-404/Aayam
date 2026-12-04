import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import type { BootstrapResponse } from "@shared/types.ts";
import { findCoordinator } from "@shared/coordinators.ts";
import { readChangesSeen, readFacultyLens, readView, saveChangesSeen, saveFacultyLens, saveView, type LensId, type TimetableView, type Who } from "../prefs";
import { askNotificationsOnce, disableNotifications, enableNotifications, ensurePush, readNotifyOn, scheduleReminders } from "../notify";
import { refreshWidgets } from "../widgets/handler";
import { useLook } from "../theme";
import { DayScreen, ScopeSheet, SectionSheet, UpdatesScreen, useTimetableModel, WeekScreen } from "../Timetable";
import { ExamsScreen } from "../exams/ExamsScreen";
import { SettingsScreen } from "../settings/SettingsScreen";
import { Header } from "./Header";
import { NavBar, NAV_HEIGHT } from "./NavBar";
import { SearchPanel } from "./Search";
import { HINT_SPACE, NoticeBanner, NotifyHint, Toast, UpdateBanner } from "./Banners";

// expo-notifications has no last-tap API on web; the hook throws there.
const useLastTap = Platform.OS === "web" ? () => null : Notifications.useLastNotificationResponse;
/** The alert tap already acted on, so a remount (sign out, sign in) does not jump tabs again. */
let handledTap: string | null = null;
const NOTICE_KEY = "timetable-notice-ids";
const HINT_KEY = "timetable-notify-hint";

/**
 * The signed-in app: header, the picked tab's screen, banners, and the nav bar.
 * Day, Week and Updates content comes from Timetable.tsx; this owns everything around it.
 */
export function Shell({
  data,
  who,
  refreshing,
  onRefresh,
  onLogout,
  onHome,
  onWho,
}: {
  data: BootstrapResponse;
  who: Who;
  refreshing: boolean;
  onRefresh: () => void;
  onLogout: () => void;
  /** The logo, or "Change batch": the "I am" start screen, keeping saved choices. */
  onHome: () => void;
  /** A student switched cohort in the same batch (no logout). */
  onWho: (next: Who) => void;
}) {
  const { theme } = useLook();
  const insets = useSafeAreaInsets();
  const faculty = who.role === "faculty" ? who.faculty : null;
  const whoKey = faculty ? `f:${faculty.faculty}` : who.role === "student" ? `s:${who.student.division}` : "";

  // Tab: a student opens on Day, a teacher on Week (same as the site); the last pick wins (`timetable-app-view`).
  const [tab, setTabState] = useState<TimetableView>(faculty ? "week" : "day");
  const tabPicked = useRef(false);
  const setTab = (next: TimetableView) => {
    tabPicked.current = true;
    setTabState(next);
    setSearch(false);
    void saveView(next);
  };
  useEffect(() => {
    void readView().then((saved) => {
      if (saved && !tabPicked.current) setTabState(saved);
    });
  }, []);

  // Teacher lens, kept across launches (`timetable-faculty-lens`). The model falls back when it no longer exists.
  const defaultLens: LensId = faculty && findCoordinator(faculty.faculty) ? "cohorts" : "mine";
  const [lens, setLensState] = useState<LensId>(defaultLens);
  useEffect(() => {
    if (!faculty) return;
    void readFacultyLens().then((saved) => saved && setLensState(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whoKey]);
  const setLens = (next: LensId) => {
    setLensState(next);
    void saveFacultyLens(next);
  };

  const model = useTimetableModel(data, who, lens);

  const [search, setSearch] = useState(false);
  const [sheet, setSheet] = useState<"none" | "scope">("none");
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Stable, so memoised cards do not re-render when the shell does.
  const showNotice = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);
  useEffect(() => () => void (toastTimer.current && clearTimeout(toastTimer.current)), []);

  // Android back: close search first. Sheets close through their Modal's onRequestClose.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (search) {
        setSearch(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [search]);

  // Notifications: the switch, push kept registered for this person (Google or code session), reminders, taps.
  const [notifyOn, setNotifyOn] = useState(false);
  useEffect(() => {
    void readNotifyOn().then(setNotifyOn);
    void ensurePush(who);
    // The first open asks for permission once (Android shows its own prompt).
    void askNotificationsOnce(who).then((result) => {
      if (result?.ok) setNotifyOn(true);
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void ensurePush(who);
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whoKey]);
  const toggleNotify = async (on: boolean) => {
    if (!on) {
      await disableNotifications();
      setNotifyOn(false);
      showNotice("Notifications off");
      return;
    }
    const result = await enableNotifications(who);
    setNotifyOn(result.ok);
    showNotice(result.message ?? "Notifications on");
  };
  const [hintGone, setHintGone] = useState(true);
  useEffect(() => {
    void AsyncStorage.getItem(HINT_KEY)
      .then((value) => setHintGone(value === "1"))
      .catch(() => undefined);
  }, []);
  const closeHint = () => {
    setHintGone(true);
    void AsyncStorage.setItem(HINT_KEY, "1").catch(() => undefined);
  };

  const lastTap = useLastTap();
  useEffect(() => {
    if (!lastTap) return;
    const tapId = `${lastTap.notification.request.identifier}:${lastTap.notification.date}`;
    if (handledTap === tapId) return;
    handledTap = tapId;
    const kind = lastTap.notification.request.content.data?.kind;
    if (kind === "change" || kind === "notice") setTab("updates");
    else if (kind === "reminder") setTab("day");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastTap]);

  // Reminders follow the person's own classes, re-planned after every refresh.
  useEffect(() => {
    if (notifyOn) void scheduleReminders(model.ownLectures, data.timezone, !!faculty).catch(() => undefined);
  }, [notifyOn, model.ownLectures, data.timezone, faculty]);
  // Android home-screen widgets redraw from every new timetable and look.
  useEffect(() => void refreshWidgets(data, who, theme.look), [data, who, theme.look]);

  // Unread badge on Updates: changes detected after the newest one seen (`timetable-changes-seen`).
  const newest = useMemo(() => model.changes.reduce((max, change) => (change.detectedAt > max ? change.detectedAt : max), ""), [model.changes]);
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    void readChangesSeen().then(setSeen);
  }, []);
  useEffect(() => {
    if (seen === null) return;
    // First run: today's log is the baseline, not a wall of unread.
    const mark = seen === "" ? newest || new Date().toISOString() : tab === "updates" && newest > seen ? newest : "";
    if (mark) {
      setSeen(mark);
      void saveChangesSeen(mark);
    }
  }, [tab, newest, seen]);
  const unread = seen ? model.changes.filter((change) => change.detectedAt > seen).length : 0;

  // Admin notices for a student: newest one not yet closed. An edited notice shows again.
  const [closedNotices, setClosedNotices] = useState<string[] | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(NOTICE_KEY)
      .catch(() => null)
      .then((raw) => {
        let list: string[] = [];
        try {
          const parsed: unknown = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) list = parsed.filter((item): item is string => typeof item === "string");
        } catch {
          // A damaged list shows the notices again rather than none.
        }
        setClosedNotices(list);
      });
  }, []);
  const noticeKey = (item: { id: string; createdAt: string; updatedAt?: string }) => (item.updatedAt && item.updatedAt !== item.createdAt ? `${item.id}:${item.updatedAt}` : item.id);
  const liveNotice =
    who.role === "student" && closedNotices
      ? (data.notices ?? []).find((item) => (!item.expiresAt || Date.parse(item.expiresAt) > Date.now()) && !closedNotices.includes(noticeKey(item)))
      : undefined;
  const closeNotice = () => {
    if (!liveNotice || !closedNotices) return;
    const next = [...closedNotices, noticeKey(liveNotice)].slice(-40);
    setClosedNotices(next);
    void AsyncStorage.setItem(NOTICE_KEY, JSON.stringify(next)).catch(() => undefined);
  };

  const showHint = !notifyOn && !hintGone && !search && tab !== "settings" && tab !== "exams";
  const navSpace = NAV_HEIGHT + insets.bottom;
  const bottomInset = navSpace + (showHint ? HINT_SPACE : 0);
  const screen = { data, who, model, refreshing, onRefresh, onNotice: showNotice, bottomInset };

  let body;
  if (tab === "settings") {
    body = (
      <SettingsScreen
        data={data}
        who={who}
        title={model.title}
        sheetUrl={model.sheetUrl}
        calendarScope={model.calendarScope}
        notifyOn={notifyOn}
        onNotify={(on) => void toggleNotify(on)}
        refreshing={refreshing}
        onRefresh={onRefresh}
        lens={lens}
        onLens={setLens}
        onSwitchCohort={() => setSheet("scope")}
        onChangeBatch={onHome}
        onExams={() => setTab("exams")}
        onLogout={onLogout}
        onNotice={showNotice}
        bottomInset={navSpace}
      />
    );
  } else if (tab === "exams") {
    body = <ExamsScreen bottomInset={navSpace} onNotice={showNotice} />;
  } else if (search) {
    body = <SearchPanel lectures={model.mine} lens={model.cardLens} onClose={() => setSearch(false)} onNotice={showNotice} bottomInset={navSpace} />;
  } else if (tab === "day") body = <DayScreen {...screen} />;
  else if (tab === "week") body = <WeekScreen {...screen} />;
  else body = <UpdatesScreen {...screen} />;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Header
        title={model.title}
        onScope={() => setSheet("scope")}
        onSearch={() => setSearch(!search)}
        onHome={onHome}
        onExams={() => setTab("exams")}
        lectures={model.mine}
        timezone={data.timezone}
        wide={model.wide}
        faculty={!!faculty}
        examMode={data.examMode === true}
        screenTitle={tab === "settings" ? "Settings" : tab === "exams" ? "Exam Portal" : undefined}
      />
      <UpdateBanner />
      {liveNotice && !search && tab !== "settings" && tab !== "exams" ? <NoticeBanner title={liveNotice.title} body={liveNotice.body} onClose={closeNotice} /> : null}
      <View style={{ flex: 1 }}>{body}</View>

      {showHint ? (
        <NotifyHint
          bottom={navSpace + 8}
          onTurnOn={() => {
            closeHint();
            void toggleNotify(true);
          }}
          onClose={closeHint}
        />
      ) : null}
      {toast ? <Toast text={toast} bottom={bottomInset + 12} /> : null}
      <NavBar value={tab} onChange={setTab} unread={tab === "updates" ? 0 : unread} />

      {faculty ? (
        <ScopeSheet
          open={sheet === "scope"}
          onClose={() => setSheet("none")}
          data={data}
          who={who}
          lens={lens}
          onLens={(next) => {
            setLens(next);
            setSheet("none");
          }}
        />
      ) : (
        <SectionSheet
          open={sheet === "scope"}
          onClose={() => setSheet("none")}
          data={data}
          who={who}
          onPick={(division) => {
            setSheet("none");
            if (who.role === "student" && division !== who.student.division) onWho({ role: "student", student: { ...who.student, division } });
          }}
        />
      )}
    </View>
  );
}
