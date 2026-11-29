import type { FacultyCodeEntry } from "@shared/types";
import { readFacultySession } from "@/lib/prefs";

export type { FacultyCodeEntry };

export interface AdminSheet {
  course: string;
  batch: string;
  spreadsheetUrl: string;
}

export interface AdminNotice {
  id: string;
  title: string;
  body: string;
  course: string | null;
  batch: string | null;
  createdAt: string;
  updatedAt?: string;
  expiresAt?: string | null;
  pushedAt?: string | null;
}

export interface AdminSession {
  signedIn: boolean;
  sheets: AdminSheet[];
  notices: AdminNotice[];
  examMode: boolean;
}

async function send(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json", "X-Aayam-Admin": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; signedIn?: boolean; sheets?: AdminSheet[]; notices?: AdminNotice[]; examMode?: boolean; delivered?: number; syncing?: boolean; queued?: boolean };
  if (!response.ok) throw new Error(payload.error || "That did not work.");
  return payload;
}

export function fetchAdminSession() {
  return send("/api/admin/session").then(
    (payload): AdminSession => ({
      signedIn: Boolean(payload.signedIn),
      sheets: payload.sheets ?? [],
      notices: payload.notices ?? [],
      examMode: Boolean(payload.examMode),
    }),
  );
}

export function loginAdmin(password: string) {
  return send("/api/admin/login", { password });
}

export function logoutAdmin() {
  return send("/api/admin/logout", {});
}

export function saveAdminSheet(course: string, batch: string, url: string) {
  return send("/api/admin/sheets", { course, batch, url });
}

export interface NoticeDraft {
  /** Set to edit an existing notice. */
  id?: string;
  title: string;
  body: string;
  course: string;
  batch: string;
  expiresInDays: number;
  /** Edits only: send the push again. New notices are always pushed. */
  push?: boolean;
}

export function sendAdminNotice(draft: NoticeDraft) {
  return send("/api/admin/notices", draft);
}

export function deleteAdminNotice(id: string) {
  return send("/api/admin/notices", { id, delete: true });
}

export function setAdminExamMode(examMode: boolean) {
  return send("/api/admin/settings", { examMode });
}

export function changeAdminPassword(current: string, next: string) {
  return send("/api/admin/password", { current, next });
}

// ---------------------------------------------------------------------------
// Visiting-faculty codes. Allowed for the admin password session or a Google faculty with
// `canManageFaculty`, whose saved session goes as a Bearer header.
// ---------------------------------------------------------------------------

async function sendFaculty(body?: unknown) {
  const token = readFacultySession();
  const headers: Record<string, string> = { "X-Aayam-Admin": "1" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/admin/faculty-codes", {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; codes?: FacultyCodeEntry[]; name?: string; code?: string };
  if (!response.ok) throw new Error(payload.error || "That did not work.");
  return { codes: payload.codes ?? [], name: payload.name ?? "", code: payload.code ?? "" };
}

export function fetchFacultyCodes() {
  return sendFaculty().then((result) => result.codes);
}

/** New code, or a fresh one for an existing name (ends that person's old sessions). The code is shown once. */
export function resetFacultyCode(name: string) {
  return sendFaculty({ name });
}

export function deactivateFacultyCode(name: string) {
  return sendFaculty({ name, deactivate: true });
}
