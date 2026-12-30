-- Brief Mason Command Center. Timestamps are UTC ISO 8601 text.
CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  email TEXT COLLATE NOCASE,
  source TEXT NOT NULL DEFAULT 'manual',
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  status TEXT NOT NULL DEFAULT 'New'
    CHECK (status IN ('New', 'Contacted', 'Replied', 'Proposal', 'Won', 'Lost')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- Outreach sync finds leads by email. Leads without one are allowed.
CREATE UNIQUE INDEX leads_email ON leads (email);
CREATE INDEX leads_status ON leads (status);

CREATE TABLE outreach_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  wave TEXT NOT NULL DEFAULT '',
  scheduled_at TEXT,
  sent_status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (sent_status IN ('Draft', 'Scheduled', 'Sent', 'Bounced', 'Replied')),
  replied_at TEXT
);
-- One row per email sent to a lead, so a repeated sync updates it.
CREATE UNIQUE INDEX outreach_log_message ON outreach_log (lead_id, subject, wave);
CREATE INDEX outreach_log_wave ON outreach_log (wave);
