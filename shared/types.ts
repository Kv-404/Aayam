import type { CohortChoice } from "./cohort.ts";

export type DisplayStatus = "scheduled" | "cancelled" | "changed" | "rescheduled";

export type LectureKind = "lecture" | "break" | "off";

export type ExplicitMark = "cancelled" | "rescheduled" | "changed" | null;

export interface PreviousValues {
  subject?: string;
  faculty?: string;
  room?: string;
  startLabel?: string;
  endLabel?: string;
  status?: string;
}

export interface PublicLecture {
  id: string;
  slotKey: string;
  tabName: string;
  course: string;
  semester: string;
  batch: string;
  division: string;
  date: string | null;
  weekday: string;
  startMinutes: number;
  endMinutes: number;
  startLabel: string;
  endLabel: string;
  subject: string;
  faculty: string;
  room: string;
  kind: LectureKind;
  sourceStatus: "scheduled" | "cancelled";
  displayStatus: DisplayStatus;
  reason: string | null;
  previous: PreviousValues | null;
  changeDetectedAt: string | null;
  changeSummary: string | null;
  explicitMark: ExplicitMark;
  recurring: boolean;
}

export interface ChangeEvent {
  id: number;
  detectedAt: string;
  type: string;
  lectureId: string | null;
  division: string | null;
  course: string | null;
  semester: string | null;
  tabName: string | null;
  date: string | null;
  weekday: string | null;
  summary: string;
  previous: PreviousValues | null;
  next: PreviousValues | null;
  fields: string[];
}

export interface ParseIssue {
  tabName: string;
  row?: number;
  message: string;
  severity: "warning" | "error";
  snippet?: string;
}

export interface SheetLink {
  spreadsheetId: string;
  spreadsheetUrl: string;
  course: string;
  batch: string;
}

export interface SyncInfo {
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  stale: boolean;
  bootstrapped: boolean;
  intervalSeconds: number;
  highlightHours: number;
  tabNames: string[];
  contentHash: string | null;
  source: "google-sheets-xlsx-export";
  /** A background sync is running, so a newer copy is coming shortly. */
  refreshing?: boolean;
}

/** A message an admin sent to students. */
export interface StudentNotice {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  /** Changes when an admin edits the notice; the client shows an edited notice again. */
  updatedAt?: string;
  /** After this the notice is gone. */
  expiresAt?: string | null;
}

export interface BootstrapResponse {
  collegeName: string;
  schoolName: string;
  courseName: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheets: SheetLink[];
  timezone: string;
  today: string;
  now: string;
  weekStart: string | null;
  weekEnd: string | null;
  sync: SyncInfo;
  parseIssues: ParseIssue[];
  choices?: CohortChoice[];
  faculties?: string[];
  lectures: PublicLecture[];
  changes: ChangeEvent[];
  /** Messages an admin sent. Present for a student scope. */
  notices?: StudentNotice[];
  /** Admin switch: exam season. The Exam button turns red and the exam banner shows. */
  examMode?: boolean;
}

export interface DatabaseConnectionStatus {
  connected: boolean;
  latencyMs?: number;
  error?: string;
}

/** `GET /api/auth/me`. `via: "code"` is a visiting-faculty code sign-in: `email` is "". */
export interface AuthMeResponse {
  authenticated: boolean;
  email?: string;
  faculty?: string;
  canSeeAllFaculty?: boolean;
  /** Read from `faculty_directory.can_manage_faculty` on each call. Google sessions only. */
  canManageFaculty?: boolean;
  via?: "google" | "code";
}

/** One visiting-faculty code user, as `/api/admin/faculty-codes` lists it. Never the code or its hash. */
export interface FacultyCodeEntry {
  name: string;
  active: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}
