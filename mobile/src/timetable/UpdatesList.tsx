import { memo } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import type { ChangeEvent } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { formatDetected } from "@web/time.ts";
import { dayMonth, dayShort } from "../cards";
import { radii, tint, type as typeScale, useLook, type Theme } from "../theme";
import { T } from "../ui";
import type { ScreenProps } from "./types";
import { SyncNotice } from "./States";

// Labels and detail rows match client/src/components/RecentChanges.tsx (owner: keep the current labels).
const changeLabels: Record<string, string> = {
  added: "Added",
  removed: "Removed",
  cancelled: "Cancelled",
  restored: "Restored",
  reverted: "Reverted",
  rescheduled: "Rescheduled",
  room_change: "Room",
  faculty_change: "Faculty",
  subject_change: "Subject",
  details_changed: "Updated",
  replaced: "Replacement",
  tab_added: "New tab",
  tab_removed: "Tab removed",
};
const detailFields: Array<{ key: keyof NonNullable<ChangeEvent["previous"]>; label: string }> = [
  { key: "subject", label: "Subject" },
  { key: "faculty", label: "Faculty" },
  { key: "room", label: "Room" },
  { key: "startLabel", label: "Starts" },
  { key: "endLabel", label: "Ends" },
  { key: "status", label: "Status" },
];
function detailRows(change: ChangeEvent) {
  return detailFields.flatMap((field) => {
    const before = change.previous?.[field.key];
    const after = change.next?.[field.key];
    if (!before && !after) return [];
    if (before && after && before !== after) return [{ label: field.label, value: `${before} → ${after}` }];
    return [{ label: field.label, value: after || before || "" }];
  });
}

/** Updates tab: each change the job saw for this lens, newest first. */
export function UpdatesScreen({ data, model, refreshing, onRefresh, bottomInset }: ScreenProps) {
  const { theme } = useLook();
  return (
    <FlatList
      data={model.changes}
      keyExtractor={(change) => String(change.id)}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottomInset }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.mutedFg} colors={[theme.fg]} progressBackgroundColor={theme.card} />}
      initialNumToRender={12}
      ListHeaderComponent={
        <View style={{ paddingTop: 16, paddingBottom: 4 }}>
          <View style={{ marginHorizontal: -16 }}>
            <SyncNotice data={data} onRetry={onRefresh} />
          </View>
          <T w="bold" role="header" style={[typeScale.headline, { color: theme.fg, marginTop: 8 }]}>
            Updates
          </T>
          <T style={[typeScale.body, { color: theme.mutedFg, marginTop: 4 }]}>The time is when Aayam saw the change, not when the sheet was edited.</T>
        </View>
      }
      ListEmptyComponent={
        <T style={[typeScale.body, { color: theme.mutedFg, marginTop: 32 }]}>
          No changes yet. Cancellations, room changes and new classes show up here after the next sync.
        </T>
      }
      renderItem={({ item }) => <ChangeRow change={item} theme={theme} timezone={data.timezone} />}
    />
  );
}

const ChangeRow = memo(function ChangeRow({ change, theme, timezone }: { change: ChangeEvent; theme: Theme; timezone: string }) {
  const danger = change.type === "cancelled" || change.type === "removed";
  const label = changeLabels[change.type] ?? "Update";
  const where = [change.division ? cohortLabel(change.division) : "", change.date ? `${dayShort(change.date)}, ${dayMonth(change.date)}` : ""].filter(Boolean).join(" · ");
  const when = formatDetected(change.detectedAt, timezone);
  const rows = detailRows(change);
  return (
    <View
      accessible
      accessibilityLabel={[label, change.summary, where, ...rows.map((row) => `${row.label} ${row.value}`), `seen ${when}`].filter(Boolean).join(". ")}
      style={[styles.change, { borderColor: theme.border }]}
    >
      <View style={styles.head}>
        <View style={[styles.tag, { backgroundColor: danger ? tint(theme.danger, 0.16) : theme.muted }]}>
          <T w="bold" style={{ color: danger ? theme.danger : theme.fg, fontSize: 13, lineHeight: 16 }}>
            {label}
          </T>
        </View>
        <T w="medium" style={{ color: theme.mutedFg, fontSize: 13, flex: 1 }} lines={1}>
          {where}
        </T>
        <T w="medium" num style={{ color: theme.mutedFg, fontSize: 13 }}>
          {when}
        </T>
      </View>
      <T w="medium" style={[typeScale.body, { color: theme.fg, marginTop: 6 }]}>
        {change.summary}
      </T>
      {rows.map((row) => (
        <T key={row.label} style={{ color: theme.mutedFg, fontSize: 13, lineHeight: 18, marginTop: 2 }}>
          <T w="medium" style={{ color: theme.fg, fontSize: 13 }}>
            {row.label}
          </T>{" "}
          {row.value}
        </T>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  change: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  tag: { borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 2 },
});
