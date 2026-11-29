import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BootstrapResponse } from "@shared/types.ts";
import { saveFaculty, savePendingAuth, takePendingAuth, type FacultyPick, type Who } from "./prefs";

// Same API as the website. Sheet links live in D1; the app never sees them.
export const API_BASE = (process.env.EXPO_PUBLIC_API_BASE ?? "https://aayam.kv404.dev").replace(/\/$/, "");
/** The site sends the faculty session here after Google sign-in (client/src/components/AppAuthPage.tsx). */
export const AUTH_REDIRECT = "aayam://auth";

let etag: string | null = null;
let cached: { key: string; body: BootstrapResponse } | null = null;

function scopeParams(who: Who | null) {
  const params = new URLSearchParams();
  if (who?.role === "student") {
    params.set("division", who.student.division);
    params.set("course", who.student.course);
    params.set("batch", who.student.batch);
  } else if (who?.role === "faculty") {
    // Every signed-in teacher downloads all classes; the app filters to their own by default.
    params.set("all", "1");
  }
  return params.toString();
}

const OFFLINE_KEY = "timetable-app-last-bootstrap";
/** `sync.lastError` on the saved copy shown with no network. The offline banner looks for it. */
export const OFFLINE_ERROR = "You are offline.";

/**
 * GET /api/bootstrap. Sends If-None-Match so an unchanged timetable costs a 304.
 * The last good copy is kept on the phone; with no network the app shows it, marked offline.
 */
export async function fetchBootstrap(who: Who | null): Promise<BootstrapResponse> {
  const key = scopeParams(who);
  const headers: Record<string, string> = {};
  if (etag && cached?.key === key) headers["If-None-Match"] = etag;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/bootstrap${key ? `?${key}` : ""}`, { headers });
  } catch {
    const saved = cached?.key === key ? cached.body : await readSaved(key);
    if (saved) return { ...saved, sync: { ...saved.sync, refreshing: false, lastError: OFFLINE_ERROR } };
    throw new Error("You are offline, and there is no saved timetable yet.");
  }
  if (res.status === 304 && cached) return cached.body;
  if (!res.ok) {
    // Server trouble (or a captive portal): show the saved copy like offline, rather than nothing.
    const saved = res.status >= 500 ? (cached?.key === key ? cached.body : await readSaved(key)) : null;
    if (saved) return { ...saved, sync: { ...saved.sync, refreshing: false, lastError: `Timetable is not available (${res.status}).` } };
    throw new Error(`Timetable is not available (${res.status}).`);
  }
  const body = (await res.json()) as BootstrapResponse;
  etag = res.headers.get("ETag");
  cached = { key, body };
  void AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify({ key, body })).catch(() => undefined);
  return body;
}

async function readSaved(key: string) {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_KEY);
    const saved = raw ? (JSON.parse(raw) as { key: string; body: BootstrapResponse }) : null;
    return saved?.key === key ? saved.body : null;
  } catch {
    return null;
  }
}

/** The last timetable saved on the phone for this person, or null. Home-screen widgets read it. */
export function readSavedBootstrap(who: Who | null) {
  const key = scopeParams(who);
  return cached?.key === key ? Promise.resolve(cached.body) : readSaved(key);
}

/** POST /api/sync: asks the job to re-read the sheet. Returns the current timetable with refreshing on. */
export async function requestSync(who: Who | null) {
  await fetch(`${API_BASE}/api/sync`, { method: "POST" }).catch(() => undefined);
  return fetchBootstrap(who);
}

/** GET /api/auth/me with the saved session. */
export async function facultyMe(token: string): Promise<FacultyPick | null> {
  const res = await fetch(`${API_BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error("Could not check your sign-in.");
  const data = (await res.json()) as { authenticated: boolean; email?: string; faculty?: string };
  if (!data.authenticated || !data.faculty) return null;
  return { faculty: data.faculty, email: data.email ?? "" };
}

export interface FacultySignIn {
  token: string;
  faculty: FacultyPick;
  state: string;
}

// One check per `state`: the browser result and the deep link share it, so the token is used once.
const consuming = new Map<string, Promise<FacultySignIn | null>>();
const waiters = new Map<string, (job: Promise<FacultySignIn | null>) => void>();
// States whose sign-in screen is still waiting in this run of the app.
const waiting = new Set<string>();

/** True while the Setup screen that started this sign-in is still waiting for it. */
export const isSignInWaiting = (state: string) => waiting.has(state);

/**
 * Handles `aayam://auth#state=…&token=…` from the browser result or from a deep link (Android may
 * have killed the app while the browser was open). The state must match the one saved before the
 * browser opened, under 10 min old, and is spent on first use. The session is saved right away.
 * Returns null for a link that is not a sign-in reply, or not ours.
 */
export function consumeAuthUrl(url: string | null | undefined): Promise<FacultySignIn | null> {
  if (!url || !url.startsWith(AUTH_REDIRECT)) return Promise.resolve(null);
  const params = new URLSearchParams(url.split("#")[1] ?? "");
  const state = params.get("state") ?? "";
  if (!state) return Promise.resolve(null);
  let job = consuming.get(state);
  if (!job) {
    job = verifySignIn(state, params);
    consuming.set(state, job);
    waiters.get(state)?.(job);
  }
  return job;
}

async function verifySignIn(state: string, params: URLSearchParams): Promise<FacultySignIn | null> {
  if (!(await takePendingAuth(state))) return null;
  const error = params.get("error");
  if (error) throw new Error(error);
  const token = params.get("token");
  if (!token) throw new Error("Sign-in did not return a session.");
  const faculty = await facultyMe(token);
  if (!faculty) throw new Error("Sign-in was refused. Use an authorized faculty account.");
  await saveFaculty(faculty, token);
  return { token, faculty, state };
}

/** Resolves with the deep-link check for `state` if it starts within `ms`, else null. */
function lateReply(state: string, ms: number) {
  const job = consuming.get(state);
  if (job) return job;
  return new Promise<FacultySignIn | null>((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(state);
      resolve(null);
    }, ms);
    waiters.set(state, (next) => {
      clearTimeout(timer);
      waiters.delete(state);
      resolve(next);
    });
  });
}

/**
 * Faculty sign-in by browser handoff. The site page does the normal Google sign-in, then sends the
 * session to aayam://auth with the same `state` we passed, so a link from anywhere else is ignored.
 * The faculty session is saved as soon as it is checked.
 */
export async function signInFaculty(): Promise<FacultySignIn | null> {
  const state = Crypto.randomUUID();
  await savePendingAuth(state);
  waiting.add(state);
  try {
    const url = `${API_BASE}/app-auth?state=${encodeURIComponent(state)}`;
    const result = await WebBrowser.openAuthSessionAsync(url, AUTH_REDIRECT);
    if (result.type === "success") {
      const done = await consumeAuthUrl(result.url);
      if (!done && !consuming.has(state)) throw new Error("Sign-in did not come back from Aayam. Try again.");
      return done;
    }
    // Android can report "dismiss" before the aayam:// link arrives: give the link a moment.
    return await lateReply(state, 2500);
  } finally {
    waiting.delete(state);
  }
}

/**
 * Visiting faculty sign-in: the name on the sheet and the 6-digit code an admin gave them.
 * POST /api/auth/code answers like /api/auth/google (with `email: ""`); the token is checked with
 * /api/auth/me and saved exactly like the Google path, so the rest of the app cannot tell them apart.
 */
export async function signInWithCode(name: string, code: string): Promise<{ token: string; faculty: FacultyPick }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/auth/code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({ name: name.trim(), code: code.trim() }),
    });
  } catch {
    throw new Error("You are offline. Connect and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; token?: string; faculty?: string; email?: string; error?: string };
  if (!res.ok || !data.ok || typeof data.token !== "string" || !data.faculty) {
    throw new Error(data.error || "That name and code do not match.");
  }
  const faculty = (await facultyMe(data.token)) ?? { faculty: data.faculty, email: data.email ?? "" };
  await saveFaculty(faculty, data.token);
  return { token: data.token, faculty };
}

/** Calendar feed links, same as client/src/lib/calendar.ts but without window.location. */
export function calendarLinks(scope: { division?: string; faculty?: string }, label: string) {
  const params = new URLSearchParams();
  if (scope.faculty) params.set("faculty", scope.faculty);
  else if (scope.division) params.set("division", scope.division);
  const feed = `${API_BASE}/api/calendar.ics?${params}`;
  const webcal = feed.replace(/^https?:/, "webcal:");
  return {
    feed,
    download: `${feed}&download=1`,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    apple: webcal,
    outlook: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(feed)}&name=${encodeURIComponent(label)}`,
    proton: "https://calendar.proton.me/u/0",
  };
}
