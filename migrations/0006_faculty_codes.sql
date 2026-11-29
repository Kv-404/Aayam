-- Visiting faculty (sheet names like "VF1", no college email) sign in with a permanent 6-digit code.
-- code_hash = base64url HMAC-SHA256(AUTH_SECRET, "code:" + lower(faculty_name) + ":" + code). The plain code is never stored.
-- `version` goes up on every reset, so a session signed with an older version stops working.
ALTER TABLE faculty_directory ADD COLUMN can_manage_faculty INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS faculty_codes (
  faculty_name TEXT PRIMARY KEY COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);
