#!/usr/bin/env node
// Builds a silent app update (expo-updates protocol 1) from `npx expo export --platform android` output.
// Writes <out>/files/* (flat names, uploaded to a GitHub prerelease), <out>/manifest.json and <out>/update.sql
// (the D1 upsert the Worker serves from `app_updates`). Node only, no dependencies.
// Run: node scripts/ota-manifest.mjs --dist mobile/dist --runtime 1.3.2 --base <release download url> --config <expo config json> --out <dir>
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, index, all) => (value.startsWith("--") ? [...pairs, [value.slice(2), all[index + 1]]] : pairs), []),
);
for (const key of ["dist", "runtime", "base", "out"]) if (!args[key]) throw new Error(`Missing --${key}`);
if (!/^[0-9A-Za-z._-]{1,64}$/.test(args.runtime)) throw new Error(`Bad runtime ${args.runtime}`);

const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ttf: "font/ttf", otf: "font/otf", json: "application/json", svg: "image/svg+xml" };
const base64url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const metadata = JSON.parse(readFileSync(join(args.dist, "metadata.json"), "utf8"));
const android = metadata.fileMetadata?.android;
if (!android?.bundle) throw new Error("metadata.json has no Android bundle");

const files = join(args.out, "files");
mkdirSync(files, { recursive: true });
const base = args.base.replace(/\/+$/, "");

function asset(path, ext, launch) {
  const bytes = readFileSync(join(args.dist, path));
  const key = createHash("md5").update(bytes).digest("hex");
  const name = `${key}.${launch ? "bundle" : ext}`;
  copyFileSync(join(args.dist, path), join(files, name));
  const entry = { hash: base64url(createHash("sha256").update(bytes).digest()), key, contentType: launch ? "application/javascript" : TYPES[ext] ?? "application/octet-stream", url: `${base}/${name}` };
  return launch ? entry : { ...entry, fileExtension: `.${ext}` };
}

const launchAsset = asset(android.bundle, "js", true);
const assets = (android.assets ?? []).map((item) => asset(item.path, item.ext, false));
// A fresh time and id every publish, so a re-published older bundle (an undo) still counts as newer on the phone.
const createdAt = new Date().toISOString();
const digest = createHash("sha256").update([createdAt, launchAsset.hash, ...assets.map((item) => item.hash)].join(",")).digest("hex");
const id = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-${(8 | (parseInt(digest[16], 16) & 3)).toString(16)}${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
const expoClient = args.config ? JSON.parse(readFileSync(args.config, "utf8")) : undefined;
const manifest = { id, createdAt, runtimeVersion: args.runtime, launchAsset, assets, metadata: {}, extra: expoClient ? { expoClient } : {} };
const json = JSON.stringify(manifest);
const sql = (value) => `'${value.replace(/'/g, "''")}'`;

writeFileSync(join(args.out, "manifest.json"), json);
writeFileSync(
  join(args.out, "update.sql"),
  `INSERT INTO app_updates (runtime_version, platform, update_id, created_at, manifest) VALUES (${sql(args.runtime)}, 'android', ${sql(id)}, ${sql(createdAt)}, ${sql(json)})
  ON CONFLICT (runtime_version, platform) DO UPDATE SET update_id = excluded.update_id, created_at = excluded.created_at, manifest = excluded.manifest;\n`,
);
console.log(`Update ${id} for runtime ${args.runtime}: bundle + ${assets.length} assets`);
