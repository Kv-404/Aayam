import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronDown, GraduationCap, Search } from "lucide-react-native";
import type { PublicLecture } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { zonedNow } from "@web/time.ts";
import { Logo } from "../Logo";
import { dayShort, isOff, range } from "../cards";
import { radii, tint, type, useLook } from "../theme";
import { IconButton, T } from "../ui";

// The site's Now tag (emerald-500).
const LIVE_GREEN = "#10b981";

/** The phone's own clock, ticking every 30 s. `data.now` freezes while the server answers 304. */
export function useClock() {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return clock;
}

/** The class on now, or the next one this week. None for a wide view (many classes run at once). */
export function nowOrNext(lectures: PublicLecture[], timezone: string, clock: number, wide: boolean) {
  if (wide) return null;
  const now = zonedNow(new Date(clock), timezone);
  const stamp = (date: string | null, minutes: number) => `${date ?? ""}${String(minutes).padStart(4, "0")}`;
  const nowStamp = stamp(now.iso, now.minutes);
  const next = lectures.find((lecture) => lecture.kind === "lecture" && lecture.displayStatus !== "cancelled" && !isOff(lecture) && stamp(lecture.date, lecture.endMinutes) > nowStamp);
  if (!next) return null;
  const live = next.date === now.iso && next.startMinutes <= now.minutes && now.minutes < next.endMinutes;
  return { lecture: next, live, today: next.date === now.iso };
}

/**
 * Top bar: logo (opens the "I am" screen), the cohort or teacher scope with a chevron (opens its sheet),
 * Search on the right. Under it, the Now or Next line and the always-visible Exams chip (red in exam season).
 * On Settings and Exams it is the screen title.
 */
export function Header({
  title,
  onScope,
  onSearch,
  onHome,
  onExams,
  lectures,
  timezone,
  wide,
  faculty,
  examMode,
  screenTitle,
}: {
  title: string;
  onScope: () => void;
  onSearch: () => void;
  onHome: () => void;
  onExams: () => void;
  lectures: PublicLecture[];
  timezone: string;
  wide: boolean;
  /** Teachers see the cohort on the Now line. */
  faculty: boolean;
  examMode: boolean;
  /** Set on screens without a scope (Settings, Exams). */
  screenTitle?: string;
}) {
  const { theme } = useLook();
  const insets = useSafeAreaInsets();
  const clock = useClock();
  const next = screenTitle ? null : nowOrNext(lectures, timezone, clock, wide);

  return (
    <View style={[styles.header, { paddingTop: insets.top + 4, borderColor: theme.border, backgroundColor: theme.bg }]}>
      <View style={styles.row}>
        <Pressable onPress={onHome} hitSlop={8} accessibilityRole="button" accessibilityLabel="Aayam home" style={({ pressed }) => [styles.logo, pressed && { backgroundColor: theme.muted }]}>
          <Logo height={16} color={theme.fg} />
        </Pressable>
        {screenTitle ? (
          <T w="bold" role="header" style={[type.title, { color: theme.fg, flex: 1 }]} lines={1}>
            {screenTitle}
          </T>
        ) : (
          <>
            <Pressable
              onPress={onScope}
              accessibilityRole="button"
              accessibilityLabel={`${title}. Change view`}
              style={({ pressed }) => [styles.scope, pressed && { backgroundColor: theme.muted }]}
            >
              <T w="bold" style={[type.title, { color: theme.fg, flexShrink: 1 }]} lines={1}>
                {title}
              </T>
              <ChevronDown size={18} color={theme.mutedFg} strokeWidth={2} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <IconButton theme={theme} label="Search" onPress={onSearch}>
              <Search size={20} color={theme.fg} strokeWidth={1.75} />
            </IconButton>
          </>
        )}
      </View>
      {!screenTitle ? (
        <View style={styles.lineRow}>
          {next ? (
            <View
              accessible
              accessibilityLabel={`${next.live ? "Now" : "Next"}: ${next.lecture.subject}, ${next.today ? "" : `${dayShort(next.lecture.date ?? "")} `}${range(next.lecture)}`}
              style={[styles.nextLine, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <View style={[styles.tag, { backgroundColor: next.live ? tint(LIVE_GREEN, 0.16) : theme.muted }]}>
                {next.live ? <View style={[styles.dot, { backgroundColor: LIVE_GREEN }]} /> : null}
                <T w="bold" style={[type.meta, { color: next.live ? LIVE_GREEN : theme.mutedFg }]}>
                  {next.live ? "Now" : "Next"}
                </T>
              </View>
              <T w="bold" style={[type.meta, { color: theme.fg, flexShrink: 1 }]} lines={1}>
                {next.lecture.subject}
              </T>
              {faculty ? (
                <T style={[type.meta, { color: theme.mutedFg, flexShrink: 2 }]} lines={1}>
                  {cohortLabel(next.lecture.division)}
                </T>
              ) : null}
              <View style={{ flex: 1 }} />
              <T num style={[type.meta, { color: theme.mutedFg }]} lines={1}>
                {next.today ? "" : `${dayShort(next.lecture.date ?? "")} `}
                {range(next.lecture)}
              </T>
            </View>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          <Pressable
            onPress={onExams}
            accessibilityRole="button"
            accessibilityLabel="Exam Portal"
            style={({ pressed }) => [
              styles.exam,
              examMode
                ? { backgroundColor: pressed ? tint(theme.danger, 0.28) : tint(theme.danger, 0.16), borderColor: tint(theme.danger, 0.4) }
                : { backgroundColor: pressed ? theme.muted : theme.card, borderColor: theme.border },
            ]}
          >
            <GraduationCap size={16} color={examMode ? theme.danger : theme.fg} strokeWidth={2} />
            <T w="bold" style={[type.meta, { color: examMode ? theme.danger : theme.fg }]} lines={1}>
              {next ? "Exams" : "Exam timetable"}
            </T>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 12, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48 },
  logo: { borderRadius: 8, padding: 8, marginLeft: -4 },
  scope: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minHeight: 48, borderRadius: radii.control, paddingHorizontal: 8 },
  lineRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  nextLine: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: radii.control, paddingHorizontal: 8, minHeight: 36 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  exam: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 12, minHeight: 36 },
});
