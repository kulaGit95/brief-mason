-- CRM R1 and Web Analytics W1, step 5 (docs/product/01_SPEC_R1_W1.md, Parts 6 and 7).
ALTER TABLE contacts ADD COLUMN picked_reason TEXT;
-- Only a lost deal has one. It brings the deal back to the follow-up list.
ALTER TABLE sales_deals ADD COLUMN retry_on TEXT;

-- The link last copied for a campaign.
ALTER TABLE campaigns ADD COLUMN utm_source TEXT;
ALTER TABLE campaigns ADD COLUMN utm_medium TEXT;
ALTER TABLE campaigns ADD COLUMN link_copied_at TEXT;
-- Clones used to copy the tag. The oldest campaign keeps it, and the others get a
-- new one when their link is made.
UPDATE campaigns SET utm_campaign = NULL WHERE trim(COALESCE(utm_campaign, '')) = ''
  OR EXISTS (SELECT 1 FROM campaigns k WHERE k.id < campaigns.id AND trim(k.utm_campaign) = trim(campaigns.utm_campaign) COLLATE NOCASE);
UPDATE campaigns SET utm_campaign = trim(utm_campaign) WHERE utm_campaign IS NOT NULL;
CREATE UNIQUE INDEX campaigns_tag ON campaigns (utm_campaign COLLATE NOCASE) WHERE utm_campaign IS NOT NULL;
