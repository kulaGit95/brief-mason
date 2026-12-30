# Command Center (admin.briefmason.com)

One Cloudflare Worker serves the dashboard (`admin/index.html`) and its API. Leads and outreach live in D1 (`migrations/`), and Cloudflare Access handles sign-in. It is separate from the website's Pages project, so `npm run deploy` does not touch it.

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

## API

| Endpoint | Who can call it | Notes |
|---|---|---|
| `GET /api/ga4/utm` | Access | `days` = 7, 28 or 90; `exclude_country=IN` leaves out India. Cached for 10 minutes. |
| `GET /api/leads` | Access | `status`, `wave`, `q`, `limit` (up to 500), `offset` |
| `POST /api/leads` | Access or API key | With the API key, a repeat email adds to that lead's notes and updates its source. Otherwise it returns 409. |
| `PATCH /api/leads/:id` | Access | Any lead field |
| `DELETE /api/leads/:id` | Access | Also deletes the lead's outreach history |
| `POST /api/outreach/sync` | API key | See below |

### Outreach sync

```sh
curl https://admin.briefmason.com/api/outreach/sync \
  -H "Authorization: Bearer $OUTREACH_API_KEY" -H 'Content-Type: application/json' \
  -d '{"updates":[{"email":"dana@example.com","name":"Dana Lee","company":"Acme","subject":"Q1 proposal capacity","wave":"Wave 1","scheduled_at":"2026-12-30T14:00:00Z","sent_status":"Scheduled"}]}'
```

- `email`, `subject` and `sent_status` (Draft, Scheduled, Sent, Bounced, Replied) are required. Times need a time zone. `replied_at` is optional.
- Up to 500 updates per call. If one is invalid, none are saved.
- An unknown email becomes a new lead. The same email, subject and wave updates the existing row, and never moves it back a step.
- Sent moves a New lead to Contacted. Replied moves a New or Contacted lead to Replied.

## Automatic cleanup

Every day at 20:30 UTC the Worker deletes leads, with their outreach history, when all of these are true:

- the source is `connect`
- the status is not Won
- nothing on the lead has changed for `retentionMonths` (`src/data/connect.mjs`, now 6), counting a month as 30 days

This backs the promise on `/privacy`. **Mark clients as Won**, or their lead goes too. Editing a status or note restarts the clock, so delete a lead by hand if you edit it long after the last contact. A lead from outreach who sends a brief becomes a `connect` lead, so the same rule applies.

The number deleted is in the Worker's logs. If someone asks you to delete their brief, remove it from the `INTAKE` KV namespace as well as from the CRM.

## Run locally

Create `workers/admin-api/.dev.vars` (ignored by git) with `LOCAL_DEV="true"`, which turns off the Access check, and `OUTREACH_API_KEY="anything"`. Add the two Google values to see real traffic, with the JSON key on one line in single quotes. Never set `LOCAL_DEV` on the deployed Worker.

```sh
npx wrangler d1 migrations apply DB --local -c workers/admin-api/wrangler.jsonc
npx wrangler dev -c workers/admin-api/wrangler.jsonc
```
