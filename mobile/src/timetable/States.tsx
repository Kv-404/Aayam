import { StyleSheet, View } from "react-native";
import { CloudOff, RefreshCw } from "lucide-react-native";
import type { BootstrapResponse, PublicLecture } from "@shared/types.ts";
import { formatDetected } from "@web/time.ts";
import { OFFLINE_ERROR } from "../api";
import { dayShort, range } from "../cards";
import { radii, tint, type as typeScale, useLook, type Theme } from "../theme";
import { PrimaryButton, SecondaryButton, Shimmer, T } from "../ui";

/** Loading: four card-shaped placeholders in the day layout. No spinner. */
export function SkeletonCards({ count = 4 }: { count?: number }) {
  const { theme } = useLook();
  return (
    <View style={styles.skeleton} accessible accessibilityLabel="Loading the timetable" accessibilityRole="progressbar">
      <Shimmer theme={theme} style={{ width: 140, height: 18, marginBottom: 16 }} />
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.skeletonCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={[styles.skeletonBar, { backgroundColor: theme.border }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <Shimmer theme={theme} style={{ width: 92, height: 12 }} />
            <Shimmer theme={theme} style={{ width: index % 2 ? "52%" : "68%", height: 16 }} />
          </View>
          <View style={{ alignItems: "flex-end", gap: 8 }}>
            <Shimmer theme={theme} style={{ width: 64, height: 12 }} />
            <Shimmer theme={theme} style={{ width: 36, height: 12 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Full-screen loading for the app shell (before the first timetable arrives). */
export function LoadingState() {
  const { theme } = useLook();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: 24 }}>
      <SkeletonCards />
    </View>
  );
}

/** Nothing to show and the load failed: plain message, the reason under it, full-width Try again. */
export function ErrorState({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  const { theme } = useLook();
  return (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <CloudOff size={28} color={theme.mutedFg} strokeWidth={1.5} />
      <T w="bold" role="header" style={[typeScale.title, { color: theme.fg, textAlign: "center" }]}>
        Couldn't load the timetable. Check your connection.
      </T>
      {message ? <T style={[typeScale.meta, { color: theme.mutedFg, textAlign: "center" }]}>{message}</T> : null}
      <View style={{ alignSelf: "stretch", marginTop: 8 }}>
        <PrimaryButton theme={theme} full label="Try again" onPress={onRetry} />
      </View>
    </View>
  );
}

/**
 * Over a saved copy: "Offline. Showing the timetable from {time}." with Try again, or, when the
 * server had trouble, "Showing the last good copy." with its reason. Nothing when the sync is fine.
 */
export function SyncNotice({ data, onRetry }: { data: BootstrapResponse; onRetry: () => void }) {
  const { theme } = useLook();
  const error = data.sync.lastError;
  if (!error) return null;
  const offline = error === OFFLINE_ERROR;
  const since = data.sync.lastSuccessAt ? formatDetected(data.sync.lastSuccessAt, data.timezone) : "";
  const text = offline ? (since ? `Offline. Showing the timetable from ${since}.` : "Offline. Showing the saved timetable.") : `Showing the last good copy. ${error}`;
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, offline ? { backgroundColor: theme.muted, borderColor: theme.border } : { backgroundColor: tint(theme.danger, 0.12), borderColor: tint(theme.danger, 0.3) }]}
    >
      {offline ? <CloudOff size={18} color={theme.mutedFg} strokeWidth={1.75} /> : null}
      <T style={[typeScale.meta, { color: offline ? theme.fg : theme.danger, flex: 1 }]}>{text}</T>
      <SecondaryButton theme={theme} label="Try again" icon={<RefreshCw size={16} color={theme.fg} strokeWidth={1.75} />} onPress={onRetry} />
    </View>
  );
}

/** A day with no classes: centred "Free day", and the next class if there is one. */
export function EmptyDay({ next, today, theme }: { next?: PublicLecture; today: string; theme: Theme }) {
  const when = next ? `${next.date === today ? "today" : dayShort(next.date ?? "")} ${range(next).split("–")[0]}` : "";
  return (
    <View style={styles.empty} accessible accessibilityLabel={next ? `Free day. Next: ${next.subject}, ${when}` : "Free day"}>
      <T w="bold" style={[typeScale.headline, { color: theme.fg }]}>
        Free day
      </T>
      {next ? (
        <T num style={[typeScale.body, { color: theme.mutedFg, textAlign: "center" }]}>
          Next: {next.subject}, {when}
        </T>
      ) : (
        <T style={[typeScale.body, { color: theme.mutedFg }]}>No more classes this week.</T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: { paddingHorizontal: 16, paddingTop: 14 },
  skeletonCard: { flexDirection: "row", gap: 12, minHeight: 64, borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.card, padding: 12, paddingLeft: 15, marginBottom: 8, overflow: "hidden" },
  skeletonBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3 },
  error: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 24 },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderRadius: radii.card, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 },
  empty: { alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 64, paddingHorizontal: 24 },
});
