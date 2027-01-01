-- CRM R1, step 3: where each inquiry came from (docs/product/01_SPEC_R1_W1.md, Part 2).
-- People already have these columns. Older deals stay empty, which means the
-- source was never collected; `unknown` means it was looked for and not found.
ALTER TABLE sales_deals ADD COLUMN utm_source TEXT;
ALTER TABLE sales_deals ADD COLUMN utm_medium TEXT;
ALTER TABLE sales_deals ADD COLUMN utm_campaign TEXT;
ALTER TABLE sales_deals ADD COLUMN utm_content TEXT;
