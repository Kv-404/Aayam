import { useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import * as Updates from "expo-updates";
import AsyncStorage from "@react-native-async-storage/async-storage";

// New app builds are GitHub releases tagged app-vX.Y.Z with an aayam-X.Y.Z.apk asset.
// Small fixes arrive as silent updates (expo-updates from /api/app/manifest, used on the next open);
// this covers native builds: the app downloads the APK and opens Android's Install screen.
// `latest` skips prereleases, so silent-update releases (`ota-*`) never hide an APK.
const RELEASES = "https://api.github.com/repos/Kv-404/Aayam/releases/latest";
const SNOOZE = "timetable-app-update-snooze"; // JSON { version, until }
const LAST_CHECK = "timetable-app-update-checked";
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
export const REPO_URL = "https://github.com/Kv-404/Aayam";

type Release = { tag_name: string; draft: boolean; prerelease?: boolean; html_url: string; body?: string | null; assets: { name: string; browser_download_url: string }[] };

export type UpdateCheck =
  | { state: "latest"; version: string; notes?: string }
  | { state: "available"; version: string; url: string; notes?: string }
  | { state: "offline" }
  | { state: "error" };

function parse(version: string) {
  return version.replace(/^app-v|^v/, "").split(".").map((part) => Number.parseInt(part, 10) || 0);
}

export function isNewer(candidate: string, current: string) {
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff) return diff > 0;
  }
  return false;
}

/** "Aayam 1.3.0 (5)": the installed build, from app.json as built. `silent` is the date of a silent update in use. */
export function appVersion() {
  const version = Constants.expoConfig?.version ?? "";
  const code = Constants.expoConfig?.android?.versionCode;
  const silent = !Updates.isEmbeddedLaunch && Updates.createdAt ? Updates.createdAt : null;
  return { version, code: typeof code === "number" ? code : null, silent, label: `Aayam ${version}${typeof code === "number" ? ` (${code})` : ""}` };
}

export type InstallState = "idle" | "downloading" | "failed";
let installState: InstallState = "idle";
const installListeners = new Set<() => void>();
const setInstall = (next: InstallState) => {
  installState = next;
  for (const listener of installListeners) listener();
};

/**
 * Downloads the APK into the app's cache and opens Android's Install screen (needs "Allow from this source"
 * once). If that fails, the browser download is the fallback.
 */
export async function installUpdate(version: string, url: string) {
  if (installState === "downloading") return;
  if (Platform.OS !== "android" || !url.endsWith(".apk")) {
    await Linking.openURL(url).catch(() => undefined);
    return;
  }
  setInstall("downloading");
  try {
    const file = await File.downloadFileAsync(url, new File(Paths.cache, `aayam-${version.replace(/[^0-9.]/g, "")}.apk`), { idempotent: true });
    setInstall("idle");
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: file.contentUri,
      type: "application/vnd.android.package-archive",
      flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    });
  } catch {
    setInstall("failed");
    await Linking.openURL(url).catch(() => undefined);
  }
}

/** Downloading or not, for the Update buttons. */
export function useInstallState() {
  const [state, setState] = useState(installState);
  useEffect(() => {
    const listener = () => setState(installState);
    installListeners.add(listener);
    listener();
    return () => {
      installListeners.delete(listener);
    };
  }, []);
  return state;
}

// One answer shared by the banner and Settings › About, so a check from one shows in the other.
let lastResult: (UpdateCheck & { at: number }) | null = null;
// The current version's release body, kept for What's new.
let currentNotes: string | undefined;
const listeners = new Set<() => void>();
const publish = (result: UpdateCheck) => {
  lastResult = { ...result, at: Date.now() };
  for (const listener of listeners) listener();
};

/** Asks GitHub for the newest `app-v*` release. Never shows anything; the caller decides. */
export async function checkNow(): Promise<UpdateCheck> {
  const current = appVersion().version;
  let res: Response;
  try {
    res = await fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
  } catch {
    const result: UpdateCheck = { state: "offline" };
    publish(result);
    return result;
  }
  try {
    if (!res.ok || !current) throw new Error(`GitHub ${res.status}`);
    const release = (await res.json()) as Release;
    const latest = !release.draft && !release.prerelease && release.tag_name?.startsWith("app-v") ? release : undefined;
    if (latest?.tag_name === `app-v${current}` && latest.body?.trim()) currentNotes = latest.body.trim();
    let result: UpdateCheck;
    if (latest && isNewer(latest.tag_name, current)) {
      const apk = latest.assets.find((asset) => asset.name.endsWith(".apk"));
      result = { state: "available", version: latest.tag_name.replace(/^app-v/, ""), url: apk?.browser_download_url ?? latest.html_url, notes: latest.body?.trim() || undefined };
    } else result = { state: "latest", version: current, notes: currentNotes };
    publish(result);
    return result;
  } catch {
    const result: UpdateCheck = { state: "error" };
    publish(result);
    return result;
  }
}

/** The polite check on open and on return: at most every 6 h, Android only. Quiet when offline. */
export async function checkForAppUpdate() {
  if (Platform.OS !== "android") return;
  try {
    const now = Date.now();
    if (now - Number((await AsyncStorage.getItem(LAST_CHECK)) ?? 0) < CHECK_EVERY_MS) return;
    await AsyncStorage.setItem(LAST_CHECK, String(now));
  } catch {
    return;
  }
  await checkNow();
}

/** "Later" on the banner: hide this version for 3 days. Settings › About still shows it. */
export async function snoozeUpdate(version: string) {
  await AsyncStorage.setItem(SNOOZE, JSON.stringify({ version, until: Date.now() + SNOOZE_MS })).catch(() => undefined);
  for (const listener of listeners) listener();
}

async function snoozed(version: string) {
  try {
    const snooze = JSON.parse((await AsyncStorage.getItem(SNOOZE)) ?? "null") as { version: string; until: number } | null;
    return snooze?.version === version && snooze.until > Date.now();
  } catch {
    return false;
  }
}

/** The last check result, live. */
export function useUpdateCheck() {
  const [result, setResult] = useState(lastResult);
  useEffect(() => {
    const listener = () => setResult(lastResult);
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return result;
}

/** The banner's update: a newer version that is not snoozed. */
export function useUpdateBanner() {
  const result = useUpdateCheck();
  const [show, setShow] = useState<{ version: string; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    const update = () => {
      if (result?.state !== "available") return setShow(null);
      void snoozed(result.version).then((hidden) => live && setShow(hidden ? null : { version: result.version, url: result.url }));
    };
    update();
    listeners.add(update);
    return () => {
      live = false;
      listeners.delete(update);
    };
  }, [result]);
  return show;
}
