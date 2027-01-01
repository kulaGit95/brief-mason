// List, create, read, update and archive for the six Sales objects.
import { hasTimeline, log, now } from './activities.js';
import { clean, FIELDS } from './fields.js';
import { HttpError, json, readJson } from './http.js';
import { erase } from './people.js';
import { checkTagChange } from './links.js';
import { choicesFor } from './options.js';
import { markOf, moveMark, notMarked } from './suppression.js';

const TABLES = { accounts: 'accounts', contacts: 'contacts', deals: 'sales_deals', tasks: 'tasks', lists: 'lists', campaigns: 'campaigns' };
export const isResource = (name) => Object.hasOwn(TABLES, name);

// People in the campaign with a matching entry, from this campaign or since they joined it.
const reached = (test) => `(SELECT COUNT(DISTINCT m.contact_id) FROM campaign_members m JOIN activities x ON x.contact_id = m.contact_id
  WHERE m.campaign_id = r.id AND (x.campaign_id = r.id OR (x.campaign_id IS NULL AND x.occurred_at >= m.created_at)) AND ${test})`;
const SELECT = {
  accounts: 'SELECT r.*, (SELECT COUNT(*) FROM sales_deals d WHERE d.account_id = r.id AND d.archived_at IS NULL) AS opportunities FROM accounts r',
  contacts: `SELECT r.*, a.name AS company, ${markOf('r.email')} AS do_not_contact, (SELECT json_group_array(json_object('id', l.id, 'name', l.name)) FROM list_members m JOIN lists l ON l.id = m.list_id WHERE m.contact_id = r.id AND l.archived_at IS NULL) AS lists
    FROM contacts r LEFT JOIN accounts a ON a.id = r.account_id`,
  deals: `SELECT r.*, a.name AS company, a.account_type, c.name AS contact, c.email AS contact_email, c.picked_reason, ${markOf('c.email')} AS do_not_contact
    FROM sales_deals r LEFT JOIN accounts a ON a.id = r.account_id LEFT JOIN contacts c ON c.id = r.contact_id`,
  tasks: `SELECT r.*, r.linked_type || '/' || r.linked_id AS linked, CASE r.linked_type WHEN 'accounts' THEN (SELECT name FROM accounts WHERE id = r.linked_id)
    WHEN 'contacts' THEN (SELECT name FROM contacts WHERE id = r.linked_id) WHEN 'deals' THEN (SELECT title FROM sales_deals WHERE id = r.linked_id) END AS linked_name FROM tasks r`,
  lists: `SELECT r.*, (SELECT COUNT(*) FROM list_members m WHERE m.list_id = r.id) AS members,
    (SELECT json_group_array(k.name) FROM campaigns k WHERE k.list_id = r.id AND k.archived_at IS NULL) AS campaigns FROM lists r`,
  campaigns: `SELECT r.*, l.name AS list, (SELECT COUNT(*) FROM campaign_members m WHERE m.campaign_id = r.id) AS total,
    ${reached("x.type = 'email_sent'")} AS sent, ${reached("x.type = 'email_received'")} AS replied,
    ${reached("x.type = 'stage_change' AND x.stage_role = 'replied'")} AS leads, ${reached("x.type = 'deal_created'")} AS converted
    FROM campaigns r LEFT JOIN lists l ON l.id = r.list_id`,
};
const GROUPED = { lists: 'campaigns', contacts: 'lists' };
// `stage_old` is a leftover the database cannot drop (0003_stages.sql).
const shape = (resource, { stage_old, ...row }) => (GROUPED[resource] ? { ...row, [GROUPED[resource]]: JSON.parse(row[GROUPED[resource]]) } : row);

export async function getRow(env, resource, id) {
  const row = await env.DB.prepare(`${SELECT[resource]} WHERE r.id = ?`).bind(id).first();
  if (!row) throw new HttpError(404, 'This record no longer exists.');
  return shape(resource, row);
}

export function explain(error) {
  const text = String(error?.message);
  if (/UNIQUE constraint failed: accounts\.domain/.test(text)) return new HttpError(409, 'A company with this domain already exists. It may be archived.');
  if (/UNIQUE constraint failed: contacts\.email/.test(text)) return new HttpError(409, 'A person with this email already exists. They may be archived.');
  if (/UNIQUE constraint failed: .*(utm_campaign|campaigns_tag)/.test(text)) return new HttpError(409, 'Another campaign already uses this tag. It may be archived.');
  if (/UNIQUE constraint failed: .*lists/.test(text)) return new HttpError(409, 'A list with this name already exists.');
  if (/FOREIGN KEY constraint failed/.test(text)) return new HttpError(422, 'The linked record no longer exists.');
  return error;
}

// GET /api/deals?limit=&offset=&archived=0|1|all
export async function list(resource, url, env) {
  const whole = (key, fallback, max) => {
    const value = Number(url.searchParams.get(key) || fallback);
    if (!Number.isInteger(value) || value < 0) throw new HttpError(400, `${key} must be a whole number.`);
    return Math.min(value, max);
  };
  const where = { 1: 'WHERE r.archived_at IS NOT NULL', all: '' }[url.searchParams.get('archived')] ?? 'WHERE r.archived_at IS NULL';
  const [rows, total] = await env.DB.batch([
    env.DB.prepare(`${SELECT[resource]} ${where} ORDER BY r.id DESC LIMIT ? OFFSET ?`).bind(whole('limit', 100, 500), whole('offset', 0, 1e9)),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM ${TABLES[resource]} r ${where}`),
  ]);
  return json({ items: rows.results.map((row) => shape(resource, row)), total: total.results[0].n });
}

// Fields that follow from others. `old` is empty for a new record. Deals need `stages`.
export function settle(resource, data, old = {}, stages) {
  if (resource === 'tasks' && ('linked_type' in data || 'linked_id' in data) && !data.linked_type !== !data.linked_id) throw new HttpError(422, 'Send linked_type and linked_id together.');
  if (resource !== 'deals') return data;
  const before = stages.get(old.stage);
  const stage = stages.get(data.stage ?? old.stage) ?? stages.role('entry');
  const moved = stage.key !== old.stage;
  if (stage.kind === 'lost' && !(data.lost_reason ?? (moved ? null : old.lost_reason))) throw new HttpError(422, 'Choose a lost reason.');
  if (data.retry_on && stage.kind !== 'lost') throw new HttpError(422, 'Only a lost opportunity can have a try-again date.');
  // A probability set by hand survives a move between open stages.
  if (data.probability === null) Object.assign(data, { probability: stage.probability, probability_by_hand: 0 });
  else if ('probability' in data) data.probability_by_hand = 1;
  else if (moved && (!old.probability_by_hand || before?.kind !== 'open')) Object.assign(data, { probability: stage.probability, probability_by_hand: 0 });
  if (moved) {
    data.stage = stage.key;
    if (stage.kind === 'open') data.closed_at = null;
    else Object.assign(data, { probability: stage.probability, probability_by_hand: 0, closed_at: now(), next_follow_up_date: null });
    if (stage.kind !== 'lost') Object.assign(data, { lost_reason: null, lost_note: null, retry_on: null });
  }
  return data;
}

// `linked` is how the browser sends a task's record: "deals/3".
function linkedPair(body) {
  if (!('linked' in body)) return body;
  const [linked_type, linked_id] = String(body.linked ?? '').split('/');
  return { ...body, linked_type, linked_id };
}
async function checkLinked(env, data) {
  if (data.linked_id && !(await env.DB.prepare(`SELECT 1 FROM ${TABLES[data.linked_type]} WHERE id = ?`).bind(data.linked_id).first())) throw new HttpError(422, 'The linked record no longer exists.');
}
const listMembersInto = (env, campaignId, listId, actor) => env.DB.prepare(`INSERT INTO campaign_members (campaign_id, contact_id, created_by, created_at)
  SELECT ?1, m.contact_id, ?3, ?4 FROM list_members m JOIN contacts c ON c.id = m.contact_id WHERE m.list_id = ?2 AND ${notMarked('c.email')} ON CONFLICT DO NOTHING`).bind(campaignId, listId, actor, now());

export async function insert(env, resource, data, actor, stages) {
  settle(resource, data, {}, stages);
  await checkLinked(env, data);
  const row = { owner_email: actor, ...data, created_by: actor, updated_by: actor, created_at: now(), updated_at: now() };
  const keys = Object.keys(row);
  try {
    const { id } = await env.DB.prepare(`INSERT INTO ${TABLES[resource]} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) RETURNING id`).bind(...Object.values(row)).first();
    if (hasTimeline(resource)) await log(env, resource, id, { type: resource === 'deals' ? 'deal_created' : 'created', subject: data.title ?? data.name }, actor).run();
    if (resource === 'campaigns' && data.list_id) await listMembersInto(env, id, data.list_id, actor).run();
    return id;
  } catch (error) { throw explain(error); }
}

export async function create(resource, request, env, actor) {
  const body = linkedPair(await readJson(request));
  const choices = await choicesFor(env, resource);
  const id = await insert(env, resource, clean(resource, body, choices), actor, choices.stages);
  return json({ item: await getRow(env, resource, id) }, 201);
}

// PATCH takes any fields, plus `archived` true or false.
export async function update(resource, id, request, env, actor) {
  const body = linkedPair(await readJson(request));
  const old = await getRow(env, resource, id);
  const { stages, options } = await choicesFor(env, resource);
  const data = clean(resource, body, { partial: true, stages, options });
  if (data.start_date !== undefined || data.end_date !== undefined) {
    const [start, end] = [data.start_date === undefined ? old.start_date : data.start_date, data.end_date === undefined ? old.end_date : data.end_date];
    if (start && end && end < start) throw new HttpError(422, 'The end date is before the start date.');
  }
  if ('archived' in body && typeof body.archived !== 'boolean') throw new HttpError(422, 'archived must be true or false.');
  const archiving = 'archived' in body && body.archived !== Boolean(old.archived_at);
  const edited = Object.keys(data).filter((key) => data[key] !== old[key]);
  settle(resource, data, old, stages);
  if (archiving) data.archived_at = body.archived ? now() : null;
  if (resource === 'campaigns' && edited.includes('utm_campaign')) checkTagChange(old, data.utm_campaign, body.change_tag);
  if (!Object.keys(data).length) {
    if ('archived' in body) return json({ item: old });
    throw new HttpError(422, `Send at least one of ${Object.keys(FIELDS[resource]).join(', ')}.`);
  }
  await checkLinked(env, data);
  const keys = Object.keys(data);
  const statements = [env.DB.prepare(`UPDATE ${TABLES[resource]} SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`).bind(...keys.map((key) => data[key]), now(), actor, id)];
  if (hasTimeline(resource)) {
    if (archiving) statements.push(log(env, resource, id, { type: body.archived ? 'archived' : 'restored' }, actor));
    if (edited.includes('stage')) {
      const to = stages.get(data.stage);
      const lost = to?.kind === 'lost';
      statements.push(log(env, resource, id, { type: 'stage_change', from: stages.get(old.stage), to, subject: lost ? options.label('lost_reason', data.lost_reason) : null, body: lost ? data.lost_note ?? null : null }, actor));
    }
    const rest = edited.filter((key) => key !== 'stage' && !(edited.includes('stage') && (key.startsWith('lost_') || key === 'retry_on')));
    if (rest.length) statements.push(log(env, resource, id, { type: 'updated', subject: rest.map((key) => key.replace(/_id$/, '').replace(/_/g, ' ')).join(', ') }, actor));
  }
  if (resource === 'contacts' && edited.includes('email') && old.email) statements.push(...moveMark(env, old.email, data.email));
  if (resource === 'campaigns' && data.list_id && data.list_id !== old.list_id) statements.push(listMembersInto(env, id, data.list_id, actor));
  try { await env.DB.batch(statements); } catch (error) { throw explain(error); }
  return json({ item: await getRow(env, resource, id) });
}

// DELETE archives. People can also be erased, because /privacy promises it.
export async function remove(resource, id, url, env, actor) {
  const old = await getRow(env, resource, id);
  if (url.searchParams.get('permanent') === 'true') {
    if (resource !== 'contacts') throw new HttpError(422, 'Only people can be erased. Archive this record instead.');
    await erase(env, [id]);
    return json({ ok: true });
  }
  if (!old.archived_at) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE ${TABLES[resource]} SET archived_at = ?1, updated_at = ?1, updated_by = ?2 WHERE id = ?3`).bind(now(), actor, id),
      ...(hasTimeline(resource) ? [log(env, resource, id, { type: 'archived' }, actor)] : []),
    ]);
  }
  return json({ ok: true });
}

export function readIds(body, key = 'ids') {
  const ids = body[key];
  if (!Array.isArray(ids) || !ids.length || ids.length > 5000 || ids.some((id) => !Number.isInteger(id) || id < 1)) throw new HttpError(422, `Send ${key} as a list of record ids.`);
  return ids;
}

// POST /api/contacts/bulk { ids, owner_email }
export async function assignOwner(resource, request, env, actor) {
  const body = await readJson(request);
  const ids = readIds(body);
  if (!('owner_email' in body)) throw new HttpError(422, 'Send owner_email.');
  const { owner_email } = clean(resource, { owner_email: body.owner_email }, { partial: true });
  const [updated] = await env.DB.batch([
    env.DB.prepare(`UPDATE ${TABLES[resource]} SET owner_email = ?1, updated_at = ?2, updated_by = ?3 WHERE id IN (SELECT value FROM json_each(?4))`).bind(owner_email, now(), actor, JSON.stringify(ids)),
    ...(hasTimeline(resource) ? [log(env, resource, ids, { type: 'updated', subject: 'owner email' }, actor)] : []),
  ]);
  return json({ updated: updated.meta.changes });
}
