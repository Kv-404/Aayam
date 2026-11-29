import { memo, useMemo, useRef } from "react";
import { RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import type { PublicLecture } from "@shared/types.ts";
import { WeekCell, dayLong, dayMonth, dayShort, isOff, type CardLens } from "../cards";
import { type as typeScale, useLook, type Theme } from "../theme";
import { T } from "../ui";
import { liveCheck, useClock, useWeekDays } from "./model";
import type { ScreenProps } from "./types";
import { SyncNotice } from "./States";

/** Week tab: one narrow column per day, swipe sideways through the week, opens on today. */
export function WeekScreen({ data, model, refreshing, onRefresh, onNotice, bottomInset }: ScreenProps) {
  const { theme } = useLook();
  const { width } = useWindowDimensions();
  const now = useClock(data.timezone);
  const days = useWeekDays(data, model.mine);
  const isLive = useMemo(() => liveCheck(now, model.wide), [now, model.wide]);
  const byDay = useMemo(() => {
    const map = new Map<string, PublicLecture[]>();
    for (const lecture of model.mine) if (lecture.date) map.set(lecture.date, [...(map.get(lecture.date) ?? []), lecture]);
    return map;
  }, [model.mine]);
  const gap = 8;
  const pad = 16;
  // About two and a third days on screen, so the next column peeks in.
  const column = Math.max(144, Math.floor((width - pad * 2 - gap * 2) / 2.3));
  const scroller = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: bottomInset }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.mutedFg} colors={[theme.fg]} progressBackgroundColor={theme.card} />}>
      <SyncNotice data={data} onRetry={onRefresh} />
      {!days.length ? (
        <View style={styles.empty}>
          <T w="bold" style={[typeScale.headline, { color: theme.fg }]}>
            No classes this week
          </T>
          <T style={[typeScale.body, { color: theme.mutedFg, textAlign: "center" }]}>The timetable shows here once the sheet has this week.</T>
        </View>
      ) : (
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={column + gap}
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: pad, paddingTop: 14, gap }}
          onContentSizeChange={() => {
            if (placed.current) return;
            placed.current = true;
            const index = days.indexOf(now.iso);
            if (index > 0) scroller.current?.scrollTo({ x: index * (column + gap), animated: false });
          }}
        >
          {days.map((date) => (
            <DayColumn key={date} date={date} today={now.iso} width={column} lectures={byDay.get(date) ?? []} theme={theme} lens={model.cardLens} isLive={isLive} onNotice={onNotice} />
          ))}
        </ScrollView>
      )}
    </ScrollView>
  );
}

const DayColumn = memo(function DayColumn({
  date,
  today,
  width,
  lectures,
  theme,
  lens,
  isLive,
  onNotice,
}: {
  date: string;
  today: string;
  width: number;
  lectures: PublicLecture[];
  theme: Theme;
  lens: CardLens;
  isLive: (lecture: PublicLecture) => boolean;
  onNotice: (text: string) => void;
}) {
  const classes = lectures.filter((lecture) => lecture.kind !== "break");
  const allOff = classes.length > 0 && classes.every(isOff);
  const isToday = date === today;
  return (
    <View style={{ width }}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${dayLong(date)}, ${dayMonth(date)}${isToday ? ", today" : ""}${allOff ? ", off" : ""}`}
        style={[styles.colHead, { borderColor: isToday ? theme.fg : theme.border }]}
      >
        <T w="bold" style={{ color: allOff ? theme.danger : theme.fg, fontSize: 15 }}>
          {dayShort(date)}
        </T>
        <T w="medium" num style={{ color: allOff ? theme.danger : theme.mutedFg, fontSize: 13 }}>
          {dayMonth(date)}
        </T>
        {isToday ? <View style={[styles.todayDot, { backgroundColor: theme.fg }]} /> : null}
      </View>
      {classes.length === 0 ? (
        <T style={{ color: theme.mutedFg, fontSize: 13, paddingVertical: 6 }}>Free day</T>
      ) : allOff ? (
        <T w="medium" style={{ color: theme.danger, fontSize: 13, paddingVertical: 6 }}>
          {dayLong(date)} Off
        </T>
      ) : (
        lectures.map((lecture) => <WeekCell key={lecture.id} lecture={lecture} theme={theme} lens={lens} live={isLive(lecture)} onNotice={onNotice} />)
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  colHead: { flexDirection: "row", alignItems: "center", gap: 6, paddingBottom: 6, marginBottom: 8, borderBottomWidth: 2 },
  todayDot: { width: 6, height: 6, borderRadius: 3 },
  empty: { alignItems: "center", gap: 6, paddingVertical: 64, paddingHorizontal: 24 },
});
