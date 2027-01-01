-- CRM R1, step 1: editable stages (docs/product/01_SPEC_R1_W1.md, Part 1).
-- Records keep a stage's `key`, which never changes. Label, color, order and
-- default probability can be edited. Automation finds a stage by its `role`.
--
-- Columns are replaced in place. Do not rebuild contacts or sales_deals instead:
-- dropping either table deletes its timeline through ON DELETE CASCADE.
CREATE TABLE pipeline_stages (
  pipeline TEXT NOT NULL DEFAULT 'sales',
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  position INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'open' CHECK (kind IN ('open', 'won', 'lost')),
  role TEXT CHECK (role IN ('entry', 'contacted', 'replied', 'won', 'lost')),
  probability INTEGER NOT NULL DEFAULT 0 CHECK (probability BETWEEN 0 AND 100),
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  PRIMARY KEY (pipeline, key),
  CHECK (archived_at IS NULL OR (role IS NULL AND kind = 'open'))
) WITHOUT ROWID;
CREATE UNIQUE INDEX pipeline_stages_label ON pipeline_stages (pipeline, label COLLATE NOCASE) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX pipeline_stages_role ON pipeline_stages (pipeline, role) WHERE role IS NOT NULL;

INSERT INTO pipeline_stages (key, label, color, position, kind, role, probability, created_by, updated_by, created_at, updated_at)
  SELECT column1, column2, column3, column4, column5, column6, column7, 'migration', 'migration', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM (VALUES
    ('new', 'New', 'gray', 1, 'open', 'entry', 10),
    ('contacted', 'Contacted', 'blue', 2, 'open', 'contacted', 20),
    ('lead', 'Lead', 'amber', 3, 'open', 'replied', 30),
    ('prospect', 'Prospect', 'rose', 4, 'open', NULL, 40),
    ('discovery', 'Discovery', 'violet', 5, 'open', NULL, 50),
    ('quotation', 'Quotation', 'teal', 6, 'open', NULL, 70),
    ('contract', 'Contract/NDA', 'green', 7, 'open', NULL, 90),
    ('won', 'Closed Won', 'terracotta', 8, 'won', 'won', 100),
    ('lost', 'Closed Lost', 'slate', 9, 'lost', 'lost', 0));

-- Deals. `stage_old` has to stay, because a table-level CHECK names it. It is unused.
ALTER TABLE sales_deals RENAME COLUMN stage TO stage_old;
ALTER TABLE sales_deals ADD COLUMN stage TEXT NOT NULL DEFAULT 'new';
-- 1 once someone sets the probability themselves, so that moving stage leaves it alone.
ALTER TABLE sales_deals ADD COLUMN probability_by_hand INTEGER NOT NULL DEFAULT 0;
UPDATE sales_deals SET
  stage = (SELECT s.key FROM pipeline_stages s WHERE s.label = sales_deals.stage_old),
  probability_by_hand = probability <> CASE stage_old WHEN 'New' THEN 10 WHEN 'Contacted' THEN 20 WHEN 'Lead' THEN 40 WHEN 'Prospect' THEN 60 WHEN 'Closed Won' THEN 100 ELSE 0 END;
UPDATE sales_deals SET probability = (SELECT s.probability FROM pipeline_stages s WHERE s.key = sales_deals.stage) WHERE probability_by_hand = 0;
UPDATE sales_deals SET stage_old = 'New';

-- People. Empty still means "not in the pipeline".
ALTER TABLE contacts RENAME COLUMN stage TO stage_old;
ALTER TABLE contacts ADD COLUMN stage TEXT;
UPDATE contacts SET stage = (SELECT s.key FROM pipeline_stages s WHERE s.label = contacts.stage_old);
ALTER TABLE contacts DROP COLUMN stage_old;

-- Sources lose their fixed lists too, so that "Website booking" can be added. The
-- Worker checks these values.
ALTER TABLE contacts RENAME COLUMN source TO source_old;
ALTER TABLE contacts ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';
UPDATE contacts SET source = source_old;
ALTER TABLE contacts DROP COLUMN source_old;
ALTER TABLE sales_deals RENAME COLUMN lead_source TO lead_source_old;
ALTER TABLE sales_deals ADD COLUMN lead_source TEXT NOT NULL DEFAULT 'manual';
UPDATE sales_deals SET lead_source = lead_source_old;
ALTER TABLE sales_deals DROP COLUMN lead_source_old;

-- The timeline keeps labels as they read at the time, and now what the move meant.
ALTER TABLE activities ADD COLUMN stage_key TEXT;
ALTER TABLE activities ADD COLUMN stage_role TEXT;
UPDATE activities SET
  stage_key = (SELECT s.key FROM pipeline_stages s WHERE s.label = activities.new_value),
  stage_role = (SELECT s.role FROM pipeline_stages s WHERE s.label = activities.new_value)
  WHERE type = 'stage_change';
