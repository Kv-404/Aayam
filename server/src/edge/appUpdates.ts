import type { Ctx } from "./env.ts";

/**
 * `GET /api/app/manifest`: expo-updates protocol 1, unsigned. One indexed D1 read of a prebuilt manifest
 * (written by `.github/workflows/app-ota.yml`) and string concatenation; nothing is parsed here.
 * No update for this runtime, or the phone already runs it: 204, which the client reads as "no update".
 */

const BOUNDARY = "aayam-update-boundary";

function protocolHeaders(extra: Record<string, string> = {}) {
  return {
    "expo-protocol-version": "1",
    "expo-sfv-version": "0",
    "Cache-Control": "private, max-age=0",
    ...extra,
  };
}

export async function appManifest(ctx: Ctx) {
  const headers = ctx.request.headers;
  const platform = headers.get("expo-platform") ?? "";
  const runtime = headers.get("expo-runtime-version") ?? "";
  if (headers.get("expo-protocol-version") !== "1" || platform !== "android" || !runtime || runtime.length > 64) {
    return new Response("Unsupported update request.", { status: 400, headers: protocolHeaders({ "Content-Type": "text/plain" }) });
  }
  const [row] = await ctx.db.all<{ update_id: string; manifest: string }>(
    "SELECT update_id, manifest FROM app_updates WHERE runtime_version = ? AND platform = ?",
    [runtime, platform],
  );
  if (!row || headers.get("expo-current-update-id") === row.update_id) {
    return new Response(null, { status: 204, headers: protocolHeaders() });
  }
  const body =
    `--${BOUNDARY}\r\n` +
    `Content-Disposition: form-data; name="manifest"\r\n` +
    `Content-Type: application/json; charset=utf-8\r\n\r\n` +
    `${row.manifest}\r\n` +
    `--${BOUNDARY}--\r\n`;
  return new Response(body, { status: 200, headers: protocolHeaders({ "Content-Type": `multipart/mixed; boundary=${BOUNDARY}` }) });
}
