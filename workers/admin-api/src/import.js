// POST /api/import/:object { rows, mapping?, dry_run?, list? }
// A dry run reports what would happen and writes nothing. Records that are
// already here are always skipped, so edits made in the app are never overwritten.
import { log, now } from './activities.js';
import { clean, FIELDS, isEmail, toDomain } from './fields.js';
import { HttpError, json, readJson } from './http.js';
import { addMembers, addPeople, listNamed } from './people.js';
import { settle } from './resources.js';
import { byLabel, choicesFor } from './options.js';
import { marked } from './suppression.js';

const OBJECTS = { companies: 'accounts', people: 'contacts', opportunities: 'deals', accounts: 'accounts', contacts: 'contacts', deals: 'deals', tasks: 'tasks', lists: 'lists' };
const TABLES = { accounts: 'accounts', deals: 'sales_deals', tasks: 'tasks', lists: 'lists' };
// Columns that name a related record instead of giving its id.
const EXTRA = { contacts: ['company', 'company_domain'], deals: ['company', 'company_domain', 'contact_email'], tasks: ['company', 'contact_email'] };
const MAX_ROWS = 1000;
const lower = (value) => String(value ?? '').trim().toLowerCase();
const invalid = (reason) => { throw new HttpError(422, reason); };

export async function importRows(name, request, env, actor) {
  const resource = Object.hasOwn(OBJECTS, name) ? OBJECTS[name] : null;
  if (!resource) throw new HttpError(404, `Import one of ${Object.keys(OBJECTS).slice(0, 3).join(', ')}, tasks or lists.`);
  const { rows, mapping, dry_run = true, list } = await readJson(request);
  if (!Array.isArray(rows) || !rows.length) throw new HttpError(422, 'Send rows with at least one record.');
  if (rows.length > MAX_ROWS) throw new HttpError(413, `Import up to ${MAX_ROWS} records at a time.`);
  if (mapping !== undefined && (!mapping || typeof mapping !== 'object')) throw new HttpError(422, 'mapping must pair field names with column names.');
  if (list !== undefined && (resource !== 'contacts' || typeof list !== 'string' || !list.trim() || list.trim().length > 160)) throw new HttpError(422, 'list must be a list name, and only people can be added to one.');
  const allowed = [...Object.keys(FIELDS[resource]).filter((key) => !/_id$|^linked_type$/.test(key)), ...(EXTRA[resource] ?? [])];

  const choices = byLabel(await choicesFor(env, resource));

  // 1. Check each row on its own.
  const report = rows.map((_, row) => ({ row, status: 'new' }));
  const reject = (i, status, reason) => { report[i] = { row: i, status, reason }; };
  const items = rows.map((row, i) => {
    try {
      if (!row || typeof row !== 'object') invalid('This is not a record.');
      const source = Object.fromEntries(allowed.map((key) => [key, mapping ? (mapping[key] ? row[mapping[key]] : undefined) : row[key]]).filter(([, value]) => value !== undefined && value !== null && value !== ''));
      const data = clean(resource, source, choices);
      if (resource === 'deals') settle('deals', data, {}, choices.stages);
      if (source.company !== undefined) data.company = String(source.company).trim().slice(0, 160);
      if (source.company_domain !== undefined) data.company_domain = toDomain(source.company_domain);
      if (source.contact_email !== undefined) {
        data.contact_email = lower(source.contact_email);
        if (!isEmail(data.contact_email)) invalid('contact email must be an email address.');
      }
      return data;
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      reject(i, 'invalid', error.message);
      return null;
    }
  });

  // Anything about someone marked Do not contact stays out, even if they were erased.
  const stop = await marked(env, items.map((item) => lower(item?.email ?? item?.contact_email)));
  items.forEach((item, i) => { if (item && stop.has(lower(item.email ?? item.contact_email))) reject(i, 'skipped', 'Do not contact'); });

  // 2. Find related records. People may name a new company; opportunities and tasks may not.
  const open = () => items.flatMap((item, i) => (item && report[i].status === 'new' ? [[item, i]] : []));
  if (resource === 'deals' || resource === 'tasks') {
    const pick = (key) => JSON.stringify([...new Set(items.map((item) => lower(item?.[key])).filter(Boolean))]);
    const [accounts, contacts] = await env.DB.batch([
      env.DB.prepare('SELECT id, name, domain FROM accounts WHERE name COLLATE NOCASE IN (SELECT value FROM json_each(?1)) OR domain IN (SELECT value FROM json_each(?2)) ORDER BY id DESC').bind(pick('company'), pick('company_domain')),
      env.DB.prepare('SELECT id, email, account_id FROM contacts WHERE email IN (SELECT value FROM json_each(?))').bind(pick('contact_email')),
    ]);
    for (const [item, i] of open()) {
      const account = accounts.results.find((row) => item.company_domain && row.domain === item.company_domain) ?? accounts.results.find((row) => item.company && lower(row.name) === lower(item.company));
      const contact = contacts.results.find((row) => lower(row.email) === item.contact_email);
      if ((item.company || item.company_domain) && !account) { reject(i, 'invalid', `${item.company || item.company_domain} is not in Companies. Import companies first.`); continue; }
      if (item.contact_email && !contact) { reject(i, 'invalid', `${item.contact_email} is not in People. Import people first.`); continue; }
      if (resource === 'deals') Object.assign(item, { account_id: account?.id ?? contact?.account_id ?? null, contact_id: contact?.id ?? null });
      else if (contact) Object.assign(item, { linked_type: 'contacts', linked_id: contact.id });
      else if (account) Object.assign(item, { linked_type: 'accounts', linked_id: account.id });
      for (const key of EXTRA[resource]) delete item[key];
    }
  }

  // 3. Skip anything already here, or repeated in the file. Opportunities and tasks
  // have no unique key, so the same title on the same record counts as a repeat.
  const keyOf = {
    accounts: (item) => (item.domain ? `d:${item.domain}` : `n:${lower(item.name)}`),
    contacts: (item) => item.email,
    deals: (item) => `${lower(item.title)}|${item.account_id ?? ''}|${item.contact_id ?? ''}`,
    tasks: (item) => `${lower(item.title)}|${item.due_date ?? ''}|${item.linked_type ?? ''}|${item.linked_id ?? ''}`,
    lists: (item) => lower(item.name),
  }[resource];
  const existing = new Set();
  const list1 = (key) => JSON.stringify(open().map(([item]) => item[key]).filter(Boolean));
  if (resource === 'contacts') {
    const { results } = await env.DB.prepare('SELECT email FROM contacts WHERE email IN (SELECT value FROM json_each(?))').bind(list1('email')).all();
    for (const row of results) existing.add(lower(row.email));
  } else {
    const label = resource === 'accounts' || resource === 'lists' ? 'name' : 'title';
    const active = resource === 'lists' ? 'AND archived_at IS NULL' : '';
    const { results } = await env.DB.prepare(`SELECT * FROM ${TABLES[resource]} WHERE (${label} COLLATE NOCASE IN (SELECT value FROM json_each(?1)) ${resource === 'accounts' ? 'OR domain IN (SELECT value FROM json_each(?2))' : ''}) ${active}`)
      .bind(...(resource === 'accounts' ? [list1('name'), list1('domain')] : [list1(label)])).all();
    for (const row of results) {
      existing.add(keyOf(row));
      if (resource === 'accounts') existing.add(`n:${lower(row.name)}`);
    }
  }
  const members = []; // Emails of people already here, who can still join the list.
  for (const [item, i] of open()) {
    const key = keyOf(item);
    if (!key) continue;
    if (existing.has(key)) {
      reject(i, 'skipped', 'Already in the CRM');
      if (resource === 'contacts') members.push(item.email);
    } else existing.add(key);
  }

  const ready = open();
  const count = (status) => report.filter((row) => row.status === status).length;
  const summary = () => ({ dry_run: dry_run !== false, new: count('new'), skipped: count('skipped'), invalid: count('invalid'), rows: report.filter((row) => row.status !== 'new') });
  if (dry_run !== false) return json(summary());

  // 4. Write. The unique indexes still have the last word if someone else got there first.
  let created = [];
  if (resource === 'contacts') {
    const added = ready.length ? await addPeople(env, ready.map(([item]) => item), actor, { owner: actor }) : { created: [] };
    created = added.created;
    if (list) {
      const listId = await listNamed(env, list.trim(), 'manual', actor);
      const { results } = await env.DB.prepare('SELECT id FROM contacts WHERE email IN (SELECT value FROM json_each(?))').bind(JSON.stringify(members)).all();
      await addMembers(env, 'list', listId, [...created, ...results.map((row) => row.id)], actor).run();
    }
  } else if (ready.length) {
    const keys = [...new Set(ready.flatMap(([item]) => Object.keys(item)))].filter((key) => key !== 'owner_email');
    const defaults = { account_type: 'prospect', probability_by_hand: 0, lead_source: 'manual', status: 'To do', source: 'manual' };
    const values = keys.map((key) => (key in defaults ? `COALESCE(j.value ->> '${key}', '${defaults[key]}')` : `j.value ->> '${key}'`));
    const { results } = await env.DB.prepare(`INSERT INTO ${TABLES[resource]} (${[...keys, 'owner_email', 'created_by', 'updated_by', 'created_at', 'updated_at'].join(', ')})
      SELECT ${[...values, "COALESCE(j.value ->> 'owner_email', ?2)"].join(', ')}, ?2, ?2, ?3, ?3 FROM json_each(?1) j WHERE true ON CONFLICT DO NOTHING RETURNING id`)
      .bind(JSON.stringify(ready.map(([item]) => item)), actor, now()).all();
    created = results.map((row) => row.id);
    if (created.length && resource in { accounts: 1, deals: 1 }) await log(env, resource, created, { type: resource === 'deals' ? 'deal_created' : 'created' }, actor).run();
  }
  return json({ ...summary(), created: created.length });
}
