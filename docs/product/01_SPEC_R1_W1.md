# Spec: CRM R1 + Web Analytics W1

| | |
|---|---|
| **Status** | Approved 2027-01-01. Being built locally, one step at a time |
| **Source** | `docs/product/00_STORY_MAP.md` |
| **Outcome** | Contact the first leads, never miss a follow-up, and know where each website lead came from |
| **Parts** | 1. Stage storage. 2. Attribution contract. 3. Editable dropdowns. 4. Do not contact. 5. Hand-logged email. 6. Finding and retrying leads. 7. Tagged links. 8. Small changes |
| **Existing data** | Zero real records: 0 leads, 0 customers, 0 RFPs (F1 in the story map, 2027-01-01). Export the database before migrating anyway |

# Part 1. Stage storage

## Rule
A stage has a **key** that never changes and a **label, color and position** the owner can edit. Deals, people and history store the key. Code never compares labels.

Automation looks up a **role**, not a key. This lets the owner replace a stage and hand its job to another.

## Table: `pipeline_stages`

| Column | Notes |
|---|---|
| `pipeline` | `sales` now; `rfps` in R3 |
| `key` | Fixed. Primary key with `pipeline`. New stages get a generated key, such as `s_7f3a`, not one made from the label |
| `label` | 1-40 characters. Unique among active stages, ignoring case |
| `color` | A name from a fixed palette, so text stays readable |
| `position` | Order on the board. Open stages come before closed ones |
| `kind` | `open`, `won` or `lost`. Fixed. Stages added in the UI are always `open` |
| `role` | `entry`, `contacted`, `replied`, `won`, `lost` or empty. Each role belongs to exactly one active stage |
| `probability` | Default for deals entering the stage, 0-100 |
| `archived_at`, `created_by`, `updated_by`, `created_at`, `updated_at` | As on other tables |

## Starting stages
Probabilities are suggestions, and can be edited.

| Position | Key | Label | Kind | Role | Probability |
|---|---|---|---|---|---|
| 1 | `new` | New | open | entry | 10 |
| 2 | `contacted` | Contacted | open | contacted | 20 |
| 3 | `lead` | Lead | open | replied | 30 |
| 4 | `prospect` | Prospect | open | | 40 |
| 5 | `discovery` | Discovery | open | | 50 |
| 6 | `quotation` | Quotation | open | | 70 |
| 7 | `contract` | Contract/NDA | open | | 90 |
| 8 | `won` | Closed Won | won | won | 100 |
| 9 | `lost` | Closed Lost | lost | lost | 0 |

## Behavior
- **New deals** start in the `entry` stage.
- **Email sent** moves open deals and people to the `contacted` stage. **A reply** moves them to the `replied` stage. Neither moves anything that is already at or past that position.
- **Won and lost** rules use `kind`: closing date, lost reason, conversion, win rate and open pipeline.
- **Renaming, recoloring or reordering** never changes a deal.
- **Changing a default probability** affects deals that enter the stage later, not those already there.
- **Archiving a stage** with deals or people asks where to move them. All of them move together or none do, and each move is logged.
- **Archiving a stage with a role** also asks which open stage takes the role. That stage cannot already have one. Won and lost cannot be archived.
- **A probability set by hand** is marked on the deal (`probability_by_hand`) and survives moves between open stages.
- **Archiving a stage does not count as activity,** so it never delays the privacy cleanup.
- **Imports** match a stage by label or key, ignoring case. An unknown stage makes the row invalid. **Exports** show the label.
- **People** use the same stages, limited to open ones. Empty still means "not in the pipeline".

## History
`activities.old_value` and `new_value` keep the label as it read at the time. Two new columns, `stage_key` and `stage_role`, record what the move meant. The campaign count "Moved to Lead" uses `stage_role = 'replied'`. The migration fills both for existing stage changes.

## API
All need a signed-in admin.

| Endpoint | Does |
|---|---|
| `GET /api/stages?pipeline=sales` | Lists stages in order, with deal and people counts. `archived=1` includes archived ones |
| `POST /api/stages` | Adds an open stage: `label`, `color`, `probability`, `position` |
| `PATCH /api/stages/:key` | Changes `label`, `color` or `probability`. Rejects `key` and `kind` |
| `PUT /api/stages/order` | Saves the full order of keys. Rejects it if any key is missing or a closed stage comes before an open one |
| `POST /api/stages/:key/archive` | `move_to`, and `role_to` when the stage has a role |
| `POST /api/stages/:key/restore` | Brings a stage back, without its old role |

Deals still send and receive `stage`, which now holds the key.

## Migration: `0003_stages.sql`
**Do not rebuild `sales_deals` or `contacts`.** Dropping either table deletes its `activities` through `ON DELETE CASCADE`. In a test on plain SQLite, rebuilding `sales_deals` with foreign keys on and deferred took the timeline from 3 entries to 0. Changing columns in place kept all 3.

1. Create and fill `pipeline_stages`.
2. In `contacts` and `sales_deals`: rename `stage` to `stage_old`, add a new `stage` without a fixed list, and copy across as keys.
3. Drop `contacts.stage_old`. Keep `sales_deals.stage_old`, set to `New` and unused: a table-level check refers to it, so SQLite cannot drop it.
4. Do the same for `contacts.source` and `sales_deals.lead_source`, dropping both old columns. Their fixed lists would reject `website_booking`.
5. Add and fill `activities.stage_key` and `stage_role`.
6. Move open deals still on an old default probability to the new default.

The Worker takes over validation from the removed checks, including "Closed Lost needs a reason".

**Release steps:** export the database, apply the migration, then deploy straight away. The old Worker cannot run correctly after this migration, so rolling back means restoring the export. There are no real people in the database yet, so run this before outreach starts.

## Code that compares stage names today

| File | What changes |
|---|---|
| `people.js` | `advance`, `openDeals`, `erase`, `deleteExpiredBriefs`, default probabilities |
| `resources.js` | `settle`, the stage-change log, the campaign "leads" count |
| `outreach.js`, `sales.js`, `import.js`, `activities.js`, `outlook.js` | Entry, contacted, replied and won lookups |
| `fields.js` | `STAGES` and `PROBABILITY` go; stages are checked against the table |
| `admin/js/objects.js`, `dialogs.js`, `drawer.js`, `record-view.js` | Options, colors, board columns, won and lost checks |

**Highest risk: privacy cleanup.** `erase` and `deleteExpiredBriefs` spare deals where `stage = 'Closed Won'`. If they are missed, that test never matches, and won deals can be deleted. They must use `kind = 'won'`, in the same release.

## Done when
- [ ] On a copy of the database, the migration leaves the number of deals, people and activities unchanged
- [ ] The migration passes on local D1, not only SQLite
- [ ] Rename Lead to "Warm", log a reply, and the deal moves to Warm
- [ ] Add a stage between Discovery and Quotation with no code change, and it appears on the board, in filters and in imports
- [ ] Archive a stage with 3 deals, and all 3 move and show it on their timelines
- [ ] Archiving the `replied` stage without choosing a replacement is refused
- [ ] Rename Closed Won, run the cleanup on an old website lead with a won deal, and nothing is deleted
- [ ] No stage label is compared anywhere in `workers/admin-api/src` or `admin/js`

# Part 2. Attribution contract: `/connect` to `/api/leads`

## Rule
**Attribution never blocks an inquiry.** A missing, odd or oversized value is cleaned or dropped, and the brief still arrives.

## Flow
1. **Landing.** Any page reads `utm_source`, `utm_medium`, `utm_campaign` and `utm_content` from the address, and the referring site's host name.
2. **Remembering.** They are kept in `sessionStorage`, so they last for that visit in that tab. A later tagged link replaces them; an untagged page view does not. If nothing is known yet, a later visit from another site fills the gap.
3. **Submitting.** The `/connect` script adds them to the form.
4. **`functions/api/connect.js`** cleans them and passes them to `/api/leads`.
5. **The Worker** cleans them again and saves them.

## How the source is chosen

| Visit | `utm_source` | `utm_medium` |
|---|---|---|
| Tagged link | As tagged | As tagged, or empty |
| No `utm_source`, came from another site | That site's host name, without `www.` | As tagged, or `referral` |
| Neither, or JavaScript is off | `unknown` | empty |

`unknown` shows as "Unknown". An empty value means the source was never collected, as with imported people.

## Cleaning
Trim, lowercase, remove control characters, and cut to 100 characters. Drop any value containing `@`, so an email address in a link is not saved. Only the four `utm_` names are accepted.

## `POST /api/leads`
Authentication and existing fields do not change. All new fields are optional, so the current site keeps working.

| Field | Required | Notes |
|---|---|---|
| `name`, `email`, `company`, `notes`, `source` | As today | The Worker always records `website_form` |
| `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` | No | Cleaned, never rejected. No `utm_source` is saved as `unknown` |

The response stays `201 {"ok": true, "contact_id": 1, "deal_id": 1}`.

## Where it is saved
- **Deal:** `sales_deals` gains the four `utm_` columns. This is the record W2 will count.
- **Person:** the existing columns keep their first known source.
- **Timeline:** each brief's note lists its own source, so later visits are not lost.
- **Someone who writes again:** a known source is never overwritten. An empty or `unknown` one is replaced with all four values from the new visit. The same rule covers a deal that is already open.
- **The `source` field is separate.** It still becomes `website_form` when someone from outreach sends a brief, because the privacy cleanup depends on it.
- **Not saved:** the copy in KV and the alert email stay as they are.

## Also in this change
- **Privacy page:** add to "When you send us a brief, we receive": the link, campaign or website that brought you here, if we can tell. Mention under "Cookies and tracking" that the browser keeps it until the tab closes.
- **Booked meetings:** add `website_booking`, shown as "Website booking", to the source choices for people and deals. The 6-month cleanup must cover these people too, because `/privacy` promises to delete booking details.

## Release order
Worker first, then the website. The old website works with the new Worker, but the reverse would lose the source.

## Done when
- [ ] Land on `/services?utm_source=linkedin&utm_campaign=q1`, go to `/connect`, send a brief, and both the deal and person show them
- [ ] Send a brief with no tag and no referrer, and it shows "Unknown"
- [ ] Send a 5,000-character `utm_campaign`, and the brief still reaches the CRM
- [ ] Send a brief with JavaScript off, and it still arrives
- [ ] A second brief from the same person does not replace a known source
- [ ] An older request without `utm_` fields still returns 201
- [ ] `npm run build` and `node scripts/check-launch.mjs` pass

# Part 3. Editable dropdowns

## Which ones
- **Editable in R1:** lost reasons, sources, campaign channels, and the source and medium names used in tagged links.
- **Fixed in R1:** account type, task status and campaign status, because the app's behavior depends on them.

## Table: `field_options`

| Column | Notes |
|---|---|
| `field` | `lost_reason`, `source`, `channel`, `utm_source` or `utm_medium` |
| `key` | Fixed, and what records store. Primary key with `field` |
| `label`, `position` | Editable |
| `system` | True when code relies on it. Can be renamed, not archived |
| `archived_at`, `created_by`, `updated_by`, `created_at`, `updated_at` | As on other tables |

## Behavior
- **Renaming** an option updates it everywhere it is shown.
- **Archiving** hides it from new choices. Records that already use it keep it.
- **People and deals share one source list.** `website_form` and `website_connect` mean the same thing, so the migration turns both into `website_form`.
- **System sources:** `claude_hunt`, `outlook_import`, `website_form`, `website_booking`, `manual`. The `cold_email` channel is also a system option, because new campaigns start with it.
- **Each list keeps at least one option.**
- **Lists of people** still take only three of the sources: Claude Hunt, Outlook Import and Manual.
- **For tagged links,** the label and key are the same lowercase name, so a used name cannot be renamed, only archived.

The migration also removes the fixed list on `campaigns.channel`, in place, and turns saved lost reasons into keys.

## API
`GET /api/options`, `POST /api/options/:field`, `PATCH /api/options/:field/:key` for the label, `PUT /api/options/:field/order`, and `archive` and `restore` on an option's address.

Stages and dropdowns are both edited in **CRM Settings**, on a page called "Stages and dropdowns".

## Done when
- [ ] Add a lost reason in settings, and it is offered when closing a deal, with no code change
- [ ] Rename a source, and existing people show the new name
- [ ] Archive a channel, and old campaigns still show it
- [ ] Archiving `website_form` is refused

# Part 4. Do not contact

## Table: `do_not_contact`
`email` (primary key, ignoring case), `reason` (`asked` or `bounced`), `created_by`, `created_at`. It is separate from `contacts`, so it survives when a person is erased.

## Behavior
- **Marking** is one click on a person, or an option when logging a reply or a bounce. It can be undone by hand.
- **Shown** as a clear badge on the person and their open deals.

| Action | For a marked person |
|---|---|
| CSV or JSON import | Skipped, with the reason "Do not contact". Opportunities and tasks that name them are skipped too |
| Outreach sync, `contacts` | Not created, filled in or added to a list. Returned in a new `blocked` list so Claude can drop them |
| Outreach sync, `updates` | Logged if they are already in the CRM. Never creates them. `Bounced` marks the address, once |
| Add to a list or campaign, or push to pipeline | Left out, and the result says how many |
| Send Email | Disabled, with the reason |
| `/connect` brief | **Arrives as normal**, because they wrote to you. The mark stays until you remove it |
| Follow-up and try-again reminders | Hidden |

- **When a person is erased,** by hand or by the 6-month cleanup, an `asked` mark keeps the email address and nothing else, not even who marked it or when. A `bounced` mark is deleted with them.
- **Changing a marked person's address:** an `asked` mark covers the new address too. A `bounced` mark is removed.
- **Exports** of people and opportunities always have a "Do not contact" column.
- **Privacy page:** add that if you ask not to be contacted, your email address is kept so that request can be honored.

## Done when
- [ ] Mark someone, erase them, import them again, and they are skipped
- [ ] A sync of 10 contacts with 1 marked creates 9 and returns 1 in `blocked`
- [ ] A marked person sends a brief, and it reaches the CRM with the badge showing

# Part 5. Hand-logged email
Today the timeline accepts only notes, calls and sent emails, so a reply cannot be logged by hand.

- **Log a reply:** date, short summary and optional Outlook link. Moves the deal to the `replied` stage. Offers "They asked me to stop", which marks the person and leaves the deal where it is. The campaign that last emailed them gets the reply.
- **Log a bounce:** marks the person Do not contact with the reason `bounced`.
- **Snippets only:** emails save the subject and the first 255 characters. Today, Send Email saves the full message. Outlook sync must do the same when it arrives in R4.
- **API:** `POST /api/activities` also accepts `email_received` and `email_bounced`, plus `occurred_at` and `web_link`. Links must start with `https://`.

## Done when
- [ ] Log a reply, and the deal moves, the campaign's reply count rises, and the timeline shows the date given
- [ ] Send a 2,000-character email from a record, and 255 characters are stored

# Part 6. Finding and retrying leads
- **Why picked:** people gain `picked_reason`, up to 500 characters. Imports and outreach sync accept it. It shows on the person and as a list column. An existing reason is never overwritten by either. It also shows on the person's opportunities.
- **Try again:** closing a deal as lost offers an optional date, saved as `retry_on`. On that day the deal appears under "Needs follow-up", marked "Try again", with a button to reopen it in a stage you choose. Reopening clears the date.
- **Only lost deals** can have a try-again date. It does not hold back the 6-month privacy cleanup, and the dialog says so for website leads.

## Done when
- [ ] Import a file with a `picked_reason` column, and the reason shows on each person
- [ ] A lost deal with today's date appears on the dashboard, and Reopen puts it back on the board

# Part 7. Tagged links
On a campaign: **Copy tagged link**.

1. Choose a page on the site. The default is `/connect`.
2. Choose a source and medium from the lists in Part 3. The last ones used for that channel are filled in.
3. The campaign tag is made from the campaign's name: lowercase, with hyphens.
4. Copy the link.

- **Starting names:** sources `outreach`, `linkedin`, `partner`; mediums `email`, `social`, `referral`.
- **Tags are unique** among campaigns, including archived ones. If a name gives a tag that is taken, a number is added.
- **Archived sources and mediums** are not offered, except on a campaign that already uses one. Links already shared keep working.
- **Changing a tag** after its link was copied shows a warning, because results would split in two.
- **Cloning a campaign makes a new tag.** Today the clone copies the old tag, which would mix both campaigns' results.
- **Storage:** `campaigns` gains `utm_source`, `utm_medium` and `link_copied_at`.

## Done when
- [ ] Copy a link, open it, send a brief, and the deal shows that campaign
- [ ] Clone a campaign, and its tag differs from the original
- [ ] Two campaigns cannot have the same tag

# Part 8. Small changes
- Rename UTM & Analytics to **Web Analytics** in the launcher, app switcher, menu, settings text and code comments. Addresses stay `#analytics/...`, so bookmarks still work.
- Update `workers/admin-api/README.md` for the new endpoints, `picked_reason`, `blocked` and the release steps.

# Build order
Each step can be reviewed on its own, locally.

1. **Migration and stages** (Part 1), with privacy cleanup in the same step
2. **Dropdowns and the settings page** (Part 3)
3. **Attribution** (Part 2), with the privacy page
4. **Do not contact and hand-logged email** (Parts 4 and 5)
5. **Leads, tagged links and small changes** (Parts 6 to 8)

Each step adds its own migration, starting with `0003_stages.sql`. They are released to the live database together, once approved and before outreach starts.

# Not in R1 or W1
**Named saved views are in CRM R2**, as one shared feature for Sales, Customers and RFPs.

Also later: custom fields, Outlook and SharePoint connections, RFP changes, and traffic reports by campaign result. See the story map.
