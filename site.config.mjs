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
  // Shown in the footer. `linkedin` is also the JSON-LD `sameAs`.
  location: 'Chennai, India',
  linkedin: 'https://www.linkedin.com/company/brief-mason',
  tagline,
  description: `${tagline} One partner from registration and readiness through submission and contract execution.`,
};

// Client login page. While this is empty the header has no Sign In button; add a
// full address, such as 'https://portal.example.com', and it appears.
export const SIGN_IN_URL = '';

// Microsoft Bookings page embedded on /connect under "Book a meeting". If you
// change provider, update src/pages/privacy.astro too.
export const SCHEDULER_EMBED_URL = 'https://bookings.cloud.microsoft/book/BriefMason3@briefmason.com/?ismsaljsauthenabled';
