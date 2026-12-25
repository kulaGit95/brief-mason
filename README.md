# Brief Mason website

Astro and Tailwind CSS, built to static files for Cloudflare Pages. The brief form on `/connect` posts to a Pages Function.

| Command | What it does |
|---|---|
| `npm run dev` | Live-reloading pages at localhost:4321. The form cannot send here. |
| `npm run build` | Type-checks, then builds to `dist/` |
| `npm run preview` | Serves the build at localhost:8788 with a working form and local storage |
| `npm run check:launch` | Fails until `domainRegistered` is true in `site.config.mjs` |
| `npm run deploy` | Launch check, build, then upload to Cloudflare |

The four service pillars live in `src/data/services.ts` and the set-aside table in `src/data/setasides.ts` (recheck it against sba.gov from time to time). The seven bid stages live in `src/data/lifecycle.ts` and feed the stepper and the services page.

## Before launch

1. Register briefmason.com and set up the hello@briefmason.com mailbox. Both are already in `site.config.mjs`; set `domainRegistered` to true there once you own the domain.
2. Confirm the service copy in `src/data/lifecycle.ts` and the homepage FAQ.
3. Create the Pages project and a KV namespace in Cloudflare, and bind the namespace to the project as `INTAKE`. Without it the form tells visitors their brief was not saved.
4. Briefs are stored under `brief:<time>:<id>`. Nothing sends an email when one arrives, so add a notification or check the namespace.
5. To take bookings on `/connect`, set `SCHEDULER_EMBED_URL` in `site.config.mjs`. While it is empty, the page asks people to request a Google Meet time with the form.

Brand rules are in `src/brand/brand-guide.md`.
