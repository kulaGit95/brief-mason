// The timeline. Every change to a company, person or opportunity lands here with
// the signed-in admin's address, which callers cannot supply.
import { HttpError, json, readJson } from './http.js';
import { advance } from './people.js';
import { mark } from './suppression.js';

export const now = () => new Date().toISOString();

// How a row in each table links to the timeline.
const LINKS = {
  accounts: ['accounts', 'r.id, NULL, NULL'],
  contacts: ['contacts', 'r.account_id, r.id, NULL'],
  deals: ['sales_deals', 'r.account_id, r.contact_id, r.id'],
};
export const hasTimeline = (resource) => resource in LINKS;

// Emails keep this much plain text and a link to the original, never the message.
export const SNIPPET = 255;
export const snippetOf = (text) => {
  const plain = (text ?? '').replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim();
  // A cut in the middle of an emoji would leave half of it behind.
  return plain.slice(0, SNIPPET).replace(/[\ud800-\udbff]$/, '') || null;
};

// Logs one entry for each id in a list, with one query. `from` and `to` are stages.
export function log(env, resource, ids, { type, subject = null, body = null, from = null, to = null, email = {} }, actor) {
  const [table, links] = LINKS[resource];
  const at = now();
  return env.DB.prepare(`INSERT INTO activities (type, subject, body, old_value, new_value, stage_key, stage_role, actor_email, occurred_at, created_at, snippet, direction, web_link, campaign_id, account_id, contact_id, deal_id)
    SELECT ?1, ?2, ?3, ?4, ?5, ?9, ?10, ?6, ?11, ?7, ?12, ?13, ?14, ?15, ${links} FROM ${table} r WHERE r.id IN (SELECT value FROM json_each(?8))`)
    .bind(type, subject, body, from?.label ?? null, to?.label ?? null, actor, at, JSON.stringify([ids].flat()), to?.key ?? null, to?.role ?? null,
      email.at ?? at, email.snippet ?? null, email.direction ?? null, email.link ?? null, email.campaign ?? null);
}

const COLUMNS = { accounts: 'account_id', contacts: 'contact_id', deals: 'deal_id', campaigns: 'campaign_id' };

// GET /api/activities?deals=3 for one record, or without one for the newest of all.
export async function listActivities(url, env) {
  const limit = Math.min(Number(url.searchParams.get('limit')) || 200, 500);
  const on = Object.keys(COLUMNS).find((key) => url.searchParams.has(key));
  let where = "x.type <> 'updated'";
  const args = [];
  if (on) {
    const id = Number(url.searchParams.get(on));
    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, `${on} must be a record id.`);
    args.push(id);
    where = `x.${COLUMNS[on]} = ?1`;
    // A deal also shows the emails of its primary contact.
    if (on === 'deals') where = `(${where} OR (x.type LIKE 'email%' AND x.contact_id = (SELECT contact_id FROM sales_deals WHERE id = ?1)))`;
  }
  const { results } = await env.DB.prepare(`SELECT x.*, a.name AS account_name, c.name AS contact_name, d.title AS deal_title
    FROM activities x LEFT JOIN accounts a ON a.id = x.account_id LEFT JOIN contacts c ON c.id = x.contact_id LEFT JOIN sales_deals d ON d.id = x.deal_id
    WHERE ${where} ORDER BY x.occurred_at DESC, x.id DESC LIMIT ${limit}`).bind(...args).all();
  return json({ activities: results });
}

const TYPES = ['note', 'call', 'email_sent', 'email_received', 'email_bounced'];
function readTime(value) {
  if (value === undefined || value === null || value === '') return null;
  const time = typeof value === 'string' && /T.*(Z|[+-]\d\d:?\d\d)$/.test(value) ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) throw new HttpError(422, 'occurred_at must be an ISO 8601 time with a time zone.');
  if (time > Date.now() + 300_000 || time < Date.UTC(2000, 0)) throw new HttpError(422, 'Choose a date that is not in the future.');
  return new Date(time).toISOString();
}
function readLink(value) {
  if (value === undefined || value === null || value === '') return null;
  const link = typeof value === 'string' ? value.trim() : '';
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(link) || link.length > 2000 || !URL.canParse(link)) throw new HttpError(422, 'The link must start with https:// and be under 2,000 characters.');
  return link;
}

// POST /api/activities { on: "deals", id: 3, type, subject, body, occurred_at, web_link, do_not_contact }
// for notes, calls and emails logged by hand. `do_not_contact` goes with a reply
// that asks you to stop. A bounce always marks the address.
export async function addActivity(request, env, actor) {
  const { on, id, type, subject, body, occurred_at, web_link, do_not_contact: stop = false } = await readJson(request);
  if (!hasTimeline(on) || !Number.isInteger(id)) throw new HttpError(422, 'Say which accounts, contacts or deals record this belongs to.');
  if (!TYPES.includes(type)) throw new HttpError(422, `type must be one of ${TYPES.join(', ')}.`);
  for (const value of [subject, body]) if (value !== undefined && value !== null && typeof value !== 'string') throw new HttpError(422, 'subject and body must be text.');
  if (type !== 'email_bounced' && !subject?.trim() && !body?.trim()) throw new HttpError(422, 'Write something first.');
  if ((subject ?? '').length > 500 || (body ?? '').length > 20_000) throw new HttpError(422, 'Keep the subject under 500 characters and the text under 20,000.');
  if (typeof stop !== 'boolean' || (stop && type !== 'email_received')) throw new HttpError(422, 'do_not_contact is true or false, and only goes with a reply.');
  const isEmail = type.startsWith('email');
  const link = readLink(web_link);
  if (link && !isEmail) throw new HttpError(422, 'Only emails can have a link.');
  const at = readTime(occurred_at);
  const table = LINKS[on][0];
  const record = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
  if (!record) throw new HttpError(404, 'This record no longer exists.');
  const contact = on === 'contacts' ? record.id : record.contact_id;
  const answer = type === 'email_received' || type === 'email_bounced';
  if (answer) {
    const person = contact && (await env.DB.prepare('SELECT email FROM contacts WHERE id = ?').bind(contact).first());
    if (!person) throw new HttpError(422, 'Link a person first, so this is logged for them.');
    if (!person.email && (stop || type === 'email_bounced')) throw new HttpError(422, 'Add an email address to this person first.');
  }
  // Credits the campaign that last emailed them, or else the last one they joined.
  const campaign = answer ? (await env.DB.prepare(`SELECT COALESCE(
    (SELECT campaign_id FROM activities WHERE contact_id = ?1 AND type = 'email_sent' AND campaign_id IS NOT NULL AND substr(occurred_at, 1, 10) <= substr(?2, 1, 10) ORDER BY occurred_at DESC LIMIT 1),
    (SELECT campaign_id FROM campaign_members WHERE contact_id = ?1 ORDER BY created_at DESC LIMIT 1)) AS id`).bind(contact, at ?? now()).first()).id : null;
  await env.DB.batch([
    log(env, on, id, { type, subject: subject?.trim() || null, body: isEmail ? null : body?.trim() || null,
      email: { at, link, campaign, ...(isEmail && { snippet: snippetOf(body), direction: type === 'email_received' ? 'inbound' : 'outbound' }) } }, actor),
    env.DB.prepare(`UPDATE ${table} SET updated_at = ?, updated_by = ? WHERE id = ?`).bind(now(), actor, id),
    ...(type === 'email_sent' && contact ? advance(env, [contact], 'contacted', actor) : []),
    // Asking you to stop is a reply, but not a lead.
    ...(type === 'email_received' && !stop ? advance(env, [contact], 'replied', actor) : []),
    ...(stop || type === 'email_bounced' ? [mark(env, [contact], stop ? 'asked' : 'bounced', actor)] : []),
  ]);
  return json({ ok: true }, 201);
}
