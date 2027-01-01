// Cloudflare Pages Function: POST /api/connect
// Stores each brief in the KV namespace bound as INTAKE, adds it to the CRM
// (workers/admin-api, bound as ADMIN_API), then emails a copy to site.email
// through Cloudflare Email Sending. Pages Functions have no email binding, so
// this uses the REST API with the EMAIL_API_TOKEN secret.
import { site } from '../../site.config.mjs';
import { cleanTags } from '../../src/data/attribution.mjs';
import { bidVolumes, limits, opportunityTypes, retentionMonths } from '../../src/data/connect.mjs';

const MAX_BYTES = 32_000;
const KEEP_SECONDS = retentionMonths * 30 * 24 * 60 * 60;
// An identifier, not a credential.
const ACCOUNT_ID = '57586ca87d6f76da069e66f69b31efc5';
const SEND_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/email/sending/send`;

function validate(form) {
  const text = (key) => String(form.get(key) ?? '').trim();
  const data = Object.fromEntries(
    ['name', 'organization', 'email', 'opportunityType', 'bidVolume', 'notes'].map((k) => [k, text(k)]),
  );
  const errors = {};

  if (!data.name) errors.name = 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'Enter an email address, like name@company.com.';
  if (!data.organization) errors.organization = 'Enter your organization.';
  if (!opportunityTypes.includes(data.opportunityType)) errors.opportunityType = 'Choose an opportunity type.';
  if (data.bidVolume && !bidVolumes.includes(data.bidVolume)) errors.bidVolume = 'Choose a volume from the list, or leave it blank.';
  if (!data.notes) errors.notes = 'Add a few lines about what you need.';

  for (const [key, max] of Object.entries(limits)) {
    if (data[key].length > max) errors[key] = `Keep this under ${max} characters.`;
  }
  return { data, errors };
}

// Never throws: the brief is already saved, so a failed email is only logged.
async function notify(token, data, receivedAt) {
  if (!token) return console.error('EMAIL_API_TOKEN is not set; no alert was sent.');
  const oneLine = (value) => value.replace(/\s+/g, ' ');
  const message = {
    to: site.email,
    from: { address: `website@${new URL(site.url).hostname}`, name: `${site.name} website` },
    subject: `New inquiry: ${oneLine(data.organization)} (${data.opportunityType})`,
    text: [
      `Name: ${oneLine(data.name)}`,
      `Organization: ${oneLine(data.organization)}`,
      `Email: ${data.email}`,
      `Opportunity type: ${data.opportunityType}`,
      `Expected monthly volume: ${data.bidVolume || 'Not given'}`,
      `Received: ${receivedAt}`,
      '',
      data.notes,
    ].join('\n'),
  };
  // The API rejects the whole message if this address is malformed. The address
  // is in the text either way.
  if (/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9.-]+$/i.test(data.email)) message.reply_to = data.email;

  try {
    const response = await fetch(SEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error('Alert email was rejected', response.status, await response.text());
  } catch (error) {
    console.error('Alert email failed', error);
  }
}

// Never throws, for the same reason. The service binding calls the Worker
// directly, so this does not pass through Cloudflare Access.
async function addToCrm(env, data, tags) {
  if (!env.ADMIN_API || !env.OUTREACH_API_KEY) return console.error('ADMIN_API or OUTREACH_API_KEY is not set; the brief was not added to the CRM.');
  const lead = {
    name: data.name,
    company: data.organization,
    email: data.email,
    // The Worker's cleanup looks for this source.
    source: 'connect',
    notes: [`Opportunity type: ${data.opportunityType}`, `Expected monthly volume: ${data.bidVolume || 'Not given'}`, '', data.notes].join('\n'),
    ...tags,
  };
  try {
    const response = await env.ADMIN_API.fetch('https://admin.briefmason.com/api/leads', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.OUTREACH_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify(lead),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error('The CRM rejected the brief', response.status, await response.text());
  } catch (error) {
    console.error('Adding the brief to the CRM failed', error);
  }
}

export async function onRequestPost({ request, env, waitUntil }) {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  const fail = (status, message, errors = {}) =>
    wantsJson
      ? Response.json({ message, errors }, { status })
      : new Response([message, ...Object.values(errors), 'Go back to correct the form.'].join('\n'), {
          status,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        });
  const done = () =>
    wantsJson
      ? Response.json({ ok: true })
      : new Response(null, { status: 303, headers: { location: '/connect/received' } });

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return fail(403, 'This form can only be sent from the Brief Mason site.');

  let form;
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return fail(413, 'The brief is too long. Shorten the notes and send it again.');
    form = await new Response(body, { headers: { 'content-type': request.headers.get('content-type') ?? '' } }).formData();
  } catch {
    return fail(400, 'The form could not be read. Reload the page and try again.');
  }

  // Hidden from people; only bots fill it in.
  if (form.get('website')) return done();

  const { data, errors } = validate(form);
  if (Object.keys(errors).length) return fail(422, 'Some answers need attention.', errors);

  if (!env.INTAKE) {
    console.error('INTAKE KV namespace is not bound; brief was not stored.');
    return fail(503, 'Your brief was not saved because the form is offline. Keep a copy of your notes and try again later.');
  }

  const receivedAt = new Date().toISOString();
  try {
    await env.INTAKE.put(`brief:${receivedAt}:${crypto.randomUUID()}`, JSON.stringify({ receivedAt, ...data }), { expirationTtl: KEEP_SECONDS });
  } catch (error) {
    console.error('INTAKE write failed', error);
    return fail(503, 'Your brief was not saved. Try sending it again.');
  }
  // These run after the reply, so the visitor does not wait for them.
  // What brought them here goes to the CRM only, not to KV or the alert email.
  waitUntil(addToCrm(env, data, cleanTags((name) => form.get(name))));
  waitUntil(notify(env.EMAIL_API_TOKEN, data, receivedAt));
  return done();
}
