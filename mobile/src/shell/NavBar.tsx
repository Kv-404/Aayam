import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarDays, CalendarRange, GraduationCap, History, Settings } from "lucide-react-native";
import type { TimetableView } from "../prefs";
import { motion, radii, type, useLook, type Theme } from "../theme";
import { T, tick, useReducedMotion } from "../ui";

/** Height of the bar above the safe area, Material 3 NavigationBar. Screens leave this much room. */
export const NAV_HEIGHT = 80;

const tabs: Array<{ id: TimetableView; label: string; Icon: typeof Settings }> = [
  { id: "day", label: "Day", Icon: CalendarDays },
  { id: "week", label: "Week", Icon: CalendarRange },
  { id: "exams", label: "Exams", Icon: GraduationCap },
  { id: "updates", label: "Updates", Icon: History },
  { id: "settings", label: "Settings", Icon: Settings },
];

const nativeDriver = Platform.OS !== "web";

/**
 * Bottom navigation: icon over label, a 64×32 pill behind the active icon, a count badge on Updates.
 * The pill grows in from the centre on select; with reduce motion it just appears.
 */
export function NavBar({ value, onChange, unread }: { value: TimetableView; onChange: (view: TimetableView) => void; unread: number }) {
  const { theme } = useLook();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { height: NAV_HEIGHT + insets.bottom, paddingBottom: insets.bottom, backgroundColor: theme.card, borderColor: theme.border }]}
    >
      {tabs.map((tab) => (
        <NavItem
          key={tab.id}
          theme={theme}
          label={tab.label}
          Icon={tab.Icon}
          active={value === tab.id}
          badge={tab.id === "updates" ? unread : 0}
          onPress={() => {
            if (value !== tab.id) tick();
            onChange(tab.id);
          }}
        />
      ))}
    </View>
  );
}

function NavItem({
  theme,
  label,
  Icon,
  active,
  badge,
  onPress,
}: {
  theme: Theme;
  label: string;
  Icon: typeof Settings;
  active: boolean;
  badge: number;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  const grow = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      grow.setValue(active ? 1 : 0);
      return;
    }
    if (active) Animated.spring(grow, { toValue: 1, useNativeDriver: nativeDriver, ...motion.navSpring }).start();
    else Animated.timing(grow, { toValue: 0, duration: motion.press, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }).start();
  }, [active, reduced, grow]);
  const count = badge > 99 ? "99+" : String(badge);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      style={styles.item}
    >
      <View style={styles.iconWrap}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: radii.indicator, backgroundColor: theme.muted, opacity: grow, transform: [{ scaleX: grow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] },
          ]}
        />
        {/* A View wrapper keeps the icon above the pill on web, where the absolute pill would paint over a bare svg. */}
        <View>
          <Icon size={22} color={active ? theme.fg : theme.mutedFg} strokeWidth={active ? 2.1 : 1.75} />
        </View>
        {badge ? (
          <View style={[styles.badge, { backgroundColor: theme.danger, borderColor: theme.card }]}>
            <T w="bold" num hidden style={[type.badge, { color: theme.bg }]}>
              {count}
            </T>
          </View>
        ) : null}
      </View>
      <T w={active ? "bold" : "medium"} style={[type.meta, { color: active ? theme.fg : theme.mutedFg }]} lines={1}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth },
  item: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, minHeight: 48, paddingTop: 12, paddingBottom: 16 },
  iconWrap: { width: 52, height: 32, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -2, left: 28, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
});
