# Command Center (admin.briefmason.com)

One Cloudflare Worker serves the dashboard (`admin/index.html`) and its API. CRM records live in D1 (`migrations/`), and Cloudflare Access handles sign-in. It is separate from the website's Pages project, so `npm run deploy` does not touch it.

Run every command from the repository root.

## Set up once

1. **Create the database.** Copy the `database_id` it prints into `workers/admin-api/wrangler.jsonc`, then create the tables.

   ```sh
   npx wrangler login
   npx wrangler d1 create brief-mason-admin
   npx wrangler d1 migrations apply DB --remote -c workers/admin-api/wrangler.jsonc
   ```

   If `d1 create` offers to edit a config file for you, say no.

2. **Set up Access before deploying.** In Cloudflare Zero Trust, add two self-hosted applications:

   | Application | Address | Policy |
   |---|---|---|
   | Command Center | `admin.briefmason.com` | Allow, only your email addresses |
   | Outreach sync | `admin.briefmason.com/api/outreach/sync` | Bypass, everyone |

   The second lets the Python script through without a sign-in page. The Worker still requires `OUTREACH_API_KEY` there.

   In `wrangler.jsonc`, set `ACCESS_TEAM_DOMAIN` (like `yourteam.cloudflareaccess.com`) and `ACCESS_AUD` (the Application Audience tag of **Command Center**). The API refuses everyone until both are set.

3. **Give a Google service account access to GA4.** In Google Cloud, enable the Google Analytics Data API, create a service account and download a JSON key. In GA4, under Property access management, add the service account's email as a Viewer. Keep the key file outside this repository.

4. **Deploy, then add the secrets.**

   ```sh
   npx wrangler deploy -c workers/admin-api/wrangler.jsonc
   npx wrangler secret put GA4_PROPERTY_ID -c workers/admin-api/wrangler.jsonc
   npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON -c workers/admin-api/wrangler.jsonc < /path/outside/repo/key.json
   npx wrangler secret put OUTREACH_API_KEY -c workers/admin-api/wrangler.jsonc
   ```

   `GA4_PROPERTY_ID` is the numeric property ID, not the `G-` measurement ID. Make an API key with `openssl rand -hex 32`. Secrets take effect at once.

5. **Connect the website form.** In the `brief-mason` Pages project, open Settings and, for **Production** only, add:

   - a service binding named `ADMIN_API` that points to the `brief-mason-admin` Worker
   - a secret named `OUTREACH_API_KEY` with the same value as above

   Then redeploy the site. Until both exist, briefs are still stored in KV and emailed, but do not reach the CRM. Briefs sent before this are not copied over.

After later changes, run the `deploy` command again, with `d1 migrations apply` first if you added a migration.

### Moving from leads to the Sales tables

`0002_sales.sql` copies `leads` and `outreach_log` into the new tables. The new Worker needs those tables, and a lead saved by the old Worker after the copy is left behind. So apply the migration and deploy straight after it. The old tables stay in place, so the previous version still runs if you roll back.

### Editable stages and dropdowns

`0003_stages.sql` moves pipeline stages into a table, and `0004_options.sql` does the same for dropdowns. The previous Worker cannot run after them, so back up first, then apply and deploy together. Rolling back means restoring the backup.

```sh
npx wrangler d1 export DB --remote --output /path/outside/repo/backup.sql -c workers/admin-api/wrangler.jsonc
```

### Where inquiries come from

`0005_attribution.sql` adds the `utm_` columns to deals. Release in this order:

1. Back up, apply the migrations and deploy this Worker.
2. Then publish the website, by pushing `main`.

The old website works with the new Worker. The other way round, briefs still arrive but deals lose their source.

### Do not contact and email snippets

`0006_do_not_contact.sql` adds the list of addresses, and **cuts saved emails to 255 characters for good**. Back up first.

### Campaign tags and releasing everything

`0007_leads_and_links.sql` makes campaign tags unique. If campaigns share one, the oldest keeps it and the others lose theirs. `0003` to `0007` are released together, in the order above.

## API

Access means a signed-in admin. Every change is stamped with that admin's email from the Access token. Emails sent in a request body are ignored.

| Endpoint | Who can call it | Notes |
|---|---|---|
| `GET /api/ga4/utm` | Access | `days` = 7, 28 or 90; `exclude_country=IN` leaves out India. Cached for 10 minutes. |
| `GET /api/me` | Access | Your email, and the addresses to suggest as owners |
| `GET`, `POST /api/{resource}` | Access | `accounts`, `contacts`, `deals`, `tasks`, `lists` or `campaigns`. `limit` (up to 500), `offset`, `archived` = 0, 1 or all. |
| `GET`, `PATCH`, `DELETE /api/{resource}/:id` | Access | `DELETE` archives. `PATCH {"archived": false}` restores. |
| `DELETE /api/contacts/:id?permanent=true` | Access | Erases a person. See Automatic cleanup. |
| `GET`, `POST /api/stages` | Access | Pipeline stages in order, with counts. `archived=1` adds archived ones. New stages are open: `{label, color, probability, position}` |
| `PATCH /api/stages/:key` | Access | `label`, `color` or `probability`. The key never changes. |
| `PUT /api/stages/order` | Access | `{keys}`, with every stage in use |
| `POST /api/stages/:key/archive`, `/restore` | Access | Archiving takes `move_to` if the stage is in use, and `role_to` if automation relies on it |
| `GET /api/options` | Access | Choices in editable dropdowns: `lost_reason`, `source`, `channel`, `utm_source`, `utm_medium` |
| `POST /api/options/:field`, `PATCH /api/options/:field/:key` | Access | `{label}`. Keys never change, and `utm_` names cannot be renamed. |
| `PUT /api/options/:field/order` | Access | `{keys}`, with every option in use |
| `POST /api/options/:field/:key/archive`, `/restore` | Access | Records keep an archived option. Options the app relies on cannot be archived. |
| `POST /api/{resource}/bulk` | Access | `{ids, owner_email}` |
| `POST /api/deals/:id/convert` | Access | The deal must be in the won stage and have a company |
| `GET`, `POST`, `DELETE /api/lists/:id/members` | Access | `contact_ids` or `account_ids`. Campaigns have the same route. |
| `POST /api/lists/:id/push-to-pipeline` | Access | `contact_ids`, `create_opportunity` |
| `POST /api/campaigns/:id/clone` | Access | Makes a draft with a tag of its own |
| `GET`, `POST /api/campaigns/:id/link` | Access | `GET` gives the choices. `POST {page, utm_source, utm_medium, utm_campaign}` saves them and returns the tagged `url`. Changing a tag after a link was made needs `change_tag: true`. |
| `GET`, `POST /api/activities` | Access | The timeline of one record, or of everything. `POST` logs `note`, `call`, `email_sent`, `email_received` or `email_bounced`, with optional `occurred_at`, `web_link` and, for a reply, `do_not_contact`. Emails keep 255 characters. |
| `POST /api/contacts/:id/do-not-contact` | Access | `{on}`, true or false |
| `POST /api/import/:object` | Access | `companies`, `people`, `opportunities`, `tasks` or `lists`. Up to 1000 rows. A preview unless `dry_run` is `false`. Existing records are skipped. |
| `POST /api/integrations/outlook/sync` | Access | Returns 409 until Outlook is connected |
| `POST /api/leads` | API key | The website form. Saves a contact, a note and a deal in the first stage. Takes optional `utm_source`, `utm_medium`, `utm_campaign` and `utm_content`, which are cleaned and never rejected. |
| `POST /api/outreach/sync` | API key | See below |

### Outreach sync

```sh
curl https://admin.briefmason.com/api/outreach/sync \
  -H "Authorization: Bearer $OUTREACH_API_KEY" -H 'Content-Type: application/json' \
  -d '{"updates":[{"email":"dana@example.com","name":"Dana Lee","company":"Acme","subject":"Q1 proposal capacity","wave":"Wave 1","scheduled_at":"2026-12-30T14:00:00Z","sent_status":"Scheduled"}]}'
```

- Send `updates` about emails, `contacts` and `companies` from hunting, or both. `list` puts the contacts in a list with that name.
- In `updates`, `email`, `subject` and `sent_status` (Draft, Scheduled, Sent, Bounced, Replied) are required. Times need a time zone. `replied_at` is optional. Each `wave` is a campaign.
- Up to 500 of each per call. If one is invalid, none are saved.
- Existing records only have their blanks filled in.
- A contact can have `picked_reason`, up to 500 characters, saying why they were chosen. An existing reason is never replaced.
- Sent moves a person and their open deals to the stage with the `contacted` role, and Replied to the one with `replied` (Contacted and Lead, unless you change them). Nothing moves backwards.
- Anyone marked Do not contact comes back in `blocked`, a list of email addresses. They are not created, filled in or added to a list. Emails to them are still logged if they are in the CRM. Drop these addresses from your next search.
- Bounced marks the address Do not contact.

## Automatic cleanup

Every day at 20:30 UTC the Worker erases people when all of these are true:

- the source is Website form
- they have no won deal, whatever that stage is called, and their company is not a customer
- nothing about them, their deals or their timeline has changed for `retentionMonths` (`src/data/connect.mjs`, now 6), counting a month as 30 days

Erasing removes the person, their timeline, their tasks and any deal that was not won. An address marked Do not contact because they asked is kept, and nothing else. One marked because it bounced is deleted too. This backs the promise on `/privacy`. **Move clients' deals to the won stage**, or they go too. Archiving does not count as deleting.

The number erased is in the Worker's logs. If someone asks you to delete their brief, use **Erase personal data** in their record's menu, and remove it from the `INTAKE` KV namespace as well.

## Run locally

Create `workers/admin-api/.dev.vars` (ignored by git) with `LOCAL_DEV="true"`, which turns off the Access check, and `OUTREACH_API_KEY="anything"`. Add the two Google values to see real traffic, with the JSON key on one line in single quotes. Never set `LOCAL_DEV` on the deployed Worker.

```sh
npx wrangler d1 migrations apply DB --local -c workers/admin-api/wrangler.jsonc
npx wrangler dev -c workers/admin-api/wrangler.jsonc
```
