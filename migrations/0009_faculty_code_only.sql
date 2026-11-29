-- Visiting faculty sign in with the code alone. code_key = base64url HMAC-SHA256(AUTH_SECRET, "codeonly:" + code),
-- unique among codes that are on (a turned-off code has NULL). Codes made before this have NULL and must be reset.
ALTER TABLE faculty_codes ADD COLUMN code_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS faculty_codes_code_key ON faculty_codes (code_key) WHERE code_key IS NOT NULL;
