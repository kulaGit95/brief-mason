// Pipeline stages. Records store a stage's `key`, which never changes. People
// edit the label, color, order and default probability. Code asks about a
// stage's `kind` (open, won, lost) or `role` (the job automation gives it), and
// never about its label.
import { now } from './activities.js';
import { HttpError, json, readJson } from './http.js';

const PIPELINE = 'sales'; // RFPs get their own stages in R3.
export const COLORS = ['gray', 'blue', 'teal', 'green', 'amber', 'rose', 'violet', 'terracotta', 'slate'];
const ROLES = { entry: 'where new deals start', contacted: 'where deals go when you email someone', replied: 'where deals go when someone replies' };

// For use inside other queries. Archived stages count, so an old record is never misread.
export const keysOf = (test) => `(SELECT key FROM pipeline_stages WHERE pipeline = '${PIPELINE}' AND ${test})`;
export const stageWith = (role) => `(SELECT key FROM pipeline_stages WHERE pipeline = '${PIPELINE}' AND role = '${role}')`;

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function loadStages(env) {
  const { results } = await env.DB.prepare('SELECT * FROM pipeline_stages WHERE pipeline = ? ORDER BY position').bind(PIPELINE).all();
  const active = results.filter((stage) => !stage.archived_at);
  return {
    all: results,
    active,
    get: (key) => results.find((stage) => stage.key === key),
    role: (role) => active.find((stage) => stage.role === role),
    // The app sends keys and files hold labels. Each is tried first where it is
    // expected, because one stage's label can match another one's key.
    find: (text) => active.find((stage) => stage.key === text) ?? active.find((stage) => same(stage.label, text)),
    findLabel: (text) => active.find((stage) => same(stage.label, text)) ?? active.find((stage) => stage.key === text.toLowerCase()),
  };
}

const fail = (message, status = 422) => { throw new HttpError(status, message); };
const readLabel = (value) => {
  const label = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!label || label.length > 40) fail('Give the stage a name of 1 to 40 characters.');
  return label;
};
const readColor = (value) => (COLORS.includes(value) ? value : fail(`color must be one of ${COLORS.join(', ')}.`));
const readProbability = (value) => (Number.isInteger(value) && value >= 0 && value <= 100 ? value : fail('probability must be a whole number from 0 to 100.'));
const readKey = (stages, key, what) => {
  const stage = typeof key === 'string' ? stages.active.find((item) => item.key === key) : null;
  return stage ?? fail(`${what} must be the key of a stage in use.`);
};

const COUNTED = `SELECT s.*, (SELECT COUNT(*) FROM sales_deals d WHERE d.stage = s.key AND d.archived_at IS NULL) AS deals,
  (SELECT COUNT(*) FROM contacts c WHERE c.stage = s.key AND c.archived_at IS NULL) AS people FROM pipeline_stages s WHERE s.pipeline = '${PIPELINE}'`;
async function reply(env, { archived = false, status = 200 } = {}) {
  const { results } = await env.DB.prepare(`${COUNTED} ${archived ? '' : 'AND s.archived_at IS NULL'} ORDER BY s.archived_at IS NOT NULL, s.position`).all();
  return json({ stages: results }, status);
}

// Numbers the stages in use 1, 2, 3 in the order given.
const number = (env, keys) => env.DB.prepare(`UPDATE pipeline_stages SET position = j.key + 1 FROM json_each(?) j WHERE pipeline_stages.pipeline = '${PIPELINE}' AND pipeline_stages.key = j.value`).bind(JSON.stringify(keys));
const save = async (env, statements) => {
  try { await env.DB.batch(statements); } catch (error) {
    if (/UNIQUE constraint failed/.test(String(error?.message))) fail('Another stage already has this name.', 409);
    throw error;
  }
};
// Open stages in order, with one added at a place counted from 1, then the closed ones.
function placed(stages, key, place) {
  const open = stages.active.filter((stage) => stage.kind === 'open').map((stage) => stage.key);
  open.splice(Math.min(place ?? open.length + 1, open.length + 1) - 1, 0, key);
  return [...open, ...stages.active.filter((stage) => stage.kind !== 'open').map((stage) => stage.key)];
}

async function add(request, env, actor) {
  const { label, color = 'gray', probability = 0, position } = await readJson(request);
  if (position !== undefined && (!Number.isInteger(position) || position < 1)) fail('position must be a whole number from 1.');
  const stages = await loadStages(env);
  const key = `s_${[...crypto.getRandomValues(new Uint8Array(5))].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  const at = now();
  await save(env, [
    env.DB.prepare('INSERT INTO pipeline_stages (pipeline, key, label, color, position, probability, created_by, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?6, ?7, ?7)')
      .bind(PIPELINE, key, readLabel(label), readColor(color), readProbability(probability), actor, at),
    number(env, placed(stages, key, position)),
  ]);
  return reply(env, { status: 201 });
}

async function edit(stage, request, env, actor) {
  const body = await readJson(request);
  const fixed = ['key', 'kind', 'role', 'pipeline'].find((name) => name in body);
  if (fixed) fail(`A stage's ${fixed} cannot be changed.`);
  const change = { ...('label' in body && { label: readLabel(body.label) }), ...('color' in body && { color: readColor(body.color) }), ...('probability' in body && { probability: readProbability(body.probability) }) };
  const keys = Object.keys(change);
  if (!keys.length) fail('Send a label, color or probability.');
  if ('probability' in change && stage.kind !== 'open') fail('Won is always 100% and lost is always 0%.');
  await save(env, [env.DB.prepare(`UPDATE pipeline_stages SET ${keys.map((name) => `${name} = ?`).join(', ')}, updated_by = ?, updated_at = ? WHERE pipeline = ? AND key = ?`).bind(...Object.values(change), actor, now(), PIPELINE, stage.key)]);
  return reply(env);
}

async function reorder(request, env) {
  const { keys } = await readJson(request);
  const stages = await loadStages(env);
  if (!Array.isArray(keys) || keys.length !== stages.active.length || new Set(keys).size !== keys.length || keys.some((key) => !stages.active.some((stage) => stage.key === key))) fail('Send keys with every stage in use, once each.');
  const closed = keys.map((key) => stages.get(key).kind !== 'open');
  if (closed.indexOf(true) !== closed.lastIndexOf(false) + 1) fail('Won and lost stages come after the open ones.');
  await save(env, [number(env, keys)]);
  return reply(env);
}

// Everything in the stage moves in one transaction, or nothing does. The dates
// people were last worked on stay as they were, so tidying up stages does not
// put off the cleanup that /privacy promises.
async function archive(stage, request, env, actor) {
  const { move_to, role_to } = await readJson(request);
  if (stage.kind !== 'open') fail('Won and lost stages cannot be archived.');
  if (stage.archived_at) return reply(env);
  const stages = await loadStages(env);
  const heir = (key, what) => {
    const next = readKey(stages, key, what);
    if (next.kind !== 'open' || next.key === stage.key) fail(`${what} must be a different open stage.`);
    return next;
  };
  const { n } = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM sales_deals WHERE stage = ?1) + (SELECT COUNT(*) FROM contacts WHERE stage = ?1) AS n').bind(stage.key).first();
  if (n && !move_to) fail('Deals or people are in this stage. Send move_to with the stage they should go to.');
  const target = move_to ? heir(move_to, 'move_to') : null;
  if (stage.role && !role_to) fail(`This stage is ${ROLES[stage.role]}. Send role_to with the stage that takes this over.`);
  const successor = stage.role ? heir(role_to, 'role_to') : null;
  if (successor?.role) fail(`${successor.label} is already ${ROLES[successor.role]}. Choose another stage.`);
  const at = now();
  const moved = (table, links) => env.DB.prepare(`INSERT INTO activities (type, subject, old_value, new_value, stage_key, account_id, contact_id, deal_id, actor_email, occurred_at, created_at)
    SELECT 'stage_change', ?1, ?2, ?3, ?4, ${links}, ?5, ?6, ?6 FROM ${table} r WHERE r.stage = ?7`).bind(`The ${stage.label} stage was archived`, stage.label, target.label, target.key, actor, at, stage.key);
  await save(env, [
    ...(target ? [
      moved('contacts', 'r.account_id, r.id, NULL'),
      moved('sales_deals', 'r.account_id, r.contact_id, r.id'),
      env.DB.prepare('UPDATE contacts SET stage = ?1 WHERE stage = ?2').bind(target.key, stage.key),
      env.DB.prepare('UPDATE sales_deals SET stage = ?1, probability = CASE WHEN probability_by_hand THEN probability ELSE ?3 END WHERE stage = ?2').bind(target.key, stage.key, target.probability),
    ] : []),
    env.DB.prepare('UPDATE pipeline_stages SET role = NULL, archived_at = ?1, updated_at = ?1, updated_by = ?2 WHERE pipeline = ?3 AND key = ?4').bind(at, actor, PIPELINE, stage.key),
    ...(successor ? [env.DB.prepare('UPDATE pipeline_stages SET role = ?1, updated_at = ?2, updated_by = ?3 WHERE pipeline = ?4 AND key = ?5').bind(stage.role, at, actor, PIPELINE, successor.key)] : []),
    number(env, stages.active.filter((item) => item.key !== stage.key).map((item) => item.key)),
  ]);
  return reply(env);
}

async function restore(stage, request, env, actor) {
  await readJson(request);
  if (!stage.archived_at) return reply(env);
  const stages = await loadStages(env);
  await save(env, [
    env.DB.prepare('UPDATE pipeline_stages SET archived_at = NULL, updated_at = ?1, updated_by = ?2 WHERE pipeline = ?3 AND key = ?4').bind(now(), actor, PIPELINE, stage.key),
    number(env, placed(stages, stage.key)),
  ]);
  return reply(env);
}

// /api/stages, /api/stages/order, /api/stages/:key and /api/stages/:key/archive or /restore
export async function stageRoutes(key, action, request, url, env, actor) {
  const { method } = request;
  if ((url.searchParams.get('pipeline') ?? PIPELINE) !== PIPELINE) fail('Only the sales pipeline has stages to edit so far.', 404);
  if (!key && method === 'GET') return reply(env, { archived: url.searchParams.get('archived') === '1' });
  if (!key && method === 'POST') return add(request, env, actor);
  if (key === 'order' && !action && method === 'PUT') return reorder(request, env);
  const stage = key && (await loadStages(env)).get(key);
  if (!stage) fail('There is no such stage.', 404);
  if (!action && method === 'PATCH') return edit(stage, request, env, actor);
  if (action === 'archive' && method === 'POST') return archive(stage, request, env, actor);
  if (action === 'restore' && method === 'POST') return restore(stage, request, env, actor);
  return fail('There is nothing at this address.', 404);
}
