import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { COHORT_TEMPLATES } from "../src/config.ts";
import { acceptSpreadsheetId } from "../src/edge/admin.ts";
import { signSession } from "../src/edge/auth.ts";
import { json, makeEnv, SECRET, stubFetch, type TestEnv } from "./helpers/edgeEnv.ts";

const SHEET = "1AdminOverrideSheetIdForTests00000000001";
const admin = { "X-Aayam-Admin": "1" };

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith(".ts") ? [full] : [];
  });
}

function addFaculty(t: TestEnv, email: string, name: string, manage: number) {
  t.raw.prepare("INSERT INTO faculty_directory (email, faculty_name, is_active, can_manage_faculty) VALUES (?, ?, 1, ?)").run(email, name, manage);
}

/** A Google faculty session cookie for someone with `can_manage_faculty = 1`. */
async function signedIn(t: TestEnv, email = "admin@itm.edu") {
  addFaculty(t, email, "Dr. Admin", 1);
  const token = await signSession(SECRET, { email, faculty: "Dr. Admin", canSeeAllFaculty: false });
  return `timetable_faculty_session=${encodeURIComponent(token)}`;
}

const session = (t: TestEnv, cookie?: string) =>
  t.call("/api/admin/session", { headers: cookie ? { ...admin, Cookie: cookie } : admin }).then((r) => r.json());

describe("edge worker source", () => {
  it("keeps the Worker free of node: imports", () => {
    const root = path.resolve(import.meta.dirname, "../src/edge");
    for (const file of sourceFiles(root)) {
      assert.doesNotMatch(fs.readFileSync(file, "utf8"), /from\s+["']node:/, file);
    }
  });
});

describe("edge admin session", () => {
  it("reports sheets and notices to a Google admin only", async () => {
    const t = makeEnv();
    assert.deepEqual(await session(t), { signedIn: false });
    const cookie = await signedIn(t);
    const body = (await session(t, cookie)) as {
      signedIn: boolean;
      sheets: Array<{ course: string; batch: string; spreadsheetUrl: string }>;
      notices: unknown[];
    };
    assert.equal(body.signedIn, true);
    assert.equal(body.sheets.length, COHORT_TEMPLATES.length);
    // The seed migration stores every batch's workbook in D1.
    assert.equal(body.sheets[0]!.spreadsheetUrl, "https://docs.google.com/spreadsheets/d/1o_sNayHt8v4WlyZUVcmPWhyjNQ6i8ONuX2zMo5czg0w/edit");
    t.raw.prepare("DELETE FROM timetable_sheet_links WHERE batch = ?").run(COHORT_TEMPLATES[0]!.batch);
    const after = (await session(t, cookie)) as typeof body;
    assert.equal(after.sheets[0]!.spreadsheetUrl, "");
    assert.deepEqual(body.notices, []);
  });

  it("refuses a teacher without the flag, a code session, and reads the flag each call", async () => {
    const t = makeEnv();
    addFaculty(t, "teacher@itm.edu", "Teacher", 0);
    const teacher = await signSession(SECRET, { email: "teacher@itm.edu", faculty: "Teacher", canSeeAllFaculty: false });
    assert.deepEqual(await (await t.call("/api/admin/session", { headers: { ...admin, Authorization: `Bearer ${teacher}` } })).json(), { signedIn: false });
    const forged = await signSession(SECRET, { email: "", faculty: "Dr. Admin", canSeeAllFaculty: false, via: "code", cv: 1 });
    assert.deepEqual(await (await t.call("/api/admin/session", { headers: { ...admin, Authorization: `Bearer ${forged}` } })).json(), { signedIn: false });
    const cookie = await signedIn(t);
    assert.equal(((await session(t, cookie)) as { signedIn: boolean }).signedIn, true);
    t.raw.prepare("UPDATE faculty_directory SET can_manage_faculty = 0 WHERE email = 'admin@itm.edu'").run();
    assert.deepEqual(await session(t, cookie), { signedIn: false });
  });

  it("has no password routes", async () => {
    const t = makeEnv();
    for (const route of ["/api/admin/login", "/api/admin/logout", "/api/admin/password"]) {
      assert.equal((await t.call(route, json({ password: "x" }, admin))).status, 404);
    }
  });

  it("needs the admin header and a session for changes", async () => {
    const t = makeEnv();
    const cookie = await signedIn(t);
    const noHeader = await t.call("/api/admin/notices", json({ title: "x", body: "y" }, { Cookie: cookie }));
    assert.equal(noHeader.status, 401);
    assert.deepEqual(await noHeader.json(), { ok: false, error: "Sign in again." });
    const noCookie = await t.call("/api/admin/notices", json({ title: "x", body: "y" }, admin));
    assert.equal(noCookie.status, 401);
  });
});

describe("edge admin sheets", () => {
  let stub: ReturnType<typeof stubFetch> | undefined;
  afterEach(() => stub?.restore());

  const save = (t: TestEnv, cookie: string, url: string, batch = "2025-29") =>
    t.call("/api/admin/sheets", json({ course: "BTech", batch, url }, { ...admin, Cookie: cookie }));

  it("accepts only Google Sheet links or ids", () => {
    assert.equal(acceptSpreadsheetId(`https://docs.google.com/spreadsheets/d/${SHEET}/edit#gid=0`), SHEET);
    assert.equal(acceptSpreadsheetId(SHEET), SHEET);
    assert.equal(acceptSpreadsheetId("javascript:alert(1)"), null);
    assert.equal(acceptSpreadsheetId("short"), null);
  });

  it("stores a readable sheet and asks the job to sync", async () => {
    const t = makeEnv({ GITHUB_TOKEN: "gh-token" });
    const cookie = await signedIn(t);
    stub = stubFetch((url) => {
      if (url.startsWith("https://docs.google.com/")) {
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), { status: 200 });
      }
      return new Response(null, { status: 204 });
    });
    const response = await save(t, cookie, `https://docs.google.com/spreadsheets/d/${SHEET}/edit`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; syncing: boolean; sheets: Array<{ batch: string; spreadsheetUrl: string }> };
    assert.equal(body.ok, true);
    assert.equal(body.syncing, true);
    assert.equal(body.sheets.find((sheet) => sheet.batch === "2025-29")?.spreadsheetUrl, `https://docs.google.com/spreadsheets/d/${SHEET}/edit`);
    assert.equal(stub.calls[0]!.url, `https://docs.google.com/spreadsheets/d/${SHEET}/export?format=xlsx`);
    const row = t.raw.prepare("SELECT course, batch, spreadsheet_id FROM timetable_sheet_links WHERE batch = '2025-29'").get() as Record<string, string>;
    assert.deepEqual({ ...row }, { course: "BTech", batch: "2025-29", spreadsheet_id: SHEET });
    const state = t.raw.prepare("SELECT requested_at, request_reason, dispatched_at FROM job_state").get() as Record<string, string | null>;
    assert.equal(state.request_reason, "sheet");
    assert.ok(state.requested_at && state.dispatched_at);
    const dispatch = stub.calls.find((call) => call.url.startsWith("https://api.github.com/"));
    assert.deepEqual(JSON.parse(String(dispatch?.init?.body)), { ref: "main", inputs: { reason: "sheet" } });
  });

  it("keeps nothing when the export is a sign-in page or an error", async () => {
    const t = makeEnv();
    const cookie = await signedIn(t);
    stub = stubFetch(() => new Response("<!doctype html><html>Sign in</html>", { status: 200, headers: { "Content-Type": "text/html" } }));
    const html = await save(t, cookie, SHEET);
    assert.equal(html.status, 400);
    assert.deepEqual(await html.json(), {
      ok: false,
      error: "The spreadsheet export was not an Excel file. Share the sheet as “Anyone with the link can view”.",
    });
    stub.restore();
    stub = stubFetch(() => new Response("gone", { status: 404 }));
    const missing = await save(t, cookie, SHEET);
    assert.equal(missing.status, 400);
    assert.match(((await missing.json()) as { error: string }).error, /^Google Sheets export failed \(404\)/);
    assert.equal((t.raw.prepare("SELECT count(*) AS n FROM timetable_sheet_links WHERE spreadsheet_id = ?").get(SHEET) as { n: number }).n, 0);
    assert.equal((t.raw.prepare("SELECT requested_at FROM job_state").get() as { requested_at: string | null }).requested_at, null);
  });

  it("refuses an unknown batch or a link that is not a sheet", async () => {
    const t = makeEnv();
    const cookie = await signedIn(t);
    stub = stubFetch(() => new Response(new Uint8Array([0x50, 0x4b])));
    for (const response of [await save(t, cookie, SHEET, "1999-03"), await save(t, cookie, "https://example.com/x")]) {
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { ok: false, error: "Paste a Google Sheet link for one of the batches." });
    }
    assert.equal(stub.calls.length, 0);
  });
});

describe("edge admin notices", () => {
  let stub: ReturnType<typeof stubFetch> | undefined;
  afterEach(() => stub?.restore());

  const send = (t: TestEnv, cookie: string, body: Record<string, unknown>) => t.call("/api/admin/notices", json(body, { ...admin, Cookie: cookie }));

  it("queues a notice for the job to push and asks for a sync", async () => {
    stub = stubFetch(() => new Response(null, { status: 204 }));
    const t = makeEnv({ GITHUB_TOKEN: "gh-token" });
    const cookie = await signedIn(t);
    const response = await send(t, cookie, { title: "Room change", body: "Lab  moved\nto 204", course: "BTech", batch: "2025-29" });
    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; delivered: number; queued: boolean; notices: Array<Record<string, unknown>> };
    assert.equal(body.ok, true);
    assert.equal(body.delivered, 0);
    assert.equal(body.queued, true);
    assert.equal(body.notices.length, 1);
    assert.deepEqual(Object.keys(body.notices[0]!).sort(), ["batch", "body", "course", "createdAt", "expiresAt", "id", "pushedAt", "title", "updatedAt"]);
    assert.equal(body.notices[0]!.body, "Lab moved to 204");
    const row = t.raw.prepare("SELECT course, batch, pushed_at FROM student_notices").get() as Record<string, string | null>;
    assert.deepEqual({ ...row }, { course: "BTech", batch: "2025-29", pushed_at: null });
    assert.equal(stub.calls.length, 1);
    assert.deepEqual(JSON.parse(String(stub.calls[0]!.init?.body)), { ref: "main", inputs: { reason: "push" } });
    const state = t.raw.prepare("SELECT request_reason FROM job_state").get() as { request_reason: string };
    assert.equal(state.request_reason, "push");

    // Within the minute, a second notice is stored and recorded but GitHub is not asked again.
    assert.equal((await send(t, cookie, { title: "Everyone", body: "Hello" })).status, 200);
    assert.equal(stub.calls.length, 1);
    const all = (t.raw.prepare("SELECT course, batch FROM student_notices WHERE title = 'Everyone'").get()) as Record<string, string | null>;
    assert.deepEqual({ ...all }, { course: null, batch: null });
  });

  it("accepts a course-wide notice and refuses an unknown audience or an empty message", async () => {
    const t = makeEnv();
    const cookie = await signedIn(t);
    assert.equal((await send(t, cookie, { title: "MCA", body: "All MCA", course: "MCA" })).status, 200);
    const bad: Array<Record<string, string>> = [
      { title: "x", body: "y", course: "BTech", batch: "1999-03" },
      { title: "x", body: "y", batch: "2025-29" },
      { title: "", body: "y" },
      { title: "x", body: "   " },
    ];
    for (const body of bad) {
      const response = await send(t, cookie, body);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { ok: false, error: "Write a title, a message, and who should see it." });
    }
  });

  it("edits a notice, pushes it again only when asked, and deletes it", async () => {
    const t = makeEnv();
    const cookie = await signedIn(t);
    await send(t, cookie, { title: "Test", body: "One", expiresInDays: 7 });
    const id = (t.raw.prepare("SELECT id FROM student_notices").get() as { id: string }).id;
    const days = (t.raw.prepare("SELECT expires_at, created_at FROM student_notices").get() as { expires_at: string; created_at: string });
    assert.equal(Math.round((Date.parse(days.expires_at) - Date.parse(days.created_at)) / 86_400_000), 7);
    t.raw.prepare("UPDATE student_notices SET pushed_at = '2026-01-01T00:00:00.000Z'").run();

    const quiet = (await (await send(t, cookie, { id, title: "Test", body: "Two" })).json()) as { queued: boolean };
    assert.equal(quiet.queued, false);
    let row = t.raw.prepare("SELECT body, pushed_at, updated_at FROM student_notices").get() as Record<string, string | null>;
    assert.equal(row.body, "Two");
    assert.notEqual(row.pushed_at, null);

    const loud = (await (await send(t, cookie, { id, title: "Test", body: "Three", push: true })).json()) as { queued: boolean };
    assert.equal(loud.queued, true);
    row = t.raw.prepare("SELECT body, pushed_at FROM student_notices").get() as Record<string, string | null>;
    assert.deepEqual({ ...row }, { body: "Three", pushed_at: null });

    assert.equal((await send(t, cookie, { id, delete: true })).status, 200);
    assert.equal((t.raw.prepare("SELECT COUNT(*) AS n FROM student_notices").get() as { n: number }).n, 0);
  });

  it("turns exam mode on and off for admins only", async () => {
    const t = makeEnv();
    const cookie = await signedIn(t);
    const toggle = (examMode: unknown, headers: Record<string, string> = { ...admin, Cookie: cookie }) =>
      t.call("/api/admin/settings", json({ examMode }, headers));
    assert.equal((await toggle(true, admin)).status, 401);
    assert.equal((await toggle("yes")).status, 400);
    assert.equal((await toggle(true)).status, 200);
    assert.equal(((await session(t, cookie)) as { examMode: boolean }).examMode, true);
    assert.equal((await toggle(false)).status, 200);
    assert.equal((t.raw.prepare("SELECT value FROM app_settings WHERE key = 'exam_mode'").get() as { value: string }).value, "0");
  });
});

describe("edge web push", () => {
  it("makes one VAPID key pair and serves only the public half", async () => {
    const t = makeEnv();
    const first = (await (await t.call("/api/push/public-key")).json()) as { publicKey: string };
    assert.match(first.publicKey, /^[A-Za-z0-9_-]{87}$/);
    const second = (await (await t.call("/api/push/public-key")).json()) as { publicKey: string };
    assert.equal(second.publicKey, first.publicKey);
    const row = t.raw.prepare("SELECT private_key FROM push_vapid").get() as { private_key: string };
    assert.match(row.private_key, /^[A-Za-z0-9_-]{43}$/);
  });

  it("serves an existing key as is", async () => {
    const t = makeEnv();
    t.raw.prepare("INSERT INTO push_vapid (id, public_key, private_key) VALUES (1, 'pub', 'priv')").run();
    assert.deepEqual(await (await t.call("/api/push/public-key")).json(), { publicKey: "pub" });
  });

  it("saves and updates a subscription, and refuses a non-https endpoint", async () => {
    const t = makeEnv();
    const subscribe = (body: Record<string, unknown>) => t.call("/api/push/subscribe", json(body));
    const sub = { endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" }, course: "BTech", batch: "2025-29", division: "Sam Altman 2025" };
    assert.deepEqual(await (await subscribe(sub)).json(), { ok: true });
    assert.deepEqual(await (await subscribe({ ...sub, batch: "2024-28" })).json(), { ok: true });
    const rows = t.raw.prepare("SELECT endpoint, batch FROM push_subscriptions").all() as Array<Record<string, string>>;
    assert.deepEqual(rows.map((row) => ({ ...row })), [{ endpoint: "https://push.example/abc", batch: "2024-28" }]);
    const bad = await subscribe({ ...sub, endpoint: "http://push.example/abc" });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { ok: false });
    assert.equal((await subscribe({ endpoint: "https://push.example/x" })).status, 400);
  });
});
