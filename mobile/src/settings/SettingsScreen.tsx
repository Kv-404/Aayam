import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { CalendarPlus, ChevronRight, FileSpreadsheet, GraduationCap, LogOut, RefreshCw, Users } from "lucide-react-native";
import type { BootstrapResponse } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { findCoordinator } from "@shared/coordinators.ts";
import type { LensId, Who } from "../prefs";
import { radii, tint, type, useLook } from "../theme";
import { LookControls, MenuRow, Segment, SwitchRow, T } from "../ui";
import { EXAM_URL, useClock } from "../shell/Header";
import { AboutSection } from "./About";
import { CalendarSheet } from "./CalendarSheet";
import { ago, Group } from "./parts";

export const NOTIFY_NOTE = "Changes to your classes, and a reminder 10 and 5 minutes before each class.";

const batchName = (course: string, batch: string) => `${course.trim().toLowerCase() === "btech" ? "B.Tech" : course} ${batch.replace("-", "–")}`;

/**
 * The Settings tab: You, Appearance, Notifications, Timetable, About.
 * Everything that used to sit in the header (Refresh, Exams, Calendar, Open sheet) lives under Timetable.
 */
export function SettingsScreen({
  data,
  who,
  title,
  sheetUrl,
  calendarScope,
  notifyOn,
  onNotify,
  refreshing,
  onRefresh,
  lens,
  onLens,
  onSwitchCohort,
  onChangeBatch,
  onLogout,
  onNotice,
  bottomInset,
}: {
  data: BootstrapResponse;
  who: Who;
  /** The scope on screen, for the calendar feed name. */
  title: string;
  sheetUrl: string;
  calendarScope: { division?: string; faculty?: string };
  notifyOn: boolean;
  onNotify: (on: boolean) => void;
  refreshing: boolean;
  onRefresh: () => void;
  lens: LensId;
  onLens: (lens: LensId) => void;
  onSwitchCohort: () => void;
  onChangeBatch: () => void;
  onLogout: () => void;
  onNotice: (text: string) => void;
  bottomInset: number;
}) {
  const { theme, setLook } = useLook();
  const clock = useClock();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const icon = (Icon: typeof RefreshCw, color: string = theme.fg) => <Icon size={20} color={color} strokeWidth={1.75} />;
  const chevron = <ChevronRight size={18} color={theme.mutedFg} />;
  const coordinator = who.role === "faculty" ? findCoordinator(who.faculty.faculty) : undefined;
  const synced = data.sync.lastSuccessAt ? Date.parse(data.sync.lastSuccessAt) : NaN;

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottomInset + 24 }} keyboardShouldPersistTaps="handled">
      <Group title="You">
        {who.role === "student" ? (
          <>
            <MenuRow theme={theme} icon={icon(GraduationCap)} label={batchName(who.student.course, who.student.batch)} note="Change batch" trailing={chevron} onPress={onChangeBatch} />
            <MenuRow theme={theme} icon={icon(Users)} label={cohortLabel(who.student.division)} note="Switch cohort" trailing={chevron} onPress={onSwitchCohort} />
          </>
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <T w="bold" style={[type.cardTitle, { color: theme.fg }]}>
                {who.faculty.faculty}
              </T>
              <T style={[type.meta, { color: theme.mutedFg }]}>{who.faculty.email.trim() || "Signed in with a code"}</T>
            </View>
            {coordinator ? (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <T w="medium" style={[type.body, { color: theme.fg }]}>
                  Show
                </T>
                <Segment
                  label="Show"
                  size="md"
                  value={lens === "cohorts" ? "cohorts" : lens === "mine" ? "mine" : ("other" as const)}
                  onChange={(next) => next !== "other" && onLens(next)}
                  items={[
                    { value: "mine", label: "My classes" },
                    { value: "cohorts", label: "My cohorts" },
                    ...(lens !== "mine" && lens !== "cohorts" ? [{ value: "other" as const, label: title }] : []),
                  ]}
                />
              </View>
            ) : null}
          </>
        )}
        <MenuRow
          theme={theme}
          icon={icon(LogOut, theme.danger)}
          label="Sign out"
          note={who.role === "student" ? "Pick your batch again" : "Stops this phone's alerts"}
          danger
          onPress={onLogout}
        />
      </Group>

      <Group title="Appearance">
        <LookControls meet={false} />
      </Group>

      <Group title="Notifications">
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <SwitchRow theme={theme} title="Notifications" note={NOTIFY_NOTE} value={notifyOn} onChange={onNotify} />
        </View>
      </Group>

      <Group title="Timetable">
        <MenuRow
          theme={theme}
          icon={icon(RefreshCw)}
          label={refreshing ? "Refreshing…" : "Refresh now"}
          note={Number.isFinite(synced) ? `Updated ${ago(synced, clock)}` : "Read the sheet again"}
          onPress={() => (refreshing ? undefined : onRefresh())}
        />
        <MenuRow theme={theme} icon={icon(CalendarPlus)} label="Add to calendar" note="Subscribe once; it stays up to date" trailing={chevron} onPress={() => setCalendarOpen(true)} />
        {sheetUrl ? <MenuRow theme={theme} role="link" icon={icon(FileSpreadsheet)} label="Open the sheet" note="Your batch's Google Sheet" onPress={() => void WebBrowser.openBrowserAsync(sheetUrl)} /> : null}
        <MenuRow
          theme={theme}
          role="link"
          icon={icon(GraduationCap, data.examMode ? theme.danger : theme.fg)}
          label="Exam timetable"
          note={data.examMode ? "Exam season: AT/KT and every exam schedule" : "University exam site"}
          onPress={() => void WebBrowser.openBrowserAsync(EXAM_URL)}
          trailing={data.examMode ? <View style={[styles.dot, { backgroundColor: theme.danger, borderColor: tint(theme.danger, 0.3) }]} /> : undefined}
        />
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View>
            <T w="medium" style={[type.body, { color: theme.fg }]}>
              Google Meet links
            </T>
            <T style={[type.meta, { color: theme.mutedFg }]}>Open the call, or copy the link.</T>
          </View>
          <Segment
            label="Google Meet links"
            size="md"
            value={theme.look.meet}
            onChange={(meet) => setLook({ meet })}
            items={[
              { value: "open", label: "Open" },
              { value: "copy", label: "Copy" },
            ]}
          />
        </View>
      </Group>

      <AboutSection sync={data.sync} clock={clock} />

      <CalendarSheet open={calendarOpen} onClose={() => setCalendarOpen(false)} scope={calendarScope} label={`Aayam · ${title}`} onNotice={onNotice} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radii.card, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
});
