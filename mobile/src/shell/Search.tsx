import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { History, Search, X } from "lucide-react-native";
import type { PublicLecture } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { readSearchHistory, saveSearchHistory } from "../prefs";
import { type, useLook } from "../theme";
import { IconButton, T } from "../ui";
import { dayMonth, dayShort, WeekRow, type CardLens } from "../cards";

function matches(lecture: PublicLecture, query: string) {
  const text = [lecture.subject, lecture.faculty, lecture.room, cohortLabel(lecture.division), lecture.weekday].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

/** Search panel: field, past searches (newest first, at most 8), then matching classes this week. */
export function SearchPanel({ lectures, lens, onClose, onNotice, bottomInset }: { lectures: PublicLecture[]; lens: CardLens; onClose: () => void; onNotice: (text: string) => void; bottomInset: number }) {
  const { theme } = useLook();
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => {
    void readSearchHistory().then(setHistory);
  }, []);

  const remember = (text: string) => {
    const value = text.trim();
    if (!value) return;
    const next = [value, ...history.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 8);
    setHistory(next);
    void saveSearchHistory(next);
  };
  const forget = (text: string | null) => {
    const next = text === null ? [] : history.filter((item) => item !== text);
    setHistory(next);
    void saveSearchHistory(next);
  };

  const results = useMemo(() => (query.trim() ? lectures.filter((lecture) => lecture.kind !== "break" && matches(lecture, query)) : []), [lectures, query]);
  const days = [...new Set(results.map((lecture) => lecture.date ?? ""))];

  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.field, { borderColor: theme.input, backgroundColor: theme.card }]}>
        <Search size={16} color={theme.mutedFg} />
        <TextInput
          autoFocus
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => remember(query)}
          placeholder="Subject, teacher, room"
          placeholderTextColor={theme.mutedFg}
          accessibilityLabel="Search the timetable"
          returnKeyType="search"
          style={[styles.input, { color: theme.fg }]}
        />
        <IconButton theme={theme} label="Close search" onPress={onClose} style={{ marginRight: -12 }}>
          <X size={20} color={theme.mutedFg} />
        </IconButton>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottomInset + 16 }}>
        {!query.trim() ? (
          history.length ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
              <View style={styles.histHead}>
                <T w="bold" style={[type.meta, { color: theme.mutedFg }]}>
                  Recent
                </T>
                <Pressable onPress={() => forget(null)} hitSlop={12} accessibilityRole="button">
                  <T style={{ color: theme.mutedFg, fontSize: 13 }}>Clear all</T>
                </Pressable>
              </View>
              {history.map((item) => (
                <View key={item} style={[styles.histRow, { borderColor: theme.border }]}>
                  <Pressable style={styles.histText} onPress={() => setQuery(item)} accessibilityRole="button" accessibilityLabel={`Search ${item}`}>
                    <History size={15} color={theme.mutedFg} />
                    <T style={{ color: theme.fg, fontSize: 15 }}>{item}</T>
                  </Pressable>
                  <IconButton theme={theme} label={`Remove ${item}`} onPress={() => forget(item)} style={{ marginRight: -12 }}>
                    <X size={16} color={theme.mutedFg} />
                  </IconButton>
                </View>
              ))}
            </View>
          ) : (
            <T style={{ color: theme.mutedFg, fontSize: 14, padding: 16 }}>Search this week by subject, teacher, room or cohort.</T>
          )
        ) : results.length === 0 ? (
          <T style={{ color: theme.mutedFg, fontSize: 14, padding: 16 }}>No classes match “{query.trim()}”.</T>
        ) : (
          days.map((date) => (
            <View key={date} style={{ paddingHorizontal: 16, paddingTop: 16 }} onTouchStart={() => remember(query)}>
              <View style={styles.dayHead}>
                <T w="bold" style={{ color: theme.fg, fontSize: 16 }}>
                  {date ? dayShort(date) : ""}
                </T>
                <T style={{ color: theme.mutedFg, fontSize: 14 }}>{date ? dayMonth(date) : ""}</T>
              </View>
              {results
                .filter((lecture) => (lecture.date ?? "") === date)
                .map((lecture) => (
                  <WeekRow key={lecture.id} lecture={lecture} theme={theme} lens={lens} onNotice={onNotice} />
                ))}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  // 16px so iOS does not zoom, same rule as the site.
  input: { flex: 1, fontSize: 16, paddingVertical: 10, fontFamily: "Satoshi-Regular" },
  histHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  histRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth },
  histText: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minHeight: 48 },
  dayHead: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingBottom: 4 },
});
