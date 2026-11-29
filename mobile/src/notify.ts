import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PublicLecture } from "@shared/types.ts";
import { cohortLabel } from "@shared/cohort.ts";
import { reminderText, type ReminderKind } from "@shared/reminders.ts";
import { compactRoom } from "@web/time.ts";
import { API_BASE } from "./api";
import { readSession, type Who } from "./prefs";

// Same key as the site: "1" after opt-in, removed when switched off.
const NOTIFY = "timetable-notify";
// Set once the app has asked for notification permission on its own, so it asks only on the first open.
const NOTIFY_ASKED = "timetable-notify-asked";
const PUSH_TOKEN = "timetable-app-push-token";
// Who the token was last registered for, and when: JSON { who, at }. Re-sent when it differs or is a day old.
const PUSH_FOR = "timetable-app-push-for";
const PUSH_REFRESH_MS = 24 * 60 * 60 * 1000;

export type PushResult = "ok" | "unsupported" | "signed-out" | "failed";
const whoKey = (who: Who) => (who.role === "faculty" ? `f:${who.faculty.faculty}` : `s:${who.student.course}|${who.student.batch}|${who.student.division}`);
/** iOS keeps at most 64 scheduled notifications per app. Stay under it. */
const MAX_SCHEDULED = 60;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function readNotifyOn() {
  try {
    return (await AsyncStorage.getItem(NOTIFY)) === "1";
  } catch {
    return false;
  }
}

/** Android needs channels before it will ask for permission or hand out a push token. */
async function ensureChannels() {
  if (Platform.OS !== "android") return;
  const base = { importance: Notifications.AndroidImportance.HIGH, lightColor: "#ffffff" };
  await Notifications.setNotificationChannelAsync("changes", { ...base, name: "Timetable changes", description: "Cancelled classes, room and time changes" });
  await Notifications.setNotificationChannelAsync("notices", { ...base, name: "Notices", description: "Messages from the admin" });
  await Notifications.setNotificationChannelAsync("reminders", { ...base, name: "Class reminders", description: "10 and 5 minutes before a class, and when it starts" });
}

/**
 * First open after setup: ask Android once for notification permission and, if allowed, turn alerts on.
 * Never asks again on its own; after that the Settings switch is the way. Already allowed: just turns on.
 */
export async function askNotificationsOnce(who: Who): Promise<{ ok: boolean; push: PushResult; message?: string } | null> {
  try {
    if ((await AsyncStorage.getItem(NOTIFY_ASKED)) === "1" || (await readNotifyOn())) return null;
    await AsyncStorage.setItem(NOTIFY_ASKED, "1");
  } catch {
    return null;
  }
  return enableNotifications(who);
}

/**
 * Turn alerts on: ask permission (once on the first open, then from the user's tap), then register for push.
 * Returns what worked so the switch can say so. Reminders need permission only; push also needs
 * a store or development build with Firebase set up.
 */
export async function enableNotifications(who: Who): Promise<{ ok: boolean; push: PushResult; message?: string }> {
  await ensureChannels();
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return { ok: false, push: "failed", message: "Notifications are blocked. Allow them for Aayam in your phone settings." };
  await AsyncStorage.setItem(NOTIFY, "1");
  const push = await registerPush(who);
  return { ok: true, push, message: pushMessage(push) };
}

/** What to tell the person when reminders work but change alerts did not register. */
export function pushMessage(push: PushResult) {
  if (push === "ok") return undefined;
  if (push === "signed-out") return "Class reminders are on. Sign in again to get change alerts.";
  if (push === "unsupported") return "Class reminders are on. Change alerts need the latest app build.";
  return "Class reminders are on. Change alerts will connect when you are back online.";
}

/**
 * Notifications on: make sure the server has this phone's token for this person. Runs on open and on
 * return to the app; sends again when the person changed, the last try failed, or a day has passed.
 */
export async function ensurePush(who: Who) {
  if (!(await readNotifyOn())) return;
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(PUSH_FOR)) ?? "null") as { who?: string; at?: number } | null;
    if (saved?.who === whoKey(who) && Date.now() - (saved.at ?? 0) < PUSH_REFRESH_MS && (await AsyncStorage.getItem(PUSH_TOKEN))) return;
  } catch {
    // A damaged record: register again.
  }
  await registerPush(who);
}

export async function disableNotifications() {
  await AsyncStorage.removeItem(NOTIFY).catch(() => undefined);
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  await unregisterPush();
}

/**
 * Sends this phone's Expo push token and scope to the Worker. A teacher sends their session (Google or
 * code) as Bearer; the Worker takes the name from it, never from the body.
 */
export async function registerPush(who: Who): Promise<PushResult> {
  let token: string;
  try {
    await ensureChannels();
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
  } catch {
    // Expo Go on Android, or no Firebase config in this build: reminders still work.
    return "unsupported";
  }
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let body: Record<string, string>;
    if (who.role === "faculty") {
      const session = await readSession();
      if (!session) return "signed-out";
      headers.Authorization = `Bearer ${session}`;
      body = { token, role: "faculty" };
    } else {
      body = { token, role: "student", course: who.student.course, batch: who.student.batch, division: who.student.division };
    }
    const res = await fetch(`${API_BASE}/api/push/app-register`, { method: "POST", headers, body: JSON.stringify(body) });
    if (res.status === 401) return "signed-out";
    if (!res.ok) return "failed";
    await AsyncStorage.multiSet([
      [PUSH_TOKEN, token],
      [PUSH_FOR, JSON.stringify({ who: whoKey(who), at: Date.now() })],
    ]);
    return "ok";
  } catch {
    return "failed";
  }
}

/** Notifications off or signed out: the server forgets this phone. */
export async function unregisterPush() {
  try {
    await AsyncStorage.removeItem(PUSH_FOR);
    const token = await AsyncStorage.getItem(PUSH_TOKEN);
    if (!token) return;
    await fetch(`${API_BASE}/api/push/app-unregister`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    await AsyncStorage.multiRemove([PUSH_TOKEN, PUSH_FOR]);
  } catch {
    // Offline: the job deletes the token once Expo reports it gone.
  }
}

/** Wall-clock minutes on a date in `timeZone`, as an absolute time. */
function zonedInstant(dateIso: string, minutes: number, timeZone: string) {
  const [year, month, day] = dateIso.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(year, month - 1, day, 0, minutes);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(guess - (wall - guess));
}

/**
 * Lecture reminders, scheduled on the phone so they arrive with the app closed:
 * 10 minutes before, 5 minutes before, and at the start (same three as the site's reminders).
 * Cancelled classes, OFF and breaks get none. Re-run after every refresh, so a cancellation drops its reminders.
 */
export async function scheduleReminders(lectures: PublicLecture[], timeZone: string, faculty: boolean) {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!(await readNotifyOn())) return 0;
  const now = Date.now();
  const offsets: Array<[ReminderKind, number]> = [
    ["10", -10],
    ["5", -5],
    ["start", 0],
  ];
  const due: Array<{ at: Date; title: string; body: string; id: string }> = [];
  for (const lecture of lectures) {
    if (lecture.kind !== "lecture" || !lecture.date || lecture.displayStatus === "cancelled" || lecture.subject.trim().toUpperCase() === "OFF") continue;
    for (const [kind, offset] of offsets) {
      const at = zonedInstant(lecture.date, lecture.startMinutes + offset, timeZone);
      if (at.getTime() <= now + 15_000) continue;
      // A teacher's reminder names the cohort; a student's does not name the faculty.
      const title = reminderText(lecture.subject, kind, faculty ? cohortLabel(lecture.division) : undefined);
      due.push({ at, title, body: lecture.room ? compactRoom(lecture.room) : "", id: `${lecture.id}:${kind}` });
    }
  }
  due.sort((a, b) => a.at.getTime() - b.at.getTime());
  const next = due.slice(0, MAX_SCHEDULED);
  for (const item of next) {
    await Notifications.scheduleNotificationAsync({
      identifier: item.id,
      content: { title: item.title, body: item.body, sound: "default", data: { kind: "reminder" } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.at, channelId: "reminders" },
    });
  }
  return next.length;
}
