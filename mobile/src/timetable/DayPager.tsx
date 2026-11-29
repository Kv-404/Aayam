import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import type { PublicLecture } from "@shared/types.ts";
import { DayCard, dayLong, dayMonth, dayShort, isOff, range, type CardLens } from "../cards";
import { radii, TARGET, tint, type as typeScale, useLook, type Theme } from "../theme";
import { calm, Pill, Segment, T, tick } from "../ui";
import { liveCheck, nextClass, stamp, useClock, useWeekDays } from "./model";
import type { ScreenProps } from "./types";
import { EmptyDay, SyncNotice } from "./States";

/** Day tab: a weekday strip, then a swipe pager with one page per day of the current week. Opens on today. */
export function DayScreen({ data, model, refreshing, onRefresh, onNotice, bottomInset }: ScreenProps) {
  const { theme } = useLook();
  const { width } = useWindowDimensions();
  const now = useClock(data.timezone);
  const today = now.iso;
  const weekDays = useWeekDays(data, model.mine);
  // The pager needs at least one page, even on a week with no classes.
  const days = weekDays.length ? weekDays : [today];
  const [day, setDay] = useState(() => (days.includes(today) ? today : (days.find((date) => date > today) ?? days[0]!)));
  useEffect(() => {
    if (!days.includes(day)) setDay(days.includes(today) ? today : days[0]!);
  }, [days, day, today]);

  const byDay = useMemo(() => {
    const map = new Map<string, PublicLecture[]>();
    for (const lecture of model.mine) if (lecture.date) map.set(lecture.date, [...(map.get(lecture.date) ?? []), lecture]);
    return map;
  }, [model.mine]);
  const isLive = useMemo(() => liveCheck(now, model.wide), [now, model.wide]);
  const nowStamp = stamp(now.iso, now.minutes);

  const renderDay = useCallback(
    (date: string) => {
      // A free day points at the next class after it (or after now, whichever is later).
      const after = stamp(date, 24 * 60) > nowStamp ? stamp(date, 24 * 60) : nowStamp;
      return (
        <ScrollView contentContainerStyle={{ paddingBottom: bottomInset }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.mutedFg} colors={[theme.fg]} progressBackgroundColor={theme.card} />}>
          <DayPage
            lectures={byDay.get(date) ?? []}
            date={date}
            today={today}
            theme={theme}
            index={days.indexOf(date)}
            count={days.length}
            onStep={(step) => setDay(days[days.indexOf(date) + step] ?? date)}
            lens={model.cardLens}
            isLive={isLive}
            next={model.wide ? undefined : nextClass(model.mine, after)}
            onNotice={onNotice}
          />
        </ScrollView>
      );
    },
    [byDay, today, theme, days, model.cardLens, model.wide, model.mine, isLive, nowStamp, onNotice, refreshing, onRefresh, bottomInset],
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.strip, { borderColor: theme.border }]}>
        <Segment
          label="Days"
          size="md"
          value={day}
          onChange={setDay}
          items={days.map((date) => ({ value: date, label: dayShort(date), a11yLabel: `${dayLong(date)}, ${dayMonth(date)}${date === today ? ", today" : ""}`, strong: date === today, dot: date === today }))}
        />
      </View>
      <SyncNotice data={data} onRetry={onRefresh} />
      <DayPager key={`${days.join(",")}:${width}`} days={days} day={day} onDay={setDay} width={width} renderDay={renderDay} />
    </View>
  );
}

/** Swipe pager: one page per day, snaps, opens on the picked day. A swipe ticks like a tab change. */
export function DayPager({ days, day, onDay, width, renderDay }: { days: string[]; day: string; onDay: (date: string) => void; width: number; renderDay: (date: string) => ReactElement }) {
  const list = useRef<FlatList<string>>(null);
  const start = Math.max(0, days.indexOf(day));
  const shown = useRef(start);
  // While a tab or arrow scrolls the pager, pages passed on the way do not move the tabs.
  const target = useRef<number | null>(null);
  useEffect(() => {
    const index = days.indexOf(day);
    if (index < 0 || index === shown.current) return;
    shown.current = index;
    target.current = index;
    list.current?.scrollToIndex({ index, animated: !calm() });
  }, [day, days]);
  // Viewability fires on web and native alike (momentum end does not fire on web). The callback must stay stable, so it reads refs.
  const latest = useRef({ days, day, onDay });
  latest.current = { days, day, onDay };
  const viewability = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const index = viewableItems[0]?.index;
    if (index == null) return;
    if (target.current !== null) {
      if (index !== target.current) return;
      target.current = null;
      return;
    }
    const { days: all, day: current, onDay: pick } = latest.current;
    const date = all[index];
    shown.current = index;
    if (date && date !== current) {
      tick();
      pick(date);
    }
  }).current;
  return (
    <FlatList
      ref={list}
      data={days}
      keyExtractor={(date) => date}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      initialScrollIndex={start}
      getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
      windowSize={3}
      extraData={renderDay}
      viewabilityConfig={viewability}
      onViewableItemsChanged={onViewable}
      onScrollBeginDrag={() => {
        target.current = null;
      }}
      renderItem={({ item }) => <View style={{ width }}>{renderDay(item)}</View>}
    />
  );
}

const DayPage = memo(function DayPage({
  lectures,
  date,
  today,
  theme,
  index,
  count,
  onStep,
  lens,
  isLive,
  next,
  onNotice,
}: {
  lectures: PublicLecture[];
  date: string;
  today: string;
  theme: Theme;
  index: number;
  count: number;
  onStep: (step: -1 | 1) => void;
  lens: CardLens;
  isLive: (lecture: PublicLecture) => boolean;
  next?: PublicLecture;
  onNotice: (text: string) => void;
}) {
  const classes = lectures.filter((lecture) => lecture.kind !== "break");
  const allOff = classes.length > 0 && classes.every(isOff);
  return (
    <View style={styles.page}>
      <View style={styles.dateRow}>
        <T w="bold" role="header" style={[typeScale.title, { color: theme.fg }]}>
          {dayLong(date)}, {dayMonth(date)}
        </T>
        {date === today ? <Pill label="Today" color={theme.primary} bg={tint(theme.primary, 0.12)} /> : null}
        <View style={{ flex: 1 }} />
        <ArrowBtn theme={theme} disabled={index <= 0} onPress={() => onStep(-1)} icon="left" />
        <ArrowBtn theme={theme} disabled={index >= count - 1} onPress={() => onStep(1)} icon="right" />
      </View>
      {classes.length === 0 ? (
        <EmptyDay next={next} today={today} theme={theme} />
      ) : allOff ? (
        <T w="bold" style={[typeScale.title, { color: theme.danger, marginTop: 8 }]}>
          {dayLong(date)} Off
        </T>
      ) : (
        lectures.map((lecture) =>
          lecture.kind === "break" ? (
            <View key={lecture.id} style={styles.lunchRow} accessible accessibilityLabel={`${lecture.subject || "Lunch"} break, ${lecture.startLabel} to ${lecture.endLabel}`}>
              <View style={[styles.rule, { backgroundColor: theme.border }]} />
              <View style={[styles.lunchPill, { borderColor: theme.border, backgroundColor: theme.muted }]}>
                <T w="medium" num style={{ color: theme.mutedFg, fontSize: 13 }}>
                  {lecture.subject || "Lunch"} · {range(lecture)}
                </T>
              </View>
              <View style={[styles.rule, { backgroundColor: theme.border }]} />
            </View>
          ) : (
            <DayCard key={lecture.id} lecture={lecture} theme={theme} lens={lens} live={isLive(lecture)} onNotice={onNotice} />
          ),
        )
      )}
    </View>
  );
});

function ArrowBtn({ theme, disabled, onPress, icon }: { theme: Theme; disabled: boolean; onPress: () => void; icon: "left" | "right" }) {
  const Icon = icon === "left" ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        tick();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={icon === "left" ? "Previous day" : "Next day"}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.arrow, { borderColor: theme.border, backgroundColor: pressed ? theme.muted : "transparent", opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}
    >
      <Icon size={18} color={theme.fg} strokeWidth={1.75} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  page: { paddingHorizontal: 16 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, paddingBottom: 8 },
  arrow: { width: TARGET, height: TARGET, borderRadius: radii.control, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  lunchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 6 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  lunchPill: { borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 3 },
});
