import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { ChevronDown, ChevronUp, CircleArrowUp, Code, ExternalLink, RefreshCw, WifiOff } from "lucide-react-native";
import type { SyncInfo } from "@shared/types.ts";
import { API_BASE } from "../api";
import { appVersion, checkNow, installUpdate, REPO_URL, useInstallState, useUpdateCheck } from "../update";
import { bundledNotes } from "../../release-notes/bundled";
import { radii, type, useLook, type Theme } from "../theme";
import { MenuRow, PrimaryButton, SecondaryButton, T } from "../ui";
import { Group, ago } from "./parts";

/** Release notes markdown as plain lines: headings bold, bullets kept, links and emphasis stripped. */
function NotesText({ text, theme }: { text: string; theme: Theme }) {
  const lines = text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .slice(0, 40);
  return (
    <View style={{ gap: 4 }}>
      {lines.map((line, index) => {
        const heading = /^#+\s|^\*\*[^*]+\*\*$/.test(line);
        const clean = line
          .replace(/^#+\s*/, "")
          .replace(/\*\*([^*]+)\*\*/g, "$1")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/^[-*]\s+/, "• ");
        return (
          <T key={index} w={heading ? "bold" : "regular"} style={[heading ? type.cardTitle : type.body, { color: heading ? theme.fg : theme.mutedFg, marginTop: heading && index ? 8 : 0 }]}>
            {clean}
          </T>
        );
      })}
    </View>
  );
}

/**
 * Settings › About: the installed version, Check for updates with its five states, What's new,
 * links, and when the timetable last synced.
 */
export function AboutSection({ sync, clock }: { sync: SyncInfo; clock: number }) {
  const { theme } = useLook();
  const result = useUpdateCheck();
  const [checking, setChecking] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const { version, label, silent } = appVersion();
  const install = useInstallState();

  const check = async () => {
    setChecking(true);
    await checkNow();
    setChecking(false);
  };

  // Fetch the current release body once when What's new opens and nothing was checked yet.
  useEffect(() => {
    if (notesOpen && !result && !checking) void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesOpen]);

  const notes = (result?.state === "latest" ? result.notes : undefined) ?? bundledNotes[version];
  const icon = (Icon: typeof Code) => <Icon size={20} color={theme.fg} strokeWidth={1.75} />;
  const open = (url: string) => void WebBrowser.openBrowserAsync(url);

  let status;
  if (checking) {
    status = (
      <View style={styles.checkRow} accessibilityLiveRegion="polite">
        <ActivityIndicator color={theme.mutedFg} size="small" />
        <T w="medium" style={[type.body, { color: theme.fg }]}>
          Checking…
        </T>
      </View>
    );
  } else if (result?.state === "available") {
    status = (
      <View style={{ gap: 12 }} accessibilityLiveRegion="polite">
        <View style={styles.checkRow}>
          <CircleArrowUp size={20} color={theme.fg} strokeWidth={1.75} />
          <View style={{ flex: 1 }}>
            <T w="bold" style={[type.cardTitle, { color: theme.fg }]}>
              Version {result.version} available
            </T>
            <T style={[type.meta, { color: theme.mutedFg }]}>Tap Update, then Install. Your class and settings stay.</T>
          </View>
        </View>
        <PrimaryButton theme={theme} label={install === "downloading" ? "Downloading…" : "Update"} full onPress={() => void installUpdate(result.version, result.url)} />
      </View>
    );
  } else if (result?.state === "offline" || result?.state === "error") {
    status = (
      <View style={styles.checkRow} accessibilityLiveRegion="polite">
        <WifiOff size={20} color={theme.mutedFg} strokeWidth={1.75} />
        <T w="medium" style={[type.body, { color: theme.fg, flex: 1 }]}>
          {result.state === "offline" ? "You're offline" : "Couldn't reach GitHub"}
        </T>
        <SecondaryButton theme={theme} label="Retry" onPress={() => void check()} />
      </View>
    );
  } else if (result?.state === "latest") {
    status = (
      <Pressable onPress={() => void check()} accessibilityRole="button" accessibilityLabel="You're up to date. Check again" style={styles.checkRow}>
        <View style={{ flex: 1 }}>
          <T w="medium" style={[type.body, { color: theme.fg }]}>
            You're up to date
          </T>
          <T style={[type.meta, { color: theme.mutedFg }]}>Checked {ago(result.at, clock)}</T>
        </View>
        <RefreshCw size={18} color={theme.mutedFg} strokeWidth={1.75} />
      </Pressable>
    );
  } else {
    status = (
      <Pressable onPress={() => void check()} accessibilityRole="button" style={styles.checkRow}>
        <T w="medium" style={[type.body, { color: theme.fg, flex: 1 }]}>
          Check for updates
        </T>
        <RefreshCw size={18} color={theme.mutedFg} strokeWidth={1.75} />
      </Pressable>
    );
  }

  const synced = sync.lastSuccessAt ? Date.parse(sync.lastSuccessAt) : NaN;

  return (
    <Group title="About">
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <T w="bold" num style={[type.title, { color: theme.fg }]}>
          {label}
        </T>
        {silent ? (
          <T style={[type.meta, { color: theme.mutedFg }]}>Updated {silent.toLocaleDateString(undefined, { day: "numeric", month: "short" })}</T>
        ) : null}
        <View style={[styles.rule, { backgroundColor: theme.border }]} />
        {status}
      </View>
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Pressable onPress={() => setNotesOpen(!notesOpen)} accessibilityRole="button" accessibilityState={{ expanded: notesOpen }} style={styles.checkRow}>
          <T w="medium" style={[type.body, { color: theme.fg, flex: 1 }]}>
            What's new in {version}
          </T>
          {notesOpen ? <ChevronUp size={18} color={theme.mutedFg} /> : <ChevronDown size={18} color={theme.mutedFg} />}
        </Pressable>
        {notesOpen ? notes ? <NotesText text={notes} theme={theme} /> : <T style={[type.body, { color: theme.mutedFg }]}>No notes for this version.</T> : null}
      </View>
      <MenuRow theme={theme} role="link" icon={icon(ExternalLink)} label="Website" note="aayam.kv404.dev" onPress={() => open(API_BASE)} />
      <MenuRow theme={theme} role="link" icon={icon(Code)} label="Source code" note="AGPL-3.0, on GitHub" onPress={() => open(REPO_URL)} />
      <View style={styles.links}>
        <Pressable onPress={() => open(`${API_BASE}/terms`)} accessibilityRole="link" style={styles.link}>
          <T w="medium" style={[type.meta, { color: theme.fg }]}>
            Terms
          </T>
        </Pressable>
        <Pressable onPress={() => open(`${API_BASE}/privacy`)} accessibilityRole="link" style={styles.link}>
          <T w="medium" style={[type.meta, { color: theme.fg }]}>
            Privacy
          </T>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => open("https://kv404.dev")} accessibilityRole="link" accessibilityLabel="Made by Kv-404" style={styles.link}>
          <T style={[type.meta, { color: theme.mutedFg }]}>
            Made by{" "}
            <T w="bold" style={[type.meta, { color: theme.fg }]}>
              Kv-404
            </T>
          </T>
        </Pressable>
      </View>
      <T style={[type.meta, { color: theme.mutedFg, paddingHorizontal: 4 }]}>Thanks Neel and Somyajeet.</T>
      <T style={[type.meta, { color: theme.mutedFg, paddingHorizontal: 4 }]} num>
        {Number.isFinite(synced) ? `Timetable synced ${ago(synced, clock)}` : "Timetable not synced yet"}
      </T>
      {sync.lastError ? <T style={[type.meta, { color: theme.danger, paddingHorizontal: 4 }]}>Last sync failed: {sync.lastError}</T> : null}
    </Group>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radii.card, paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 2 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  links: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" },
  link: { minHeight: 48, justifyContent: "center", paddingHorizontal: 8 },
});
