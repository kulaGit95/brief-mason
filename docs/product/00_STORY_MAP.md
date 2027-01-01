---
title: Brief Mason CRM and Web Analytics
type: storymap
created: 2027-01-01
updated: 2027-01-01
---

# Brief Mason CRM and Web Analytics — Story Map

Two products, mapped separately: **Brief Mason CRM** (releases R1-R4) and **Brief Mason Web Analytics**, formerly UTM & Analytics (releases W1-W2).

**Reading the cards:** `[good]` good enough to start, `[better]` can wait, `[recover]` when something goes wrong. `[R1]` or `[W1]` is the release. No release tag means an option for later.

## Source Material
- **Sales spec** — `docs/crm/01_SALES.md`
- **Shared UI spec** — `docs/crm/00_SHARED_UI.md`

## Big Story
Both statements confirmed by the owner on 2027-01-01.

### Hypothesis — Brief Mason CRM
We believe a consultant running sales, client paperwork and RFPs has no single view of where each one stands, because it is split across Outlook, Excel and SharePoint [A1].
If we build one CRM that links to those tools and that they can reshape themselves,
they will see what needs attention and act on it without hunting through three places,
resulting in fewer missed follow-ups and deadlines, and room for more clients.

### Hypothesis — Brief Mason Web Analytics
We believe the same consultant can't tell which outreach produces real inquiries.
If each lead carries its source into the CRM,
they will put effort into what wins deals, not just what gets clicks,
resulting in more customers from the same outreach time.

## Other Context
- Runs on Cloudflare Workers and D1, with lean queries and storage. No raw attachments in the database.
- Outlook (plain-text email snippets and message links) and SharePoint (folders and links) arrive in phases.
- Records are archived, not deleted, except for the 6-month privacy deletion. Exports include `created_by`, `created_at` and `owner_email`.
- `/connect` -> `/api/leads` keeps working.
- Unengaged website leads and outreach contacts are deleted after 6 months for privacy.
- Outlook, Excel and SharePoint stay in use. The CRM is the one place to see and manage the work.

## Story Map — Brief Mason CRM
Begins: You're ready to look for your first customer · Ends: An RFP's outcome is recorded and you move to the next one
Goal level: functional

### Activity: Shape the CRM
#### Step: Set stages
- Add, rename, reorder, recolor and archive stages [good] [R1]
- Archiving a stage that has deals: choose where they move [recover] [R1]
- Stages automation relies on can be renamed, but not removed without a replacement [recover] [R1]
#### Step: Adjust fields and dropdowns
- Edit dropdown choices [good] [R1]
- Add custom fields: text, number, date, dropdown [good] [R2]
- Require fields per stage [better]
#### Step: Save views
- Save the current filters and columns as a named view [good] [R2]
- Reopen, rename or delete a saved view [good] [R2]
- Use the same shared views in Sales, Customers and RFPs, such as "Review RFPs" or "Submitted RFPs" [good] [R2]
#### Step: Set the SharePoint folder template
- Edit the folder template as a simple list [good] [R4]
- Use different templates by customer type [better]

### Activity: Find leads
#### Step: Hunt with Claude, or receive a /connect inquiry
- /connect inquiries arrive as new deals with their source [good] [R1]
- Claude sends leads straight to the CRM [better]
#### Step: Pick who fits
- See why each lead was picked [good] [R1]
- See a fit score [better]
#### Step: Import them
- Delete unengaged website leads and outreach contacts after 6 months, keeping only Do not contact emails [good] [R2]
- Preview the import and skip duplicates [good] [R1]
- Skip anyone marked Do not contact [good] [R1]
- Undo a bad import in one step [recover] [R2]

### Activity: Start conversations
#### Step: Email from Outlook
- Open an Outlook email from the record [good] [R1]
- Log the email by hand [good] [R1]
- Email bounces: mark it and stop [recover] [R1]
#### Step: See who replied
- Log a reply by hand [good] [R1]
- Connect Outlook so replies appear and move the deal [better] [R4]
- They ask to stop: mark Do not contact [recover] [R1]
#### Step: Follow up
- Set a follow-up date [good] [R1]
- See who is due today [good] [R1]

### Activity: Win the customer
#### Step: Hold the discovery call
- Record call notes [good] [R1]
#### Step: Agree pricing
- Record the price [good] [R2]
#### Step: Send the quotation
- Record the quotation date and link the file [good] [R2]
- Use quotation templates [better]
- Get expiry reminders [better]
- They go quiet or say no: record a reason and an optional date to try again [recover] [R1]
#### Step: Sign the contract and NDA
- Link the signed contract and NDA [good] [R2]
#### Step: Convert to customer
- Convert a won deal to a customer [good] [R2]

### Activity: Look after the customer
#### Step: Create their SharePoint folders from the template
- Paste a link to their SharePoint folder [good] [R2]
- Create the folders from the template in one click [better] [R4]
- Relink a moved folder or broken link [recover] [R2]
- Retry safely if folder creation fails halfway [recover] [R4]
#### Step: File paperwork
- Link each contract, NDA and client document [good] [R2]
- See SharePoint files inside the CRM [better]
- Flag expiring contracts [better]
#### Step: Track invoices
- Log number, amount, due date, paid or not, and a link [good] [R2]
- Flag overdue invoices [better]
#### Step: Share monthly progress through their linked Excel file
- Link their Excel progress file [good] [R2]
- Set a monthly reminder to send the update [good] [R2]

### Activity: Decide on an RFP
#### Step: Log it against the customer
- Create the RFP from the customer's record with agency, solicitation number, link and due date [good] [R3]
- Pre-fill details from a file Claude prepares [better]
#### Step: Review it
- Note the key requirements [good] [R3]
- Use a short, editable go/no-go checklist [better]
#### Step: Decide go or no-go
- Record go or no-go with a reason [good] [R3]
- Reopen a no-go with its history intact [recover] [R3]

### Activity: Develop the response
#### Step: Track deadlines
- Track separate dates for questions due and submission due [good] [R3]
- Store time and agency time zone, and show local time beside it [good] [R3]
#### Step: Resolve Q&A
- Log each question with its answer and status [good] [R3]
#### Step: Handle amendments
- Log each amendment with its date, link and what changed [good] [R3]
- Deadline moves: update it and keep the old one in the history [recover] [R3]
#### Step: Get customer sign-off
- Show a sign-off state inside In-Progress: with customer, changes requested, approved [good] [R3]
- Move to Submitted only after approval and the customer has submitted [good] [R3]
- Record when the package went to the customer [good] [R3]
- Log each revision round and what they asked for [good] [R3]
- Record their sign-off [good] [R3]
#### Step: Mark Submitted once the customer submits
- Record when and how the customer submitted, with a link to the confirmation [good] [R3]
- Use a reusable submission checklist [better]
- Move the SharePoint folder as the stage changes [better]
- Deadline missed: close the RFP with that reason [recover] [R3]

### Activity: Close it out
#### Step: Follow the award
- Set a date to check for the award [good] [R3]
#### Step: Record Won or Lost
- Record the reason and award amount [good] [R3]
- See win rate by customer and agency [better]
- Award protested or reversed: reopen the RFP [recover] [R3]
#### Step: Record Cancelled, from any open stage (Review, In-Progress or Submitted)
- Cancel with a note [good] [R3]

## Story Map — Brief Mason Web Analytics
Begins: You're about to share a link · Ends: You decide where to spend your outreach time next
Goal level: functional

### Activity: Tag your outreach
#### Step: Build a tagged link from a CRM campaign
- Pick source, medium and campaign names from a list, so one campaign is not split in two [good] [W1]
#### Step: Copy it into an email or post
- Copy the finished link [good] [W1]

### Activity: Bring leads in with their source
#### Step: Remember the source while someone browses
- Keep the source from the landing page through to /connect [good] [W1]
#### Step: Send it with the /connect form
- Pass the source through /connect -> /api/leads [good] [W1]
- No source found: save "Unknown" and still deliver the inquiry [recover] [W1]
- Say on the privacy page that the visit's source is received with a brief [good] [W1]
#### Step: Show it on the lead
- Show source and campaign on the CRM record [good] [W1]
- Add Microsoft Bookings meetings by hand with source "Website booking" [good] [W1]

### Activity: See what's working
#### Step: Check visits by source and campaign
- See visits by source and campaign [good] [W2]
- Filter out your own traffic [good] [W2]
#### Step: See visits, /connect views and briefs sent
- See the steps from visit to brief sent [good] [W2]

### Activity: Connect it to real deals
#### Step: See leads, calls and customers won per campaign
- Count cold email replies from CRM campaigns alongside web-attributed leads [good] [W2]
#### Step: Decide what to repeat or stop
- Compare campaigns by customers won, not clicks [good] [W2]

## Releases — Brief Mason CRM

### R1: Start outreach — build to learn
- **Description:** new and editable stages, editable dropdowns, import with preview, Outlook email from the record, hand-logged replies, follow-up dates, Do not contact
- **Target users:** the owner, before the first customer
- **Target outcome:** contact the first leads, never miss a follow-up, and find out whether they reply
- **Metrics:** people contacted; replies; discovery calls booked; overdue follow-ups
- **Approach:** build stage storage first, while there are no real deals to migrate

### R2: Win and look after the first customer
- **Description:** quotation, contract and NDA links, SharePoint and Excel links, invoices, custom fields, one shared saved-view feature for Sales, Customers and RFPs, undo import, wider privacy deletion
- **Target users:** the owner, with a first customer
- **Target outcome:** reach everything from quotation to progress from one customer record
- **Metrics:** time from call to signature; documents that still had to be hunted for
- **Approach:** the wider privacy deletion must be live within 6 months of the first outreach

### R3: Run the first RFP
- **Description:** RFPs on D1, linked to a customer, with Q&A, amendments, deadlines, sign-off states and outcome
- **Target users:** the owner, writing for an existing customer
- **Target outcome:** take an RFP from review to submission without missing a date or a revision request
- **Metrics:** deadlines met; sign-off rounds per RFP
- **Approach:** start when the first customer is close to signing. RFP views saved in R2 need to carry over when the RFP screen moves from sample data to D1

### R4: Connect Microsoft
- **Description:** Outlook replies as snippets with links; SharePoint folders from an editable template
- **Target users:** the owner, with enough volume for hand-logging to hurt
- **Target outcome:** stop logging emails and creating folders by hand
- **Metrics:** emails still logged by hand; folders created by template

## Releases — Brief Mason Web Analytics

### W1: Know where each lead came from
- **Description:** tagged links, source carried through the /connect form to the CRM, "Unknown" fallback, privacy page update, manual "Website booking" source
- **Target users:** the owner, as outreach starts
- **Target outcome:** see where a website lead came from without asking
- **Metrics:** share of website leads with a known source
- **Approach:** ship with CRM R1. A source that is not captured cannot be recovered later

### W2: See what wins work
- **Description:** traffic and conversion steps, joined to CRM results, with cold email replies counted too
- **Target users:** the owner, once there are enough leads to compare
- **Target outcome:** choose which outreach to repeat or stop
- **Metrics:** decisions changed because of it

## Build Order
1. CRM R1 with W1, before outreach starts
2. CRM R2, as the first deal nears a quotation
3. CRM R3, when the first customer is close to signing
4. CRM R4 and W2, once there is enough activity to justify them

## Discussions We Still Need to Have

| ID | Discussion | Why it matters | Where | Status |
|---|---|---|---|---|
| D1 | Is privacy deletion an exception to archive-only, and does it cover outreach contacts? | Today it permanently erases people, and only website leads | CRM | done: see Decisions 2027-01-01 |
| D2 | Store email snippets or full plain text? | The brief says snippets; the Sales spec says full text | CRM | done: see Decisions 2027-01-01 |
| D3 | What separates Prospect from Discovery? | The Sales spec describes Prospect as "Discovery call / active qualification" | CRM | done: see Decisions 2027-01-01 |
| D4 | What happens to automatic moves when a stage is renamed or removed? | Sent emails and replies move deals by stage name today | CRM | done: see Decisions 2027-01-01 |

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2027-01-01 | Sales stages: New, Contacted, Lead, Prospect, Discovery, Quotation, Contract/NDA, Closed Won, Closed Lost | Matches how a deal is really won |
| 2027-01-01 | RFP stages: Review, In-Progress, Submitted, Won, Lost, Disqualified, Cancelled. Cancelled is available from any open stage. No On Hold for now | Matches the real RFP lifecycle |
| 2027-01-01 | Every RFP links to a customer, and tracks Q&A, amendments/addenda and submission deadlines | RFPs are only written for existing customers |
| 2027-01-01 | Link each customer's Excel progress file; no live sync | Lean start |
| 2027-01-01 | Fields, dropdowns, stages, views and SharePoint folder templates are editable in the UI | The owner works as a CRM user, not a developer |
| 2027-01-01 | The first release is a lean foundation, ready before outreach starts | There are no records yet |
| 2027-01-01 | Stage label, order and color are editable in the UI. Each stage keeps a fixed internal meaning (such as replied, won or cancelled) | Renaming a stage never breaks automation |
| 2027-01-01 | Prospect means interested, call not held yet. Discovery means call booked or held | The two overlapped in the Sales spec |
| 2027-01-01 | CRM backbone kept: 8 activities | Matches how the owner works, from first customer to RFP closeout |
| 2027-01-01 | The 6-month privacy deletion is the one exception to archive-only. It also covers outreach contacts who never engaged | Data is not kept on people who never responded |
| 2027-01-01 | Anyone can be marked Do not contact. After deletion only their email address is kept | Claude and imports never add them again |
| 2027-01-01 | Store a short plain-text snippet and a link to the Outlook message, not the full body. Replaces the full-text rule in `01_SALES.md` | Leaner storage; the email stays in Outlook |
| 2027-01-01 | Details for activities 1-4 kept, as suggested by Claude | Reviewed by the owner |
| 2027-01-01 | The customer submits to the agency, after signing off the package. The RFP is marked Submitted only once they have submitted | How the work is really handed over |
| 2027-01-01 | RFP deadlines store a time and the agency's time zone, and show local time beside it | A date alone can miss a deadline by hours |
| 2027-01-01 | The RFP screen is rebuilt on D1 | It runs on sample data today, so nothing is saved |
| 2027-01-01 | Details for activities 5-8 kept, as suggested by Claude | Reviewed by the owner |
| 2027-01-01 | CRM releases R1-R4 kept, in this order | Each matches what the owner can do at that point |
| 2027-01-01 | Custom fields wait for R2 | They can be added without disturbing records, and outreach will show which are needed |
| 2027-01-01 | Customer sign-off is tracked as states inside In-Progress, not as new stages | Keeps the agreed RFP stages |
| 2027-01-01 | Saved named views are one shared feature across Sales, Customers and RFPs, in R2 | Filters should not be rebuilt each time |
| 2027-01-01 | Web Analytics backbone and releases W1-W2 kept | W1 ships with CRM R1; W2 waits for data |
| 2027-01-01 | Microsoft Bookings meetings are added by hand, with source "Website booking" | They do not reach `/api/leads` |
| 2027-01-01 | This map overrides older specs where they differ: in `01_SALES.md`, the stages and email storage; in `00_SHARED_UI.md`, the sales and RFP stages and the UTM & Analytics name | The map is the newer source |

## Assumptions & Evidence

| ID | Claim | Fact or assumption | Evidence | Cost if wrong |
|---|---|---|---|---|
| F1 | There are 0 leads, 0 customers and 0 open RFPs | fact | Owner, 2027-01-01 | |
| A1 | Scattered tools will cause missed follow-ups and deadlines | assumption | Expected; nothing has slipped yet | medium |

## Change Log
- 2027-01-01 — File created with confirmed decisions, constraints and open discussions
- 2027-01-01 — CRM backbone added; D3 and D4 settled
- 2027-01-01 — Details added for activities 1-4; D1 and D2 settled
- 2027-01-01 — Details added for activities 5-8, with a customer sign-off step
- 2027-01-01 — CRM cards tagged and releases R1-R4 added
- 2027-01-01 — Shared saved views, Web Analytics map, releases W1-W2 and build order added. Map complete
- 2027-01-01 — Both Big Story statements confirmed
