import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type AccessibilityRole,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { ArrowLeft, ArrowRight, X } from "lucide-react-native";
import { fonts, motion, radii, TARGET, tabular, type as typeScale, useLook, type Theme } from "./theme";
import { themeList } from "./themes";

type Weight = "regular" | "medium" | "bold" | "mono";
type TextStyleProp = TextStyle | (TextStyle | false | undefined | null)[];

/** Largest system font scale any text follows; past this, cards would break their rows. */
export const MAX_FONT_SCALE = 1.6;

/**
 * Text in Satoshi. RN needs a family per weight, so weight is a prop, not fontWeight.
 * `mono` is kept for old callers: Satoshi Medium with tabular figures (no monospace face in UI text).
 */
export function T({
  w = "regular",
  style,
  children,
  lines,
  num,
  hidden,
  role,
}: {
  role?: AccessibilityRole;
  w?: Weight;
  style?: TextStyleProp;
  children: ReactNode;
  lines?: number;
  /** Tabular figures, for times, rooms and counts. */
  num?: boolean;
  /** Hidden from screen readers (the parent carries a summary label). */
  hidden?: boolean;
}) {
  const family = w === "mono" ? fonts.medium : fonts[w];
  return (
    <Text
      numberOfLines={lines}
      accessibilityRole={role}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      importantForAccessibility={hidden ? "no" : undefined}
      accessibilityElementsHidden={hidden}
      style={[{ fontFamily: family }, (num || w === "mono") && tabular, ...(Array.isArray(style) ? style : [style])]}
    >
      {children}
    </Text>
  );
}

// ── Reduce motion ────────────────────────────────────────────────────────────
// Motion is skipped when the phone asks for less of it, same as the site's `prefers-reduced-motion`.
// One listener for the app; components read it with `useReducedMotion()` or `calm()`.
let calmMotion = false;
const calmListeners = new Set<() => void>();
const setCalm = (on: boolean) => {
  if (on === calmMotion) return;
  calmMotion = on;
  calmListeners.forEach((listener) => listener());
};
void AccessibilityInfo.isReduceMotionEnabled()
  .then(setCalm)
  .catch(() => undefined);
AccessibilityInfo.addEventListener?.("reduceMotionChanged", setCalm);

/** True while the phone asks for reduced motion. Read at animation time. */
export const calm = () => calmMotion;

/** Re-renders when the reduce-motion setting changes. */
export function useReducedMotion() {
  return useSyncExternalStore(
    (listener) => {
      calmListeners.add(listener);
      return () => calmListeners.delete(listener);
    },
    () => calmMotion,
  );
}

const nativeDriver = Platform.OS !== "web";

/** A light tick on tab and day changes. Silent on web and when haptics are off. */
export function tick() {
  if (Platform.OS === "web") return;
  void Haptics.selectionAsync().catch(() => undefined);
}

// ── Buttons and rows ─────────────────────────────────────────────────────────

/** Setup row: big label, arrow on the right. Same as the site's "I am" buttons. */
export function ChoiceRow({ label, theme, onPress, note }: { label: string; theme: Theme; onPress: () => void; note?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={note ? `${label}, ${note}` : label}
      style={({ pressed }) => [styles.choice, { borderColor: theme.border, backgroundColor: pressed ? theme.muted : "transparent", transform: [{ scale: pressed ? motion.pressScale : 1 }] }]}
    >
      <View style={{ flexShrink: 1 }}>
        <T w="medium" style={{ color: theme.fg, fontSize: 18, lineHeight: 24, letterSpacing: -0.4 }}>
          {label}
        </T>
        {note ? <T style={[typeScale.meta, { color: theme.mutedFg, marginTop: 2 }]}>{note}</T> : null}
      </View>
      <ArrowRight size={18} color={theme.mutedFg} strokeWidth={1.75} />
    </Pressable>
  );
}

export function BackLink({ theme, onPress, label = "Back" }: { theme: Theme; onPress: () => void; label?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.back, pressed && { backgroundColor: theme.muted }]}>
      <ArrowLeft size={16} color={theme.mutedFg} strokeWidth={1.75} />
      <T w="medium" style={{ color: theme.mutedFg, fontSize: 15 }}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * The main action: foreground fill, 48dp tall, radius 12. `full` stretches it; `busy` shows a spinner and blocks taps.
 * Disabled is opacity .45 with `accessibilityState.disabled`, no colour change.
 */
export function PrimaryButton({
  label,
  theme,
  onPress,
  full,
  busy,
  disabled,
  icon,
}: {
  label: string;
  theme: Theme;
  onPress: () => void;
  full?: boolean;
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => [
        styles.button,
        full && styles.full,
        { backgroundColor: theme.fg, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? motion.pressScale : 1 }] },
      ]}
    >
      {busy ? <ActivityIndicator color={theme.bg} size="small" /> : icon}
      <T w="bold" style={{ color: theme.bg, fontSize: 15 }}>
        {label}
      </T>
    </Pressable>
  );
}

/** Second action: bordered, transparent, same size as PrimaryButton. */
export function SecondaryButton({ label, theme, onPress, full, disabled, icon }: { label: string; theme: Theme; onPress: () => void; full?: boolean; disabled?: boolean; icon?: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.button,
        full && styles.full,
        { borderWidth: 1, borderColor: theme.input, backgroundColor: pressed ? theme.muted : "transparent", opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? motion.pressScale : 1 }] },
      ]}
    >
      {icon}
      <T w="medium" style={{ color: theme.fg, fontSize: 15 }}>
        {label}
      </T>
    </Pressable>
  );
}

/** A 48dp square icon button. The icon can be small; the hit area is not. */
export function IconButton({
  theme,
  label,
  onPress,
  children,
  active,
  style,
}: {
  theme: Theme;
  label: string;
  onPress: () => void;
  children: ReactNode;
  active?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      style={({ pressed }) => [styles.iconBtn, (pressed || active) && { backgroundColor: theme.muted }, style]}
    >
      {children}
    </Pressable>
  );
}

/** Theme cards, class colours, bold colours, and (unless `meet` is false) the Meet button. Same set as the site's appearance menu. */
export function LookControls({ meet = true }: { meet?: boolean } = {}) {
  const { theme, setLook } = useLook();
  const look = theme.look;
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Theme">
        {themeList.map((item) => {
          const active = item.id === look.theme;
          return (
            <Pressable
              key={item.id}
              onPress={() => setLook({ theme: item.id })}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${item.name}, ${item.blurb}`}
              style={({ pressed }) => [styles.themeCard, { borderColor: active ? "transparent" : theme.border, backgroundColor: active ? theme.fg : pressed ? theme.muted : "transparent" }]}
            >
              <View style={styles.swatches}>
                {item.swatch.map((color, index) => (
                  <View key={index} style={[styles.swatch, { backgroundColor: color }]} />
                ))}
              </View>
              <T w="medium" style={{ color: active ? theme.bg : theme.fg, fontSize: 15, marginTop: 8 }}>
                {item.name}
              </T>
              <T style={{ color: active ? theme.bg : theme.mutedFg, fontSize: 13, marginTop: 2 }}>{item.blurb}</T>
            </Pressable>
          );
        })}
      </View>
      <SwitchRow theme={theme} title="Class colours" note="Each class has its own colour" value={look.colors} onChange={(colors) => setLook({ colors })} />
      {look.colors ? (
        <SwitchRow theme={theme} title="Bold colours" note={look.bold ? "Solid class colours" : "Plain timetable"} value={look.bold} onChange={(bold) => setLook({ bold })} />
      ) : null}
      {meet ? (
        <View style={[styles.box, { borderColor: theme.border, gap: 10 }]}>
          <View>
            <T w="medium" style={{ color: theme.fg, fontSize: 15 }}>
              Meet button
            </T>
            <T style={{ color: theme.mutedFg, fontSize: 13, marginTop: 1 }}>Open the call, or copy the link.</T>
          </View>
          <Segment
            label="Meet button"
            size="lg"
            value={look.meet}
            onChange={(next) => setLook({ meet: next })}
            items={[
              { value: "open", label: "Open link" },
              { value: "copy", label: "Copy link" },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The site's switch (`ColorSwitch.tsx`): a 44×24 pill, foreground when on and muted when off,
 * with a 20px background-coloured knob. The off track has an `input` border (≥3:1). `compact` is 36×20.
 * The hit area is 48dp tall through hitSlop.
 */
export function Switch({ value, onChange, compact, label }: { value: boolean; onChange: (value: boolean) => void; compact?: boolean; label?: string }) {
  const { theme } = useLook();
  const size = compact ? { w: 36, h: 20, knob: 14 } : { w: 44, h: 24, knob: 18 };
  const travel = size.w - size.knob - 6;
  const pos = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    if (calmMotion) pos.setValue(value ? 1 : 0);
    else Animated.timing(pos, { toValue: value ? 1 : 0, duration: motion.fade, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [value, pos]);
  const slop = (TARGET - size.h) / 2;
  return (
    <Pressable
      onPress={() => onChange(!value)}
      hitSlop={{ top: slop, bottom: slop, left: 4, right: 4 }}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
    >
      <Animated.View
        style={{
          width: size.w,
          height: size.h,
          borderRadius: size.h / 2,
          borderWidth: 1,
          borderColor: pos.interpolate({ inputRange: [0, 1], outputRange: [theme.input, theme.fg] }),
          backgroundColor: pos.interpolate({ inputRange: [0, 1], outputRange: [theme.muted, theme.fg] }),
        }}
      >
        <Animated.View
          style={{
            position: "absolute",
            top: (size.h - 2 - size.knob) / 2,
            left: 2,
            width: size.knob,
            height: size.knob,
            borderRadius: size.knob / 2,
            backgroundColor: pos.interpolate({ inputRange: [0, 1], outputRange: [theme.input, theme.bg] }),
            transform: [{ translateX: pos.interpolate({ inputRange: [0, 1], outputRange: [0, travel] }) }],
          }}
        />
      </Animated.View>
    </Pressable>
  );
}

/** A bordered row with a title, a note, and the switch. The whole row toggles, like the site's button. */
export function SwitchRow({ theme, title, note, value, onChange }: { theme: Theme; title: string; note?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      accessibilityHint={note}
      style={({ pressed }) => [styles.box, styles.switchRow, { borderColor: theme.border, backgroundColor: pressed ? theme.muted : "transparent" }]}
    >
      <View style={{ flex: 1 }}>
        <T w="medium" style={{ color: theme.fg, fontSize: 15 }}>
          {title}
        </T>
        {note ? <T style={{ color: theme.mutedFg, fontSize: 13, marginTop: 1 }}>{note}</T> : null}
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch value={value} onChange={onChange} label={title} />
      </View>
    </Pressable>
  );
}

export interface SegmentItem<V extends string> {
  value: V;
  label: string;
  /** Spoken label when the visible one is short ("Mon" → "Monday, 1 Dec"). */
  a11yLabel?: string;
  /** Bold label, as the site marks today in the day picker. */
  strong?: boolean;
  /** Small dot after the label (today). */
  dot?: boolean;
}

// Same presets as client/src/components/RubberSegment.tsx; every slot is padded to a 48dp hit area.
const SEGMENT_SIZES = {
  sm: { height: 32, font: 13 },
  md: { height: 40, font: 14 },
  lg: { height: 48, font: 15 },
};

/**
 * The site's RubberSegment: a muted track, a foreground thumb that slides to the picked slot, equal slots.
 * Idle labels are muted foreground; the picked one is background on the thumb. Changes tick.
 */
export function Segment<V extends string>({
  items,
  value,
  onChange,
  size = "sm",
  label,
  style,
}: {
  items: SegmentItem<V>[];
  value: V;
  onChange: (value: V) => void;
  size?: keyof typeof SEGMENT_SIZES;
  label?: string;
  style?: ViewStyle;
}) {
  const { theme } = useLook();
  const inset = 3;
  const preset = SEGMENT_SIZES[size];
  const [width, setWidth] = useState(0);
  const index = Math.max(0, items.findIndex((item) => item.value === value));
  const slot = items.length ? (width - inset * 2) / items.length : 0;
  const pos = useRef(new Animated.Value(index)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!width) return;
    if (!placed.current || calmMotion) {
      placed.current = true;
      pos.setValue(index);
      return;
    }
    Animated.spring(pos, { toValue: index, useNativeDriver: nativeDriver, ...motion.navSpring }).start();
  }, [index, width, pos]);
  const slop = Math.max(0, (TARGET - preset.height) / 2);
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.segment, { height: preset.height, padding: inset, backgroundColor: theme.muted }, style]}
    >
      {width ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentThumb,
            { top: inset, bottom: inset, left: inset, width: slot, backgroundColor: theme.fg, transform: [{ translateX: Animated.multiply(pos, slot) }] },
          ]}
        />
      ) : null}
      {items.map((item) => {
        const active = item.value === value;
        const color = active ? theme.bg : theme.fg;
        return (
          <Pressable
            key={item.value}
            onPress={() => {
              if (!active) tick();
              onChange(item.value);
            }}
            hitSlop={{ top: slop, bottom: slop }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.a11yLabel ?? item.label}
            style={({ pressed }) => [styles.segmentItem, { transform: [{ scale: pressed && !active ? motion.pressScale : 1 }] }]}
          >
            <T w={item.strong ? "bold" : "medium"} style={{ color: active ? color : theme.mutedFg, fontSize: preset.font }} lines={1}>
              {item.label}
            </T>
            {item.dot ? <View style={[styles.segmentDot, { backgroundColor: active ? color : theme.mutedFg }]} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Sheet ────────────────────────────────────────────────────────────────────

/**
 * Bottom sheet: the scrim fades to 50% black in 200ms, the sheet springs up ({damping 26, stiffness 320}),
 * a 36×4 grabber on top. Drag the grabber or title down to close; the scrim, the X and Android back close too.
 * Stays mounted until its exit finishes. With reduce motion it appears and leaves at once.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  scroll = true,
  header,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** false when the body brings its own list (FlatList), so it is not nested in a ScrollView. */
  scroll?: boolean;
  /** Fixed content under the title, above the body (search box, tabs). */
  header?: ReactNode;
  /** Fixed content at the bottom (a main action). */
  footer?: ReactNode;
}) {
  const { theme } = useLook();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(open);
  const scrim = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(height)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Read, not a dependency: a window resize (keyboard, rotation) must not replay the open or close.
  const heightRef = useRef(height);
  heightRef.current = height;

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      drag.setValue(0);
      if (calmMotion) {
        scrim.setValue(1);
        lift.setValue(0);
        return;
      }
      lift.setValue(heightRef.current);
      Animated.parallel([
        Animated.timing(scrim, { toValue: 1, duration: motion.scrim, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }),
        Animated.spring(lift, { toValue: 0, useNativeDriver: nativeDriver, ...motion.sheetSpring }),
      ]).start();
    } else {
      if (calmMotion) {
        setMounted(false);
        return;
      }
      Animated.parallel([
        Animated.timing(scrim, { toValue: 0, duration: motion.scrim, useNativeDriver: nativeDriver }),
        Animated.timing(lift, { toValue: heightRef.current, duration: motion.scrim + 40, easing: Easing.in(Easing.cubic), useNativeDriver: nativeDriver }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [open, mounted, scrim, lift, drag]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 110 || g.vy > 0.9) {
          // Keep the dragged offset; the exit runs from where the finger left it.
          lift.setValue(g.dy);
          drag.setValue(0);
          closeRef.current();
        } else Animated.spring(drag, { toValue: 0, useNativeDriver: nativeDriver, ...motion.sheetSpring }).start();
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: nativeDriver, ...motion.sheetSpring }).start(),
    }),
  ).current;

  if (!mounted) return null;
  const body = scroll ? (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, gap: 10 }}>
      {children}
    </ScrollView>
  ) : (
    <View style={{ flexShrink: 1, minHeight: 0 }}>{children}</View>
  );
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)", opacity: scrim }]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={`Close ${title}`} />
        </Animated.View>
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { maxHeight: height * 0.88, backgroundColor: theme.bg, borderColor: theme.border, paddingBottom: insets.bottom + 12, transform: [{ translateY: Animated.add(lift, drag) }] },
          ]}
        >
          <View {...pan.panHandlers}>
            <View style={styles.grabberWrap}>
              <View style={[styles.grabber, { backgroundColor: theme.input }]} />
            </View>
            <View style={styles.sheetHead}>
              <T w="bold" role="header" style={[typeScale.title, { color: theme.fg, flex: 1 }]} lines={1}>
                {title}
              </T>
              <IconButton theme={theme} label="Close" onPress={onClose} style={{ marginRight: -8 }}>
                <X size={20} color={theme.mutedFg} />
              </IconButton>
            </View>
          </View>
          {header ? <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 8 }}>{header}</View> : null}
          {body}
          {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A plain row in a sheet: icon, label, optional note, optional trailing control. 48dp at least. */
export function MenuRow({
  theme,
  icon,
  label,
  note,
  onPress,
  danger,
  trailing,
  role = "button",
}: {
  theme: Theme;
  icon?: ReactNode;
  label: string;
  note?: string;
  onPress: () => void;
  danger?: boolean;
  trailing?: ReactNode;
  role?: AccessibilityRole;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={note}
      style={({ pressed }) => [styles.menuRow, { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.card }]}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <T style={{ color: danger ? theme.danger : theme.fg, fontSize: 15 }}>{label}</T>
        {note ? <T style={{ color: theme.mutedFg, fontSize: 13, marginTop: 2 }}>{note}</T> : null}
      </View>
      {trailing}
    </Pressable>
  );
}

/** Small rounded label (Cancelled, NOW, Today). Meta size, so a pill never shrinks below 13. */
export function Pill({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <T w="bold" style={{ color, fontSize: 13, lineHeight: 16 }} lines={1}>
        {label}
      </T>
    </View>
  );
}

/** Muted background placeholder block for skeletons. Pulses unless reduce motion is on. */
export function Shimmer({ style, theme }: { style?: ViewStyle; theme: Theme }) {
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: nativeDriver }),
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: nativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, pulse]);
  return <Animated.View style={[{ backgroundColor: theme.muted, borderRadius: 6, opacity: pulse }, style]} />;
}

const styles = StyleSheet.create({
  choice: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 64, borderWidth: 1, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 14 },
  back: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", minHeight: TARGET, paddingHorizontal: 12, marginLeft: -12, borderRadius: radii.control },
  button: { flexDirection: "row", gap: 8, minHeight: TARGET, borderRadius: radii.control, paddingHorizontal: 20, alignItems: "center", justifyContent: "center" },
  full: { alignSelf: "stretch" },
  iconBtn: { width: TARGET, height: TARGET, borderRadius: radii.control, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  themeCard: { width: "48.8%", minHeight: TARGET, borderWidth: 1, borderRadius: 16, padding: 12 },
  swatches: { flexDirection: "row", gap: 4 },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: "rgba(0,0,0,0.1)" },
  box: { borderWidth: 1, borderRadius: radii.control, paddingHorizontal: 14, paddingVertical: 10, minHeight: TARGET },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  segment: { flexDirection: "row", borderRadius: 10, overflow: "hidden" },
  segmentThumb: { position: "absolute", borderRadius: 7 },
  segmentItem: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 6 },
  segmentDot: { width: 5, height: 5, borderRadius: 3 },
  sheet: { borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0 },
  grabberWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  grabber: { width: 36, height: 4, borderRadius: 2 },
  sheetHead: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 8, minHeight: 52 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderWidth: 1, borderRadius: radii.control, paddingHorizontal: 14, paddingVertical: 10 },
  pill: { borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 1, alignSelf: "flex-start" },
});
