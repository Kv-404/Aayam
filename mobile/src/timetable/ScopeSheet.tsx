import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Check, Search, X } from "lucide-react-native";
import type { BootstrapResponse } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { coordinatorChoices, findCoordinator } from "@shared/coordinators.ts";
import type { Who } from "../prefs";
import { fonts, radii, TARGET, type as typeScale, useLook, type Theme } from "../theme";
import { MAX_FONT_SCALE, Segment, Sheet, T } from "../ui";
import { batchName, lensLabel, useScopeLists, type FacultyLens } from "./model";

type Row = { value: FacultyLens; label: string };
type Group = { heading: string; rows: Row[] };

const matches = (text: string, query: string) => text.toLowerCase().includes(query);

/**
 * Teacher scope panel: a search box on top, then Batches (My classes, All classes, My cohorts, each batch
 * with Whole batch and its cohorts) or Faculty (every person on the sheet). Picking a row calls `onLens`.
 */
export function ScopeSheet({ open, onClose, data, who, lens, onLens }: { open: boolean; onClose: () => void; data: BootstrapResponse; who: Who; lens: FacultyLens; onLens: (lens: FacultyLens) => void }) {
  const { theme } = useLook();
  const [pane, setPane] = useState<"batches" | "faculty">(lens.startsWith("faculty:") ? "faculty" : "batches");
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  const { allChoices, facultyNames, batchGroups } = useScopeLists(data);
  const faculty = who.role === "faculty" ? who.faculty : null;
  const coordinator = faculty ? findCoordinator(faculty.faculty) : undefined;
  const myCohorts = useMemo(() => (coordinator ? coordinatorChoices(allChoices, coordinator) : []), [coordinator, allChoices]);
  const q = query.trim().toLowerCase();

  const groups = useMemo<Group[]>(() => {
    const list: Group[] = [
      { heading: "Classes", rows: [{ value: "mine", label: lensLabel.mine }, { value: "all", label: lensLabel.all }] },
      ...(myCohorts.length
        ? [{ heading: "Your cohorts", rows: [{ value: "cohorts" as FacultyLens, label: "All my cohorts" }, ...myCohorts.map((choice) => ({ value: `cohort:${choice.division}` as FacultyLens, label: cohortLabel(choice.division) }))] }]
        : []),
      ...batchGroups.map(([key, group]) => ({
        heading: batchName(group[0]!.course, group[0]!.batch),
        rows: [{ value: `batch:${key}` as FacultyLens, label: "Whole batch" }, ...group.map((choice) => ({ value: `cohort:${choice.division}` as FacultyLens, label: cohortLabel(choice.division) }))],
      })),
    ];
    if (!q) return list;
    // A heading that matches keeps all its rows; otherwise only the rows that match.
    return list.map((group) => (matches(group.heading, q) ? group : { ...group, rows: group.rows.filter((row) => matches(row.label, q)) })).filter((group) => group.rows.length);
  }, [myCohorts, batchGroups, q]);
  const people = useMemo(() => (q ? facultyNames.filter((name) => matches(name, q)) : facultyNames), [facultyNames, q]);
  const cohortCount = groups.reduce((sum, group) => sum + group.rows.filter((row) => row.value.startsWith("cohort:")).length, 0);

  const pick = (value: FacultyLens) => {
    onLens(value);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Show timetable for"
      header={
        <>
          <View style={[styles.search, { borderColor: focused ? theme.fg : theme.input, backgroundColor: theme.card }]}>
            <Search size={18} color={theme.mutedFg} strokeWidth={1.75} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={pane === "faculty" ? "Search faculty" : "Search batches and cohorts"}
              placeholderTextColor={theme.mutedFg}
              accessibilityLabel={pane === "faculty" ? "Search faculty" : "Search batches and cohorts"}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={[styles.input, { color: theme.fg }]}
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clear}>
                <X size={18} color={theme.mutedFg} />
              </Pressable>
            ) : null}
          </View>
          <Segment
            label="Browse"
            size="lg"
            value={pane}
            onChange={setPane}
            items={[
              { value: "batches", label: `Batches (${q ? cohortCount : allChoices.length})` },
              { value: "faculty", label: `Faculty (${people.length})` },
            ]}
          />
        </>
      }
    >
      <View accessibilityRole="radiogroup">
        {pane === "batches" ? (
          groups.length ? (
            groups.map((group) => (
              <View key={group.heading} style={{ marginBottom: 12 }}>
                <T w="bold" role="header" style={[typeScale.meta, { color: theme.mutedFg, paddingVertical: 6 }]}>
                  {group.heading}
                </T>
                {group.rows.map((row) => (
                  <ScopeRow key={row.value} label={row.label} active={lens === row.value} theme={theme} onPress={() => pick(row.value)} />
                ))}
              </View>
            ))
          ) : (
            <NoMatch theme={theme} query={query} />
          )
        ) : people.length ? (
          people.map((name) => <ScopeRow key={name} label={name} active={lens === `faculty:${name}`} theme={theme} onPress={() => pick(`faculty:${name}`)} />)
        ) : (
          <NoMatch theme={theme} query={query} />
        )}
      </View>
    </Sheet>
  );
}

function NoMatch({ theme, query }: { theme: Theme; query: string }) {
  return <T style={[typeScale.body, { color: theme.mutedFg, paddingVertical: 16 }]}>Nothing matches “{query.trim()}”.</T>;
}

/** One row of a scope or cohort list: 48dp, a check on the picked one. */
export function ScopeRow({ label, note, active, theme, onPress }: { label: string; note?: string; active: boolean; theme: Theme; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      accessibilityLabel={label}
      accessibilityHint={note}
      style={({ pressed }) => [styles.row, (pressed || active) && { backgroundColor: theme.muted }]}
    >
      <View style={{ flex: 1 }}>
        <T w={active ? "bold" : "regular"} style={{ color: theme.fg, fontSize: 15 }} lines={1}>
          {label}
        </T>
        {note ? <T style={{ color: theme.mutedFg, fontSize: 13 }}>{note}</T> : null}
      </View>
      {active ? <Check size={18} color={theme.fg} strokeWidth={2} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: TARGET, borderWidth: 1, borderRadius: radii.control, paddingLeft: 12 },
  input: { flex: 1, minHeight: TARGET, fontFamily: fonts.regular, fontSize: 16, paddingVertical: 0 },
  clear: { width: TARGET, height: TARGET, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: TARGET, paddingHorizontal: 12, borderRadius: radii.control },
});
