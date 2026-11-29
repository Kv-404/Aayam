import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signSession, verifySession } from "../src/edge/auth.ts";
import { codeHash, generateCode } from "../src/edge/facultyCodes.ts";
import { json, makeEnv, SECRET, type TestEnv } from "./helpers/edgeEnv.ts";

const PASSWORD = "correct horse battery";
const admin = { "X-Aayam-Admin": "1" };

async function adminCookie(t: TestEnv) {
  const response = await t.call("/api/admin/login", json({ password: PASSWORD }, { "CF-Connecting-IP": "198.51.100.7" }));
  assert.equal(response.status, 200);
  return /aayam_admin=([^;]*)/.exec(response.headers.get("Set-Cookie") ?? "")![0];
}

function addFaculty(t: TestEnv, email: string, name: string, manage = 0, active = 1) {
  t.raw.prepare("INSERT INTO faculty_directory (email, faculty_name, is_active, can_manage_faculty) VALUES (?, ?, ?, ?)").run(email, name, active, manage);
}

async function createCode(t: TestEnv, name: string, cookie: string) {
  const response = await t.call("/api/admin/faculty-codes", json({ name }, { ...admin, Cookie: cookie }));
  assert.equal(response.status, 200);
  return (await response.json()) as { ok: boolean; name: string; code: string; codes: Array<Record<string, unknown>> };
}

const login = (t: TestEnv, name: string, code: string, ip = "203.0.113.1") =>
  t.call("/api/auth/code", json({ name, code }, { "CF-Connecting-IP": ip }));

const me = (t: TestEnv, token: string) => t.call("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());

describe("faculty code helpers", () => {
  it("makes six digits and keys the hash by the lowercased name", async () => {
    for (let i = 0; i < 200; i++) assert.match(generateCode(), /^\d{6}$/);
    assert.equal(await codeHash(SECRET, "VF1", "123456"), await codeHash(SECRET, "vf1", "123456"));
    assert.notEqual(await codeHash(SECRET, "VF1", "123456"), await codeHash(SECRET, "VF2", "123456"));
  });
});

describe("edge /api/auth/code", () => {
  it("signs in with the code: same response shape as Google, email empty, and /me works", async () => {
    const t = makeEnv({ ADMIN_PASSWORD: PASSWORD });
    const created = await createCode(t, "VF1", await adminCookie(t));
    assert.match(created.code, /^\d{6}$/);
    assert.equal(created.codes.length, 1);
    assert.equal("code_hash" in created.codes[0]!, false);
    const stored = t.raw.prepare("SELECT code_hash FROM faculty_codes").get() as { code_hash: string };
    assert.equal(stored.code_hash.includes(created.code), false);

    const response = await login(t, "vf1", created.code);
    assert.equal(response.status, 200);
    const body = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(body).sort(), ["canSeeAllFaculty", "email", "faculty", "ok", "token"]);
    assert.equal(body.email, "");
    assert.equal(body.faculty, "VF1");
    assert.equal(body.canSeeAllFaculty, false);
    assert.match(response.headers.get("Set-Cookie") ?? "", /^timetable_faculty_session=.+; HttpOnly; SameSite=Lax; Secure$/);
    const session = await verifySession(SECRET, String(body.token));
    assert.equal(session?.via, "code");
    assert.equal(session?.cv, 1);
    assert.deepEqual(await me(t, String(body.token)), { authenticated: true, email: "", faculty: "VF1", canSeeAllFaculty: false, canManageFaculty: false, via: "code" });
    const row = t.raw.prepare("SELECT last_login_at FROM faculty_codes").get() as { last_login_at: string | null };
    assert.ok(row.last_login_at);
  });

  it("gives one answer for a wrong code, an unknown name, and junk", async () => {
    const t = makeEnv({ ADMIN_PASSWORD: PASSWORD });
    const { code } = await createCode(t, "VF1", await adminCookie(t));
    const wrong = code === "000000" ? "000001" : "000000";
    const cases: Array<[string, string]> = [["VF1", wrong], ["VF9", code], ["VF1", "12345"], ["VF1", "abcdef"], ["", code]];
    for (const [i, [name, attempt]] of cases.entries()) {
      const response = await login(t, name, attempt, `192.0.2.${i}`);
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { ok: false, error: "That name and code do not match." });
    }
  });

  it("limits tries per IP and per name, and a sign-in clears the IP count", async () => {
    const t = makeEnv({ ADMIN_PASSWORD: PASSWORD });
    const cookie = await adminCookie(t);
    const { code } = await createCode(t, "VF1", cookie);
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 10; i++) assert.equal((await login(t, "VF2", wrong, "203.0.113.9")).status, 401);
    const blocked = await login(t, "VF1", code, "203.0.113.9");
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("Retry-After")) > 0);

    // Ten misses on one name from many addresses lock that name for the day, even with the right code.
    for (let i = 0; i < 10; i++) assert.equal((await login(t, "VF1", wrong, `198.18.0.${i}`)).status, 401);
    assert.equal((await login(t, "VF1", code, "198.18.1.1")).status, 429);
    // A reset by a manager unlocks the name.
    const reset = await createCode(t, "VF1", cookie);
    assert.equal((await login(t, "VF1", reset.code, "198.18.1.2")).status, 200);
    const left = t.raw.prepare("SELECT count(*) AS n FROM rate_limits WHERE key IN ('code:198.18.1.2', 'codename:vf1')").get() as { n: number };
    assert.equal(left.n, 0);
  });

  it("ends the session when the code is deactivated or reset", async () => {
    const t = makeEnv({ ADMIN_PASSWORD: PASSWORD });
    const cookie = await adminCookie(t);
    const first = await createCode(t, "VF1", cookie);
    const token = String(((await (await login(t, "VF1", first.code)).json()) as { token: string }).token);
    assert.equal(((await me(t, token)) as { authenticated: boolean }).authenticated, true);

    const off = await t.call("/api/admin/faculty-codes", json({ name: "vf1", deactivate: true }, { ...admin, Cookie: cookie }));
    assert.equal(off.status, 200);
    assert.equal(((await off.json()) as { codes: Array<{ active: boolean }> }).codes[0]!.active, false);
    assert.deepEqual(await me(t, token), { authenticated: false });
    assert.equal((await login(t, "VF1", first.code, "203.0.113.2")).status, 401);
    // A code device cannot register for pushes once the code is off.
    const push = await t.call("/api/push/app-register", json({ token: "ExponentPushToken[codexxxxxxx1]", role: "faculty" }, { Authorization: `Bearer ${token}` }));
    assert.equal(push.status, 401);

    const second = await createCode(t, "VF1", cookie);
    assert.deepEqual(await me(t, token), { authenticated: false });
    const fresh = String(((await (await login(t, "VF1", second.code, "203.0.113.3")).json()) as { token: string }).token);
    assert.equal((await verifySession(SECRET, fresh))?.cv, 2);
    assert.equal(((await me(t, fresh)) as { authenticated: boolean }).authenticated, true);
  });
});

describe("edge /api/admin/faculty-codes permissions", () => {
  it("allows the admin session and a Google manager, refuses everyone else", async () => {
    const t = makeEnv({ ADMIN_PASSWORD: PASSWORD });
    addFaculty(t, "manager@itm.edu", "Dr. Manager", 1);
    addFaculty(t, "teacher@itm.edu", "Teacher", 0);
    const manager = await signSession(SECRET, { email: "manager@itm.edu", faculty: "Dr. Manager", canSeeAllFaculty: false });
    const teacher = await signSession(SECRET, { email: "teacher@itm.edu", faculty: "Teacher", canSeeAllFaculty: false });
    const list = (headers: Record<string, string>) => t.call("/api/admin/faculty-codes", { headers });

    assert.equal((await list({ ...admin, Cookie: await adminCookie(t) })).status, 200);
    assert.equal((await list({ ...admin, Authorization: `Bearer ${manager}` })).status, 200);
    assert.equal((await list({ ...admin, Cookie: `timetable_faculty_session=${encodeURIComponent(manager)}` })).status, 200);
    assert.deepEqual(await (await me(t, manager)), { authenticated: true, email: "manager@itm.edu", faculty: "Dr. Manager", canSeeAllFaculty: false, canManageFaculty: true, via: "google" });
    const created = await t.call("/api/admin/faculty-codes", json({ name: "VF3" }, { ...admin, Authorization: `Bearer ${manager}` }));
    assert.equal(created.status, 200);

    assert.equal((await list({ ...admin, Authorization: `Bearer ${teacher}` })).status, 403);
    assert.equal((await list({ Authorization: `Bearer ${manager}` })).status, 401);
    assert.equal((await list(admin)).status, 401);
    // A code session never manages codes, and a code user's session cannot be forged into one.
    const { code } = (await created.json()) as { code: string };
    const codeToken = String(((await (await login(t, "VF3", code)).json()) as { token: string }).token);
    assert.equal((await list({ ...admin, Authorization: `Bearer ${codeToken}` })).status, 403);
    // The flag is read from D1 on every call.
    t.raw.prepare("UPDATE faculty_directory SET can_manage_faculty = 0 WHERE email = 'manager@itm.edu'").run();
    assert.equal((await list({ ...admin, Authorization: `Bearer ${manager}` })).status, 403);
    t.raw.prepare("UPDATE faculty_directory SET can_manage_faculty = 1, is_active = 0 WHERE email = 'manager@itm.edu'").run();
    assert.equal((await list({ ...admin, Authorization: `Bearer ${manager}` })).status, 401);
  });

  it("needs a name", async () => {
    const t = makeEnv({ ADMIN_PASSWORD: PASSWORD });
    const response = await t.call("/api/admin/faculty-codes", json({ name: "  " }, { ...admin, Cookie: await adminCookie(t) }));
    assert.equal(response.status, 400);
  });
});
