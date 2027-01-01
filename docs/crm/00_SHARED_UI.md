# **Brief Mason CRM — Module 00: Shared UI & UX Contract**

| Parameter | Specification Detail |
| :---- | :---- |
| **Status** | Draft v1 (Awaiting Sign-Off) |
| **Applies To** | CRM → Sales, CRM → Customers, CRM → RFPs |
| **Reference Inspiration** | Twenty CRM (clean Notion-style workspace, side-peek drawers, unified timeline) |
| **Future Repo Path** | `docs/crm/00_SHARED_UI.md` |

# **1\. Visual System**

* **Mode:** Clean light mode base architecture.  
  * Canvas: `#f6f7f9`  
  * Primary Cards: `#ffffff`  
  * Subtle Borders: `#e5e7eb`  
  * Primary Text: `#111827`  
  * Muted Text: `#6b7280`  
* **Brand Tokens:** Pull exact logo, palette, and typography from `public/logos/`, `brand/`, and `src/`. Reserve gradients strictly for the primary brand mark and select KPI/infographic cards.  
* **Navigation Shell:**  
  * Full-screen App Launcher displayed upon login (`CRM`, `Web Analytics`, `Settings`).  
  * Persistent left-hand sidebar panel (collapsible on desktop, drawer on mobile) modeled after modern SaaS workspaces (Twenty / Linear style). Includes a global quick search input (`Cmd+K`, "Search or ask...") at the top of the sidebar. Finalized CRM sidebar structure: **Workspace** (`Dashboard`, `Companies`, `People`, `Opportunities` \[Sales\], `Customers`, `RFPs`, `Tasks`, `Notes`) and **Campaigns** (`Campaigns`, `Lists`). Separate menu for Web Analytics: `Overview`, `Campaigns`, `Sources`, `Funnels`. **Automations (Agents & Workflows) are explicitly out of scope** to keep the build lean and \$0/month.  
  * Minimal sticky top bar showing the brand mark / breadcrumb, quick search, and the App Switcher.  
  * macOS-style frosted-glass App Switcher popover anchored in the top-right header area.

# **2\. Standard Page Layout**

Every core CRM view (`Dashboard`, `Sales`, `Customers`, `RFPs`) adheres to a uniform 4-part vertical layout hierarchy inside the main content pane (to the right of the left sidebar panel):

| Layout Zone | Structure & Behavior |
| :---- | :---- |
| **1\. Header Row** | View title (left-aligned) paired with a right-aligned utility cluster: quick search input, view switch toggle under `Options → Layout` (`Table` \| `List` \| `Calendar` \| `Kanban` \+ `Compact view` toggle), plus unified `+ Create`, `Filter`, and `Sort` controls. The overflow `⋮` menu (and `Cmd+K` palette) provides universal **`Import [Object] (CSV/JSON)`** and **`Export View (CSV)`** actions across all CRM object tables (`Companies`, `People`, `Opportunities`, `RFPs`, `Tasks`, `Notes`, `Lists`). |
| **2\. Saved Filter Pills** | Single-line horizontal scroll strip positioned immediately beneath the header (e.g., `All Open`, `My Records`, `Needs Follow-Up`). |
| **3\. KPI Strip (Optional)** | Maximum of 3–4 compact pastel-gradient summary metrics showing count, total value, or records due soon. |
| **4\. Main Surface** | Full-width data container rendering either a structured **Table View** or horizontal-scrolling **Kanban Board**. Table Views include an inline footer `Calculate` row (`Count all`, `Unique`, `Empty %`) to spot data gaps. |

# **3\. Record Drawer (Twenty-Style Side Peek)**

Clicking any table row or Kanban card opens a right-hand slide-over drawer (`max-width: 640px`, backdrop blur, `Esc` to close) **without triggering a full-page reload**.

## **Drawer Header**

* Inline-editable record title.  
* Interactive stage badge dropdown.  
* Assigned owner pill displaying `owner_email`.  
* Contextual overflow action menu (`Archive` / `Delete`).

## **Two-Column Body Architecture**

* **Left Rail (Fields):** Key structured metadata with click-to-edit inputs. Changes persist via auto-save on blur or input change, confirmed by a subtle `Saved` status indicator.  
* **Right Main (Tabbed Activity):** Horizontal modular tab panels modeled on Twenty:  
  * `Home` — Default overview with grouped collapsible fields (`General`, `Work`, `Social`, `System`) and linked record chips.  
  * `Timeline` — Unified chronological activity stream containing logged emails (snippet and Outlook link), calls, notes, and lifecycle stage transitions.  
  * `Tasks` — Follow-up action items checklist with due dates, assignees, and completion toggle states.  
  * `Notes` — Plain-text and quick Markdown notes pinned directly to the entity.  
  * `Files` — Live Microsoft SharePoint directory integration and document viewer (zero Cloudflare R2 storage footprint).  
  * `Emails` — Outlook messages, shown as a short plain-text snippet with a link to open each one in Outlook, matched by contact email or `message_id`.  
  * `Calendar` — Associated discovery calls and Microsoft Teams calendar meetings (optional for RFP records).  
* **Sticky Footer:** Bottom-right `Send Email` button (opens Outlook compose/draft modal linked to the record) plus a favorite toggle.

# **4\. Interaction & Feedback Rules**

* **Optimistic Updates:** UI state reflects stage updates, edits, and task completions immediately. The client reverts to the previous snapshot and triggers an error toast notification upon API rejection.  
* **Loading & Empty States:** Display structural skeleton cards/rows during initial fetch states. Filter queries resulting in zero matches must render a clean empty state with a single corrective action button.  
* **Auditability:** Client mutations do not supply manual user identifiers. Cloudflare Workers inject the immutable `actor_email` parameter directly from the validated Cloudflare Access JWT header (`Cf-Access-Authenticated-User-Email`).  
* **Responsive Breakpoints:** Data tables collapse gracefully to contained horizontal scrolling containers on smaller viewports. Side peek drawers convert to a full-screen overlay when viewport width drops below `768px`.

# **5\. Master Feature Checklist**

## **CRM (App 1\)**

- [ ] **Dashboard (`CRM → Dashboard`)**  
  - [ ] Executive overview with KPI summary cards (open pipeline value, active RFPs, due soon, win rate)  
  - [ ] Recent activity feed, upcoming follow-up tasks, and quick-action shortcuts (items to be finalized during buildout)  
- [ ] **Sales Pipeline (`CRM → Sales`)**  
  - [ ] Table View & Kanban Board View toggle with saved filter pills (`All Open`, `Needs Follow-Up`, `My Deals`, `Won`, `Lost`)  
  - [ ] Stages: `New` → `Contacted` → `Lead` → `Prospect` → `Discovery` → `Quotation` → `Contract/NDA` → `Closed Won` / `Closed Lost` (starting set; label, order and color editable in the UI)  
  - [ ] Import from Claude hunting output (CSV/JSON upload or `POST /api/outreach/sync`) with email deduplication  
  - [ ] Sync Outlook contacts & recent emails, logging a short plain-text snippet and an Outlook link per message in `activities` (never the full body), and advancing `Contacted` → `Lead` on reply  
  - [ ] `Convert to Client` action on `Closed Won` (promotes `accounts.account_type` to `customer`, links/creates SharePoint folder, unlocks `+ New RFP Pursuit`)  
- [ ] **Customers (`CRM → Customers`)**  
  - [ ] Directory of closed-won accounts (`account_type = 'customer'`)  
  - [ ] Record Drawer tabs: `Overview`, `Contract Docs` (live SharePoint file list via Graph `GET /children`), `RFPs` (linked pursuits & win rate), and `Timeline`  
- [ ] **RFP Pursuits (`CRM → RFPs`)**  
  - [ ] Table & Kanban views sorted by `due_date` ascending with countdown badges (`Due in Xd`, `Overdue`)  
  - [ ] Stages: `Review` → `In-Progress` → `Submitted` → `Won` / `Lost`, with `Disqualified` from Review and `Cancelled` from any open stage. Sign-off states inside `In-Progress`: with customer, changes requested, approved  
  - [ ] In-memory Claude HLS upload (`.md` / `.json`) → parses YAML/JSON metadata → pre-fills review drawer → saves to D1 (zero R2 storage)  
  - [ ] Stage-driven SharePoint folder moves via Graph `PATCH` using stored `driveItem.id` and refreshing `sharepoint_folder_url` in D1  
- [ ] **Campaigns & Lists (`CRM → Campaigns & Lists`)**  
  - [ ] **Lists (`CRM → Lists`)** — Target segments imported from Claude hunting (`List Name`, `Description/Criteria`, `Source`, `Member Count`, linked `Campaigns`), with bulk actions to `Add to Campaign` or `Push to Sales Pipeline` (`New` stage)  
  - [ ] **Campaigns (`CRM → Campaigns`)** — Lightweight outbound outreach batches (no automated drip engine): `Campaign Name`, `Target List`, `Channel` (`Cold Email`, `LinkedIn`, `Teaming Outreach`), optional `utm_campaign` link, `Status` (`Draft`, `Active`, `Paused`, `Completed`), `Owner`, `Start/End Dates`, and simple D1 metrics strip (`Total Contacts` → `Sent` → `Replied` → `Moved to Lead` → `Converted to Opportunity`)  
- [ ] **Shared CRM Capabilities**  
  - [ ] **Saved views (R2)** — Save the current filters and columns under a name, then reopen, rename or delete it. One shared feature for Sales, Customers and RFPs (e.g., `Review RFPs`, `Submitted RFPs`)  
  - [ ] Twenty-style Record Drawer (`Timeline`, `Tasks`, `Notes`, `Files`, `Emails`, `Calendar`)  
  - [ ] Automatic `actor_email` audit stamping from Cloudflare Access JWT  
  - [ ] Persistent left-hand sidebar navigation panel structured into lean `Workspace` and `Campaigns` groups (Automations explicitly excluded)  
  - [ ] **Universal Import & Export (CSV/JSON)** — Available via the `⋮` header menu and `Cmd+K` across all CRM objects (`Companies`, `People`, `Opportunities`, `RFPs`, `Tasks`, `Lists`):  
    - [ ] **Import:** CSV/JSON upload with sample template download, column-to-field mapping, inline validation highlights, and deduplication/upsert by unique key (`domain` for Companies, `email` for People, `id` for updates). Parent-first import order: `Companies` → `People` → `Opportunities` → `Tasks`/`Notes`.  
    - [ ] **Export:** View-scoped `Export View as CSV` (exports only currently visible columns and filtered rows) plus `Export Selection as CSV` for checked rows.

## **Web Analytics (App 2\)**

- [ ] **Overview (`Web Analytics → Overview`)** — KPI cards (Sessions, Engaged Sessions, `/connect` Views, Submissions) with pastel gradients and daily trend chart  
- [ ] **Campaigns (`Web Analytics → Campaigns`)** — Performance breakdown by `utm_campaign` (sessions, conversion rate, bounce rate)  
- [ ] **Sources (`Web Analytics → Sources`)** — Referrers, channels, and `utm_source` / `utm_medium` breakdown  
- [ ] **Funnels (`Web Analytics → Funnels`)** — Step-through conversion view (`Landing` → `/connect` → `/connect/received`)

## **Settings & Integrations (App 3\)**

- [ ] **Zero-Code Admin Onboarding** — Add 2nd admin solely via Cloudflare Zero Trust Access policy email allowlist (no code changes)  
- [ ] **Microsoft Outlook Connection (Per Admin)** — `Connect Outlook` button with OAuth 2.0 delegated flow (`Mail.ReadWrite`, `Mail.Send`, `Contacts.ReadWrite`, `Calendars.ReadWrite`, `offline_access`), storing AES-GCM encrypted refresh token in `user_integrations`  
- [ ] **SharePoint Workspace Config (Shared)** — Site selector and folder ID mapper for `Clients Root` and RFP stage folders (`Review`, `In-Progress`, `Submitted`, `Archive`)  
- [ ] **Automation & API Keys** — View/rotate `OUTREACH_API_KEY` for Claude/Python ingestion scripts  
- [ ] **Automations & Background Triggers (Deferred / Out of Scope)** — Automated background `Trigger Rules` and `Agents` are explicitly out of scope/deferred in favor of manual `Import from Claude` and `Sync Outlook` controls

# **6\. Iteration Log**

| Date | Summary of Changes | Contributors |
| :---- | :---- | :---- |
| 2026-12-31 | Initial specification draft created in Google Docs. | Project Lead |
| 2026-12-31 | Added Master Feature Checklist for CRM, Google Analytics (UTM), and Settings. | Project Lead |
| 2026-12-31 | Added CRM Dashboard view and switched navigation shell to a persistent left-hand sidebar panel (final sidebar items TBD per app during buildout). | Project Lead |
| 2026-12-31 | Removed Automations (Agents & Workflows); locked in Campaigns & Lists structure, Twenty-style sidebar groups, Layout switcher, Table footer Calculate row, and Record Drawer Home tab \+ Send Email footer. | Project Lead |
| 2026-12-31 | Added universal Import & Export (CSV/JSON) pattern across all CRM objects (deduplication, column mapping, view-scoped export). | Project Lead |
| 2027-01-01 | Aligned with `docs/product/00_STORY_MAP.md`: new sales and RFP stages, email snippets with Outlook links, Web Analytics name, shared saved views (R2). | Project Lead |
