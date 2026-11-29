import { Pressable, StyleSheet, View } from "react-native";
import { Bell, CircleArrowUp, X } from "lucide-react-native";
import { installUpdate, snoozeUpdate, useInstallState, useUpdateBanner } from "../update";
import { radii, type, useLook } from "../theme";
import { IconButton, T } from "../ui";

/** In-app update banner, replacing the old Alert. "Later" hides this version for 3 days. */
export function UpdateBanner() {
  const { theme } = useLook();
  const update = useUpdateBanner();
  const install = useInstallState();
  if (!update) return null;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.banner, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <CircleArrowUp size={20} color={theme.fg} strokeWidth={1.75} />
      <View style={{ flex: 1 }}>
        <T w="bold" style={[type.meta, { color: theme.fg }]}>
          Aayam {update.version}
        </T>
        <T style={[type.meta, { color: theme.mutedFg }]}>{install === "downloading" ? "Downloading…" : "New version. Tap Update, then Install."}</T>
      </View>
      <Pressable onPress={() => void snoozeUpdate(update.version)} accessibilityRole="button" style={styles.text}>
        <T w="medium" style={[type.meta, { color: theme.mutedFg }]}>
          Later
        </T>
      </Pressable>
      <Pressable
        onPress={() => void installUpdate(update.version, update.url)}
        disabled={install === "downloading"}
        accessibilityRole="button"
        accessibilityLabel={`Update to ${update.version}`}
        style={({ pressed }) => [styles.action, { backgroundColor: theme.fg, opacity: pressed ? 0.85 : 1 }]}
      >
        <T w="bold" style={[type.meta, { color: theme.bg }]}>
          Update
        </T>
      </Pressable>
    </View>
  );
}

/** An admin notice for a student, until "Got it". */
export function NoticeBanner({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  const { theme } = useLook();
  return (
    <View style={[styles.banner, { backgroundColor: theme.muted, borderColor: theme.border, alignItems: "flex-start" }]}>
      <View style={{ flex: 1, paddingVertical: 4 }}>
        <T w="bold" style={[type.cardTitle, { color: theme.fg }]}>
          {title}
        </T>
        <T style={[type.meta, { color: theme.mutedFg, marginTop: 2 }]}>{body}</T>
      </View>
      <Pressable onPress={onClose} accessibilityRole="button" style={styles.text}>
        <T w="medium" style={[type.meta, { color: theme.fg }]}>
          Got it
        </T>
      </Pressable>
    </View>
  );
}

/** The site's notify hint, just above the nav bar, until turned on or closed (`timetable-notify-hint`). */
export function NotifyHint({ bottom, onTurnOn, onClose }: { bottom: number; onTurnOn: () => void; onClose: () => void }) {
  const { theme } = useLook();
  return (
    <View style={[styles.hint, { bottom, backgroundColor: theme.card, borderColor: theme.border }]}>
      <Bell size={18} color={theme.mutedFg} strokeWidth={1.75} />
      <T style={[type.body, { color: theme.fg, flex: 1 }]}>Get class change alerts</T>
      <Pressable onPress={onTurnOn} accessibilityRole="button" style={styles.text}>
        <T w="bold" style={[type.meta, { color: theme.fg }]}>
          Turn on
        </T>
      </Pressable>
      <IconButton theme={theme} label="Close" onPress={onClose} style={{ marginRight: -8 }}>
        <X size={18} color={theme.mutedFg} />
      </IconButton>
    </View>
  );
}

/** Short confirmation pill above the nav bar. */
export function Toast({ text, bottom }: { text: string; bottom: number }) {
  const { theme } = useLook();
  return (
    <View accessibilityLiveRegion="polite" pointerEvents="none" style={[styles.toast, { bottom, backgroundColor: theme.fg }]}>
      <T w="medium" style={[type.meta, { color: theme.bg }]}>
        {text}
      </T>
    </View>
  );
}

/** Height the notify hint takes above the nav bar, so lists leave room for it. */
export const HINT_SPACE = 64;

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginTop: 8, borderWidth: 1, borderRadius: radii.card, paddingLeft: 12, paddingRight: 8, paddingVertical: 4 },
  text: { minHeight: 48, justifyContent: "center", paddingHorizontal: 8 },
  action: { minHeight: 36, borderRadius: radii.control, paddingHorizontal: 14, justifyContent: "center" },
  hint: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: radii.card, paddingLeft: 14, paddingRight: 8 },
  toast: { position: "absolute", alignSelf: "center", maxWidth: "90%", borderRadius: radii.pill, paddingHorizontal: 16, paddingVertical: 10 },
});
