import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Linking } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import type { BootstrapResponse } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { consumeAuthUrl, facultyMe, fetchBootstrap, isSignInWaiting, requestSync } from "./src/api";
import { clearWho, defaultLook, readLook, readSession, readWho, saveLook, saveStudent, type Look, type Who } from "./src/prefs";
import { Setup } from "./src/Setup";
import { ExamsScreen } from "./src/exams/ExamsScreen";
import { Shell } from "./src/shell/Shell";
import { ErrorState, LoadingState } from "./src/Timetable";
import { buildTheme, fonts, LookContext } from "./src/theme";
import { unregisterPush } from "./src/notify";
import { checkForAppUpdate } from "./src/update";
import * as Notifications from "expo-notifications";

// Same cadence as the site: about every 5 min while open, nothing in the background.
const POLL_MS = 5 * 60 * 1000;

export default function App() {
  const [fontsReady] = useFonts({
    [fonts.regular]: require("./assets/fonts/Satoshi-Regular.ttf"),
    [fonts.medium]: require("./assets/fonts/Satoshi-Medium.ttf"),
    [fonts.bold]: require("./assets/fonts/Satoshi-Bold.ttf"),
  });
  const [look, setLookState] = useState<Look>(defaultLook);
  const [who, setWho] = useState<Who | null | undefined>(undefined);
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const whoRef = useRef<Who | null>(null);
  const followUp = useRef<ReturnType<typeof setTimeout> | null>(null);

  const theme = useMemo(() => buildTheme(look), [look]);
  const setLook = useCallback((next: Partial<Look>) => {
    setLookState((prev) => {
      const merged = { ...prev, ...next };
      void saveLook(merged);
      return merged;
    });
  }, []);

  const load = useCallback(async (scope: Who | null, sync = false) => {
    try {
      setError(null);
      const body = sync ? await requestSync(scope) : await fetchBootstrap(scope);
      // Signed out or picked another cohort while this was loading: drop the old scope's answer.
      if (scope !== whoRef.current) return;
      setData(body);
      // The job is re-reading the sheet: ask again shortly, like the site's 4 s follow-up.
      if (followUp.current) clearTimeout(followUp.current);
      if (body.sync.refreshing) followUp.current = setTimeout(() => void load(whoRef.current), 4000);
    } catch (err) {
      if (scope !== whoRef.current) return;
      setError(err instanceof Error ? err.message : "Could not load the timetable.");
    }
  }, []);

  useEffect(() => {
    void checkForAppUpdate();
    void (async () => {
      setLookState(await readLook());
      // Cold start from aayam://auth (Android killed the app while the browser was open):
      // the check saves the faculty session, so readWho below opens their timetable.
      await consumeAuthUrl(await Linking.getInitialURL().catch(() => null)).catch(() => null);
      let saved = await readWho();
      if (saved?.role === "faculty") {
        // A revoked or expired session sends the teacher back to sign-in. No network keeps them signed in.
        const token = await readSession();
        const fresh = token ? await facultyMe(token).catch(() => saved?.role === "faculty" ? saved.faculty : null) : null;
        if (!fresh) {
          await clearWho();
          saved = null;
        } else saved = { role: "faculty", faculty: fresh };
      }
      whoRef.current = saved;
      setWho(saved);
      void load(saved);
    })();
  }, [load]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      timer ??= setInterval(() => void load(whoRef.current), POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    start();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void load(whoRef.current);
        void checkForAppUpdate();
        start();
      } else stop();
    });
    return () => {
      stop();
      sub.remove();
      if (followUp.current) clearTimeout(followUp.current);
    };
  }, [load]);

  const finishSetup = async (next: Who) => {
    // Faculty were saved when sign-in was checked (src/api.ts consumeAuthUrl).
    if (next.role === "student") await saveStudent(next.student);
    whoRef.current = next;
    setWho(next);
    setHome(false);
    setData(null);
    void load(next);
  };

  // aayam://auth while the app is running. If the Setup screen that opened the browser is still
  // waiting, it takes the reply; otherwise go straight to the timetable.
  useEffect(() => {
    const sub = Linking.addEventListener("url", ({ url }) => {
      void consumeAuthUrl(url)
        .then((done) => {
          if (done && !isSignInWaiting(done.state)) void finishSetup({ role: "faculty", faculty: done.faculty });
        })
        .catch(() => undefined);
    });
    return () => sub.remove();
  }, []);

  // The logo opens the "I am" start screen, like the site's `onReset`: nothing saved is cleared,
  // and "Continue to …" (or Android back) returns to the saved timetable.
  const [home, setHome] = useState(false);
  const [showExams, setShowExams] = useState(false);
  useEffect(() => {
    if (!home && !showExams) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (showExams) {
        setShowExams(false);
        return true;
      }
      if (!whoRef.current) return false;
      setHome(false);
      return true;
    });
    return () => sub.remove();
  }, [home, showExams]);

  const logout = async () => {
    // The phone stops getting this person's alerts. The on/off choice stays for the next sign-in.
    await unregisterPush();
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
    await clearWho();
    whoRef.current = null;
    setWho(null);
    setHome(false);
    setData(null);
    void load(null);
  };

  const refresh = async () => {
    setRefreshing(true);
    await load(whoRef.current, true);
    setRefreshing(false);
  };

  // A student picked another cohort of the same batch: saved with saveStudent, data reloaded; no logout, theme and alerts stay.
  const switchWho = (next: Who) => void finishSetup(next);

  let body;
  if (showExams) {
    body = <ExamsScreen onClose={() => setShowExams(false)} />;
  } else if (error && !data) {
    body = <ErrorState message={error} onRetry={() => void load(whoRef.current)} />;
  } else if (!data || who === undefined || !fontsReady) {
    body = <LoadingState />;
  } else if (!who) {
    body = <Setup choices={data.choices ?? []} onDone={(next) => void finishSetup(next)} onExams={() => setShowExams(true)} />;
  } else if (home) {
    const resume = who.role === "student" ? cohortLabel(who.student.division) : who.faculty.faculty;
    body = <Setup choices={data.choices ?? []} resume={{ label: resume, onPress: () => setHome(false) }} onDone={(next) => void finishSetup(next)} onExams={() => setShowExams(true)} />;
  } else {
    body = <Shell data={data} who={who} refreshing={refreshing} onRefresh={() => void refresh()} onLogout={() => void logout()} onHome={() => setHome(true)} onWho={switchWho} />;
  }

  return (
    <SafeAreaProvider>
      <LookContext.Provider value={{ theme, setLook }}>
        <StatusBar style={theme.isDark ? "light" : "dark"} />
        {data && who && fontsReady && !home && !showExams ? body : <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>{body}</SafeAreaView>}
      </LookContext.Provider>
    </SafeAreaProvider>
  );
}
