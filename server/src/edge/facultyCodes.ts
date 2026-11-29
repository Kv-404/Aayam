import type { SqlDb } from "../d1/sql.ts";
import { adminSessionValid, adminToken } from "./admin.ts";
import { activeFaculty, FACULTY_COOKIE, SESSION_SECONDS, signSession } from "./auth.ts";
import { bytesToBase64Url, hmacSha256, timingSafeEqual, utf8 } from "./crypto.ts";
import { authSecret, type Ctx } from "./env.ts";
import { clientIp, cookie, errorJson, field, json, readJson } from "./http.ts";
import { checkRate, recordFailure } from "./rateLimit.ts";

/**
 * Visiting faculty sign in with their sheet name and a permanent 6-digit code. The code is stored only as
 * HMAC-SHA256(AUTH_SECRET, "code:" + lower(name) + ":" + code). An admin, or a Google faculty whose
 * `faculty_directory.can_manage_faculty` is 1, creates, resets, and deactivates codes.
 */

const IP_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 };
const NAME_LIMIT = { max: 10, windowMs: 24 * 60 * 60 * 1000 };
const REFUSED = "That name and code do not match.";
const CODE_SPACE = 1_000_000;
// Largest multiple of 10^6 below 2^32: values at or above it are drawn again, so every code is equally likely.
const CODE_CEILING = Math.floor(0x1_0000_0000 / CODE_SPACE) * CODE_SPACE;

export function cleanFacultyName(value: unknown) {
  return field(value, 80).replace(/\s+/g, " ");
}

export async function codeHash(secret: string, name: string, code: string) {
  return bytesToBase64Url(await hmacSha256(secret, utf8(`code:${name.toLowerCase()}:${code}`)));
}

/** Uniform over 000000–999999. */
export function generateCode() {
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0]!;
    if (value < CODE_CEILING) return String(value % CODE_SPACE).padStart(6, "0");
  }
}

interface CodeRow {
  faculty_name: string;
  code_hash: string;
  version: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

async function listCodes(db: SqlDb) {
  const rows = await db.all<Omit<CodeRow, "code_hash">>(
    "SELECT faculty_name, version, is_active, created_at, updated_at, last_login_at FROM faculty_codes ORDER BY faculty_name COLLATE NOCASE",
  );
  return rows.map((row) => ({
    name: row.faculty_name,
    active: Boolean(row.is_active),
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  }));
}

/** `POST /api/auth/code` `{ name, code }`. Same session and response shape as `/api/auth/google`, with `email: ""`. */
export async function authCode(ctx: Ctx) {
  const body = await readJson(ctx.request);
  const name = cleanFacultyName(body.name);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const ipKey = `code:${clientIp(ctx.request)}`;
  const nameKey = `codename:${name.toLowerCase()}`;
  const [byIp, byName] = await Promise.all([checkRate(ctx.db, ipKey, IP_LIMIT), name ? checkRate(ctx.db, nameKey, NAME_LIMIT) : null]);
  const limited = byIp.limited ? byIp : byName?.limited ? byName : null;
  if (limited) {
    return errorJson(429, `Too many sign-in attempts. Try again in ${limited.retryAfterSeconds} seconds.`, {
      "Retry-After": String(limited.retryAfterSeconds),
    });
  }
  const secret = authSecret(ctx.env);
  if (!secret) return errorJson(503, "Sign-in is unavailable right now.");

  const [row] = name
    ? await ctx.db.all<Pick<CodeRow, "faculty_name" | "code_hash" | "version" | "is_active">>(
        "SELECT faculty_name, code_hash, version, is_active FROM faculty_codes WHERE faculty_name = ?",
        [name],
      )
    : [];
  // A digest is computed for a missing name too, so a wrong name is not faster than a wrong code.
  const actual = await codeHash(secret, name, /^\d{6}$/.test(code) ? code : "x");
  const matches = Boolean(row) && Boolean(row!.is_active) && /^\d{6}$/.test(code) && timingSafeEqual(utf8(actual), utf8(row!.code_hash));
  if (!matches || !row) {
    await recordFailure(ctx.db, ipKey, IP_LIMIT);
    if (name) await recordFailure(ctx.db, nameKey, NAME_LIMIT);
    return errorJson(401, REFUSED);
  }

  const version = Number(row.version);
  const token = await signSession(secret, { email: "", faculty: row.faculty_name, canSeeAllFaculty: false, via: "code", cv: version });
  await ctx.db.run([
    { sql: "UPDATE faculty_codes SET last_login_at = ? WHERE faculty_name = ?", params: [new Date().toISOString(), row.faculty_name] },
    { sql: "DELETE FROM rate_limits WHERE key IN (?, ?)", params: [ipKey, nameKey] },
  ]);
  return json(
    { ok: true, email: "", faculty: row.faculty_name, canSeeAllFaculty: false, token },
    200,
    { "Set-Cookie": cookie(FACULTY_COOKIE, token, SESSION_SECONDS, "Lax", ctx.request) },
  );
}

/**
 * The admin password session, or a Google faculty session whose directory row (read now) can manage
 * faculty. The page always sends `X-Aayam-Admin: 1`, so a plain cross-site form cannot reach this.
 */
async function requireFacultyManager(ctx: Ctx): Promise<Response | null> {
  if (ctx.request.headers.get("X-Aayam-Admin") !== "1") return errorJson(401, "Sign in again.");
  try {
    if (await adminSessionValid(ctx.db, adminToken(ctx.request))) return null;
    const person = await activeFaculty(ctx);
    if (!person) return errorJson(401, "Sign in again.");
    return person.via === "google" && person.canManageFaculty ? null : errorJson(403, "You cannot manage faculty codes.");
  } catch {
    return errorJson(503, "Faculty codes are unavailable.");
  }
}

/** `GET /api/admin/faculty-codes`: every code user, without hashes. */
export async function adminFacultyCodesList(ctx: Ctx) {
  const denied = await requireFacultyManager(ctx);
  if (denied) return denied;
  return json({ ok: true, codes: await listCodes(ctx.db) });
}

/**
 * `POST /api/admin/faculty-codes`. `{ name }` creates the code or resets it (new code, version + 1,
 * active again) and returns the plain code once. `{ name, deactivate: true }` turns it off.
 */
export async function adminFacultyCodes(ctx: Ctx) {
  const denied = await requireFacultyManager(ctx);
  if (denied) return denied;
  const body = await readJson(ctx.request);
  const name = cleanFacultyName(body.name);
  if (!name) return errorJson(400, "Write the faculty name as it appears on the sheet.");
  const now = new Date().toISOString();
  try {
    if (body.deactivate === true) {
      await ctx.db.run([{ sql: "UPDATE faculty_codes SET is_active = 0, updated_at = ? WHERE faculty_name = ?", params: [now, name] }]);
      return json({ ok: true, codes: await listCodes(ctx.db) });
    }
    const secret = authSecret(ctx.env);
    if (!secret) return errorJson(503, "Faculty codes are unavailable.");
    const [existing] = await ctx.db.all<{ faculty_name: string }>("SELECT faculty_name FROM faculty_codes WHERE faculty_name = ?", [name]);
    // A reset keeps the stored spelling, since the hash is keyed by the lowercased name either way.
    const stored = existing?.faculty_name ?? name;
    const code = generateCode();
    await ctx.db.run([
      {
        sql: `INSERT INTO faculty_codes (faculty_name, code_hash, version, is_active, created_at, updated_at) VALUES (?, ?, 1, 1, ?, ?)
          ON CONFLICT (faculty_name) DO UPDATE SET code_hash = excluded.code_hash, version = faculty_codes.version + 1,
            is_active = 1, updated_at = excluded.updated_at`,
        params: [stored, await codeHash(secret, stored, code), now, now],
      },
      { sql: "DELETE FROM rate_limits WHERE key = ?", params: [`codename:${stored.toLowerCase()}`] },
    ]);
    return json({ ok: true, name: stored, code, codes: await listCodes(ctx.db) });
  } catch {
    return errorJson(503, "The code could not be saved.");
  }
}
