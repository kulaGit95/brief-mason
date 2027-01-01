// Do not contact. The mark belongs to an email address, not to a record, so it
// still works after someone is erased. `asked` outranks `bounced`.
import { log, now } from './activities.js';
import { HttpError, json, readJson } from './http.js';
import { getRow } from './resources.js';

// Parts of a query. `email` is a column, and an empty one is never marked. These
// are function declarations because other modules use them while loading.
export function notMarked(email) { return `NOT EXISTS (SELECT 1 FROM do_not_contact n WHERE n.email = ${email})`; }
export function markOf(email) { return `(SELECT n.reason FROM do_not_contact n WHERE n.email = ${email})`; }

// Which of these addresses are marked, in lowercase.
export async function marked(env, emails) {
  const { results } = await env.DB.prepare('SELECT email FROM do_not_contact WHERE email IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(emails.filter(Boolean))])).all();
  return new Set(results.map((row) => row.email.toLowerCase()));
}
export async function countMarked(env, ids) {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM contacts c WHERE c.id IN (SELECT value FROM json_each(?)) AND NOT ${notMarked('c.email')}`).bind(JSON.stringify(ids)).first()).n;
}

const KEEP_ASKED = `ON CONFLICT (email) DO UPDATE SET reason = 'asked', created_by = excluded.created_by, created_at = excluded.created_at WHERE excluded.reason = 'asked' AND do_not_contact.reason = 'bounced'`;
// Statements, for use in a batch.
export const mark = (env, ids, reason, actor) => env.DB.prepare(`INSERT INTO do_not_contact (email, reason, created_by, created_at)
  SELECT c.email, ?2, ?3, ?4 FROM contacts c WHERE c.id IN (SELECT value FROM json_each(?1)) AND c.email IS NOT NULL ${KEEP_ASKED}`).bind(JSON.stringify(ids), reason, actor, now());

// A new address for a marked person: their request still stands, but a bounce was
// about the old address.
export const moveMark = (env, from, to) => [
  ...(to ? [env.DB.prepare(`INSERT INTO do_not_contact (email, reason, created_by, created_at) SELECT ?2, reason, created_by, created_at FROM do_not_contact WHERE email = ?1 AND reason = 'asked' ${KEEP_ASKED}`).bind(from, to)] : []),
  env.DB.prepare("DELETE FROM do_not_contact WHERE email = ? AND reason = 'bounced'").bind(from),
];

// Goes before the people themselves are deleted. Only the address is kept, and
// only for those who asked.
export const forgetMarks = (env, ids) => {
  const theirs = 'email IN (SELECT email FROM contacts WHERE id IN (SELECT value FROM json_each(?1)))';
  return [
    env.DB.prepare(`DELETE FROM do_not_contact WHERE reason = 'bounced' AND ${theirs}`).bind(ids),
    env.DB.prepare(`UPDATE do_not_contact SET created_by = NULL, created_at = NULL WHERE ${theirs}`).bind(ids),
  ];
};

// POST /api/contacts/:id/do-not-contact { on: true | false }
export async function setMark(id, request, env, actor) {
  const { on } = await readJson(request);
  if (typeof on !== 'boolean') throw new HttpError(422, 'on must be true or false.');
  const person = await getRow(env, 'contacts', id);
  if (!person.email) throw new HttpError(422, 'This person has no email address to mark.');
  if (on ? person.do_not_contact !== 'asked' : person.do_not_contact) {
    await env.DB.batch([
      on ? mark(env, [id], 'asked', actor) : env.DB.prepare('DELETE FROM do_not_contact WHERE email = ?').bind(person.email),
      log(env, 'contacts', id, { type: 'updated', subject: on ? 'Marked Do not contact' : 'Removed Do not contact' }, actor),
    ]);
  }
  return json({ item: await getRow(env, 'contacts', id) });
}
