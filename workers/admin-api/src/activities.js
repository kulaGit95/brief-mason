// The timeline. Every change to a company, person or opportunity lands here with
// the signed-in admin's address, which callers cannot supply.
import { HttpError, json, readJson } from './http.js';
import { advance } from './people.js';

export const now = () => new Date().toISOString();

// How a row in each table links to the timeline.
const LINKS = {
  accounts: ['accounts', 'r.id, NULL, NULL'],
  contacts: ['contacts', 'r.account_id, r.id, NULL'],
  deals: ['sales_deals', 'r.account_id, r.contact_id, r.id'],
};
export const hasTimeline = (resource) => resource in LINKS;

// Logs one entry for each id in a list, with one query. `from` and `to` are stages.
export function log(env, resource, ids, { type, subject = null, body = null, from = null, to = null }, actor) {
  const [table, links] = LINKS[resource];
  return env.DB.prepare(`INSERT INTO activities (type, subject, body, old_value, new_value, stage_key, stage_role, actor_email, occurred_at, created_at, account_id, contact_id, deal_id)
    SELECT ?1, ?2, ?3, ?4, ?5, ?9, ?10, ?6, ?7, ?7, ${links} FROM ${table} r WHERE r.id IN (SELECT value FROM json_each(?8))`)
    .bind(type, subject, body, from?.label ?? null, to?.label ?? null, actor, now(), JSON.stringify([ids].flat()), to?.key ?? null, to?.role ?? null);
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

// POST /api/activities { on: "deals", id: 3, type: "note", body } for notes, calls and sent emails.
export async function addActivity(request, env, actor) {
  const { on, id, type, subject, body } = await readJson(request);
  if (!hasTimeline(on) || !Number.isInteger(id)) throw new HttpError(422, 'Say which accounts, contacts or deals record this belongs to.');
  if (!['note', 'call', 'email_sent'].includes(type)) throw new HttpError(422, 'type must be note, call or email_sent.');
  for (const value of [subject, body]) if (value !== undefined && typeof value !== 'string') throw new HttpError(422, 'subject and body must be text.');
  if (!subject?.trim() && !body?.trim()) throw new HttpError(422, 'Write something first.');
  if ((subject ?? '').length > 500 || (body ?? '').length > 20_000) throw new HttpError(422, 'Keep the subject under 500 characters and the text under 20,000.');
  const table = LINKS[on][0];
  const record = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
  if (!record) throw new HttpError(404, 'This record no longer exists.');
  const contact = on === 'contacts' ? record.id : record.contact_id;
  await env.DB.batch([
    log(env, on, id, { type, subject: subject?.trim() || null, body: body?.trim() || null }, actor),
    env.DB.prepare(`UPDATE ${table} SET updated_at = ?, updated_by = ? WHERE id = ?`).bind(now(), actor, id),
    ...(type === 'email_sent' && contact ? advance(env, [contact], 'contacted', actor) : []),
  ]);
  return json({ ok: true }, 201);
}
