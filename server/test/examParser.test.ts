import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import {
  buildExamBatch,
  buildExamIndex,
  parseExamTimeRange,
  rollMatchesRange,
  searchExamStudents,
  type ExamBatchResponse,
  type ExamIndexResponse,
  type ExamPortalDataset,
} from "../../shared/exams.ts";
import { COHORT_TEMPLATES, getConfig, type AppConfig } from "../src/config.ts";
import { sqliteDb } from "../src/d1/sqlite.ts";
import { signSession } from "../src/edge/auth.ts";
import { openWorkingDb, runJob } from "../src/job/pipeline.ts";
import { parseExamWorkbook } from "../src/services/examParser.ts";
import { makeEnv, SECRET, stubFetch } from "./helpers/edgeEnv.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXAM_JSON_PATH = path.resolve(__dirname, "../../client/src/data/exams.json");
const TIMETABLE_FIXTURE_PATH = path.resolve(__dirname, "../fixtures/cohort-week.xlsx");

async function buildSyntheticExamWorkbook({ injectEmail = false }: { injectEmail?: boolean } = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const dataWs = wb.addWorksheet("Data", { state: "hidden" });
  dataWs.addRow(["150096725001", "", "Aarav Sharma"]);

  const vivaWs = wb.addWorksheet("2025-29SEM3S2", { state: "visible" });
  vivaWs.addRow(["Day 1 - 8th Dec 2026"]);
  vivaWs.addRow(["", "Venue", "Classroom 101"]);
  vivaWs.addRow(["Slot", "Time", "Panel 1 (Prof. Rao) - DBMS"]);
  vivaWs.addRow(["1", "10:00 AM - 10:30 AM", "Aarav Sharma"]);

  const thWs = wb.addWorksheet("2025-29SEM2S2-TH", { state: "visible" });
  thWs.addRow(["Date", "Code", "Subject", "Mode", "Time", "Roll Range", "Count", "Room"]);
  thWs.addRow([
    "07/12/2026",
    "CS101",
    injectEmail ? "leak@isu.ac.in" : "Linear Algebra",
    "Theory",
    "10:00 AM - 12:00 PM",
    "150096725001 to 150096725001",
    "1",
    "206",
  ]);

  const raw = await wb.xlsx.writeBuffer();
  return Buffer.from(raw);
}

describe("exam schedule helpers", () => {
  it("parses standard, en-dash, no-space, and 11:30 PM -> AM typo time ranges", () => {
    assert.deepEqual(parseExamTimeRange("10:00 AM –10:30 AM"), {
      startMinutes: 600,
      endMinutes: 630,
      timeLabel: "10:00 AM – 10:30 AM",
    });

    assert.deepEqual(parseExamTimeRange("12:30PM - 1:00 PM"), {
      startMinutes: 750,
      endMinutes: 780,
      timeLabel: "12:30 PM – 1:00 PM",
    });

    assert.deepEqual(parseExamTimeRange("1:00 PM - 1:30PM"), {
      startMinutes: 780,
      endMinutes: 810,
      timeLabel: "1:00 PM – 1:30 PM",
    });

    // Critical fix for 2024-28SEM5S2-TH row 11-18 typo
    assert.deepEqual(parseExamTimeRange("11:30 PM - 12:00PM"), {
      startMinutes: 690,
      endMinutes: 720,
      timeLabel: "11:30 AM – 12:00 PM",
    });
  });

  it("matches inclusive roll ranges, comma-newline lists, and trailing commas", () => {
    const complexRange = "150096725109 to 150096725138,150096726013,\n150096726017,";
    assert.equal(rollMatchesRange("150096725109", complexRange), true);
    assert.equal(rollMatchesRange("150096725120", complexRange), true);
    assert.equal(rollMatchesRange("150096725138", complexRange), true);
    assert.equal(rollMatchesRange("150096726013", complexRange), true);
    assert.equal(rollMatchesRange("150096726017", complexRange), true);
    assert.equal(rollMatchesRange("150096725139", complexRange), false);

    assert.equal(rollMatchesRange("150096724045", "150096724027 to 150096724056"), true);
    assert.equal(rollMatchesRange("150096723010", "150096723002 -  150096723045"), true);
  });
});

describe("generated exams.json dataset", () => {
  const raw = fs.readFileSync(EXAM_JSON_PATH, "utf8");
  const dataset = JSON.parse(raw) as ExamPortalDataset;

  it("contains all 4 batches, ~580+ students, zero emails, and zero duplicate slots per student", () => {
    assert.equal(dataset.batches.length, 4);
    assert.ok(dataset.stats.students >= 580 && dataset.stats.students <= 610, `Unexpected student count: ${dataset.stats.students}`);
    assert.equal(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(raw), false, "Dataset must never contain email addresses");

    for (const student of dataset.students) {
      const seen = new Set<string>();
      for (const exam of student.exams) {
        assert.ok(exam.startMinutes < exam.endMinutes, `Invalid time range for ${student.name}: ${exam.timeLabel}`);
        const key = `${exam.date}|${exam.startMinutes}|${exam.subject.toLowerCase()}|${exam.mode}`;
        assert.equal(seen.has(key), false, `Duplicate exam slot for ${student.name}: ${key}`);
        seen.add(key);
      }
    }
  });

  it("correctly parses Neel Prabir Singh (2025-29), Prem Thakare (2023-27 AIDS), Srivathsav Kyatham (2023-27 Cyber), Vivek Prasad Addagatla (2024-28), and Khushboo Khanna & Baljeetkaur (2026-30)", () => {
    const neel = searchExamStudents(dataset.students, "Neel Prabir", "2025-29")[0];
    assert.ok(neel);
    assert.equal(neel.rollNumber, "150096725058");
    assert.equal(neel.exams.length, 8);
    assert.equal(neel.exams.filter((e) => e.mode === "viva").length, 4);
    assert.equal(neel.exams.filter((e) => e.mode === "theory" || e.mode === "theory_mcq").length, 4);

    const prem = searchExamStudents(dataset.students, "Prem Thakare", "2023-27")[0];
    assert.ok(prem);
    assert.equal(prem.track, "AIDS");
    assert.equal(prem.exams.length, 9);
    assert.equal(prem.exams.filter((e) => e.mode === "viva").length, 3);
    assert.equal(prem.exams.filter((e) => e.mode === "theory").length, 6);

    const srivathsav = searchExamStudents(dataset.students, "Srivathsav", "2023-27")[0];
    assert.ok(srivathsav);
    assert.equal(srivathsav.track, "Cyber Security");
    assert.equal(srivathsav.exams.length, 9);
    const cyberViva = srivathsav.exams.find((e) => e.mode === "viva");
    assert.equal(cyberViva?.groupNo, "Team A");
    assert.ok((cyberViva?.teammates?.length ?? 0) >= 4);

    const vivek = searchExamStudents(dataset.students, "Vivek Prasad", "2024-28")[0];
    assert.ok(vivek);
    assert.equal(vivek.rollNumber, "150096724070");
    assert.equal(vivek.exams.length, 6);
    const dsaTheory = vivek.exams.find((e) => e.subject.includes("Data Structures") && e.mode === "theory");
    assert.equal(dsaTheory?.timeLabel, "11:30 AM – 12:00 PM");

    const khushboo = searchExamStudents(dataset.students, "Khushboo", "2026-30")[0];
    assert.ok(khushboo);
    assert.equal(khushboo.rollNumber, "150096726041");
    assert.equal(khushboo.exams.length, 7);
    const iotExam = khushboo.exams.find((e) => e.mode === "iot");
    assert.equal(iotExam?.groupNo, "JS 1");
    assert.ok((iotExam?.teammates?.length ?? 0) === 3);

    const baljeet = searchExamStudents(dataset.students, "150096726173", "2026-30")[0];
    assert.ok(baljeet);
    assert.equal(baljeet.exams.length, 7);
  });
});

describe("live exam workbook parsing and snapshots", () => {
  it("parses xlsx deterministically with email privacy guard", async () => {
    const cleanBuf = await buildSyntheticExamWorkbook();
    const a = await parseExamWorkbook(cleanBuf, {
      sourceFile: "Live Test Sheet",
      spreadsheetUrl: "https://docs.google.com/spreadsheets/d/1ExamTestSheet00000000000000000000001/edit",
    });
    const b = await parseExamWorkbook(cleanBuf, {
      sourceFile: "Live Test Sheet",
      spreadsheetUrl: "https://docs.google.com/spreadsheets/d/1ExamTestSheet00000000000000000000001/edit",
    });
    assert.equal(a.generatedAt, "");
    assert.deepEqual(a, b);
    assert.equal(a.stats.students, 1);
    assert.equal(a.students[0]?.name, "Aarav Sharma");
    assert.equal(a.students[0]?.exams.length, 2);
    assert.ok(a.students[0]?.exams.some((e) => e.subject === "Linear Algebra"));
    assert.ok(a.students[0]?.exams.some((e) => e.subject === "DBMS"));

    const dirtyBuf = await buildSyntheticExamWorkbook({ injectEmail: true });
    await assert.rejects(() => parseExamWorkbook(dirtyBuf), /email address detected/i);
  });

  it("syncs exam snapshots in runJob, skips unchanged writes, and preserves snapshots on download failure", async () => {
    const d1 = sqliteDb();
    d1.raw.exec("DELETE FROM timetable_sheet_links WHERE batch <> '2025-29'");
    d1.raw
      .prepare(
        "INSERT OR REPLACE INTO timetable_sheet_links (course, batch, spreadsheet_id, updated_at) VALUES ('Exams', 'current', '1ExamTestSheet00000000000000000000001', '2026-12-04T00:00:00.000Z')",
      )
      .run();

    const timetableBuf = fs.readFileSync(TIMETABLE_FIXTURE_PATH);
    let examBuf: Buffer | null = await buildSyntheticExamWorkbook();
    let clock = new Date("2026-12-04T06:00:00Z");
    const workingDb = openWorkingDb(null);
    const config: AppConfig = { ...getConfig(), spreadsheetTitle: "Fixture" };

    const run = () =>
      runJob({
        sql: d1,
        databaseKey: "test",
        config,
        dataDir: null,
        workingDb,
        now: () => clock,
        log: () => undefined,
        download: async () => timetableBuf,
        downloadExam: async () => {
          if (!examBuf) throw new Error("Google Sheets exam export failed (503).");
          return examBuf;
        },
      });

    const first = await run();
    assert.equal(first.ok, true, first.error ?? "");

    const indexRow = (
      await d1.all<{ body: string; updated_at: string }>("SELECT body, updated_at FROM snapshots WHERE key = 'exams:index'")
    )[0];
    const batchRow = (
      await d1.all<{ body: string; updated_at: string }>("SELECT body, updated_at FROM snapshots WHERE key = 'exams:b:2025-29'")
    )[0];
    assert.ok(indexRow?.body);
    assert.ok(batchRow?.body);
    const indexJson = JSON.parse(indexRow.body) as ExamIndexResponse;
    assert.equal(indexJson.directory[0]?.id, "2025-29-150096725001");
    assert.equal(indexJson.directory[0]?.examCount, 2);

    // Second run with identical workbooks should not rewrite exam snapshots
    clock = new Date("2026-12-04T06:10:00Z");
    const second = await run();
    assert.equal(second.ok, true, second.error ?? "");
    const indexRowAfterUnchanged = (
      await d1.all<{ updated_at: string }>("SELECT updated_at FROM snapshots WHERE key = 'exams:index'")
    )[0];
    assert.equal(indexRowAfterUnchanged?.updated_at, indexRow.updated_at);

    // Transient exam sheet failure preserves existing exams:* snapshots
    examBuf = null;
    clock = new Date("2026-12-04T06:20:00Z");
    const third = await run();
    assert.equal(third.ok, true, third.error ?? "");
    const preserved = await d1.all<{ key: string }>("SELECT key FROM snapshots WHERE key LIKE 'exams:%'");
    assert.ok(preserved.some((r) => r.key === "exams:index"));
    assert.ok(preserved.some((r) => r.key === "exams:b:2025-29"));
  });
});

describe("edge /api/exams and admin exam sheet link", () => {
  let restoreFetch: (() => void) | undefined;
  afterEach(() => {
    restoreFetch?.();
    restoreFetch = undefined;
  });

  it("serves index and batch exam snapshots with 503 empty, ETag 304, and 400/404 validation", async () => {
    const t = makeEnv();

    const emptyRes = await t.call("/api/exams");
    assert.equal(emptyRes.status, 503);

    const parsed = await parseExamWorkbook(await buildSyntheticExamWorkbook(), {
      spreadsheetUrl: "https://docs.google.com/spreadsheets/d/1ExamTestSheet00000000000000000000001/edit",
    });
    const indexBody = JSON.stringify(buildExamIndex(parsed));
    const batchBody = JSON.stringify(buildExamBatch(parsed, "2025-29"));

    t.put("exams:index", indexBody, "2026-12-04T06:00:00.000Z");
    t.put("exams:b:2025-29", batchBody, "2026-12-04T06:00:00.000Z");

    const res = await t.call("/api/exams");
    assert.equal(res.status, 200);
    const etag = res.headers.get("ETag");
    assert.ok(etag);
    const payload = (await res.json()) as ExamIndexResponse;
    assert.equal(payload.syncedAt, "2026-12-04T06:00:00.000Z");
    assert.equal(payload.directory[0]?.name, "Aarav Sharma");

    const notModified = await t.call("/api/exams", { headers: { "If-None-Match": etag } });
    assert.equal(notModified.status, 304);

    const batchRes = await t.call("/api/exams?batch=2025-29");
    assert.equal(batchRes.status, 200);
    const batchEtag = batchRes.headers.get("ETag");
    assert.ok(batchEtag);
    const batchPayload = (await batchRes.json()) as ExamBatchResponse;
    assert.equal(batchPayload.syncedAt, "2026-12-04T06:00:00.000Z");
    assert.ok(batchPayload.students[0]?.exams.some((e) => e.subject === "Linear Algebra"));

    const batch304 = await t.call("/api/exams?batch=2025-29", { headers: { "If-None-Match": batchEtag } });
    assert.equal(batch304.status, 304);

    const badBatch = await t.call("/api/exams?batch=invalid");
    assert.equal(badBatch.status, 400);

    const missingBatch = await t.call("/api/exams?batch=2024-28");
    assert.equal(missingBatch.status, 404);
  });

  it("exposes examSheetUrl in /api/admin/session and updates Exams/current via POST /api/admin/sheets", async () => {
    const t = makeEnv();
    t.raw.prepare("INSERT INTO faculty_directory (email, faculty_name, is_active, can_manage_faculty) VALUES (?, ?, 1, 1)").run(
      "admin@itm.edu",
      "Dr. Admin",
    );
    const token = await signSession(SECRET, { email: "admin@itm.edu", faculty: "Dr. Admin", canSeeAllFaculty: false });
    const headers = {
      "X-Aayam-Admin": "1",
      Cookie: `timetable_faculty_session=${encodeURIComponent(token)}`,
      "Content-Type": "application/json",
    };

    const sessRes = await t.call("/api/admin/session", { headers });
    assert.equal(sessRes.status, 200);
    const sess = (await sessRes.json()) as {
      signedIn: boolean;
      sheets: unknown[];
      examSheetUrl: string;
    };
    assert.equal(sess.signedIn, true);
    assert.equal(sess.sheets.length, COHORT_TEMPLATES.length);
    assert.ok(sess.examSheetUrl.includes("1G3LRmkNLS1HH7zflsoxBdFlVwnXZkPWr637v9hz4WHQ"));

    const fetched = stubFetch(() => new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { status: 200 }));
    restoreFetch = fetched.restore;

    const newSheetId = "1NewExamOverrideSheetId000000000000001";
    const postRes = await t.call("/api/admin/sheets", {
      method: "POST",
      headers,
      body: JSON.stringify({
        course: "Exams",
        batch: "current",
        url: `https://docs.google.com/spreadsheets/d/${newSheetId}/edit`,
      }),
    });
    assert.equal(postRes.status, 200);
    const postBody = (await postRes.json()) as { ok: boolean; examSheetUrl: string; syncing: boolean };
    assert.equal(postBody.ok, true);
    assert.equal(postBody.syncing, true);
    assert.ok(postBody.examSheetUrl.includes(newSheetId));

    const updated = t.raw
      .prepare("SELECT spreadsheet_id FROM timetable_sheet_links WHERE course = 'Exams' AND batch = 'current'")
      .get() as { spreadsheet_id: string } | undefined;
    assert.equal(updated?.spreadsheet_id, newSheetId);
  });
});
