import { HttpError, json, readJson } from './http.js';
import { isEmail } from './leads.js';

// In the order an email moves through them. A sync never moves one backwards.
const SENT_STATUSES = ['Draft', 'Scheduled', 'Sent', 'Bounced', 'Replied'];
const MAX_UPDATES = 500;
const rank = (column) => `CASE ${column} ${SENT_STATUSES.map((status, i) => `WHEN '${status}' THEN ${i}`).join(' ')} END`;

function clean(update, index) {
  const fail = (message) => { throw new HttpError(422, `updates[${index}]: ${message}`); };
  if (!update || typeof update !== 'object') fail('must be an object.');
  const text = (key, max) => {
    const value = update[key] ?? '';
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
  const email = text('email', 300).toLowerCase();
  const subject = text('subject', 500);
  const sent_status = text('sent_status', 20);
  if (!isEmail(email)) fail('email is missing or invalid.');
  if (!subject) fail('subject is missing.');
  if (!SENT_STATUSES.includes(sent_status)) fail(`sent_status must be one of ${SENT_STATUSES.join(', ')}.`);
  return {
    email, subject, sent_status,
    name: text('name', 120) || email,
    company: text('company', 160),
    wave: text('wave', 80),
    scheduled_at: date('scheduled_at'),
    replied_at: date('replied_at') ?? (sent_status === 'Replied' ? new Date().toISOString() : null),
  };
}

// POST /api/outreach/sync with { "updates": [...] }. All or nothing.
export async function syncOutreach(request, env) {
  const { updates } = await readJson(request);
  if (!Array.isArray(updates) || !updates.length) throw new HttpError(422, 'Send { "updates": [...] } with at least one update.');
  if (updates.length > MAX_UPDATES) throw new HttpError(413, `Send at most ${MAX_UPDATES} updates at a time.`);
  const rows = JSON.stringify(updates.map(clean));
  const at = new Date().toISOString();
  const get = (key) => `j.value ->> '${key}'`;
  const emailsWith = (status) => `SELECT ${get('email')} FROM json_each(?2) j WHERE ${get('sent_status')} = '${status}'`;

  // Whole lists go through json_each because the free plan caps the number of
  // queries per request.
  const [created] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO leads (name, company, email, source, updated_at)
      SELECT ${get('name')}, ${get('company')}, ${get('email')}, 'outreach', ?1 FROM json_each(?2) j WHERE true
      ON CONFLICT (email) DO NOTHING`).bind(at, rows),
    env.DB.prepare(`INSERT INTO outreach_log (lead_id, subject, wave, scheduled_at, sent_status, replied_at)
      SELECT l.id, ${get('subject')}, ${get('wave')}, ${get('scheduled_at')}, ${get('sent_status')}, ${get('replied_at')}
      FROM json_each(?1) j JOIN leads l ON l.email = ${get('email')} WHERE true
      ON CONFLICT (lead_id, subject, wave) DO UPDATE SET
        scheduled_at = COALESCE(excluded.scheduled_at, scheduled_at),
        replied_at = COALESCE(replied_at, excluded.replied_at),
        sent_status = CASE WHEN ${rank('excluded.sent_status')} > ${rank('outreach_log.sent_status')}
          THEN excluded.sent_status ELSE outreach_log.sent_status END`).bind(rows),
    // Moves a lead forward, and leaves any status you set by hand past that point.
    env.DB.prepare(`UPDATE leads SET status = 'Replied', updated_at = ?1 WHERE status IN ('New', 'Contacted') AND email IN (${emailsWith('Replied')})`).bind(at, rows),
    env.DB.prepare(`UPDATE leads SET status = 'Contacted', updated_at = ?1 WHERE status = 'New' AND email IN (${emailsWith('Sent')})`).bind(at, rows),
  ]);
  return json({ synced: updates.length, leadsCreated: created.meta.changes });
}
