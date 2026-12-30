# Brief Mason website

Astro and Tailwind CSS, built to static files for Cloudflare Pages. The brief form on `/connect` posts to a Pages Function.

| Command | What it does |
|---|---|
| `npm run dev` | Live-reloading pages at localhost:4321. The form cannot send here. |
| `npm run build` | Type-checks, then builds to `dist/` |
| `npm run preview` | Serves the build at localhost:8788 with a working form and local storage |
| `npm run check:launch` | Fails unless `domainRegistered` is true in `site.config.mjs` |
| `npm run deploy` | Launch check, build, then push committed work on `main` to GitHub. Cloudflare builds the `brief-mason` project from there. |

The four service pillars live in `src/data/services.ts` and the set-aside table in `src/data/setasides.ts` (recheck it against sba.gov from time to time). The seven bid stages live in `src/data/lifecycle.ts` and feed the stepper and the services page.

## Before launch

1. Set up the hello@briefmason.com mailbox. The address is already published in the site's JSON-LD.
2. Confirm the service copy in `src/data/lifecycle.ts` and the homepage FAQ.
3. Create the Pages project and a KV namespace in Cloudflare, and bind the namespace to the project as `INTAKE`. Without it the form tells visitors their brief was not saved.
4. Briefs are stored under `brief:<time>:<id>` for `retentionMonths` (`src/data/connect.mjs`), then emailed to `site.email`. For the email: onboard briefmason.com under Email Service > Email Sending, verify hello@briefmason.com as a destination address, and add an API token with the Email Sending: Edit permission to the Pages project as the secret `EMAIL_API_TOKEN`. If an email fails, the brief is still stored and the reason is in the function logs.
5. To add briefs to the CRM at admin.briefmason.com as well, follow `workers/admin-api/README.md`.
6. `/connect` embeds the Microsoft Bookings page set as `SCHEDULER_EMBED_URL` in `site.config.mjs`. Manage hours, services and invites in Bookings.

Brand rules are in `src/brand/brand-guide.md`.
