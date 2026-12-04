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
  examSheetUrl: string;
  notices: AdminNotice[];
  examMode: boolean;
}

/** Admins are Google faculty with `canManageFaculty`. Their saved session goes as a Bearer header. */
function adminHeaders(hasBody: boolean) {
  const token = readFacultySession();
  const headers: Record<string, string> = { "X-Aayam-Admin": "1" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (hasBody) headers["Content-Type"] = "application/json";
  return headers;
}

async function send(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: adminHeaders(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; signedIn?: boolean; sheets?: AdminSheet[]; examSheetUrl?: string; notices?: AdminNotice[]; examMode?: boolean; delivered?: number; syncing?: boolean; queued?: boolean };
  if (!response.ok) throw new Error(payload.error || "That did not work.");
  return payload;
}

export function fetchAdminSession() {
  return send("/api/admin/session").then(
    (payload): AdminSession => ({
      signedIn: Boolean(payload.signedIn),
      sheets: payload.sheets ?? [],
      examSheetUrl: payload.examSheetUrl ?? "",
      notices: payload.notices ?? [],
      examMode: Boolean(payload.examMode),
    }),
  );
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

// ---------------------------------------------------------------------------
// Visiting-faculty codes. Same admins.
// ---------------------------------------------------------------------------

async function sendFaculty(body?: unknown) {
  const response = await fetch("/api/admin/faculty-codes", {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: adminHeaders(body !== undefined),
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
