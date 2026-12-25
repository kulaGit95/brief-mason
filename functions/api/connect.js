// Cloudflare Pages Function: POST /api/connect
// Stores each brief in the KV namespace bound as INTAKE.
import { limits, opportunityTypes } from '../../src/data/connect.mjs';

const MAX_BYTES = 32_000;

function validate(form) {
  const text = (key) => String(form.get(key) ?? '').trim();
  const data = Object.fromEntries(
    ['name', 'organization', 'email', 'opportunityType', 'timeline', 'notes'].map((k) => [k, text(k)]),
  );
  const errors = {};

  if (!data.name) errors.name = 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'Enter an email address, like name@company.com.';
  if (!data.organization) errors.organization = 'Enter your organization.';
  if (!opportunityTypes.includes(data.opportunityType)) errors.opportunityType = 'Choose an opportunity type.';
  if (!data.timeline) errors.timeline = 'Enter a deadline or a rough timeline.';
  if (!data.notes) errors.notes = 'Add a few lines about what you need.';

  for (const [key, max] of Object.entries(limits)) {
    if (data[key].length > max) errors[key] = `Keep this under ${max} characters.`;
  }
  return { data, errors };
}

export async function onRequestPost({ request, env }) {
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
    await env.INTAKE.put(`brief:${receivedAt}:${crypto.randomUUID()}`, JSON.stringify({ receivedAt, ...data }));
  } catch (error) {
    console.error('INTAKE write failed', error);
    return fail(503, 'Your brief was not saved. Try sending it again.');
  }
  return done();
}
