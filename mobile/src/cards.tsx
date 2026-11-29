import { memo } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Video } from "lucide-react-native";
import type { PublicLecture } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { compactRoom, formatCompactRange, meetHref } from "@web/time.ts";
import { chipStyle, radii, tint, type Theme } from "./theme";
import { Pill, T } from "./ui";

export const range = (lecture: PublicLecture) => formatCompactRange(lecture.startLabel, lecture.endLabel);
export const isOff = (lecture: PublicLecture) => lecture.kind === "off" || lecture.subject.trim().toUpperCase() === "OFF";
export const isCancelled = (lecture: PublicLecture) => lecture.displayStatus === "cancelled" && !isOff(lecture);
export const dayShort = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
export const dayLong = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
export const dayMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Who a card names. Students see the faculty; a faculty member sees the cohort; wide views show both. */
export type CardLens = "student" | "faculty" | "all";

export function personLine(lecture: PublicLecture, lens: CardLens) {
  if (lens === "student") return lecture.faculty;
  const cohort = cohortLabel(lecture.division);
  if (lens === "faculty") return cohort;
  return [cohort, lecture.faculty].filter(Boolean).join(" · ");
}

/** What a screen reader says for a card: "DBMS, 9:00 to 9:50, Room 4, Dr. Aarti, cancelled". */
export function cardLabel(lecture: PublicLecture, lens: CardLens, live = false) {
  if (lecture.kind === "break") return `${lecture.subject || "Lunch"} break, ${lecture.startLabel} to ${lecture.endLabel}`;
  if (isOff(lecture)) return `Off, ${lecture.startLabel} to ${lecture.endLabel}`;
  const room = lecture.room ? (meetHref(lecture.room) ? "Google Meet" : `Room ${lecture.room.replace(/^(cr|room)\s*/i, "")}`) : "";
  return [lecture.subject, `${lecture.startLabel} to ${lecture.endLabel}`, room, personLine(lecture, lens), live ? "on now" : "", isCancelled(lecture) ? "cancelled" : ""]
    .filter(Boolean)
    .join(", ");
}

/** The Cancelled pill: same size as NOW, soft danger on tonal cards, ink on solid ones. */
function CancelledPill({ theme, solid, ink }: { theme: Theme; solid: boolean; ink: string }) {
  return <Pill label="Cancelled" color={solid ? ink : theme.danger} bg={solid ? tint(ink, 0.14) : tint(theme.danger, 0.16)} />;
}

/** Room text, or a solid "Google Meet" pill that opens or copies the call (site's `.class-meet`, `timetable-meet`). */
export function Room({ room, theme, color, bg, bold, onNotice }: { room: string; theme: Theme; color: string; bg?: string; bold?: boolean; onNotice: (text: string) => void }) {
  const meet = meetHref(room);
  if (meet) {
    const copy = theme.look.meet === "copy";
    return (
      <Pressable
        hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel={copy ? "Copy Google Meet link" : "Open Google Meet"}
        onPress={async () => {
          if (copy) {
            await Clipboard.setStringAsync(meet);
            onNotice("Meet link copied");
          } else await Linking.openURL(meet).catch(() => onNotice("Could not open Google Meet"));
        }}
        style={({ pressed }) => [styles.meet, { backgroundColor: theme.fg, transform: [{ scale: pressed ? 0.97 : 1 }] }]}
      >
        <Video size={14} color={theme.bg} strokeWidth={2} />
        <T w="bold" style={{ color: theme.bg, fontSize: 13 }}>
          Google Meet
        </T>
      </Pressable>
    );
  }
  return (
    <View style={bg ? [styles.roomBadge, { backgroundColor: bg }] : undefined}>
      <T w={bold ? "bold" : "medium"} num style={{ color, fontSize: 13, lineHeight: 18 }} lines={1}>
        {compactRoom(room)}
      </T>
    </View>
  );
}

type CardProps = { lecture: PublicLecture; theme: Theme; lens: CardLens; live: boolean; onNotice: (text: string) => void };

/** Day view card: time and NOW / Cancelled on top, subject below, person and room on the right. */
export const DayCard = memo(function DayCard({ lecture, theme, lens, live, onNotice }: CardProps) {
  const chip = chipStyle(theme, lecture.subject, lecture.displayStatus, live);
  const off = isOff(lecture);
  const cancelled = isCancelled(lecture);
  const person = personLine(lecture, lens);
  const meet = !!lecture.room && !!meetHref(lecture.room);
  return (
    <View
      // A Meet pill is its own button, so the card stays a group; otherwise it reads as one line.
      accessible={!meet}
      accessibilityLabel={cardLabel(lecture, lens, live)}
      style={[styles.dayCard, { backgroundColor: chip.bg }, !theme.look.colors && { borderWidth: 1, borderColor: live ? theme.fg : theme.border }]}
    >
      <View style={[styles.bar, { backgroundColor: chip.bar }]} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={styles.timeRow}>
          <T w="medium" num style={{ color: chip.sub, fontSize: 13, lineHeight: 18 }}>
            {range(lecture)}
          </T>
          {live ? <Pill label="NOW" color={chip.solid ? chip.bg : theme.bg} bg={chip.text} /> : null}
          {cancelled ? <CancelledPill theme={theme} solid={chip.solid} ink={chip.text} /> : null}
        </View>
        <T w="bold" style={{ color: off && !chip.solid ? theme.danger : chip.text, fontSize: 15, lineHeight: 20, textDecorationLine: cancelled ? "line-through" : "none" }}>
          {lecture.subject}
        </T>
      </View>
      {!off ? (
        <View style={styles.side}>
          {person ? (
            <T w="medium" style={{ color: chip.sub, fontSize: 13, lineHeight: 18, textAlign: "right" }} lines={2}>
              {person}
            </T>
          ) : null}
          {lecture.room ? <Room room={lecture.room} theme={theme} color={chip.sub} bg={chip.roomBg} bold onNotice={onNotice} /> : null}
        </View>
      ) : null}
    </View>
  );
});

/** Week row on a phone (search results): time column, then a card with the subject and a foot line with the room badge. */
export const WeekRow = memo(function WeekRow({ lecture, theme, lens, onNotice }: Omit<CardProps, "live">) {
  if (lecture.kind === "break") {
    return (
      <View style={[styles.weekRow, { borderColor: theme.border }]} accessible accessibilityLabel={cardLabel(lecture, lens)}>
        <View style={styles.timeCol} />
        <T style={{ color: theme.mutedFg, fontSize: 13, paddingVertical: 4 }}>
          {lecture.subject || "Lunch"} break · {range(lecture)}
        </T>
      </View>
    );
  }
  const chip = chipStyle(theme, lecture.subject, lecture.displayStatus);
  const off = isOff(lecture);
  const cancelled = isCancelled(lecture);
  const [start, end] = range(lecture).split("–");
  const person = personLine(lecture, lens);
  const meet = !!lecture.room && !!meetHref(lecture.room);
  return (
    <View style={[styles.weekRow, { borderColor: theme.border }]} accessible={!meet} accessibilityLabel={cardLabel(lecture, lens)}>
      <View style={styles.timeCol}>
        <T w="medium" num style={{ color: theme.mutedFg, fontSize: 13, textAlign: "right" }}>
          {start}
        </T>
        {end ? (
          <T w="medium" num style={{ color: theme.mutedFg, fontSize: 13, textAlign: "right" }}>
            {end}
          </T>
        ) : null}
      </View>
      <View style={[styles.weekCard, { backgroundColor: chip.bg }, !theme.look.colors && { borderWidth: 1, borderColor: theme.border }]}>
        <View style={[styles.bar, { backgroundColor: chip.bar }]} />
        <View style={styles.timeRow}>
          <T w="bold" style={{ color: off && !chip.solid ? theme.danger : chip.text, fontSize: 15, lineHeight: 20, flexShrink: 1, textDecorationLine: cancelled ? "line-through" : "none" }}>
            {lecture.subject}
          </T>
          {cancelled ? <CancelledPill theme={theme} solid={chip.solid} ink={chip.text} /> : null}
        </View>
        {!off && (person || lecture.room) ? (
          <View style={styles.weekFoot}>
            <T w="medium" style={{ color: chip.sub, fontSize: 13, flexShrink: 1 }} lines={1}>
              {person}
            </T>
            {lecture.room ? <Room room={lecture.room} theme={theme} color={chip.sub} bg={chip.roomBg} bold onNotice={onNotice} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
});

/** Compact week cell: time and room, subject (two lines at most), cohort or faculty. Fits a narrow day column. */
export const WeekCell = memo(function WeekCell({ lecture, theme, lens, live, onNotice }: CardProps) {
  if (lecture.kind === "break") {
    return (
      <View style={[styles.cellBreak, { borderColor: theme.border }]} accessible accessibilityLabel={cardLabel(lecture, lens)}>
        <T w="medium" num style={{ color: theme.mutedFg, fontSize: 13 }} lines={1}>
          {lecture.subject || "Lunch"} · {range(lecture)}
        </T>
      </View>
    );
  }
  const chip = chipStyle(theme, lecture.subject, lecture.displayStatus, live);
  const off = isOff(lecture);
  const cancelled = isCancelled(lecture);
  const person = off ? "" : personLine(lecture, lens);
  const meet = !off && !!lecture.room && !!meetHref(lecture.room);
  return (
    <View
      accessible={!meet}
      accessibilityLabel={cardLabel(lecture, lens, live)}
      style={[styles.cell, { backgroundColor: chip.bg }, !theme.look.colors && { borderWidth: 1, borderColor: live ? theme.fg : theme.border }]}
    >
      <View style={[styles.bar, { backgroundColor: chip.bar }]} />
      <View style={styles.cellTop}>
        <T w="medium" num style={{ color: chip.sub, fontSize: 13 }} lines={1}>
          {range(lecture)}
        </T>
        {!off && lecture.room ? <Room room={lecture.room} theme={theme} color={chip.sub} bold onNotice={onNotice} /> : null}
      </View>
      <T w="bold" style={{ color: off && !chip.solid ? theme.danger : chip.text, fontSize: 15, lineHeight: 20, textDecorationLine: cancelled ? "line-through" : "none" }} lines={2}>
        {lecture.subject}
      </T>
      {live || cancelled ? (
        <View style={styles.timeRow}>
          {live ? <Pill label="NOW" color={chip.solid ? chip.bg : theme.bg} bg={chip.text} /> : null}
          {cancelled ? <CancelledPill theme={theme} solid={chip.solid} ink={chip.text} /> : null}
        </View>
      ) : null}
      {person ? (
        <T w="medium" style={{ color: chip.sub, fontSize: 13 }} lines={1}>
          {person}
        </T>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  dayCard: { flexDirection: "row", gap: 10, minHeight: 64, borderRadius: radii.card, paddingVertical: 10, paddingRight: 12, paddingLeft: 15, marginBottom: 8, overflow: "hidden" },
  side: { alignItems: "flex-end", justifyContent: "center", maxWidth: "42%", gap: 4 },
  cell: { minHeight: 72, borderRadius: radii.card, paddingVertical: 8, paddingRight: 8, paddingLeft: 11, marginBottom: 8, overflow: "hidden", gap: 2 },
  cellTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 4, rowGap: 2 },
  cellBreak: { borderWidth: 1, borderStyle: "dashed", borderRadius: radii.card, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 8, alignItems: "center" },
  bar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3 },
  timeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  weekRow: { flexDirection: "row", gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  timeCol: { width: 48, paddingTop: 8 },
  weekCard: { flex: 1, minWidth: 0, minHeight: 56, borderRadius: radii.card, paddingVertical: 10, paddingRight: 12, paddingLeft: 15, overflow: "hidden", gap: 2 },
  weekFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 4 },
  meet: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 3 },
  roomBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
});
