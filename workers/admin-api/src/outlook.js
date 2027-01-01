// Outlook sync. STUB: everything below the connection works on Graph's message
// shape, but no admin can connect a mailbox yet, so the endpoint stops there.
import { now } from './activities.js';
import { HttpError, json } from './http.js';
import { advance } from './people.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const FOLDERS = ['inbox', 'sentitems'];
const FIELDS = 'id,conversationId,subject,body,bodyPreview,from,toRecipients,ccRecipients,sentDateTime,receivedDateTime,webLink,isDraft';
const MAX_BODY = 50_000;

// To finish this, return { token } for the admin from the encrypted refresh token
// that the OAuth flow in CRM Settings will save.
async function connection() { return null; }

// Follows Graph's pages to the delta link that the next sync starts from.
async function* changes(token, folder, deltaLink) {
  let next = deltaLink ?? `${GRAPH}/me/mailFolders/${folder}/messages/delta?$select=${FIELDS}`;
  while (next) {
    const response = await fetch(next, {
      headers: { authorization: `Bearer ${token}`, prefer: 'outlook.body-content-type="text", IdType="ImmutableId", odata.maxpagesize=50' },
      signal: AbortSignal.timeout(20_000),
    });
    const page = await response.json().catch(() => ({}));
    if (!response.ok) throw new HttpError(502, `Outlook sync failed: ${page.error?.message ?? `HTTP ${response.status}`}`);
    yield { messages: page.value, deltaLink: page['@odata.deltaLink'] };
    next = page['@odata.nextLink'];
  }
}

const address = (recipient) => recipient?.emailAddress?.address?.toLowerCase();
// Keeps the text and where to find the original. Attachments are never read.
function toEntry(message, folder) {
  const sent = folder === 'sentitems';
  const text = message.body?.contentType === 'html' ? message.bodyPreview : message.body?.content;
  return {
    id: message.id,
    conversation: message.conversationId ?? null,
    type: sent ? 'email_sent' : 'email_received',
    direction: sent ? 'outbound' : 'inbound',
    subject: (message.subject ?? '').slice(0, 500),
    body: (text ?? '').trim().slice(0, MAX_BODY),
    snippet: (message.bodyPreview ?? '').slice(0, 255),
    link: message.webLink ?? null,
    at: new Date(message.sentDateTime ?? message.receivedDateTime).toISOString(),
    with: sent ? [...(message.toRecipients ?? []), ...(message.ccRecipients ?? [])].map(address).filter(Boolean) : [address(message.from)].filter(Boolean),
  };
}

// Saves messages to or from people and companies in the CRM, and ignores the rest.
// A message seen before is updated. Deletions in Outlook leave the history here.
export async function storeMessages(env, messages, folder, actor) {
  const entries = messages.filter((message) => !message['@removed'] && !message.isDraft && message.id).map((message) => toEntry(message, folder));
  const everyone = [...new Set(entries.flatMap((entry) => entry.with))];
  const [people, firms] = await env.DB.batch([
    env.DB.prepare('SELECT id, email, account_id FROM contacts WHERE archived_at IS NULL AND email IN (SELECT value FROM json_each(?))').bind(JSON.stringify(everyone)),
    env.DB.prepare('SELECT id, domain FROM accounts WHERE archived_at IS NULL AND domain IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(everyone.map((email) => email.split('@')[1]))])),
  ]);
  const contacts = new Map(people.results.map((row) => [row.email.toLowerCase(), row]));
  const accounts = new Map(firms.results.map((row) => [row.domain.toLowerCase(), row.id]));
  const matched = entries.flatMap((entry) => {
    const contact = entry.with.map((email) => contacts.get(email)).find(Boolean);
    const account = contact?.account_id ?? entry.with.map((email) => accounts.get(email.split('@')[1])).find(Boolean) ?? null;
    return contact || account ? [{ ...entry, contact: contact?.id ?? null, account }] : [];
  });
  if (!matched.length) return 0;
  const get = (key) => `j.value ->> '${key}'`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO activities (type, subject, body, snippet, direction, conversation_id, message_id, web_link, account_id, contact_id, actor_email, occurred_at, created_at)
      SELECT ${['type', 'subject', 'body', 'snippet', 'direction', 'conversation', 'id', 'link', 'account', 'contact'].map(get).join(', ')}, ?2, ${get('at')}, ?3 FROM json_each(?1) j WHERE true
      ON CONFLICT (message_id) DO UPDATE SET subject = excluded.subject, body = excluded.body, snippet = excluded.snippet, web_link = excluded.web_link,
        conversation_id = excluded.conversation_id, account_id = COALESCE(activities.account_id, excluded.account_id), contact_id = COALESCE(activities.contact_id, excluded.contact_id)`)
      .bind(JSON.stringify(matched), actor, now()),
    ...advance(env, matched.map((entry) => entry.contact).filter(Boolean), folder === 'inbox' ? 'replied' : 'contacted', actor),
  ]);
  return matched.length;
}

// POST /api/integrations/outlook/sync
export async function syncOutlook(env, actor) {
  const account = await connection(env, actor);
  if (!account) throw new HttpError(409, 'Outlook is not connected yet.');
  let stored = 0;
  for (const folder of FOLDERS) {
    const state = await env.DB.prepare('SELECT delta_link FROM outlook_sync_state WHERE owner_email = ? AND folder = ?').bind(actor, folder).first();
    for await (const { messages, deltaLink } of changes(account.token, folder, state?.delta_link)) {
      stored += await storeMessages(env, messages, folder, actor);
      if (deltaLink) {
        await env.DB.prepare(`INSERT INTO outlook_sync_state (owner_email, folder, delta_link, synced_at) VALUES (?, ?, ?, ?)
          ON CONFLICT (owner_email, folder) DO UPDATE SET delta_link = excluded.delta_link, synced_at = excluded.synced_at`).bind(actor, folder, deltaLink, now()).run();
      }
    }
  }
  return json({ stored });
}
