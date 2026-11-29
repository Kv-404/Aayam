-- The admin password is gone. Admins are Google faculty with faculty_directory.can_manage_faculty = 1.
-- Clear the old hash and sessions; the tables stay (migrations are add-only).
DELETE FROM admin_sessions;
DELETE FROM admin_password;
