-- CRM R1, step 4: Do not contact, and short email snippets
-- (docs/product/01_SPEC_R1_W1.md, Parts 4 and 5).
-- Kept by address, apart from `contacts`, so an opt-out outlives the person's
-- record. Erasing someone empties `created_by` and `created_at` on an `asked`
-- row, and deletes a `bounced` one.
CREATE TABLE do_not_contact (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  reason TEXT NOT NULL CHECK (reason IN ('asked', 'bounced')),
  created_by TEXT,
  created_at TEXT
) WITHOUT ROWID;

-- Addresses already known to bounce.
INSERT INTO do_not_contact (email, reason, created_by, created_at)
  SELECT c.email, 'bounced', 'migration', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM contacts c
  WHERE c.email IS NOT NULL AND EXISTS (SELECT 1 FROM activities x WHERE x.contact_id = c.id AND x.type = 'email_bounced');

-- Emails keep a snippet, never the full message.
UPDATE activities SET snippet = substr(COALESCE(NULLIF(snippet, ''), trim(body)), 1, 255), body = NULL WHERE type LIKE 'email%' AND (body IS NOT NULL OR length(snippet) > 255);
