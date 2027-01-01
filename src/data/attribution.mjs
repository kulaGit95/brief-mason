// How the source of a visit is cleaned. Shared by the site, the Cloudflare
// function behind /connect and the CRM Worker, so all three agree. Nothing here
// throws: an odd value is dropped, and the brief it came with still arrives.
export const tagNames = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
export const UNKNOWN = 'unknown';
const MAX = 100;

// Returns null for anything unusable, including a value with an email address in it.
export function cleanTag(value) {
  if (typeof value !== 'string' || /@|%40/i.test(value)) return null;
  const text = value.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim().toLowerCase();
  return [...text.slice(0, MAX * 2)].slice(0, MAX).join('').trim() || null;
}

// `read` gives the raw value for a name. Returns only the tags that have one.
export const cleanTags = (read) => Object.fromEntries(tagNames.map((name) => [name, cleanTag(read(name))]).filter(([, value]) => value));
