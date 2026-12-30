import { retentionMonths } from '../../../src/data/connect.mjs';
import { HttpError, json, readJson } from './http.js';

const STATUSES = ['New', 'Contacted', 'Replied', 'Proposal', 'Won', 'Lost'];
const LIMITS = { name: 120, company: 160, email: 200, source: 80, utm_source: 200, utm_medium: 200, utm_campaign: 200, utm_content: 200, notes: 20_000 };
const FIELDS = [...Object.keys(LIMITS), 'status'];
const NULLABLE = ['email', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

export const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) && text.length <= LIMITS.email;

function validate(body) {
  const data = {};
  for (const field of FIELDS) {
    if (body[field] === undefined) continue;
    if (body[field] !== null && typeof body[field] !== 'string') throw new HttpError(422, `${field} must be text.`);
    const value = (body[field] ?? '').trim();
    if (value.length > LIMITS[field]) throw new HttpError(422, `Keep ${field} under ${LIMITS[field]} characters.`);
    data[field] = value || (NULLABLE.includes(field) ? null : '');
  }
  if (data.name === '') throw new HttpError(422, 'Enter a name.');
  if (data.email && !isEmail(data.email)) throw new HttpError(422, 'Enter an email address, like name@company.com.');
  if (data.email) data.email = data.email.toLowerCase();
  if ('status' in data && !STATUSES.includes(data.status)) throw new HttpError(422, `status must be one of ${STATUSES.join(', ')}.`);
  return data;
}

const now = () => new Date().toISOString();
const isDuplicate = (error) => /UNIQUE constraint failed: leads\.email/.test(String(error?.message));

// GET /api/leads?status=&wave=&q=&limit=&offset=
export async function listLeads(url, env) {
  const param = (key) => url.searchParams.get(key)?.trim() ?? '';
  const whole = (key, fallback, max) => {
    const value = Number(param(key) || fallback);
    if (!Number.isInteger(value) || value < 0) throw new HttpError(400, `${key} must be a whole number.`);
    return Math.min(value, max);
  };
  const where = [];
  const args = [];
  if (param('status')) { where.push('l.status = ?'); args.push(param('status')); }
  if (param('q')) {
    const like = `%${param('q').replace(/[\\%_]/g, '\\$&')}%`;
    where.push("(l.name LIKE ? ESCAPE '\\' OR l.company LIKE ? ESCAPE '\\' OR l.email LIKE ? ESCAPE '\\')");
    args.push(like, like, like);
  }
  const wave = param('wave');
  if (wave) where.push('o.id IS NOT NULL');
  // Each lead comes with its newest email, or its newest in the chosen wave.
  const from = `FROM leads l LEFT JOIN outreach_log o ON o.id = (
      SELECT id FROM outreach_log WHERE lead_id = l.id ${wave ? 'AND wave = ?' : ''} ORDER BY scheduled_at DESC, id DESC LIMIT 1)
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const bound = wave ? [wave, ...args] : args;

  const [leads, total, waves] = await env.DB.batch([
    env.DB.prepare(`SELECT l.*, o.subject, o.wave, o.scheduled_at, o.sent_status, o.replied_at ${from} ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`)
      .bind(...bound, whole('limit', 100, 500), whole('offset', 0, 1e9)),
    env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...bound),
    env.DB.prepare("SELECT DISTINCT wave FROM outreach_log WHERE wave <> '' ORDER BY wave"),
  ]);
  return json({ leads: leads.results, total: total.results[0].n, waves: waves.results.map((row) => row.wave) });
}

// `fromSite` is true for calls made with the API key, such as /connect briefs.
export async function createLead(request, env, fromSite) {
  const data = validate(await readJson(request));
  if (!data.name) throw new HttpError(422, 'Enter a name.');
  const fields = Object.keys(data);
  // Someone who writes twice is one lead: keep both messages. Taking the new
  // source puts an outreach lead who sends a brief under the cleanup below.
  const merge = fromSite
    ? `ON CONFLICT (email) DO UPDATE SET updated_at = excluded.updated_at, source = excluded.source,
        notes = CASE WHEN excluded.notes = '' THEN leads.notes WHEN leads.notes = '' THEN excluded.notes
          ELSE leads.notes || char(10, 10) || '[' || excluded.updated_at || '] ' || excluded.notes END`
    : '';
  try {
    const lead = await env.DB.prepare(
      `INSERT INTO leads (${fields.join(', ')}, updated_at) VALUES (${fields.map(() => '?').join(', ')}, ?) ${merge} RETURNING *`,
    ).bind(...fields.map((field) => data[field]), now()).first();
    return json({ lead }, 201);
  } catch (error) {
    if (isDuplicate(error)) throw new HttpError(409, 'A lead with this email already exists.');
    throw error;
  }
}

export async function updateLead(id, request, env) {
  const data = validate(await readJson(request));
  const fields = Object.keys(data);
  if (!fields.length) throw new HttpError(422, `Send at least one of ${FIELDS.join(', ')}.`);
  try {
    const lead = await env.DB.prepare(`UPDATE leads SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = ? WHERE id = ? RETURNING *`)
      .bind(...fields.map((field) => data[field]), now(), id).first();
    if (!lead) throw new HttpError(404, 'This lead no longer exists.');
    return json({ lead });
  } catch (error) {
    if (isDuplicate(error)) throw new HttpError(409, 'A lead with this email already exists.');
    throw error;
  }
}

export async function deleteLead(id, env) {
  // The foreign key removes the lead's outreach rows too.
  const lead = await env.DB.prepare('DELETE FROM leads WHERE id = ? RETURNING id').bind(id).first();
  if (!lead) throw new HttpError(404, 'This lead no longer exists.');
  return json({ ok: true });
}

// Keeps the promise on /privacy: briefs from people who did not become clients
// go within `retentionMonths` of the last contact. `updated_at` stands in for
// last contact. Months count as 30 days, as they do for the copy in KV.
export async function deleteExpiredLeads(env, at = Date.now()) {
  const cutoff = new Date(at - retentionMonths * 30 * 24 * 60 * 60 * 1000).toISOString();
  const { results } = await env.DB.prepare("DELETE FROM leads WHERE source = 'connect' AND status <> 'Won' AND updated_at < ? RETURNING id").bind(cutoff).all();
  console.log(`Cleanup deleted ${results.length} /connect lead(s) last updated before ${cutoff}.`);
}
