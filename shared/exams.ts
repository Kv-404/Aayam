export type ExamMode = "viva" | "theory" | "theory_mcq" | "iot";

export type ExamBatchId = "2023-27" | "2024-28" | "2025-29" | "2026-30";

export interface ExamTeammate {
  name: string;
  rollNumber?: string;
  studentId?: string;
}

export interface ExamEntry {
  id: string;
  date: string;
  dayLabel: string;
  startMinutes: number;
  endMinutes: number;
  timeLabel: string;
  subject: string;
  courseCode?: string;
  mode: ExamMode;
  modeLabel: string;
  panel?: string;
  examiner?: string;
  classroom?: string;
  slotNo?: number;
  groupNo?: string;
  groupName?: string;
  teammates?: ExamTeammate[];
  seatingBatch?: number;
  rollRange?: string;
  roomStudentCount?: number;
  sourceSheet: string;
}

export interface ExamStudent {
  id: string;
  name: string;
  aliases: string[];
  rollNumber?: string;
  batch: ExamBatchId;
  semester: string;
  track?: string;
  batchRollRange?: string;
  exams: ExamEntry[];
}

export interface ExamBatchInfo {
  batch: ExamBatchId;
  label: string;
  semester: string;
  studentCount: number;
  examCount: number;
  subjectCount: number;
  subjects: string[];
  dateRange: {
    start: string;
    end: string;
  };
}

export interface ExamPortalDataset {
  title: string;
  term: string;
  timezone: string;
  generatedAt: string;
  sourceFile: string;
  spreadsheetUrl?: string;
  syncedAt?: string;
  batches: ExamBatchInfo[];
  stats: {
    students: number;
    exams: number;
    subjects: number;
    dateRange: {
      start: string;
      end: string;
    };
  };
  students: ExamStudent[];
}

export interface ExamStudentSummary {
  id: string;
  name: string;
  aliases: string[];
  rollNumber?: string;
  batch: ExamBatchId;
  semester: string;
  track?: string;
  batchRollRange?: string;
  examCount: number;
}

export interface ExamIndexResponse {
  title: string;
  term: string;
  timezone: string;
  sourceFile: string;
  spreadsheetUrl?: string;
  syncedAt?: string;
  refreshing?: boolean;
  batches: ExamBatchInfo[];
  stats: ExamPortalDataset["stats"];
  directory: ExamStudentSummary[];
}

export interface ExamBatchResponse {
  batch: ExamBatchId;
  syncedAt?: string;
  students: ExamStudent[];
}

export function buildExamIndex(dataset: ExamPortalDataset, spreadsheetUrl?: string): ExamIndexResponse {
  const url = spreadsheetUrl ?? dataset.spreadsheetUrl;
  return {
    title: dataset.title,
    term: dataset.term,
    timezone: dataset.timezone,
    sourceFile: dataset.sourceFile,
    ...(url ? { spreadsheetUrl: url } : {}),
    batches: dataset.batches,
    stats: dataset.stats,
    directory: dataset.students.map((student) => ({
      id: student.id,
      name: student.name,
      aliases: student.aliases,
      ...(student.rollNumber ? { rollNumber: student.rollNumber } : {}),
      batch: student.batch,
      semester: student.semester,
      ...(student.track ? { track: student.track } : {}),
      ...(student.batchRollRange ? { batchRollRange: student.batchRollRange } : {}),
      examCount: student.exams.length,
    })),
  };
}

export function buildExamBatch(dataset: ExamPortalDataset, batch: ExamBatchId): ExamBatchResponse {
  return {
    batch,
    students: dataset.students.filter((student) => student.batch === batch),
  };
}

export interface ParsedTimeRange {
  startMinutes: number;
  endMinutes: number;
  timeLabel: string;
}

function parseClockToken(token: string): { hour: number; minute: number; meridiem: "AM" | "PM" } | null {
  const match = token.trim().match(/^(\d{1,2})\s*:\s*(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]!.toUpperCase() as "AM" | "PM";
  if (!Number.isInteger(hour) || hour < 1 || hour > 12) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  return { hour, minute, meridiem };
}

function toMinutes(hour12: number, minute: number, meridiem: "AM" | "PM"): number {
  let hour24 = hour12 % 12;
  if (meridiem === "PM") hour24 += 12;
  return hour24 * 60 + minute;
}

export function formatMinutes12h(minutes: number): string {
  const clamped = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const meridiem = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${meridiem}`;
}

export function parseExamTimeRange(raw: string): ParsedTimeRange | null {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{1,2}\s*:\s*\d{2}\s*[AP]M)\s*[-–—]\s*(\d{1,2}\s*:\s*\d{2}\s*[AP]M)$/i);
  if (!match) return null;
  const start = parseClockToken(match[1]!);
  const end = parseClockToken(match[2]!);
  if (!start || !end) return null;

  let startMinutes = toMinutes(start.hour, start.minute, start.meridiem);
  const endMinutes = toMinutes(end.hour, end.minute, end.meridiem);

  // Fixes the workbook typo "11:30 PM - 12:00PM" where an 11:xx AM start was marked PM.
  if (startMinutes > endMinutes && start.meridiem === "PM" && start.hour === 11 && end.hour === 12 && end.meridiem === "PM") {
    startMinutes = toMinutes(start.hour, start.minute, "AM");
  }

  if (startMinutes >= endMinutes) return null;

  return {
    startMinutes,
    endMinutes,
    timeLabel: `${formatMinutes12h(startMinutes)} – ${formatMinutes12h(endMinutes)}`,
  };
}

export function rollMatchesRange(rollNumber: string, rangeText: string): boolean {
  const cleanRoll = rollNumber.replace(/\s+/g, "").trim();
  if (!/^\d+$/.test(cleanRoll)) return false;
  const target = BigInt(cleanRoll);

  const parts = rangeText
    .split(/[,\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*(?:to|[-–—])\s*(\d+)$/i);
    if (rangeMatch) {
      const a = BigInt(rangeMatch[1]!);
      const b = BigInt(rangeMatch[2]!);
      const lo = a <= b ? a : b;
      const hi = a <= b ? b : a;
      if (target >= lo && target <= hi) return true;
      continue;
    }

    const singleMatch = part.match(/^(\d+)$/);
    if (singleMatch && BigInt(singleMatch[1]!) === target) {
      return true;
    }
  }

  return false;
}

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isOrderedSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return true;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j += 1) {
    if (haystack[j] === needle[i]) i += 1;
  }
  return i === needle.length;
}

export type SearchableExamStudent = Pick<
  ExamStudent,
  "id" | "name" | "aliases" | "rollNumber" | "batch" | "semester" | "track"
>;

function scoreStudentMatch(
  student: SearchableExamStudent,
  rawQuery: string,
  qNorm: string,
  qCompact: string,
  qTokens: string[],
): number {
  const nameNorm = normalizeSearchText(student.name);
  const nameTokens = nameNorm.split(" ").filter(Boolean);
  const roll = (student.rollNumber ?? "").toLowerCase().trim();
  const aliasesNorm = student.aliases.map((a) => normalizeSearchText(a)).filter(Boolean);
  const metaNorm = normalizeSearchText([student.batch, student.semester, student.track ?? ""].join(" "));

  // Roll number checks first when the query contains digits
  if (roll && qCompact && /^\d+$/.test(qCompact)) {
    if (roll === qCompact) return 1000;
    if (roll.endsWith(qCompact)) return 920;
    if (roll.startsWith(qCompact)) return 880;
    if (roll.includes(qCompact)) return 820;
  }
  if (roll && rawQuery.trim() && roll.includes(rawQuery.trim().toLowerCase())) {
    return 800;
  }

  if (nameNorm === qNorm) return 960;
  if (nameNorm.startsWith(qNorm)) return 860 - Math.min(40, nameNorm.length - qNorm.length);

  if (aliasesNorm.some((a) => a === qNorm)) return 910;
  if (aliasesNorm.some((a) => a.startsWith(qNorm))) return 810;

  if (qTokens.length > 0) {
    const allTokensPrefix = qTokens.every((qt) => nameTokens.some((nt) => nt.startsWith(qt)));
    if (allTokensPrefix) {
      const startsFirst = nameTokens[0]?.startsWith(qTokens[0]!) ? 25 : 0;
      return 740 + startsFirst;
    }

    const allAliasTokensPrefix = aliasesNorm.some((a) => {
      const aTokens = a.split(" ").filter(Boolean);
      return qTokens.every((qt) => aTokens.some((at) => at.startsWith(qt)));
    });
    if (allAliasTokensPrefix) return 710;

    const allTokensAnywhere = qTokens.every(
      (qt) => nameNorm.includes(qt) || aliasesNorm.some((a) => a.includes(qt)) || roll.includes(qt) || metaNorm.includes(qt),
    );
    if (allTokensAnywhere) return 600;
  }

  if (nameNorm.includes(qNorm)) return 660;
  if (aliasesNorm.some((a) => a.includes(qNorm))) return 620;

  if (qCompact.length >= 3) {
    const nameCompact = nameNorm.replace(/\s+/g, "");
    if (nameCompact.includes(qCompact)) return 560;
    if (isOrderedSubsequence(qCompact, nameCompact) && qCompact.length / Math.max(1, nameCompact.length) >= 0.35) {
      return 420;
    }
  }

  return 0;
}

export function searchExamStudents<T extends SearchableExamStudent>(
  students: T[],
  query: string,
  batchFilter?: string,
): T[] {
  const pool = batchFilter && batchFilter !== "all"
    ? students.filter((student) => student.batch === batchFilter)
    : students;

  const qNorm = normalizeSearchText(query);
  if (!qNorm) return pool;

  const qCompact = qNorm.replace(/\s+/g, "");
  const qTokens = qNorm.split(" ").filter(Boolean);

  const scored: Array<{ student: T; score: number }> = [];
  for (const student of pool) {
    const score = scoreStudentMatch(student, query, qNorm, qCompact, qTokens);
    if (score > 0) {
      scored.push({ student, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.student.name.localeCompare(b.student.name);
  });

  return scored.map((entry) => entry.student);
}
