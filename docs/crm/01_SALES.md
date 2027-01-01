# **Brief Mason CRM — Module 01: Sales**

| Parameter | Specification Detail |
| :---- | :---- |
| **Status** | v3 (v2 was locked; v3 aligns it with `docs/product/00_STORY_MAP.md`) |
| **Scope** | `CRM` → `Sales` \| `Customers` \| `RFPs` (shared `CRM Settings`): `Sales → Dashboard`, `Companies`, `People`, `Opportunities`, `Tasks`, `Campaigns`, `Lists` |
| **Depends On** | `00_SHARED_UI.md` (Light mode, persistent left sidebar, `Cmd+K`, Record Drawer, Universal CSV/JSON Import & Export) |
| **Primary D1 Tables** | `accounts`, `contacts`, `sales_deals`, `tasks`, `lists`, `list_members`, `campaigns`, `campaign_members`, `activities` |
| **Future Repo Path** | `docs/crm/01_SALES.md` |

# **1\. Sub-App Architecture & Sales Dashboard**

The CRM divides into three focused sub-apps (**Sales**, **Customers**, and **RFPs**) that share a unified D1 database, the right-hand Record Drawer, and global **`CRM Settings`** (Outlook OAuth and SharePoint configurations).

* **Sales Sidebar Navigation:** `Dashboard`, `Companies`, `People`, `Opportunities`, `Tasks`, `Lists`, `Campaigns` (plus shared `CRM Settings`).  
* **Sales Dashboard:** Anchored on **`Deals Needing Follow-Up`** as the primary action widget, supported by high-level metrics cards: Open Pipeline Value, Weighted Pipeline Value, Overdue Tasks, and Recent Activity.  
* **Follow-Up Trigger Rule:** An Opportunity is strictly flagged as **`Needs Follow-Up`** when `Next Follow-Up Date` is today or overdue (`next_follow_up_date <= today`).

# **2\. End-to-End Sales Workflow**

1. **Hunt / Capture:** Run outbound hunting in Claude Desktop / Claude Code (or export contacts from Outlook).  
2. **Ingest into `Lists`:** Upload CSV/JSON via `⋮ → Import` (or push via `POST /api/outreach/sync`) directly into a named segment (e.g., *"Q1 Federal Health CIOs"*). Deduplicates automatically by `domain` (`accounts`) and `email` (`contacts`).  
3. **Batch into `Campaigns`:** Create a lightweight outbound outreach batch linked to the `List` and an optional `utm_campaign` tag (ties directly to `Web Analytics`).  
4. **Reach Out via Outlook:** Send emails from Outlook or via the Record Drawer sticky footer **`Send Email`** button.  
5. **Track Replies (`Sync Outlook`):** Manual **`Sync Outlook`** button pulls recent sent/received threads, logs a short snippet and a link to each message on the record's `Timeline`, updates campaign reply counts, and advances `Contacted` → `Lead` on reply.  
6. **Work the Pipeline (`Opportunities`):** Move qualified deals through `New` → `Contacted` → `Lead` → `Prospect` → `Discovery` → `Quotation` → `Contract/NDA` → `Closed Won` / `Closed Lost`.  
7. **Convert to Client:** Moving an Opportunity to `Closed Won` triggers **`Convert to Client`**—promotes `accounts.account_type` to `customer`, links/creates the SharePoint client folder (`Contracts`, `Capabilities`, `RFPs`), and unlocks `+ New RFP Pursuit` (Module 03).

*(Automations, AI Agents, and background drip engines are explicitly out of scope to keep the stack lean and \$0/month.)*

# **3\. Core Objects & Views (Twenty-Inspired)**

## **A. Companies (`CRM → Companies` \| D1: `accounts`)**

Master directory of all prospects, active customers, and partners. Lean Sales fields are kept lightweight; deep account profiling (*Industry, State, NAICS/Set-Aside, etc.*) is deferred to **Module 02: Customers**.

* **Default Layout:** `Table` (with `Options → Layout` toggle \+ `+ Add New` inline row)  
* **Columns:** `Name` (favicon/logo badge), `Domain` (clickable link, unique upsert key), `Account Type` (`prospect` \| `customer` \| `partner`), `Created by`, `Account Owner` (`owner_email`), `Creation date`, `LinkedIn`, `Address`, `Opportunities` (count chip)  
* **Footer `Calculate` Row:** `Count all`, `Empty %` of LinkedIn, `Not empty` of Address  
* **Universal Actions:** `⋮ → Import Companies (CSV/JSON)` and `Export View (CSV)`

## **B. People (`CRM → People` \| D1: `contacts`)**

All contacts imported from Outlook, Claude hunting, website `/connect` forms, or referrals. Lean Sales fields are kept lightweight; deep contact profiling (*Department, Decision Role, etc.*) is deferred to **Module 02: Customers**.

* **Default Layout:** `Table`  
* **Columns:** `Name` (initial avatar), `Emails` (pill badge, unique upsert key), `Created by`, `Company` (relational chip), `Phones`, `Creation date`, `Job Title`, `LinkedIn`, `Source` (`claude_hunt` \| `outlook_import` \| `website_form` \| `referral`)  
* **Footer `Calculate` Row:** `Unique of Emails`, `Empty of Phones %`  
* **Universal Actions:** `⋮ → Import People (CSV/JSON)` and `Export View (CSV)`

## **C. Opportunities — Sales Pipeline (`CRM → Opportunities` \| D1: `sales_deals`)**

* **Default Layout:** `Kanban` (grouped by `Stage`, with stage dollar rollups \+ **Weighted Pipeline** calculation, plus an in-app **`Set as default view`** toggle allowing users to choose `Kanban`, `Table`, `List`, or `Calendar` without code changes)  
* **Stages (with Stage Column Dollar Rollups).** These are the starting set. Label, order and color are editable in the UI, and each stage keeps a fixed key that automation uses (see `docs/product/01_SPEC_R1_W1.md`):  
  1. `New` — Freshly pushed from a List or manually created  
  2. `Contacted` — Initial outreach sent  
  3. `Lead` — Replied or engaged  
  4. `Prospect` — Interested, call not held yet  
  5. `Discovery` — Call booked or held  
  6. `Quotation` — Pricing discussed or quotation sent  
  7. `Contract/NDA` — Agreed, paperwork being signed  
  8. `Closed Won` — Unlocks **`Convert to Client`** action  
  9. `Closed Lost` — Triggers a modal requiring a **Lost Reason** dropdown selection \+ optional **Note** (saved to the deal and logged to `Timeline`)  
* **Kanban Card Fields:** Deal Title, Est. Value, `Probability %`, `Lead Source` (`Claude Hunt` \| `Website /connect` \| `Referral` \| `Outlook Import` \| `Manual`), Owner, Next Follow-Up Date, Linked **Company** chip, Linked **Primary Contact** chip. Inline `+ New` at the bottom of every column.  
* **Saved Filter Pills:** `All Open`, `Needs Follow-Up` (`next_follow_up_date <= today`), `My Deals` (`owner_email`), `Won`, `Lost`

## **D. Tasks (`CRM → Tasks` \| D1: `tasks`)**

Cross-pipeline follow-up tracker so no lead goes cold.

* **Default Layout:** `Kanban` grouped by `Status` (`To do` → `In progress` → `Done`), toggleable to `Table`, `List`, or `Calendar`  
* **Fields:** `Title`, `Status`, `Due Date`, `Assignee` (`owner_email`), Linked Record chip (`Company` / `Person` / `Opportunity`), `Notes`

## **E. Lists (`CRM → Lists` \| D1: `lists`, `list_members`)**

Target segments where Claude hunting batches land before entering active outreach.

* **Columns:** `Name`, `Description / Criteria`, `Source` (`claude_hunt` \| `outlook_import` \| `manual`), `Members` (count), `Campaigns` (linked chips), `Creation date`  
* **Bulk Actions (inside a List):** Select contacts → **`Add to Campaign`** or **`Push to Sales Pipeline`** (with checkbox for *"Also create a linked Opportunity card"* in `New` stage; defaults to contacts-only upsert)  
* **Empty State:** Clean centered illustration with `+ Add a List` CTA

## **F. Campaigns (`CRM → Campaigns` \| D1: `campaigns`, `campaign_members`)**

Lightweight outbound outreach batches (no automated drip engine).

* **Fields:** `Campaign Name`, `Target List`, `Channel` (`Cold Email` \| `LinkedIn` \| `Teaming Outreach`), `UTM Tag` (`utm_campaign`, optional link to Web Analytics), `Status` (`Draft` \| `Active` \| `Paused` \| `Completed`), `Owner` (`owner_email`), `Start / End Dates`  
* **Metrics Strip (computed from D1 `activities`):** `Total Contacts` → `Sent` → `Replied` → `Moved to Lead` → `Converted to Opportunity`  
* **Batch Actions:** **`Duplicate / Clone Campaign`** action to instantly duplicate campaign structure, messaging, criteria, and UTM templates for new batches.

# **3\. Record Drawer Behavior (Inherits Module 00\)**

Clicking any row or card opens the right-hand side-peek drawer (`max-width: 640px`, keeps left sidebar visible):

* **Tabs:** `Home` (default), `Timeline`, `Tasks`, `Notes`, `Files` (SharePoint links), `Emails` (synced Outlook threads), `Calendar`  
* **`Home` Tab Field Groups (People / Companies / Opportunities):**  
  * `General` (`Emails` with copy icon & edit pencil, `Phones`, `Stage`, `Est. Value`)  
  * `Work` (`Company` chip, `Job Title`, `Next Follow-Up`)  
  * `Social` (`LinkedIn`)  
  * `System` (`Creation date`, `Created by` / `actor_email`, `Source`)  
* **Linked Record Cards:** Clickable chips for related `Company`, `Opportunities`, and `Lists` (`+` to add to a list)  
* **Sticky Footer:** **`Send Email`** button (opens Outlook compose/draft modal linked to the record) \+ favorite toggle

# **4\. Import, Export & Sync Flows**

* **Parent-First Import Order & Skip Rule:** Imports follow `Companies` (`domain`) → `People` (`email`) → `Opportunities` → `Tasks` / `Notes`. Conflict resolution strictly enforces **Skip existing** so manual in-app edits are never overwritten. Always runs a **dry-run preview first** (showing count of new, skipped, and invalid records) with a **Download skipped rows** CSV option before committing changes to D1.  
* **Claude Hunting API (`POST /api/outreach/sync`):** Authenticated via `OUTREACH_API_KEY`; accepts JSON array of contacts/companies, upserts into `accounts`/`contacts`, optionally creates a `List` and adds members.  
* **Outlook Sync (Snippets and Links):** Uses an **Update/merge existing** conflict rule. Syncs via Microsoft Graph delta queries (`deltaLink`) or manual **`Sync Outlook`** scoped to CRM contacts and companies. Stores message metadata, a short plain-text snippet and a link to the Outlook message in D1, never the full body (`email_threads` / `activities`, deduplicated by Graph `message_id`). **No raw attachments are stored in D1** (maintains deep links/references to Outlook/SharePoint) to stay safely within Cloudflare D1 storage limits at \$0 additional cost.  
* **View-Scoped Export with System Columns:** `⋮ → Export View as CSV` and `Export Selection as CSV` export visible columns and active filter rows, while always automatically appending audit system columns (`created_by`, `created_at`, `owner_email`).  
* **Saved Views (R2):** Save the current filters and columns under a name, then reopen, rename or delete it. Uses the shared feature in `00_SHARED_UI.md`.  
* **Baseline Sales Governance:** Open team visibility (all authenticated admins view all records; `My Deals` filters by `owner_email`), bulk owner reassignment / bulk list association, and non-destructive **Soft Delete (Archive)** to preserve audit logs and synced Outlook email thread integrity.

# **5\. API Endpoints (`workers/admin-api`)**

* `GET/POST /api/accounts`, `GET/PATCH /api/accounts/:id`  
* `GET/POST /api/contacts`, `GET/PATCH /api/contacts/:id`  
* `GET/POST /api/deals`, `PATCH /api/deals/:id`, `POST /api/deals/:id/convert`  
* `GET/POST /api/tasks`, `PATCH /api/tasks/:id`  
* `GET/POST /api/lists`, `POST /api/lists/:id/members`, `POST /api/lists/:id/push-to-pipeline`  
* `GET/POST /api/campaigns`, `GET/PATCH /api/campaigns/:id`  
* `POST /api/import/:object` (CSV/JSON upsert with column map)  
* `POST /api/outreach/sync` (`OUTREACH_API_KEY` auth)  
* `POST /api/integrations/outlook/sync` (delegated Graph token per admin)

# **6\. Acceptance Criteria (Module 01 "Done")**

- [ ] `Sales` sub-app renders `Dashboard`, `Companies`, `People`, `Opportunities`, `Tasks`, `Lists`, and `Campaigns` with functioning Table/Kanban views and an in-app `Set as default view` toggle.  
- [ ] Opportunities pipeline starts with 9 stages (`New`, `Contacted`, `Lead`, `Prospect`, `Discovery`, `Quotation`, `Contract/NDA`, `Closed Won`, `Closed Lost`), editable in the UI, with dollar rollups, weighted pipeline calculations, and drag-and-drop updates.  
- [ ] Moving an Opportunity to `Closed Lost` triggers a modal capturing `lost_reason` and note, logging to the deal timeline.  
- [ ] Opportunities cards display `Lead Source`, `Probability %`, and follow-up flags based on `next_follow_up_date <= today`.  
- [ ] CSV/JSON imports execute a dry-run preview with skip-existing deduplication (protecting manual edits) and offer a download of skipped rows.  
- [ ] Outlook delta synchronization stores a plain-text snippet, metadata and an Outlook link per message in D1 with zero local attachment storage.  
- [ ] CSV exports automatically append system audit columns (`created_by`, `created_at`, `owner_email`), and Campaigns support quick duplication/cloning.  
- [ ] `Send Email` inside the Record Drawer opens an Outlook compose modal linked to the record and logs `email_sent` to `Timeline`.  
- [ ] `Convert to Client` on a `Closed Won` Opportunity flips `accounts.account_type` to `customer`.  
- [ ] Adding a 2nd admin via Cloudflare Zero Trust lets them immediately use all Sales views with zero code changes (`actor_email` stamped automatically).

# **7\. Iteration Log**

| Date | Summary of Changes | Contributors |
| :---- | :---- | :---- |
| 2026-12-31 | Initial Draft v1 created in Google Docs (covering Companies, People, Opportunities, Tasks, Lists, Campaigns, and Import/Export/Sync). | Project Lead |
| 2027-01-01 | Finalized v2 (Locked): 3-sub-app CRM architecture, 6 Opportunity stages (removed Hot Pursuit), Lead Source & Probability %, Closed Lost modal, Dashboard Needs Follow-Up rule, linked Opportunity push, Campaign clone, CSV dry-run skip-existing, Outlook delta plain-text history, CSV export system columns, and soft-delete/open-team governance. | Project Lead |
| 2027-01-01 | v3: aligned with the story map. 9 starting stages with editable label, order and color; email stored as snippet plus Outlook link; UTM & Analytics renamed Web Analytics; named saved views shared across Sales, Customers and RFPs (R2). | Project Lead |
