import ExcelJS from "exceljs";
import {
  parseExamTimeRange,
  rollMatchesRange,
  type ExamBatchId,
  type ExamBatchInfo,
  type ExamEntry,
  type ExamMode,
  type ExamPortalDataset,
  type ExamStudent,
  type ExamTeammate,
} from "../../../shared/exams.ts";

interface RollPoolEntry {
  rollNumber: string;
  name: string;
  tokens: string[];
  track?: string;
}

interface TheoryRowRecord {
  batch: ExamBatchId;
  date: string;
  dayLabel: string;
  courseCode?: string;
  subject: string;
  mode: ExamMode;
  modeLabel: string;
  startMinutes: number;
  endMinutes: number;
  timeLabel: string;
  rollRange: string;
  roomStudentCount?: number;
  classroom?: string;
  seatingBatch: number;
  sourceSheet: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const BATCH_META: Record<ExamBatchId, { label: string; semester: string }> = {
  "2026-30": { label: "B.Tech 2026–30", semester: "Sem 1" },
  "2025-29": { label: "B.Tech 2025–29", semester: "Sem 3" },
  "2024-28": { label: "B.Tech 2024–28", semester: "Sem 5" },
  "2023-27": { label: "B.Tech 2023–27", semester: "Sem 7" },
};

function cellText(cell: ExcelJS.Cell): string {
  let value = cell.value;
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if ("result" in value) {
      value = value.result;
      if (value === null || value === undefined) return "";
    } else if ("formula" in value) {
      return "";
    } else if ("richText" in value) {
      return value.richText.map((part) => part.text).join("").replace(/\u00a0/g, " ").trim();
    } else if (value instanceof Date) {
      const y = value.getUTCFullYear();
      const m = String(value.getUTCMonth() + 1).padStart(2, "0");
      const d = String(value.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    } else {
      return "";
    }
  }
  return String(value).replace(/\u00a0/g, " ").trim();
}

function formatDayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const weekday = WEEKDAYS[dt.getUTCDay()]!;
  const month = MONTHS_SHORT[dt.getUTCMonth()]!;
  return `${weekday}, ${d} ${month} ${y}`;
}

function parseExcelDate(raw: string, defaultYear = 2026): string | null {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  const slashMatch = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const textMatch = cleaned.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)(?:\s*['’]?\s*(\d{2,4}))?/i);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monKey = textMatch[2]!.toLowerCase().slice(0, 4);
    const month = MONTH_MAP[monKey] ?? MONTH_MAP[textMatch[2]!.toLowerCase().slice(0, 3)];
    if (month && day >= 1 && day <= 31) {
      let year = textMatch[3] ? Number(textMatch[3]) : defaultYear;
      if (year < 100) year += 2000;
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return null;
}

function cleanDisplayName(raw: string): { display: string; aliases: string[] } {
  const normalizedSpace = raw.replace(/\s+/g, " ").trim();
  const parts = normalizedSpace.split("/").map((p) => p.trim()).filter(Boolean);
  const chosen = parts.length > 1
    ? [...parts].sort((a, b) => b.length - a.length)[0]!
    : normalizedSpace;
  const aliases = new Set<string>();
  for (const part of parts) {
    if (part) aliases.add(part);
  }
  aliases.add(normalizedSpace);

  const letters = chosen.replace(/[^A-Za-z]/g, "");
  const isAllUpper = letters.length >= 3 && letters === letters.toUpperCase();
  const isAllLower = letters.length >= 3 && letters === letters.toLowerCase();

  let display = chosen;
  if (isAllUpper || isAllLower) {
    display = chosen
      .toLowerCase()
      .split(" ")
      .map((word) => {
        if (!word) return "";
        if (word.includes(".")) {
          return word
            .split(".")
            .map((seg) => (seg ? seg[0]!.toUpperCase() + seg.slice(1) : ""))
            .join(".");
        }
        return word[0]!.toUpperCase() + word.slice(1);
      })
      .join(" ");
  } else {
    display = chosen
      .split(" ")
      .map((word) => {
        if (!word) return "";
        if (/^[a-z]/.test(word)) {
          return word[0]!.toUpperCase() + word.slice(1);
        }
        return word;
      })
      .join(" ");
  }

  return { display, aliases: [...aliases].filter((a) => a && a !== display) };
}

function normalizeTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j += 1) dp[0]![j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m]![n]!;
}

function matchFromPool<T extends { tokens: string[] }>(
  rawName: string,
  pool: T[],
  options: { allowFuzzy?: boolean } = {},
): T | null {
  const allowFuzzy = options.allowFuzzy ?? true;
  const variants = rawName
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const variant of variants) {
    const t = normalizeTokens(variant);
    if (t.length === 0) continue;

    const exact = pool.filter((p) => p.tokens.join(" ") === t.join(" "));
    if (exact.length === 1) return exact[0]!;

    if (t.length >= 2) {
      const fl = pool.filter(
        (p) => p.tokens.length >= 2 && p.tokens[0] === t[0] && p.tokens[p.tokens.length - 1] === t[t.length - 1],
      );
      if (fl.length === 1) return fl[0]!;

      const joinedTwo = t[0]! + t[1]!;
      const compactPrefix = pool.filter(
        (p) => p.tokens.length >= 1 && (p.tokens[0] === joinedTwo || (p.tokens.length >= 2 && p.tokens[0]! + p.tokens[1]! === t[0]!)),
      );
      if (compactPrefix.length === 1) return compactPrefix[0]!;

      if (allowFuzzy) {
        const flFuzzy = pool.filter(
          (p) =>
            p.tokens.length >= 2 &&
            levenshtein(p.tokens[0]!, t[0]!) <= 1 &&
            levenshtein(p.tokens[p.tokens.length - 1]!, t[t.length - 1]!) <= 1 &&
            Math.abs(p.tokens[0]!.length - t[0]!.length) <= 1 &&
            Math.abs(p.tokens[p.tokens.length - 1]!.length - t[t.length - 1]!.length) <= 1,
        );
        if (flFuzzy.length === 1) return flFuzzy[0]!;
      }
    }

    const subset = pool.filter((p) => {
      const [short, long] = p.tokens.length <= t.length ? [p.tokens, t] : [t, p.tokens];
      if (short.length === 0) return false;
      if (short.length === 1 && short[0]!.length < 3) return false;
      return short.every((st) => long.some((lt) => lt === st || (st.length === 1 && lt.startsWith(st))));
    });
    if (subset.length === 1) return subset[0]!;
  }

  return null;
}

function normalizePanelLabel(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const match = cleaned.match(/^Panel\s*[-–:]?\s*(\d+)$/i);
  if (match) return `Panel ${match[1]}`;
  return cleaned;
}

function parsePanelVenueHeader(raw: string): { panel?: string; classroom?: string; examiner?: string } {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return {};

  const panelMatch = cleaned.match(/^(Panel\s*[-–:]?\s*\d+)(?:\s*\(([^)]+)\))?$/i);
  if (panelMatch) {
    return {
      panel: normalizePanelLabel(panelMatch[1]!),
      examiner: panelMatch[2]?.trim(),
    };
  }

  if (/^(classroom|room|lab|bunker|hall|auditorium|cl-|cr\s*-)/i.test(cleaned)) {
    return { classroom: cleaned };
  }

  return { panel: cleaned };
}

function parseSubjectHeader(raw: string): { subject: string; panel?: string; examiner?: string } {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const match = cleaned.match(/^(Panel\s*[-–:]?\s*\d+)\s*(?:\(([^)]+)\))?\s*[-–:]\s*(.+)$/i);
  if (match) {
    return {
      panel: normalizePanelLabel(match[1]!),
      examiner: match[2]?.trim(),
      subject: match[3]!.trim(),
    };
  }
  return { subject: cleaned };
}

function cleanRollRange(raw: string): string {
  return raw
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/,\s*$/, "")
    .trim();
}

function slugifyId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function makeExamId(parts: Array<string | number | undefined>): string {
  return parts
    .filter((p) => p !== undefined && String(p).trim() !== "")
    .map((p) => slugifyId(String(p)))
    .join("-");
}

export function buildExamDatasetFromWorkbook(
  wb: ExcelJS.Workbook,
  sourceFileName: string,
  options?: { generatedAt?: string; spreadsheetUrl?: string },
): ExamPortalDataset {
  const rollPools: Record<ExamBatchId, RollPoolEntry[]> = {
    "2023-27": [],
    "2024-28": [],
    "2025-29": [],
    "2026-30": [],
  };

  const dataWs = wb.getWorksheet("Data");
  if (dataWs) {
    for (let r = 1; r <= dataWs.rowCount; r += 1) {
      const rollNumber = cellText(dataWs.getRow(r).getCell(1));
      const rawName = cellText(dataWs.getRow(r).getCell(3));
      if (/^\d{10,}$/.test(rollNumber) && rawName && rawName.toUpperCase() !== "NA") {
        const { display } = cleanDisplayName(rawName);
        rollPools["2025-29"].push({
          rollNumber,
          name: display,
          tokens: normalizeTokens(display),
        });
      }
    }
  }

  const iot24Ws = wb.getWorksheet("2024-28(IOT)");
  if (iot24Ws) {
    const raw24Entries: RollPoolEntry[] = [];
    const namesPerRoll = new Map<string, Set<string>>();
    for (const startCol of [1, 8, 15]) {
      for (let r = 4; r <= iot24Ws.rowCount; r += 1) {
        const row = iot24Ws.getRow(r);
        const rollNumber = cellText(row.getCell(startCol + 2));
        const rawName = cellText(row.getCell(startCol + 3));
        if (/^\d{10,}$/.test(rollNumber) && rawName && rawName.toUpperCase() !== "NA") {
          const { display } = cleanDisplayName(rawName);
          const normKey = normalizeTokens(display).join(" ");
          const set = namesPerRoll.get(rollNumber) ?? new Set<string>();
          set.add(normKey);
          namesPerRoll.set(rollNumber, set);
          raw24Entries.push({
            rollNumber,
            name: display,
            tokens: normalizeTokens(display),
          });
        }
      }
    }
    for (const entry of raw24Entries) {
      if ((namesPerRoll.get(entry.rollNumber)?.size ?? 0) === 1) {
        rollPools["2024-28"].push(entry);
      }
    }
  }

  const iot26PreWs = wb.getWorksheet("2026-30(IOT)");
  if (iot26PreWs && iot26PreWs.state === "visible") {
    const iotPreBlocks = [
      { startCol: 1, defaultTrack: "Andrew" },
      { startCol: 9, defaultTrack: "Tim Cook" },
      { startCol: 17, defaultTrack: "Jerry Sanders" },
    ];
    for (const block of iotPreBlocks) {
      const header = cellText(iot26PreWs.getRow(1).getCell(block.startCol));
      const trackMatch = header.match(/^([A-Za-z ]+?)\s*[-–]/);
      const track = trackMatch ? trackMatch[1]!.trim() : block.defaultTrack;
      for (let r = 4; r <= iot26PreWs.rowCount; r += 1) {
        const row = iot26PreWs.getRow(r);
        const rollNumber = cellText(row.getCell(block.startCol + 3));
        const rawName = cellText(row.getCell(block.startCol + 4));
        if (/^\d{10,}$/.test(rollNumber) && rawName && rawName.toUpperCase() !== "NA") {
          const { display } = cleanDisplayName(rawName);
          rollPools["2026-30"].push({
            rollNumber,
            name: display,
            tokens: normalizeTokens(display),
            track,
          });
        }
      }
    }
  }

  const studentsByBatch: Record<ExamBatchId, ExamStudent[]> = {
    "2023-27": [],
    "2024-28": [],
    "2025-29": [],
    "2026-30": [],
  };
  const usedIds = new Set<string>();

  function allocStudentId(batch: ExamBatchId, name: string, rollNumber?: string): string {
    const base = rollNumber ? `${batch}-${rollNumber}` : `${batch}-${slugifyId(name) || "student"}`;
    let candidate = base;
    let n = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}-${n}`;
      n += 1;
    }
    usedIds.add(candidate);
    return candidate;
  }

  function addAlias(student: ExamStudent, alias: string) {
    const trimmed = alias.trim();
    if (!trimmed || trimmed === student.name) return;
    if (!student.aliases.includes(trimmed)) student.aliases.push(trimmed);
  }

  function ensureStudent(batch: ExamBatchId, rawName: string, opts?: { rollNumber?: string; track?: string }): ExamStudent {
    const { display, aliases } = cleanDisplayName(rawName);
    const existingList = studentsByBatch[batch];

    if (opts?.rollNumber) {
      const byRoll = existingList.find((s) => s.rollNumber === opts.rollNumber);
      if (byRoll) {
        addAlias(byRoll, rawName);
        for (const a of aliases) addAlias(byRoll, a);
        if (opts.track && !byRoll.track) byRoll.track = opts.track;
        return byRoll;
      }
      const student: ExamStudent = {
        id: allocStudentId(batch, display, opts.rollNumber),
        name: display,
        aliases: [],
        rollNumber: opts.rollNumber,
        batch,
        semester: BATCH_META[batch].semester,
        ...(opts.track ? { track: opts.track } : {}),
        exams: [],
      };
      addAlias(student, rawName);
      for (const a of aliases) addAlias(student, a);
      existingList.push(student);
      return student;
    }

    const poolMatch = matchFromPool(rawName, rollPools[batch], { allowFuzzy: true });
    if (poolMatch) {
      const byPoolRoll = existingList.find((s) => s.rollNumber === poolMatch.rollNumber);
      if (byPoolRoll) {
        addAlias(byPoolRoll, rawName);
        for (const a of aliases) addAlias(byPoolRoll, a);
        if (opts?.track && !byPoolRoll.track) byPoolRoll.track = opts.track;
        return byPoolRoll;
      }
      const student: ExamStudent = {
        id: allocStudentId(batch, poolMatch.name, poolMatch.rollNumber),
        name: poolMatch.name,
        aliases: [],
        rollNumber: poolMatch.rollNumber,
        batch,
        semester: BATCH_META[batch].semester,
        ...(opts?.track || poolMatch.track ? { track: opts?.track ?? poolMatch.track } : {}),
        exams: [],
      };
      addAlias(student, rawName);
      for (const a of aliases) addAlias(student, a);
      existingList.push(student);
      return student;
    }

    const poolExisting = existingList.map((s) => ({
      student: s,
      tokens: normalizeTokens(s.name),
    }));
    const existingMatch = matchFromPool(rawName, poolExisting, { allowFuzzy: false });
    if (existingMatch) {
      const target = existingMatch.student;
      if (display.length > target.name.length && normalizeTokens(display).length > normalizeTokens(target.name).length) {
        addAlias(target, target.name);
        target.name = display;
      } else {
        addAlias(target, rawName);
      }
      for (const a of aliases) addAlias(target, a);
      if (opts?.track && !target.track) target.track = opts.track;
      return target;
    }

    const student: ExamStudent = {
      id: allocStudentId(batch, display),
      name: display,
      aliases: [],
      batch,
      semester: BATCH_META[batch].semester,
      ...(opts?.track ? { track: opts.track } : {}),
      exams: [],
    };
    addAlias(student, rawName);
    for (const a of aliases) addAlias(student, a);
    existingList.push(student);
    return student;
  }

  function addExamToStudent(student: ExamStudent, exam: ExamEntry) {
    const duplicate = student.exams.some(
      (existing) =>
        existing.date === exam.date &&
        existing.startMinutes === exam.startMinutes &&
        existing.subject.toLowerCase() === exam.subject.toLowerCase() &&
        existing.mode === exam.mode,
    );
    if (!duplicate) {
      student.exams.push(exam);
    }
  }

  // Visible "2026-30(IOT)"
  const iot26Ws = wb.getWorksheet("2026-30(IOT)");
  if (iot26Ws && iot26Ws.state === "visible") {
    const iotBlocks = [
      { startCol: 1, defaultTrack: "Andrew" },
      { startCol: 9, defaultTrack: "Tim Cook" },
      { startCol: 17, defaultTrack: "Jerry Sanders" },
    ];

    for (const block of iotBlocks) {
      const header = cellText(iot26Ws.getRow(1).getCell(block.startCol));
      const date = parseExcelDate(header, 2026);
      if (!date) continue;
      const trackMatch = header.match(/^([A-Za-z ]+?)\s*[-–]/);
      const track = trackMatch ? trackMatch[1]!.trim() : block.defaultTrack;

      const groupBuckets = new Map<
        string,
        {
          groupNo: string;
          groupName?: string;
          timeLabel: string;
          startMinutes: number;
          endMinutes: number;
          members: Array<{ student: ExamStudent; rawName: string; rollNumber?: string }>;
        }
      >();

      for (let r = 4; r <= iot26Ws.rowCount; r += 1) {
        const row = iot26Ws.getRow(r);
        const groupNo = cellText(row.getCell(block.startCol));
        const groupName = cellText(row.getCell(block.startCol + 1));
        const rollNumber = cellText(row.getCell(block.startCol + 3));
        const rawName = cellText(row.getCell(block.startCol + 4));
        const rawTime = cellText(row.getCell(block.startCol + 5));

        if (!rawName || rawName.toUpperCase() === "NA") continue;
        const time = parseExamTimeRange(rawTime);
        if (!time) continue;

        const student = ensureStudent("2026-30", rawName, {
          rollNumber: /^\d{10,}$/.test(rollNumber) ? rollNumber : undefined,
          track,
        });

        const gKey = `${groupNo || "Group"}|${groupName}`;
        const bucket = groupBuckets.get(gKey) ?? {
          groupNo: groupNo || "Group",
          groupName: groupName || undefined,
          timeLabel: time.timeLabel,
          startMinutes: time.startMinutes,
          endMinutes: time.endMinutes,
          members: [],
        };
        bucket.members.push({ student, rawName, rollNumber: /^\d{10,}$/.test(rollNumber) ? rollNumber : undefined });
        groupBuckets.set(gKey, bucket);
      }

      for (const bucket of groupBuckets.values()) {
        for (const member of bucket.members) {
          const teammates: ExamTeammate[] = bucket.members
            .filter((other) => other.student.id !== member.student.id)
            .map((other) => ({
              name: other.student.name,
              ...(other.rollNumber ? { rollNumber: other.rollNumber } : {}),
              studentId: other.student.id,
            }));

          addExamToStudent(member.student, {
            id: makeExamId(["2026-30", "iot", date, bucket.startMinutes, bucket.groupNo, member.student.id]),
            date,
            dayLabel: formatDayLabel(date),
            startMinutes: bucket.startMinutes,
            endMinutes: bucket.endMinutes,
            timeLabel: bucket.timeLabel,
            subject: "IoT Project Evaluation",
            mode: "iot",
            modeLabel: "IOT Project",
            panel: `${track} Cohort`,
            groupNo: bucket.groupNo,
            ...(bucket.groupName ? { groupName: bucket.groupName } : {}),
            ...(teammates.length > 0 ? { teammates } : {}),
            sourceSheet: iot26Ws.name,
          });
        }
      }
    }
  }

  // Practical / viva grid sheets
  const practicalSheets: Array<{ name: string; batch: ExamBatchId; cols: number[]; track?: string }> = [
    { name: "2023-27SEM7S2(AIDS )", batch: "2023-27", cols: [3, 4], track: "AIDS" },
    { name: "2024-28SEM5S2", batch: "2024-28", cols: [3, 4, 5, 6, 7, 8] },
    { name: "2025-29SEM3S2", batch: "2025-29", cols: [3, 4, 5, 6] },
    { name: "2026-30SEM1S2", batch: "2026-30", cols: [3, 4, 5, 6, 7, 8] },
  ];

  for (const config of practicalSheets) {
    const ws = wb.getWorksheet(config.name);
    if (!ws || ws.state !== "visible") continue;

    let currentDate: string | null = null;
    const panelByCol = new Map<number, string>();
    const venueByCol = new Map<number, string>();
    const examinerByCol = new Map<number, string>();
    const subjectByCol = new Map<number, string>();

    for (let r = 1; r <= ws.rowCount; r += 1) {
      const row = ws.getRow(r);
      const c1 = cellText(row.getCell(1));
      const c2 = cellText(row.getCell(2));

      if (/^Day\s*\d+/i.test(c1)) {
        const parsed = parseExcelDate(c1, 2026);
        if (parsed) currentDate = parsed;
        continue;
      }

      if (c2.toLowerCase() === "venue") {
        for (const col of config.cols) {
          const val = cellText(row.getCell(col));
          if (!val) continue;
          const parsed = parsePanelVenueHeader(val);
          if (parsed.panel) panelByCol.set(col, parsed.panel);
          if (parsed.classroom) venueByCol.set(col, parsed.classroom);
          if (parsed.examiner) examinerByCol.set(col, parsed.examiner);
        }
        continue;
      }

      if (c2.toLowerCase() === "time") {
        for (const col of config.cols) {
          const val = cellText(row.getCell(col));
          if (!val) continue;
          const parsed = parseSubjectHeader(val);
          subjectByCol.set(col, parsed.subject);
          if (parsed.panel) panelByCol.set(col, parsed.panel);
          if (parsed.examiner) examinerByCol.set(col, parsed.examiner);
        }
        continue;
      }

      if (!currentDate || !/^\d+$/.test(c1)) continue;
      const time = parseExamTimeRange(c2);
      if (!time) continue;
      const slotNo = Number(c1);

      for (const col of config.cols) {
        const rawStudent = cellText(row.getCell(col));
        if (!rawStudent || rawStudent === "-" || rawStudent.toUpperCase() === "NA") continue;
        const subject = subjectByCol.get(col);
        if (!subject) continue;

        const student = ensureStudent(config.batch, rawStudent, {
          ...(config.track ? { track: config.track } : {}),
        });

        const panel = panelByCol.get(col);
        const classroom = venueByCol.get(col);
        const examiner = examinerByCol.get(col);

        addExamToStudent(student, {
          id: makeExamId([config.batch, "viva", currentDate, time.startMinutes, subject, panel, slotNo, student.id]),
          date: currentDate,
          dayLabel: formatDayLabel(currentDate),
          startMinutes: time.startMinutes,
          endMinutes: time.endMinutes,
          timeLabel: time.timeLabel,
          subject,
          mode: "viva",
          modeLabel: "Viva / Practical",
          ...(panel ? { panel } : {}),
          ...(examiner ? { examiner } : {}),
          ...(classroom ? { classroom } : {}),
          slotNo,
          sourceSheet: ws.name,
        });
      }
    }
  }

  // Visible "2023-27SEM7S2(Cyber Security )"
  const cyberWs = wb.getWorksheet("2023-27SEM7S2(Cyber Security )");
  if (cyberWs && cyberWs.state === "visible") {
    let currentDate: string | null = null;
    let currentSubject = "";
    const teamBuckets = new Map<
      string,
      {
        date: string;
        subject: string;
        team: string;
        timeLabel: string;
        startMinutes: number;
        endMinutes: number;
        members: ExamStudent[];
      }
    >();

    for (let r = 1; r <= cyberWs.rowCount; r += 1) {
      const row = cyberWs.getRow(r);
      const c1 = cellText(row.getCell(1));
      const c2 = cellText(row.getCell(2));
      const c3 = cellText(row.getCell(3));

      if (!c1 && !c2 && !c3) continue;
      if (/^BATCH\s+/i.test(c1)) continue;
      if (/^Time Slots$/i.test(c1)) continue;

      if (/^Day\s*\d+/i.test(c1)) {
        const parsed = parseExcelDate(c1, 2026);
        if (parsed) currentDate = parsed;
        continue;
      }

      const time = parseExamTimeRange(c1);
      if (time && currentDate && currentSubject && c3 && c3 !== "-" && c3.toUpperCase() !== "NA") {
        const team = c2 || "A";
        const student = ensureStudent("2023-27", c3, { track: "Cyber Security" });
        const key = `${currentDate}|${currentSubject}|${team}`;
        const bucket = teamBuckets.get(key) ?? {
          date: currentDate,
          subject: currentSubject,
          team,
          timeLabel: time.timeLabel,
          startMinutes: time.startMinutes,
          endMinutes: time.endMinutes,
          members: [],
        };
        if (!bucket.members.some((m) => m.id === student.id)) {
          bucket.members.push(student);
        }
        teamBuckets.set(key, bucket);
        continue;
      }

      if (c1 && (!c2 || c2 === c1)) {
        currentSubject = c1;
      }
    }

    for (const bucket of teamBuckets.values()) {
      for (const student of bucket.members) {
        const teammates: ExamTeammate[] = bucket.members
          .filter((other) => other.id !== student.id)
          .map((other) => ({
            name: other.name,
            ...(other.rollNumber ? { rollNumber: other.rollNumber } : {}),
            studentId: other.id,
          }));

        addExamToStudent(student, {
          id: makeExamId(["2023-27", "cyber-viva", bucket.date, bucket.startMinutes, bucket.subject, bucket.team, student.id]),
          date: bucket.date,
          dayLabel: formatDayLabel(bucket.date),
          startMinutes: bucket.startMinutes,
          endMinutes: bucket.endMinutes,
          timeLabel: bucket.timeLabel,
          subject: bucket.subject,
          mode: "viva",
          modeLabel: "Team Viva",
          panel: "Cyber Security Panel",
          groupNo: `Team ${bucket.team}`,
          ...(teammates.length > 0 ? { teammates } : {}),
          sourceSheet: cyberWs.name,
        });
      }
    }
  }

  // Visible Theory sheets
  const theorySheets: Array<{ name: string; batch: ExamBatchId }> = [
    { name: "2023-27SEM7S2-TH", batch: "2023-27" },
    { name: "2024-28SEM5S2-TH", batch: "2024-28" },
    { name: "2025-29SEM2S2-TH", batch: "2025-29" },
    { name: "2026-30SEM1S3-TH", batch: "2026-30" },
  ];

  const theoryRecordsByBatch: Record<ExamBatchId, TheoryRowRecord[]> = {
    "2023-27": [],
    "2024-28": [],
    "2025-29": [],
    "2026-30": [],
  };

  for (const config of theorySheets) {
    const ws = wb.getWorksheet(config.name);
    if (!ws || ws.state !== "visible") continue;

    const seatingCounter = new Map<string, number>();

    for (let r = 1; r <= ws.rowCount; r += 1) {
      const row = ws.getRow(r);
      const rawDate = cellText(row.getCell(1));
      const courseCode = cellText(row.getCell(2));
      const subject = cellText(row.getCell(3));
      const rawMode = cellText(row.getCell(4));
      const rawTime = cellText(row.getCell(5));
      const rawRollRange = cellText(row.getCell(6));
      const rawCount = cellText(row.getCell(7));
      const classroom = cellText(row.getCell(8));

      if (!rawDate || /^Date$/i.test(rawDate) || /^BATCH\s+/i.test(rawDate)) continue;
      const date = parseExcelDate(rawDate, 2026);
      const time = parseExamTimeRange(rawTime);
      if (!date || !time || !subject) continue;

      const isMcq = /mcq/i.test(rawMode);
      const mode: ExamMode = isMcq ? "theory_mcq" : "theory";
      const modeLabel = isMcq ? "Theory (MCQ)" : "Theory";
      const seatKey = `${date}|${subject}|${time.startMinutes}`;
      const seatingBatch = (seatingCounter.get(seatKey) ?? 0) + 1;
      seatingCounter.set(seatKey, seatingBatch);

      const countNum = /^\d+$/.test(rawCount) ? Number(rawCount) : undefined;
      const cleanedRange = cleanRollRange(rawRollRange);

      theoryRecordsByBatch[config.batch].push({
        batch: config.batch,
        date,
        dayLabel: formatDayLabel(date),
        ...(courseCode ? { courseCode } : {}),
        subject,
        mode,
        modeLabel,
        startMinutes: time.startMinutes,
        endMinutes: time.endMinutes,
        timeLabel: time.timeLabel,
        rollRange: cleanedRange,
        ...(countNum !== undefined ? { roomStudentCount: countNum } : {}),
        ...(classroom ? { classroom } : {}),
        seatingBatch,
        sourceSheet: ws.name,
      });
    }
  }

  for (const batch of Object.keys(studentsByBatch) as ExamBatchId[]) {
    const records = theoryRecordsByBatch[batch];
    const students = studentsByBatch[batch];

    const uniqueBatchExams = new Map<string, TheoryRowRecord>();
    for (const rec of records) {
      const k = `${rec.date}|${rec.startMinutes}|${rec.subject}`;
      if (!uniqueBatchExams.has(k)) uniqueBatchExams.set(k, rec);
    }

    for (const student of students) {
      if (batch === "2023-27") {
        const isCyber = student.track === "Cyber Security";
        const trackRecords = records.filter((rec) =>
          isCyber ? rec.roomStudentCount === 17 || rec.rollRange.includes("23046") : rec.roomStudentCount === 29 || rec.rollRange.includes("23045"),
        );
        if (trackRecords[0]?.rollRange) {
          student.batchRollRange = trackRecords[0].rollRange;
        }
        for (const rec of trackRecords) {
          addExamToStudent(student, {
            id: makeExamId([batch, "th", rec.date, rec.startMinutes, rec.subject, student.id]),
            date: rec.date,
            dayLabel: rec.dayLabel,
            startMinutes: rec.startMinutes,
            endMinutes: rec.endMinutes,
            timeLabel: rec.timeLabel,
            subject: rec.subject,
            ...(rec.courseCode ? { courseCode: rec.courseCode } : {}),
            mode: rec.mode,
            modeLabel: rec.modeLabel,
            ...(rec.classroom ? { classroom: rec.classroom } : {}),
            rollRange: rec.rollRange,
            ...(rec.roomStudentCount ? { roomStudentCount: rec.roomStudentCount } : {}),
            sourceSheet: rec.sourceSheet,
          });
        }
        continue;
      }

      if (student.rollNumber) {
        const matched = records.filter((rec) => rollMatchesRange(student.rollNumber!, rec.rollRange));
        for (const rec of matched) {
          addExamToStudent(student, {
            id: makeExamId([batch, "th", rec.date, rec.startMinutes, rec.subject, rec.seatingBatch, student.id]),
            date: rec.date,
            dayLabel: rec.dayLabel,
            startMinutes: rec.startMinutes,
            endMinutes: rec.endMinutes,
            timeLabel: rec.timeLabel,
            subject: rec.subject,
            ...(rec.courseCode ? { courseCode: rec.courseCode } : {}),
            mode: rec.mode,
            modeLabel: rec.modeLabel,
            ...(rec.classroom ? { classroom: rec.classroom } : {}),
            seatingBatch: rec.seatingBatch,
            rollRange: rec.rollRange,
            ...(rec.roomStudentCount ? { roomStudentCount: rec.roomStudentCount } : {}),
            sourceSheet: rec.sourceSheet,
          });
        }
        for (const rec of uniqueBatchExams.values()) {
          addExamToStudent(student, {
            id: makeExamId([batch, "th", rec.date, rec.startMinutes, rec.subject, "unassigned", student.id]),
            date: rec.date,
            dayLabel: rec.dayLabel,
            startMinutes: rec.startMinutes,
            endMinutes: rec.endMinutes,
            timeLabel: rec.timeLabel,
            subject: rec.subject,
            ...(rec.courseCode ? { courseCode: rec.courseCode } : {}),
            mode: rec.mode,
            modeLabel: rec.modeLabel,
            ...(rec.classroom ? { classroom: rec.classroom } : {}),
            sourceSheet: rec.sourceSheet,
          });
        }
      } else {
        for (const rec of uniqueBatchExams.values()) {
          addExamToStudent(student, {
            id: makeExamId([batch, "th", rec.date, rec.startMinutes, rec.subject, "batch", student.id]),
            date: rec.date,
            dayLabel: rec.dayLabel,
            startMinutes: rec.startMinutes,
            endMinutes: rec.endMinutes,
            timeLabel: rec.timeLabel,
            subject: rec.subject,
            ...(rec.courseCode ? { courseCode: rec.courseCode } : {}),
            mode: rec.mode,
            modeLabel: rec.modeLabel,
            ...(rec.classroom ? { classroom: rec.classroom } : {}),
            sourceSheet: rec.sourceSheet,
          });
        }
      }
    }
  }

  const allStudents: ExamStudent[] = [];
  const allSubjects = new Set<string>();
  const allDates: string[] = [];
  let totalExams = 0;

  const batchOrder: ExamBatchId[] = ["2026-30", "2025-29", "2024-28", "2023-27"];
  const batchSummaries: ExamBatchInfo[] = [];

  for (const batch of batchOrder) {
    const list = studentsByBatch[batch];
    const studentById = new Map(list.map((s) => [s.id, s]));
    const batchSubjects = new Set<string>();
    const batchDates: string[] = [];
    let batchExamCount = 0;

    for (const student of list) {
      student.exams.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
        if (a.endMinutes !== b.endMinutes) return a.endMinutes - b.endMinutes;
        return a.subject.localeCompare(b.subject);
      });

      for (const exam of student.exams) {
        batchSubjects.add(exam.subject);
        allSubjects.add(exam.subject);
        batchDates.push(exam.date);
        allDates.push(exam.date);
        batchExamCount += 1;
        totalExams += 1;

        if (exam.teammates) {
          exam.teammates = exam.teammates.map((tm) => {
            const found = tm.studentId ? studentById.get(tm.studentId) : undefined;
            return {
              name: found?.name ?? tm.name,
              ...(found?.rollNumber ?? tm.rollNumber ? { rollNumber: found?.rollNumber ?? tm.rollNumber } : {}),
              ...(tm.studentId ? { studentId: tm.studentId } : {}),
            };
          });
        }
      }

      allStudents.push(student);
    }

    batchDates.sort();
    batchSummaries.push({
      batch,
      label: BATCH_META[batch].label,
      semester: BATCH_META[batch].semester,
      studentCount: list.length,
      examCount: batchExamCount,
      subjectCount: batchSubjects.size,
      subjects: [...batchSubjects].sort((a, b) => a.localeCompare(b)),
      dateRange: {
        start: batchDates[0] ?? "",
        end: batchDates[batchDates.length - 1] ?? "",
      },
    });
  }

  allStudents.sort((a, b) => a.name.localeCompare(b.name));
  allDates.sort();

  return {
    title: "ITM Skills University · Exam Portal",
    term: "Dec 2026 · Sprint 2",
    timezone: "Asia/Kolkata",
    // Keep empty by default so sync snapshots hash deterministically when the sheet has not changed.
    generatedAt: options?.generatedAt ?? "",
    sourceFile: sourceFileName,
    ...(options?.spreadsheetUrl ? { spreadsheetUrl: options.spreadsheetUrl } : {}),
    batches: batchSummaries,
    stats: {
      students: allStudents.length,
      exams: totalExams,
      subjects: allSubjects.size,
      dateRange: {
        start: allDates[0] ?? "",
        end: allDates[allDates.length - 1] ?? "",
      },
    },
    students: allStudents,
  };
}

/** Parses a live xlsx Buffer, enforcing the email privacy guard so hidden sheets never leak addresses. */
export async function parseExamWorkbook(
  buffer: Buffer,
  options?: { sourceFile?: string; spreadsheetUrl?: string; generatedAt?: string },
): Promise<ExamPortalDataset> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const dataset = buildExamDatasetFromWorkbook(wb, options?.sourceFile ?? "Google Sheets", {
    generatedAt: options?.generatedAt,
    spreadsheetUrl: options?.spreadsheetUrl,
  });
  const serialized = JSON.stringify(dataset);
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized)) {
    throw new Error("Privacy check failed: email address detected in parsed exam dataset.");
  }
  return dataset;
}
