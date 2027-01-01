// Actions on top of the basics: convert, push to the pipeline, members and clone.
import { log, now } from './activities.js';
import { HttpError, json, readJson } from './http.js';
import { freeTag } from './links.js';
import { addMembers, openDeals } from './people.js';
import { getRow, insert, readIds } from './resources.js';
import { loadStages } from './stages.js';
import { countMarked, markOf } from './suppression.js';

// POST /api/deals/:id/convert
export async function convert(id, env, actor) {
  const deal = await getRow(env, 'deals', id);
  const stages = await loadStages(env);
  if (stages.get(deal.stage)?.kind !== 'won') throw new HttpError(422, `Move the opportunity to ${stages.role('won').label} first.`);
  if (!deal.account_id) throw new HttpError(422, 'Link a company to this opportunity first.');
  if (!deal.converted_at) {
    await env.DB.batch([
      env.DB.prepare("UPDATE accounts SET account_type = 'customer', updated_at = ?1, updated_by = ?2 WHERE id = ?3").bind(now(), actor, deal.account_id),
      env.DB.prepare('UPDATE sales_deals SET converted_at = ?1, updated_at = ?1, updated_by = ?2 WHERE id = ?3').bind(now(), actor, id),
      log(env, 'deals', id, { type: 'converted', subject: deal.company }, actor),
    ]);
  }
  // The client folder is made here once SharePoint is connected.
  return json({ item: await getRow(env, 'deals', id), sharepoint: 'not_connected' });
}

// GET, POST or DELETE /api/lists/:id/members and /api/campaigns/:id/members
export async function members(kind, id, request, env, actor) {
  const record = await getRow(env, `${kind}s`, id);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.stage, c.job_title, a.name AS company, ${markOf('c.email')} AS do_not_contact FROM ${kind}_members m
      JOIN contacts c ON c.id = m.contact_id LEFT JOIN accounts a ON a.id = c.account_id WHERE m.${kind}_id = ? AND c.archived_at IS NULL ORDER BY c.name COLLATE NOCASE`).bind(id).all();
    return json({ members: results });
  }
  const body = await readJson(request);
  if (request.method === 'DELETE') {
    const { meta } = await env.DB.prepare(`DELETE FROM ${kind}_members WHERE ${kind}_id = ? AND contact_id IN (SELECT value FROM json_each(?))`).bind(id, JSON.stringify(readIds(body, 'contact_ids'))).run();
    return json({ removed: meta.changes });
  }
  if (record.archived_at) throw new HttpError(422, `Restore this ${kind} before adding people.`);
  let ids;
  if ('account_ids' in body) {
    const { results } = await env.DB.prepare('SELECT id FROM contacts WHERE archived_at IS NULL AND account_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(readIds(body, 'account_ids'))).all();
    ids = results.map((row) => row.id);
  } else ids = readIds(body, 'contact_ids');
  const { meta } = await addMembers(env, kind, id, ids, actor).run();
  return json({ added: meta.changes, found: ids.length, blocked: await countMarked(env, ids) });
}

// POST /api/lists/:id/push-to-pipeline { contact_ids?, create_opportunity? }
// People enter the pipeline at its first stage. Deals are only opened when asked for.
export async function pushToPipeline(id, request, env, actor) {
  const body = await readJson(request);
  await getRow(env, 'lists', id);
  const chosen = 'contact_ids' in body ? JSON.stringify(readIds(body, 'contact_ids')) : null;
  const { results: everyone } = await env.DB.prepare(`SELECT c.id, c.stage, ${markOf('c.email')} AS mark FROM list_members m JOIN contacts c ON c.id = m.contact_id
    WHERE m.list_id = ?1 AND c.archived_at IS NULL AND (?2 IS NULL OR c.id IN (SELECT value FROM json_each(?2)))`).bind(id, chosen).all();
  const results = everyone.filter((row) => !row.mark);
  const entry = (await loadStages(env)).role('entry');
  const fresh = results.filter((row) => !row.stage).map((row) => row.id);
  const done = await env.DB.batch([
    ...(body.create_opportunity === true ? openDeals(env, results.map((row) => row.id), actor, actor) : []),
    log(env, 'contacts', fresh, { type: 'stage_change', to: entry }, actor),
    env.DB.prepare('UPDATE contacts SET stage = ?, updated_at = ?, updated_by = ? WHERE id IN (SELECT value FROM json_each(?))').bind(entry.key, now(), actor, JSON.stringify(fresh)),
  ]);
  return json({ people: results.length, blocked: everyone.length - results.length, pushed: fresh.length, opportunities: body.create_opportunity === true ? done[0].meta.changes : 0 });
}

// POST /api/campaigns/:id/clone. Copies the setup, not the people or the results,
// and makes a tag of its own so that each campaign's visits can be told apart.
// As with any new campaign, people come from the target list.
export async function cloneCampaign(id, env, actor) {
  const { name, list_id, channel, criteria, message_subject, message_body } = await getRow(env, 'campaigns', id);
  const title = `${name.slice(0, 150)} (copy)`;
  const copy = await insert(env, 'campaigns', { name: title, list_id, channel, utm_campaign: await freeTag(env, title), criteria, message_subject, message_body, cloned_from: id }, actor);
  return json({ item: await getRow(env, 'campaigns', copy) }, 201);
}

// GET /api/me: who is signed in, and everyone who has owned or added something.
export async function me(env, actor) {
  // D1 allows only a few UNIONs in one query, so each table is asked separately.
  const found = await env.DB.batch(['accounts', 'contacts', 'sales_deals', 'tasks'].map((table) => env.DB.prepare(`SELECT owner_email AS email FROM ${table} UNION SELECT created_by FROM ${table}`)));
  const results = found.flatMap((table) => table.results);
  return json({ email: actor, admins: [...new Set([actor, ...results.map((row) => row.email).filter((email) => email?.includes('@'))])].sort() });
}
