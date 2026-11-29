import { recoverFacultySession } from "@/lib/facultyBoot";
import { clearFacultySession, readFacultySession, saveFacultySession } from "@/lib/prefs";

export interface AuthState {
  authenticated: boolean;
  email?: string;
  faculty?: string;
  canSeeAllFaculty?: boolean;
  /** This Google faculty may manage visiting-faculty codes at /admin. */
  canManageFaculty?: boolean;
  /** `code`: a visiting-faculty code sign-in, with an empty email. */
  via?: "google" | "code";
  /** The session check never reached the server. Keep the saved faculty sign-in. */
  offline?: boolean;
}

const base = import.meta.env.VITE_API_URL?.replace(/\/$/, "") ?? "";

function authHeaders(): HeadersInit {
  const token = readFacultySession();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchCurrentAuth(): Promise<AuthState> {
  try {
    await recoverFacultySession();
    const res = await fetch(`${base}/api/auth/me`, {
      credentials: "include",
      headers: authHeaders(),
    });
    if (!res.ok) return { authenticated: false, offline: true };
    const data = (await res.json()) as AuthState;
    if (!data.authenticated) clearFacultySession();
    return data;
  } catch {
    return { authenticated: false, offline: true };
  }
}

export async function loginWithGoogleCredential(credential: string): Promise<{
  ok: boolean;
  email: string;
  faculty: string;
  canSeeAllFaculty?: boolean;
}> {
  const res = await fetch(`${base}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ credential }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Google authentication failed.");
  }
  if (typeof data.token === "string") saveFacultySession(data.token);
  return data;
}

export interface FacultySignIn {
  ok: boolean;
  email: string;
  faculty: string;
  canSeeAllFaculty?: boolean;
  token: string;
}

/**
 * POST /api/auth/code. Visiting faculty: the sheet name and a 6-digit code. Same answer as Google, with
 * an empty email. `save: false` (the phone app hand-off page) keeps nothing in this browser.
 */
/** Visiting faculty: the 6-digit code alone picks the person. */
export async function requestCodeSession(code: string, options: { save?: boolean } = {}): Promise<FacultySignIn> {
  const save = options.save !== false;
  const res = await fetch(`${base}/api/auth/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: save ? "include" : "omit",
    body: JSON.stringify({ code: code.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FacultySignIn> & { error?: string };
  if (!res.ok || !data.ok || typeof data.token !== "string" || !data.faculty) {
    throw new Error(data.error || "That code is not right.");
  }
  if (save) saveFacultySession(data.token);
  return { ok: true, email: data.email ?? "", faculty: data.faculty, canSeeAllFaculty: Boolean(data.canSeeAllFaculty), token: data.token };
}

/**
 * Google's button, matched to the theme: dark style on dark themes, outline on light, pill shape like our buttons.
 * Google's frame is opaque white on a page with `color-scheme: dark`; `light` on the holder keeps it see-through.
 */
export function renderGoogleButton(holder: HTMLElement, width = 320) {
  if (!window.google?.accounts?.id) return;
  const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
  holder.innerHTML = "";
  holder.style.colorScheme = "light";
  window.google.accounts.id.renderButton(holder, { theme: dark ? "filled_black" : "outline", size: "large", text: "signin_with", shape: "pill", logo_alignment: "left", width });
}

/** Google's sign-in script is only needed on the teacher sign-in screen, so students never download it. */
export function loadGoogleScript() {
  if (typeof document === "undefined" || window.google?.accounts?.id) return;
  if (document.querySelector('script[data-gsi]')) return;
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.dataset.gsi = "1";
  document.head.appendChild(script);
}

let clientIdTask: Promise<string> | null = null;
let clientIdMissedAt = 0;

/** One lookup per page. A missing id is not asked for again for a minute, so a retry loop stays local. */
export function fetchGoogleClientId(): Promise<string> {
  if (clientIdTask && (clientIdMissedAt === 0 || Date.now() - clientIdMissedAt < 60_000)) return clientIdTask;
  clientIdMissedAt = 0;
  clientIdTask = (async () => {
    const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
    if (envId) return envId;
    try {
      const res = await fetch(`${base}/api/auth/config`);
      if (res.ok) {
        const data = await res.json();
        if (typeof data.clientId === "string" && data.clientId.trim()) return data.clientId.trim();
      }
    } catch {
      // ignore
    }
    clientIdMissedAt = Date.now();
    return "";
  })();
  return clientIdTask;
}

export async function logoutFaculty(): Promise<void> {
  const headers = authHeaders();
  clearFacultySession();
  try {
    await fetch(`${base}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers,
    });
  } catch {
    // Ignore error on logout
  }
}
