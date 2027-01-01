// Finding or creating companies and people in bulk, moving them through the
// pipeline, and erasing them. Whole lists go through json_each because the free
// plan caps the number of queries per request.
import { retentionMonths } from '../../../src/data/connect.mjs';
import { log, now } from './activities.js';
import { keysOf } from './stages.js';
import { forgetMarks, notMarked } from './suppression.js';

const key = (text) => (text ?? '').trim().toLowerCase();
// Shared mailboxes say nothing about where someone works.
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'zoho.com']);
const workDomain = (email) => {
  const domain = key(email).split('@')[1];
  return domain && !FREE_MAIL.has(domain) ? domain : null;
};

async function findAccounts(env, people) {
  const names = [...new Set(people.map((person) => key(person.company)).filter(Boolean))];
  const domains = [...new Set(people.flatMap((person) => [person.company_domain, workDomain(person.email)]).filter(Boolean))];
  const { results } = await env.DB.prepare(`SELECT id, name, domain FROM accounts WHERE name COLLATE NOCASE IN (SELECT value FROM json_each(?1)) OR domain IN (SELECT value FROM json_each(?2)) ORDER BY id DESC`)
    .bind(JSON.stringify(names), JSON.stringify(domains)).all();
  const byName = new Map(results.map((account) => [key(account.name), account.id]));
  const byDomain = new Map(results.filter((account) => account.domain).map((account) => [key(account.domain), account.id]));
  return (person) => byDomain.get(person.company_domain) ?? (key(person.company) ? byName.get(key(person.company)) ?? byDomain.get(workDomain(person.email)) : undefined) ?? null;
}

// Adds `account_id` to each person, creating companies that are not here yet.
export async function withAccounts(env, people, actor, owner = null) {
  let find = await findAccounts(env, people);
  const missing = new Map();
  for (const person of people) {
    if (person.account_id || find(person)) continue;
    const name = person.company?.trim() || person.company_domain;
    const domain = person.company_domain ?? workDomain(person.email);
    if (name && ![...missing.values()].some((other) => domain && other.domain === domain)) missing.set(key(name), missing.get(key(name)) ?? { name, domain });
  }
  if (missing.size) {
    const { results } = await env.DB.prepare(`INSERT INTO accounts (name, domain, owner_email, created_by, updated_by, created_at, updated_at)
      SELECT j.value ->> 'name', j.value ->> 'domain', ?2, ?3, ?3, ?4, ?4 FROM json_each(?1) j WHERE true ON CONFLICT (domain) DO NOTHING RETURNING id`)
      .bind(JSON.stringify([...missing.values()]), owner, actor, now()).all();
    if (results.length) await log(env, 'accounts', results.map((row) => row.id), { type: 'created' }, actor).run();
    find = await findAccounts(env, people);
  }
  return people.map((person) => ({ ...person, account_id: person.account_id ?? find(person) }));
}

const PERSON = ['name', 'email', 'account_id', 'phones', 'job_title', 'linkedin', 'picked_reason', 'source', 'stage', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'owner_email'];
// Inserts people whose email is not here yet. Existing people are never changed,
// unless `fillBlanks` is set, and then only where they have nothing recorded.
export async function addPeople(env, people, actor, { fillBlanks = false, owner = null } = {}) {
  const rows = (await withAccounts(env, people, actor, owner)).map((person) => ({ source: 'manual', ...person, owner_email: person.owner_email ?? owner }));
  const { results: created } = await env.DB.prepare(`INSERT INTO contacts (${PERSON.join(', ')}, created_by, updated_by, created_at, updated_at)
    SELECT ${PERSON.map((name) => `j.value ->> '${name}'`).join(', ')}, ?2, ?2, ?3, ?3 FROM json_each(?1) j WHERE true ON CONFLICT (email) DO NOTHING RETURNING id, email`)
    .bind(JSON.stringify(rows), actor, now()).all();
  const fresh = new Set(created.map((row) => row.id));
  if (created.length) await log(env, 'contacts', [...fresh], { type: 'created' }, actor).run();
  const { results: known } = await env.DB.prepare('SELECT id, email FROM contacts WHERE email IN (SELECT value FROM json_each(?))').bind(JSON.stringify(rows.map((row) => row.email).filter(Boolean))).all();
  if (fillBlanks && known.length > created.length) {
    const fill = ['account_id', 'phones', 'job_title', 'linkedin', 'picked_reason'];
    const old = known.filter((row) => !fresh.has(row.id)).map((row) => ({ ...rows.find((person) => person.email === row.email), id: row.id }));
    await env.DB.prepare(`UPDATE contacts SET ${fill.map((name) => `${name} = COALESCE(contacts.${name}, j.value ->> '${name}')`).join(', ')}, updated_by = ?2, updated_at = ?3
      FROM json_each(?1) j WHERE contacts.id = j.value ->> 'id' AND (${fill.map((name) => `(contacts.${name} IS NULL AND j.value ->> '${name}' IS NOT NULL)`).join(' OR ')})`)
      .bind(JSON.stringify(old), actor, now()).run();
  }
  return { created: [...fresh], ids: new Map(known.map((row) => [row.email, row.id])) };
}

// Adds people to a list or campaign. Anyone already there is left alone, and
// anyone marked Do not contact is left out.
export const addMembers = (env, kind, id, contactIds, actor) => env.DB.prepare(`INSERT INTO ${kind}_members (${kind}_id, contact_id, created_by, created_at)
  SELECT ?1, c.id, ?3, ?4 FROM contacts c WHERE c.id IN (SELECT value FROM json_each(?2)) AND ${notMarked('c.email')} ON CONFLICT DO NOTHING`).bind(id, JSON.stringify(contactIds), actor, now());

export async function listNamed(env, name, source, actor) {
  const find = () => env.DB.prepare('SELECT id FROM lists WHERE name = ? COLLATE NOCASE AND archived_at IS NULL').bind(name).first();
  await env.DB.prepare('INSERT INTO lists (name, source, created_by, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?3, ?4, ?4) ON CONFLICT DO NOTHING').bind(name, source, actor, now()).run();
  return (await find()).id;
}

// An email sent moves people and their open deals to the stage with the role
// `contacted`, and a reply moves them to `replied`. Nobody is ever moved
// backwards. Returns statements for a batch.
export function advance(env, contactIds, role, actor) {
  const ids = JSON.stringify(contactIds);
  const at = now();
  const target = "t.pipeline = 'sales' AND t.role = ?2";
  const current = (alias) => `${alias}.pipeline = 'sales' AND ${alias}.key = r.stage`;
  const earlier = `EXISTS (SELECT 1 FROM pipeline_stages s WHERE ${current('s')} AND s.kind = 'open' AND s.position < t.position)`;
  const people = `r.id IN (SELECT value FROM json_each(?1)) AND (r.stage IS NULL OR ${earlier})`;
  const deals = `r.contact_id IN (SELECT value FROM json_each(?1)) AND r.archived_at IS NULL AND ${earlier}`;
  const note = (table, links, where) => env.DB.prepare(`INSERT INTO activities (type, old_value, new_value, stage_key, stage_role, account_id, contact_id, deal_id, actor_email, occurred_at, created_at)
    SELECT 'stage_change', (SELECT o.label FROM pipeline_stages o WHERE ${current('o')}), t.label, t.key, t.role, ${links}, ?3, ?4, ?4 FROM ${table} r JOIN pipeline_stages t ON ${target} WHERE ${where}`).bind(ids, role, actor, at);
  return [
    note('contacts', 'r.account_id, r.id, NULL', people),
    env.DB.prepare(`UPDATE contacts AS r SET stage = t.key, updated_by = ?3, updated_at = ?4 FROM pipeline_stages t WHERE ${target} AND ${people}`).bind(ids, role, actor, at),
    note('sales_deals', 'r.account_id, r.contact_id, r.id', deals),
    env.DB.prepare(`UPDATE sales_deals AS r SET probability = CASE WHEN r.probability_by_hand THEN r.probability ELSE t.probability END, stage = t.key, updated_by = ?3, updated_at = ?4 FROM pipeline_stages t WHERE ${target} AND ${deals}`).bind(ids, role, actor, at),
  ];
}

// Opens a deal in the first stage for each person who has no open one.
export function openDeals(env, contactIds, actor, owner) {
  const at = now();
  const mine = JSON.stringify(contactIds);
  return [
    env.DB.prepare(`INSERT INTO sales_deals (title, account_id, contact_id, stage, probability, lead_source, owner_email, created_by, updated_by, created_at, updated_at)
      SELECT COALESCE(a.name, c.name), c.account_id, c.id, t.key, t.probability, c.source, COALESCE(c.owner_email, ?2), ?3, ?3, ?4, ?4
      FROM contacts c JOIN pipeline_stages t ON t.pipeline = 'sales' AND t.role = 'entry' LEFT JOIN accounts a ON a.id = c.account_id
      WHERE c.id IN (SELECT value FROM json_each(?1)) AND c.archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM sales_deals d WHERE d.contact_id = c.id AND d.archived_at IS NULL AND d.stage IN ${keysOf("kind = 'open'")})`).bind(mine, owner, actor, at),
    env.DB.prepare(`INSERT INTO activities (type, subject, account_id, contact_id, deal_id, actor_email, occurred_at, created_at)
      SELECT 'deal_created', d.title, d.account_id, d.contact_id, d.id, ?2, ?3, ?3 FROM sales_deals d WHERE d.created_at = ?3 AND d.created_by = ?2 AND d.contact_id IN (SELECT value FROM json_each(?1))`).bind(mine, actor, at),
  ];
}

// Named by what may go, so a deal whose stage is not recognized is kept.
const NOT_WON = keysOf("kind <> 'won'");
// Removes people for good, with their timeline, tasks and any deal never won.
export async function erase(env, contactIds) {
  if (!contactIds.length) return;
  const ids = JSON.stringify(contactIds);
  const deals = `SELECT id FROM sales_deals WHERE contact_id IN (SELECT value FROM json_each(?1)) AND stage IN ${NOT_WON}`;
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM tasks WHERE (linked_type = 'contacts' AND linked_id IN (SELECT value FROM json_each(?1))) OR (linked_type = 'deals' AND linked_id IN (${deals}))`).bind(ids),
    env.DB.prepare(`DELETE FROM sales_deals WHERE id IN (${deals})`).bind(ids),
    // A company that only exists because of a brief goes with the person who sent it.
    env.DB.prepare(`DELETE FROM accounts WHERE created_by = 'website-form' AND updated_by = 'website-form' AND account_type <> 'customer'
      AND id IN (SELECT account_id FROM contacts WHERE id IN (SELECT value FROM json_each(?1)))
      AND NOT EXISTS (SELECT 1 FROM contacts c WHERE c.account_id = accounts.id AND c.id NOT IN (SELECT value FROM json_each(?1)))
      AND NOT EXISTS (SELECT 1 FROM sales_deals d WHERE d.account_id = accounts.id)`).bind(ids),
    // The first version's table keeps a copy of everyone it held, under the same id.
    env.DB.prepare(`DELETE FROM leads WHERE email IN (SELECT email FROM contacts WHERE id IN (SELECT value FROM json_each(?1)))
      OR id IN (SELECT id FROM contacts WHERE created_by = 'migration' AND id IN (SELECT value FROM json_each(?1)))`).bind(ids),
    ...forgetMarks(env, ids),
    env.DB.prepare('DELETE FROM contacts WHERE id IN (SELECT value FROM json_each(?1))').bind(ids),
  ]);
}

// Keeps the promise on /privacy: briefs and booking details from people who did
// not become clients go within `retentionMonths` of the last contact. Months count as 30 days, as
// they do for the copy in KV. Stage changes are not counted as activity: a move
// someone makes also updates the record, and archiving a stage should not count.
export async function deleteExpiredBriefs(env, at = Date.now()) {
  const cutoff = new Date(at - retentionMonths * 30 * 24 * 60 * 60 * 1000).toISOString();
  const { results } = await env.DB.prepare(`SELECT c.id FROM contacts c WHERE c.source IN ('website_form', 'website_booking') AND c.updated_at < ?1
    AND NOT EXISTS (SELECT 1 FROM activities x WHERE x.contact_id = c.id AND x.type <> 'stage_change' AND x.occurred_at >= ?1)
    AND NOT EXISTS (SELECT 1 FROM sales_deals d WHERE d.contact_id = c.id AND (d.stage NOT IN ${NOT_WON} OR d.updated_at >= ?1))
    AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = c.account_id AND a.account_type = 'customer')`).bind(cutoff).all();
  await erase(env, results.map((row) => row.id));
  // The first version's table still holds its copy until it is dropped.
  await env.DB.prepare("DELETE FROM leads WHERE source = 'connect' AND status <> 'Won' AND updated_at < ?").bind(cutoff).run();
  console.log(`Cleanup deleted ${results.length} website contact(s) last active before ${cutoff}.`);
}
