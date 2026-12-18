-- No-op. This migration replaced rev_document() with a version that reads only project_id.
-- Core migration 0238_document_spaces replaces it for project, team and workspace Docs, and
-- extensions run after the core, so on a new database the old version would undo 0238.
SELECT 1;
