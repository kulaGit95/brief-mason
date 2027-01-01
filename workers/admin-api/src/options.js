// The choices in editable dropdowns. Records store an option's `key`, which never
// changes, so renaming an option shows everywhere at once.
import { now } from './activities.js';
import { HttpError, json, readJson } from './http.js';
import { loadStages } from './stages.js';

// Names used in tagged links are their own key: they end up in addresses and in
// Google Analytics, where a later rename could not reach.
const FIELDS = { lost_reason: {}, source: {}, channel: {}, utm_source: { tag: true }, utm_medium: { tag: true } };

const fail = (message, status = 422) => { throw new HttpError(status, message); };
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const reader = (rows) => ({
  rows,
  label: (field, key) => rows.find((row) => row.field === field && row.key === key)?.label ?? key,
  active: (field) => rows.filter((row) => row.field === field && !row.archived_at),
  // As with stages: the app sends keys and files hold labels.
  find(field, text) { return this.active(field).find((row) => row.key === text) ?? this.active(field).find((row) => same(row.label, text)); },
});
const SORTED = 'SELECT * FROM field_options ORDER BY field, archived_at IS NOT NULL, position';
export const loadOptions = async (env) => reader((await env.DB.prepare(SORTED).all()).results);

const WITH_STAGES = ['contacts', 'deals'];
const WITH_OPTIONS = ['contacts', 'deals', 'lists', 'campaigns'];
// What clean() and settle() need to check a record of this kind.
export async function choicesFor(env, resource) {
  const [stages, options] = await Promise.all([WITH_STAGES.includes(resource) ? loadStages(env) : null, WITH_OPTIONS.includes(resource) ? loadOptions(env) : null]);
  return { stages, options };
}
// The same, for values typed in a file.
export const byLabel = ({ stages, options }) => ({
  stages: stages && { ...stages, find: stages.findLabel },
  options: options && { ...options, find: (field, text) => options.active(field).find((row) => same(row.label, text)) ?? options.active(field).find((row) => row.key === text.toLowerCase()) },
});

const reply = async (env, status = 200) => json({ options: (await loadOptions(env)).rows }, status);
function readLabel(field, value) {
  const label = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (FIELDS[field].tag) {
    const tag = label.toLowerCase();
    return /^[a-z0-9]+([_-][a-z0-9]+)*$/.test(tag) && tag.length <= 40 ? tag : fail('Use 1 to 40 letters and numbers, with hyphens between words, like partner-email.');
  }
  return label && label.length <= 60 ? label : fail('Give the option a name of 1 to 60 characters.');
}
const number = (env, field, keys) => env.DB.prepare('UPDATE field_options SET position = j.key + 1 FROM json_each(?1) j WHERE field_options.field = ?2 AND field_options.key = j.value').bind(JSON.stringify(keys), field);
const save = async (env, statements) => {
  try { await env.DB.batch(statements); } catch (error) {
    if (/UNIQUE constraint failed/.test(String(error?.message))) fail('Another option already has this name.', 409);
    throw error;
  }
};

async function add(field, request, env, actor) {
  const label = readLabel(field, (await readJson(request)).label);
  const options = await loadOptions(env);
  const { tag } = FIELDS[field];
  if (tag && options.rows.some((row) => row.field === field && row.key === label && row.archived_at)) fail('This name is archived. Restore it instead.', 409);
  const key = tag ? label : `o_${[...crypto.getRandomValues(new Uint8Array(5))].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  await save(env, [env.DB.prepare('INSERT INTO field_options (field, key, label, position, created_by, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?6)')
    .bind(field, key, label, options.active(field).length + 1, actor, now())]);
  return reply(env, 201);
}

async function rename(option, request, env, actor) {
  const body = await readJson(request);
  if (FIELDS[option.field].tag) fail('Links already shared keep the old name, so it cannot be renamed. Add a new name and archive this one.');
  if (Object.keys(body).some((name) => name !== 'label')) fail('Only the label can be changed.');
  await save(env, [env.DB.prepare('UPDATE field_options SET label = ?1, updated_by = ?2, updated_at = ?3 WHERE field = ?4 AND key = ?5').bind(readLabel(option.field, body.label), actor, now(), option.field, option.key)]);
  return reply(env);
}

async function reorder(field, request, env) {
  const { keys } = await readJson(request);
  const active = (await loadOptions(env)).active(field);
  if (!Array.isArray(keys) || keys.length !== active.length || new Set(keys).size !== keys.length || keys.some((key) => !active.some((row) => row.key === key))) fail('Send keys with every option in use, once each.');
  await save(env, [number(env, field, keys)]);
  return reply(env);
}

// Archived options are no longer offered. Records that have one keep it.
async function setArchived(option, on, request, env, actor) {
  await readJson(request);
  if (Boolean(option.archived_at) === on) return reply(env);
  const rest = (await loadOptions(env)).active(option.field).filter((row) => row.key !== option.key).map((row) => row.key);
  if (on && option.system) fail('The app uses this option, so it can be renamed but not archived.');
  if (on && !rest.length) fail('Keep at least one option.');
  const at = now();
  await save(env, [
    env.DB.prepare('UPDATE field_options SET archived_at = ?1, updated_by = ?2, updated_at = ?3 WHERE field = ?4 AND key = ?5').bind(on ? at : null, actor, at, option.field, option.key),
    number(env, option.field, on ? rest : [...rest, option.key]),
  ]);
  return reply(env);
}

// /api/options, /api/options/:field, /order, /:key and /:key/archive or /restore
export async function optionRoutes(field, key, action, request, env, actor) {
  const { method } = request;
  if (!field && method === 'GET') return reply(env);
  if (!field || !Object.hasOwn(FIELDS, field)) fail(`Choose one of ${Object.keys(FIELDS).join(', ')}.`, 404);
  if (!key && method === 'POST') return add(field, request, env, actor);
  if (key === 'order' && !action && method === 'PUT') return reorder(field, request, env);
  const option = key && (await loadOptions(env)).rows.find((row) => row.field === field && row.key === key);
  if (!option) fail('There is no such option.', 404);
  if (!action && method === 'PATCH') return rename(option, request, env, actor);
  if (action === 'archive' && method === 'POST') return setArchived(option, true, request, env, actor);
  if (action === 'restore' && method === 'POST') return setArchived(option, false, request, env, actor);
  return fail('There is nothing at this address.', 404);
}
