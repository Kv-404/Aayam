import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { makeEnv, type TestEnv } from "./helpers/edgeEnv.ts";

const ask = (t: TestEnv, headers: Record<string, string>) =>
  t.call("/api/app/manifest", { headers: { "expo-protocol-version": "1", "expo-platform": "android", "expo-runtime-version": "1.3.2", ...headers } });

describe("edge /api/app/manifest", () => {
  it("serves the stored manifest as multipart, then 204 once the phone runs it", async () => {
    const t = makeEnv();
    const empty = await ask(t, {});
    assert.equal(empty.status, 204);
    assert.equal(empty.headers.get("expo-protocol-version"), "1");

    const manifest = JSON.stringify({ id: "0f0e0d0c-0b0a-0908-0706-050403020100", runtimeVersion: "1.3.2" });
    t.raw
      .prepare("INSERT INTO app_updates (runtime_version, platform, update_id, created_at, manifest) VALUES (?, ?, ?, ?, ?)")
      .run("1.3.2", "android", "0f0e0d0c-0b0a-0908-0706-050403020100", "2026-11-29T00:00:00.000Z", manifest);

    const fresh = await ask(t, { "expo-current-update-id": "embedded-id" });
    assert.equal(fresh.status, 200);
    assert.equal(fresh.headers.get("expo-protocol-version"), "1");
    assert.equal(fresh.headers.get("expo-sfv-version"), "0");
    assert.equal(fresh.headers.get("Cache-Control"), "private, max-age=0");
    const type = fresh.headers.get("Content-Type") ?? "";
    assert.match(type, /^multipart\/mixed; boundary=/);
    const body = await fresh.text();
    assert.ok(body.includes('Content-Disposition: form-data; name="manifest"'));
    assert.ok(body.includes(manifest));

    assert.equal((await ask(t, { "expo-current-update-id": "0f0e0d0c-0b0a-0908-0706-050403020100" })).status, 204);
    // Another runtime (an older APK) gets nothing.
    assert.equal((await ask(t, { "expo-runtime-version": "1.3.1" })).status, 204);
  });

  it("refuses a request that is not protocol 1 on Android", async () => {
    const t = makeEnv();
    assert.equal((await ask(t, { "expo-platform": "ios" })).status, 400);
    assert.equal((await ask(t, { "expo-protocol-version": "0" })).status, 400);
    assert.equal((await t.call("/api/app/manifest")).status, 400);
  });
});
