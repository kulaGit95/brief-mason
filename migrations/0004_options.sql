-- CRM R1, step 2: editable dropdowns (docs/product/01_SPEC_R1_W1.md, Part 3).
-- Records keep an option's `key`. `system` options are used by the app itself, so
-- they can be renamed but not archived. Columns are replaced in place, as in 0003.
CREATE TABLE field_options (
  field TEXT NOT NULL,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  position INTEGER NOT NULL,
  system INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  PRIMARY KEY (field, key),
  CHECK (archived_at IS NULL OR system = 0)
) WITHOUT ROWID;
CREATE UNIQUE INDEX field_options_label ON field_options (field, label COLLATE NOCASE) WHERE archived_at IS NULL;

INSERT INTO field_options (field, key, label, position, system, created_by, updated_by, created_at, updated_at)
  SELECT column1, column2, column3, column4, column5, 'migration', 'migration', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM (VALUES
    ('lost_reason', 'price', 'Price', 1, 0),
    ('lost_reason', 'no_budget', 'No budget', 2, 0),
    ('lost_reason', 'bad_timing', 'Bad timing', 3, 0),
    ('lost_reason', 'competitor', 'Chose a competitor', 4, 0),
    ('lost_reason', 'not_a_fit', 'Not a fit', 5, 0),
    ('lost_reason', 'no_response', 'No response', 6, 0),
    ('lost_reason', 'other', 'Other', 7, 0),
    ('lost_reason', 'not_recorded', 'Not recorded', 8, 0),
    ('source', 'claude_hunt', 'Claude Hunt', 1, 1),
    ('source', 'outlook_import', 'Outlook Import', 2, 1),
    ('source', 'website_form', 'Website form', 3, 1),
    ('source', 'website_booking', 'Website booking', 4, 1),
    ('source', 'referral', 'Referral', 5, 0),
    ('source', 'manual', 'Manual', 6, 1),
    ('channel', 'cold_email', 'Cold Email', 1, 1),
    ('channel', 'linkedin', 'LinkedIn', 2, 0),
    ('channel', 'teaming_outreach', 'Teaming Outreach', 3, 0),
    ('utm_source', 'outreach', 'outreach', 1, 0),
    ('utm_source', 'linkedin', 'linkedin', 2, 0),
    ('utm_source', 'partner', 'partner', 3, 0),
    ('utm_medium', 'email', 'email', 1, 0),
    ('utm_medium', 'social', 'social', 2, 0),
    ('utm_medium', 'referral', 'referral', 3, 0));
-- Only ever set by 0002, on deals that were lost before reasons existed.
UPDATE field_options SET archived_at = created_at WHERE field = 'lost_reason' AND key = 'not_recorded';

UPDATE sales_deals SET lost_reason = COALESCE((SELECT o.key FROM field_options o WHERE o.field = 'lost_reason' AND o.label = sales_deals.lost_reason), lost_reason) WHERE lost_reason IS NOT NULL;
-- People and deals now share one list of sources.
UPDATE sales_deals SET lead_source = 'website_form' WHERE lead_source = 'website_connect';

ALTER TABLE campaigns RENAME COLUMN channel TO channel_old;
ALTER TABLE campaigns ADD COLUMN channel TEXT NOT NULL DEFAULT 'cold_email';
UPDATE campaigns SET channel = (SELECT o.key FROM field_options o WHERE o.field = 'channel' AND o.label = campaigns.channel_old);
ALTER TABLE campaigns DROP COLUMN channel_old;
