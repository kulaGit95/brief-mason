// What scripts and the website send with OUTREACH_API_KEY.
import { cleanTags, UNKNOWN } from '../../../src/data/attribution.mjs';
import { log, now } from './activities.js';
import { clean, isEmail, toDomain } from './fields.js';
import { HttpError, json, readJson } from './http.js';
import { addMembers, addPeople, advance, listNamed, openDeals, withAccounts } from './people.js';
import { loadOptions } from './options.js';
import { keysOf, stageWith } from './stages.js';
import { mark, marked } from './suppression.js';

const ACTOR = 'outreach-api';
const MAX_ROWS = 500;
// In the order an email moves through them. A sync never moves one backwards.
const SENT = { Draft: 'email_draft', Scheduled: 'email_scheduled', Sent: 'email_sent', Bounced: 'email_bounced', Replied: 'email_sent' };
const rank = (column) => `CASE ${column} WHEN 'email_draft' THEN 0 WHEN 'email_scheduled' THEN 1 WHEN 'email_sent' THEN 2 ELSE 3 END`;

const at = (where, work) => {
  try { return work(); } catch (error) {
    if (error instanceof HttpError) throw new HttpError(422, `${where}: ${error.message}`);
    throw error;
  }
};
const fail = (message) => { throw new HttpError(422, message); };

function readPerson(row, options) {
  if (!row || typeof row !== 'object') fail('must be an object.');
  const email = String(row.email ?? '').trim().toLowerCase();
  if (!isEmail(email)) fail('email is missing or invalid.');
  const { account_id, owner_email, ...person } = clean('contacts', { source: 'claude_hunt', ...row, stage: undefined, email, name: String(row.name ?? '').trim().slice(0, 120) || email }, { options });
  return { ...person, company: String(row.company ?? '').trim().slice(0, 160), company_domain: toDomain(row.company_domain ?? row.domain) };
}

function readUpdate(row, options) {
  const person = readPerson({ ...row, source: 'claude_hunt' }, options);
  const text = (key, max) => {
    const value = row[key] ?? '';
    if (typeof value !== 'string') fail(`${key} must be text.`);
    return value.trim().slice(0, max);
  };
  const date = (key) => {
    const value = text(key, 40);
    if (!value) return null;
    // Without a zone, the time would be read as UTC by accident.
    if (!/T.*(Z|[+-]\d\d:?\d\d)$/.test(value) || Number.isNaN(Date.parse(value))) fail(`${key} must be an ISO 8601 time with a time zone.`);
    return new Date(value).toISOString();
  };
  const subject = text('subject', 500);
  const status = text('sent_status', 20);
  if (!subject) fail('subject is missing.');
  if (!Object.hasOwn(SENT, status)) fail(`sent_status must be one of ${Object.keys(SENT).join(', ')}.`);
  const replied = date('replied_at') ?? (status === 'Replied' ? now() : null);
  return { person, subject, status, wave: text('wave', 80), scheduled: date('scheduled_at'), replied };
}

// POST /api/outreach/sync. Takes { contacts, companies, list } from hunting and
// { updates } about emails, together or apart. A bare array counts as contacts.
// Everything is checked before anything is saved. Anyone marked Do not contact
// comes back in `blocked`, and is never created, filled in or added to a list.
export async function syncOutreach(request, env) {
  const body = await readJson(request);
  const { contacts = [], companies = [], updates = [], list } = Array.isArray(body) ? { contacts: body } : body;
  for (const [name, rows] of Object.entries({ contacts, companies, updates })) {
    if (!Array.isArray(rows)) fail(`${name} must be a list.`);
    if (rows.length > MAX_ROWS) throw new HttpError(413, `Send at most ${MAX_ROWS} ${name} at a time.`);
  }
  if (!contacts.length && !companies.length && !updates.length) fail('Send { "contacts": [...] }, { "companies": [...] } or { "updates": [...] } with at least one record.');
  if (list !== undefined && (typeof list !== 'string' || !list.trim() || list.trim().length > 160)) fail('list must be a list name.');

  const firms = companies.map((row, i) => at(`companies[${i}]`, () => {
    const { owner_email, ...firm } = clean('accounts', row ?? {});
    return firm;
  }));
  const options = await loadOptions(env);
  const found = contacts.map((row, i) => at(`contacts[${i}]`, () => readPerson(row, options)));
  const emails = updates.map((row, i) => at(`updates[${i}]`, () => readUpdate(row, options)));

  if (firms.length) {
    await withAccounts(env, firms.map((firm) => ({ company: firm.name, company_domain: firm.domain })), ACTOR);
    // Adds details the record lacks, and leaves anything already there.
    await env.DB.prepare(`UPDATE accounts SET linkedin = COALESCE(accounts.linkedin, j.value ->> 'linkedin'), address = COALESCE(accounts.address, j.value ->> 'address'), updated_by = ?2, updated_at = ?3
      FROM json_each(?1) j WHERE (accounts.domain = j.value ->> 'domain' OR (j.value ->> 'domain' IS NULL AND accounts.name = j.value ->> 'name' COLLATE NOCASE))
        AND ((accounts.linkedin IS NULL AND j.value ->> 'linkedin' IS NOT NULL) OR (accounts.address IS NULL AND j.value ->> 'address' IS NOT NULL))`).bind(JSON.stringify(firms), ACTOR, now()).run();
  }
  const everyone = [...new Map([...emails.map((item) => item.person), ...found].map((person) => [person.email, person])).values()];
  const stop = await marked(env, everyone.map((person) => person.email));
  const people = everyone.filter((person) => !stop.has(person.email));
  const { created, ids } = people.length ? await addPeople(env, people, ACTOR, { fillBlanks: true }) : { created: [], ids: new Map() };
  let listId = null;
  if (list) {
    listId = await listNamed(env, list.trim(), 'claude_hunt', ACTOR);
    await addMembers(env, 'list', listId, people.map((person) => ids.get(person.email)), ACTOR).run();
  }
  // Emails already sent to someone who is still in the CRM stay part of the record.
  if (stop.size) {
    const { results } = await env.DB.prepare('SELECT id, email FROM contacts WHERE email IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...stop])).all();
    for (const row of results) ids.set(row.email.toLowerCase(), row.id);
  }
  const logged = emails.map((item) => ({ ...item, contact: ids.get(item.person.email) })).filter((item) => item.contact);
  if (logged.length) await saveEmails(env, logged);
  return json({ blocked: [...stop], synced: updates.length ? logged.length : people.length, leadsCreated: created.length, contactsCreated: created.length, list_id: listId });
}

// Each wave is a campaign, so its funnel fills itself in.
async function saveEmails(env, emails) {
  const waves = JSON.stringify([...new Set(emails.map((item) => item.wave).filter(Boolean))]);
  const time = now();
  const [, known] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO campaigns (name, status, created_by, updated_by, created_at, updated_at) SELECT value, 'Active', ?2, ?2, ?3, ?3 FROM json_each(?1)
      WHERE NOT EXISTS (SELECT 1 FROM campaigns k WHERE k.name = value AND k.archived_at IS NULL)`).bind(waves, ACTOR, time),
    env.DB.prepare('SELECT MAX(id) AS id, name FROM campaigns WHERE archived_at IS NULL AND name IN (SELECT value FROM json_each(?)) GROUP BY name').bind(waves),
  ]);
  const campaigns = new Map(known.results.map((row) => [row.name, row.id]));
  const entries = emails.flatMap(({ contact, subject, status, wave, scheduled, replied }) => {
    const id = `outreach:${contact}:${wave}:${subject}`;
    const common = { contact, subject, campaign: campaigns.get(wave) ?? null };
    return [{ ...common, id, type: SENT[status], direction: 'outbound', at: scheduled ?? time, dated: scheduled ? 1 : 0 },
      ...(replied ? [{ ...common, id: `${id}:reply`, type: 'email_received', direction: 'inbound', at: replied, dated: 1 }] : [])];
  });
  const get = (key) => `j.value ->> '${key}'`;
  const withStatus = (...wanted) => emails.filter((item) => wanted.includes(item.status)).map((item) => item.contact);
  const replied = [...new Set([...withStatus('Replied'), ...emails.filter((item) => item.replied).map((item) => item.contact)])];
  // Only a bounce that is news. Sending the same one again must not undo a mark
  // someone has since removed.
  const bounces = entries.filter((entry) => entry.type === 'email_bounced');
  const { results: seen } = bounces.length ? await env.DB.prepare("SELECT message_id FROM activities WHERE type = 'email_bounced' AND message_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(bounces.map((entry) => entry.id))).all() : { results: [] };
  const bounced = bounces.filter((entry) => !seen.some((row) => row.message_id === entry.id)).map((entry) => entry.contact);
  await env.DB.batch([
    mark(env, bounced, 'bounced', ACTOR),
    env.DB.prepare(`INSERT INTO campaign_members (campaign_id, contact_id, created_by, created_at) SELECT DISTINCT ${get('campaign')}, ${get('contact')}, ?2, ?3 FROM json_each(?1) j
      WHERE ${get('campaign')} IS NOT NULL ON CONFLICT DO NOTHING`).bind(JSON.stringify(entries), ACTOR, time),
    env.DB.prepare(`INSERT INTO activities (type, subject, direction, message_id, account_id, contact_id, campaign_id, actor_email, occurred_at, created_at)
      SELECT ${get('type')}, ${get('subject')}, ${get('direction')}, ${get('id')}, c.account_id, c.id, ${get('campaign')}, ?2, ${get('at')}, ?3
      FROM json_each(?1) j JOIN contacts c ON c.id = ${get('contact')} WHERE true
      ON CONFLICT (message_id) DO UPDATE SET
        occurred_at = CASE WHEN (SELECT MAX(${get('dated')}) FROM json_each(?1) j WHERE ${get('id')} = excluded.message_id) = 1 AND activities.type <> 'email_received' THEN excluded.occurred_at ELSE activities.occurred_at END,
        type = CASE WHEN ${rank('excluded.type')} > ${rank('activities.type')} THEN excluded.type ELSE activities.type END`).bind(JSON.stringify(entries), ACTOR, time),
    ...advance(env, withStatus('Sent', 'Replied'), 'contacted', ACTOR),
    ...advance(env, replied, 'replied', ACTOR),
  ]);
}

// POST /api/leads: a brief from the /connect form (functions/api/connect.js). It
// becomes a person, their company, a note with the text, and a deal in the first
// stage. Where the visit came from is cleaned, never a reason to refuse the brief.
export async function receiveBrief(request, env) {
  const actor = 'website-form';
  const body = await readJson(request);
  const visit = { utm_source: UNKNOWN, utm_medium: null, utm_campaign: null, utm_content: null, ...cleanTags((name) => body?.[name]) };
  const person = readPerson({ ...body, ...visit, source: 'website_form' }, await loadOptions(env));
  const from = [`Source: ${visit.utm_source === UNKNOWN ? 'Unknown' : visit.utm_source}`, ...['medium', 'campaign', 'content'].filter((name) => visit[`utm_${name}`]).map((name) => `${name[0].toUpperCase()}${name.slice(1)}: ${visit[`utm_${name}`]}`)].join('\n');
  const note = [typeof body.notes === 'string' ? body.notes.trim().slice(0, 20_000) : '', from].filter(Boolean).join('\n\n');
  const { ids } = await addPeople(env, [person], actor, { fillBlanks: true });
  const id = ids.get(person.email);
  const open = `contact_id = ?1 AND archived_at IS NULL AND stage IN ${keysOf("kind = 'open'")}`;
  // The first known visit stays. An empty or unknown one is replaced as a whole,
  // so a campaign is never paired with another visit's source.
  const saveVisit = (table, where) => env.DB.prepare(`UPDATE ${table} SET utm_source = ?2, utm_medium = ?3, utm_campaign = ?4, utm_content = ?5
    WHERE ${where} AND (COALESCE(utm_source, '') = '' OR (utm_source = '${UNKNOWN}' AND ?2 <> '${UNKNOWN}'))`).bind(id, visit.utm_source, visit.utm_medium, visit.utm_campaign, visit.utm_content);
  // Taking the new source puts someone from outreach who sends a brief under the
  // cleanup in people.js. Writing again also brings an archived person back.
  await env.DB.batch([
    env.DB.prepare(`UPDATE contacts SET source = 'website_form', stage = COALESCE(stage, ${stageWith('entry')}), archived_at = NULL, updated_at = ?, updated_by = ? WHERE id = ?`).bind(now(), actor, id),
    ...openDeals(env, [id], actor, null),
    saveVisit('contacts', 'id = ?1'),
    saveVisit('sales_deals', `id = (SELECT MAX(id) FROM sales_deals WHERE ${open})`),
  ]);
  const deal = await env.DB.prepare(`SELECT MAX(id) AS id FROM sales_deals WHERE ${open}`).bind(id).first();
  await log(env, 'deals', deal.id, { type: 'note', subject: 'Brief from the website', body: note }, actor).run();
  return json({ ok: true, contact_id: id, deal_id: deal.id }, 201);
}
