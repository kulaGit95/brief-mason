// Remembers which link or website brought someone here, until the tab closes, so
// /connect can send it with a brief. Every failure is ignored on purpose: this
// must never get in the way of the page or the form.
import { cleanTag, cleanTags, tagNames } from '../data/attribution.mjs';

const KEY = 'bm.visit';
type Visit = Record<string, string>;
let current: Visit | null = null; // Used when the browser blocks storage.

const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');

// The host name only, never the address, which could hold a search or a name.
function referrer() {
  if (!document.referrer) return null;
  const host = bare(new URL(document.referrer).hostname);
  const own = bare(location.hostname);
  return host === own || host.endsWith(`.${own}`) ? null : cleanTag(host);
}

function recall(): Visit | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') ?? current; } catch { return current; }
}

// A tagged link replaces what was remembered. Any other page only fills a gap.
export function remember() {
  try {
    const params = new URLSearchParams(location.search);
    const tags = cleanTags((name: string) => params.get(name));
    const tagged = Object.keys(tags).length > 0;
    if (!tagged && recall()) return;
    const from = referrer();
    if (!tagged && !from) return;
    current = { ...tags, ...(from && { referrer: from }) };
    sessionStorage.setItem(KEY, JSON.stringify(current));
  } catch { /* Sent as unknown, or from `current`. */ }
}

// Adds the visit to a form about to be sent. A site that linked here without
// tags counts as a referral.
export function addVisit(data: FormData) {
  try {
    const visit = recall();
    if (!visit) return;
    const tags: Visit = visit.utm_source || !visit.referrer ? visit : { utm_medium: 'referral', ...visit, utm_source: visit.referrer };
    for (const name of tagNames) if (tags[name]) data.set(name, tags[name]);
  } catch { /* The brief goes without it. */ }
}
