-- Module 01: Sales (docs/crm/01_SALES.md). Timestamps are UTC ISO 8601 text and
-- dates are YYYY-MM-DD. `archived_at` marks a soft delete.
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  domain TEXT COLLATE NOCASE,
  account_type TEXT NOT NULL DEFAULT 'prospect' CHECK (account_type IN ('prospect', 'customer', 'partner')),
  linkedin TEXT,
  address TEXT,
  sharepoint_folder_url TEXT,
  owner_email TEXT COLLATE NOCASE,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);
-- The upsert key. Companies without a domain are allowed.
CREATE UNIQUE INDEX accounts_domain ON accounts (domain);
CREATE INDEX accounts_name ON accounts (name COLLATE NOCASE);

CREATE TABLE contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT COLLATE NOCASE,
  account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
  phones TEXT,
  job_title TEXT,
  linkedin TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('claude_hunt', 'outlook_import', 'website_form', 'referral', 'manual')),
  -- Empty until someone is pushed to the pipeline or emailed.
  stage TEXT CHECK (stage IN ('New', 'Contacted', 'Lead', 'Prospect')),
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  owner_email TEXT COLLATE NOCASE,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE UNIQUE INDEX contacts_email ON contacts (email);
CREATE INDEX contacts_account ON contacts (account_id);

CREATE TABLE sales_deals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts (id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'New' CHECK (stage IN ('New', 'Contacted', 'Lead', 'Prospect', 'Closed Won', 'Closed Lost')),
  value REAL CHECK (value >= 0),
  probability INTEGER NOT NULL DEFAULT 10 CHECK (probability BETWEEN 0 AND 100),
  lead_source TEXT NOT NULL DEFAULT 'manual' CHECK (lead_source IN ('claude_hunt', 'website_connect', 'referral', 'outlook_import', 'manual')),
  lost_reason TEXT,
  lost_note TEXT,
  next_follow_up_date TEXT,
  closed_at TEXT,
  converted_at TEXT,
  owner_email TEXT COLLATE NOCASE,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  CHECK (stage <> 'Closed Lost' OR lost_reason IS NOT NULL)
);
CREATE INDEX sales_deals_account ON sales_deals (account_id);
CREATE INDEX sales_deals_contact ON sales_deals (contact_id);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'To do' CHECK (status IN ('To do', 'In progress', 'Done')),
  due_date TEXT,
  notes TEXT,
  linked_type TEXT CHECK (linked_type IN ('accounts', 'contacts', 'deals')),
  linked_id INTEGER,
  owner_email TEXT COLLATE NOCASE,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  CHECK ((linked_type IS NULL) = (linked_id IS NULL))
);
CREATE INDEX tasks_linked ON tasks (linked_type, linked_id);

CREATE TABLE lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('claude_hunt', 'outlook_import', 'manual')),
  owner_email TEXT COLLATE NOCASE,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);
-- Imports and the outreach sync find a list by name.
CREATE UNIQUE INDEX lists_name ON lists (name COLLATE NOCASE) WHERE archived_at IS NULL;

CREATE TABLE list_members (
  list_id INTEGER NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts (id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (list_id, contact_id)
) WITHOUT ROWID;
CREATE INDEX list_members_contact ON list_members (contact_id);

CREATE TABLE campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  list_id INTEGER REFERENCES lists (id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'Cold Email' CHECK (channel IN ('Cold Email', 'LinkedIn', 'Teaming Outreach')),
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Active', 'Paused', 'Completed')),
  utm_campaign TEXT,
  criteria TEXT,
  message_subject TEXT,
  message_body TEXT,
  start_date TEXT,
  end_date TEXT,
  cloned_from INTEGER REFERENCES campaigns (id) ON DELETE SET NULL,
  owner_email TEXT COLLATE NOCASE,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE INDEX campaigns_list ON campaigns (list_id);

CREATE TABLE campaign_members (
  campaign_id INTEGER NOT NULL REFERENCES campaigns (id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts (id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (campaign_id, contact_id)
) WITHOUT ROWID;
CREATE INDEX campaign_members_contact ON campaign_members (contact_id);

-- The timeline, and the audit trail. Email bodies are plain text. Attachments
-- are never stored: `web_link` opens the message in Outlook instead.
CREATE TABLE activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('created', 'updated', 'archived', 'restored', 'stage_change', 'deal_created', 'converted', 'note', 'call',
    'email_draft', 'email_scheduled', 'email_sent', 'email_bounced', 'email_received')),
  subject TEXT,
  body TEXT,
  snippet TEXT,
  direction TEXT CHECK (direction IN ('inbound', 'outbound')),
  conversation_id TEXT,
  message_id TEXT,
  web_link TEXT,
  old_value TEXT,
  new_value TEXT,
  account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts (id) ON DELETE CASCADE,
  deal_id INTEGER REFERENCES sales_deals (id) ON DELETE CASCADE,
  campaign_id INTEGER REFERENCES campaigns (id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX activities_message ON activities (message_id);
CREATE INDEX activities_account ON activities (account_id, occurred_at);
CREATE INDEX activities_contact ON activities (contact_id, occurred_at);
CREATE INDEX activities_deal ON activities (deal_id, occurred_at);
CREATE INDEX activities_campaign ON activities (campaign_id);
CREATE INDEX activities_recent ON activities (occurred_at);

-- Where each admin's Outlook sync left off. Holds no tokens.
CREATE TABLE outlook_sync_state (
  owner_email TEXT NOT NULL COLLATE NOCASE,
  folder TEXT NOT NULL,
  delta_link TEXT NOT NULL,
  synced_at TEXT NOT NULL,
  PRIMARY KEY (owner_email, folder)
) WITHOUT ROWID;

-- Carry the first version's leads over. `leads` and `outreach_log` are left as
-- they were, so the previous Worker still runs if this release is rolled back.
INSERT INTO accounts (name, account_type, created_by, updated_by, created_at, updated_at)
  SELECT company, CASE WHEN SUM(status = 'Won') > 0 THEN 'customer' ELSE 'prospect' END, 'migration', 'migration', MIN(created_at), MAX(updated_at)
  FROM leads WHERE company <> '' GROUP BY company COLLATE NOCASE;

-- Contacts and deals reuse the lead's id, which links everything below.
INSERT INTO contacts (id, name, email, account_id, source, stage, utm_source, utm_medium, utm_campaign, utm_content, created_by, updated_by, created_at, updated_at)
  SELECT l.id, l.name, l.email, a.id,
    CASE l.source WHEN 'connect' THEN 'website_form' WHEN 'outreach' THEN 'claude_hunt' WHEN 'referral' THEN 'referral' ELSE 'manual' END,
    CASE l.status WHEN 'New' THEN 'New' WHEN 'Contacted' THEN 'Contacted' WHEN 'Replied' THEN 'Lead' WHEN 'Lost' THEN NULL ELSE 'Prospect' END,
    l.utm_source, l.utm_medium, l.utm_campaign, l.utm_content, 'migration', 'migration', l.created_at, l.updated_at
  FROM leads l LEFT JOIN accounts a ON l.company <> '' AND a.name = l.company COLLATE NOCASE;

INSERT INTO sales_deals (id, title, account_id, contact_id, stage, probability, lead_source, lost_reason, closed_at, converted_at, created_by, updated_by, created_at, updated_at)
  SELECT l.id, CASE l.company WHEN '' THEN l.name ELSE l.company END, c.account_id, l.id,
    CASE l.status WHEN 'Replied' THEN 'Lead' WHEN 'Proposal' THEN 'Prospect' WHEN 'Won' THEN 'Closed Won' WHEN 'Lost' THEN 'Closed Lost' ELSE l.status END,
    CASE l.status WHEN 'New' THEN 10 WHEN 'Contacted' THEN 20 WHEN 'Replied' THEN 40 WHEN 'Proposal' THEN 60 WHEN 'Won' THEN 100 ELSE 0 END,
    CASE c.source WHEN 'website_form' THEN 'website_connect' ELSE c.source END,
    CASE l.status WHEN 'Lost' THEN 'Not recorded' END,
    CASE WHEN l.status IN ('Won', 'Lost') THEN l.updated_at END, CASE l.status WHEN 'Won' THEN l.updated_at END,
    'migration', 'migration', l.created_at, l.updated_at
  FROM leads l JOIN contacts c ON c.id = l.id;

INSERT INTO activities (type, body, account_id, contact_id, deal_id, actor_email, occurred_at, created_at)
  SELECT 'note', l.notes, c.account_id, l.id, l.id, 'migration', l.updated_at, l.updated_at FROM leads l JOIN contacts c ON c.id = l.id WHERE l.notes <> '';

-- Each outreach wave was a batch of emails, which is now a campaign.
INSERT INTO campaigns (name, status, created_by, updated_by, created_at, updated_at)
  SELECT o.wave, 'Active', 'migration', 'migration', MIN(l.created_at), MAX(l.updated_at) FROM outreach_log o JOIN leads l ON l.id = o.lead_id WHERE o.wave <> '' GROUP BY o.wave;
INSERT INTO campaign_members (campaign_id, contact_id, created_by, created_at)
  SELECT DISTINCT k.id, o.lead_id, 'migration', k.created_at FROM outreach_log o JOIN campaigns k ON k.name = o.wave;
-- The message ids match the ones outreach.js builds, so a repeated sync updates these rows.
INSERT INTO activities (type, subject, direction, message_id, account_id, contact_id, deal_id, campaign_id, actor_email, occurred_at, created_at)
  SELECT CASE o.sent_status WHEN 'Draft' THEN 'email_draft' WHEN 'Scheduled' THEN 'email_scheduled' WHEN 'Bounced' THEN 'email_bounced' ELSE 'email_sent' END,
    o.subject, 'outbound', 'outreach:' || o.lead_id || ':' || o.wave || ':' || o.subject, c.account_id, o.lead_id, o.lead_id, k.id, 'migration',
    COALESCE(o.scheduled_at, l.created_at), l.created_at
  FROM outreach_log o JOIN leads l ON l.id = o.lead_id JOIN contacts c ON c.id = l.id LEFT JOIN campaigns k ON k.name = o.wave;
INSERT INTO activities (type, subject, direction, message_id, account_id, contact_id, deal_id, campaign_id, actor_email, occurred_at, created_at)
  SELECT 'email_received', o.subject, 'inbound', 'outreach:' || o.lead_id || ':' || o.wave || ':' || o.subject || ':reply', c.account_id, o.lead_id, o.lead_id, k.id, 'migration',
    COALESCE(o.replied_at, l.updated_at), COALESCE(o.replied_at, l.updated_at)
  FROM outreach_log o JOIN leads l ON l.id = o.lead_id JOIN contacts c ON c.id = l.id LEFT JOIN campaigns k ON k.name = o.wave WHERE o.sent_status = 'Replied' OR o.replied_at IS NOT NULL;
