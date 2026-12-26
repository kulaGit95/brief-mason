// Shown in the footer, and opens the search, sharing and JSON-LD descriptions.
const tagline = 'Bid management and RFP writing for US government contracts.';

// briefmason.com was registered on 2026-12-26. Set this to false to make
// `npm run check:launch` fail, which also stops `npm run deploy`.
export const domainRegistered = true;

export const site = {
  name: 'Brief Mason',
  // Canonical origin, no trailing slash. Used for canonical URLs, Open Graph,
  // JSON-LD, robots.txt and the sitemap.
  url: 'https://briefmason.com',
  // Published in the JSON-LD organization record.
  email: 'hello@briefmason.com',
  tagline,
  description: `${tagline} One partner from registration and readiness through submission and contract execution.`,
};

// Scheduler shown on /connect under "Book a meeting". Paste the https embed URL
// from Cal.com, CloudMeet or a Google Calendar appointment schedule (the URL
// only, not the whole <iframe> tag). Leave it empty to show a card that points
// people to the form instead.
export const SCHEDULER_EMBED_URL = '';
