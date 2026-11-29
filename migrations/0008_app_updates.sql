-- Silent app updates (expo-updates protocol 1, self-hosted). One live update per runtime (the APK version)
-- and platform. `manifest` is the prebuilt manifest JSON, written by .github/workflows/app-ota.yml;
-- the Worker serves it as is. The files live in a GitHub prerelease `ota-<runtime>-<n>`.
CREATE TABLE IF NOT EXISTS app_updates (
  runtime_version TEXT NOT NULL,
  platform TEXT NOT NULL,
  update_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  manifest TEXT NOT NULL,
  PRIMARY KEY (runtime_version, platform)
);
