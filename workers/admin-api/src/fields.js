// What each Sales table accepts from a browser, script or file.
import { HttpError } from './http.js';

export const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) && text.length <= 200;
const fail = (message) => { throw new HttpError(422, message); };
const label = (key) => key.replace(/_/g, ' ');

const asText = (value, key) => {
  if (value === null || value === undefined) return '';
  if (!['string', 'number'].includes(typeof value)) fail(`${label(key)} must be text.`);
  return String(value).trim();
};
const text = (max, required = false) => ({
  required,
  clean(value, key) {
    const result = asText(value, key);
    if (result.length > max) fail(`Keep ${label(key)} under ${max} characters.`);
    return result || null;
  },
});
const email = {
  clean(value, key) {
    const result = asText(value, key).toLowerCase();
    if (result && !isEmail(result)) fail(`${label(key)} must be an email address, like name@company.com.`);
    return result || null;
  },
};
const plain = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
// Files say "Claude Hunt" where the database says claude_hunt, so case and spaces do not matter.
const one = (options, nullable = false) => ({
  choice: true,
  nullable,
  clean(value, key) {
    const result = asText(value, key);
    if (!result) return null;
    return options.find((option) => plain(option) === plain(result)) ?? fail(`${label(key)} must be one of ${options.join(', ')}.`);
  },
});
// Stages are rows that people edit (stages.js), so the caller passes them in.
// People are only ever in an open stage.
const stage = (openOnly) => ({
  choice: true,
  nullable: openOnly,
  clean(value, key, stages) {
    const result = asText(value, key);
    if (!result) return null;
    const found = stages.find(result);
    if (found && (!openOnly || found.kind === 'open')) return found.key;
    return fail(`stage must be one of ${stages.active.filter((item) => !openOnly || item.kind === 'open').map((item) => item.label).join(', ')}.`);
  },
});
// An editable dropdown (options.js). `only` limits it to some of the keys.
const option = (name, { nullable = false, only } = {}) => ({
  choice: true,
  nullable,
  clean(value, key, stages, options) {
    const result = asText(value, key);
    if (!result) return null;
    const found = options.find(name, result);
    if (found && (!only || only.includes(found.key))) return found.key;
    return fail(`${label(key)} must be one of ${options.active(name).filter((item) => !only || only.includes(item.key)).map((item) => item.label).join(', ')}.`);
  },
});
const date = {
  clean(value, key) {
    const result = asText(value, key);
    if (!result) return null;
    const parsed = /^\d{4}-\d\d-\d\d$/.test(result) ? new Date(`${result}T00:00:00Z`) : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== result) fail(`${label(key)} must be a date like 2027-01-31.`);
    return result;
  },
};
const numeric = (min, max, whole) => ({
  clean(value, key) {
    const result = asText(value, key).replace(/[$,%\s]/g, '');
    if (!result) return null;
    const number = Number(result);
    if (!Number.isFinite(number) || number < min || number > max || (whole && !Number.isInteger(number))) fail(`${label(key)} must be a ${whole ? 'whole ' : ''}number from ${min} to ${max.toLocaleString('en-US')}.`);
    return number;
  },
});
const ref = {
  clean(value, key) {
    if (value === null || value === undefined || value === '') return null;
    const id = Number(value);
    if (!Number.isInteger(id) || id < 1) fail(`${label(key)} must be a record id.`);
    return id;
  },
};
// A campaign's name as it appears in a link: "Q1 Push!" becomes q1-push.
export function toTag(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9_]+/g, '-').slice(0, 80).replace(/^[-_]+|[-_]+$/g, '') || null;
}
const tag = {
  clean(value, key) {
    const result = asText(value, key);
    return result ? toTag(result) ?? fail(`Use letters and numbers in ${label(key)}.`) : null;
  },
};
export function toDomain(value) {
  const host = asText(value, 'domain').toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#:]/)[0];
  if (!host) return null;
  if (host.length > 253 || !/^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(host)) fail('domain must look like company.com.');
  return host;
}

export const FIELDS = {
  accounts: { name: text(160, true), domain: { clean: toDomain }, account_type: one(['prospect', 'customer', 'partner']), linkedin: text(300), address: text(400), owner_email: email },
  contacts: { name: text(120, true), email, account_id: ref, phones: text(200), job_title: text(160), linkedin: text(300), picked_reason: text(500), source: option('source'), stage: stage(true), utm_source: text(200), utm_medium: text(200), utm_campaign: text(200), utm_content: text(200), owner_email: email },
  deals: { title: text(200, true), account_id: ref, contact_id: ref, stage: stage(false), value: numeric(0, 1e12), probability: numeric(0, 100, true), lead_source: option('source'), lost_reason: option('lost_reason', { nullable: true }), lost_note: text(4000), next_follow_up_date: date, retry_on: date, owner_email: email },
  tasks: { title: text(200, true), status: one(['To do', 'In progress', 'Done']), due_date: date, notes: text(20_000), linked_type: one(['accounts', 'contacts', 'deals'], true), linked_id: ref, owner_email: email },
  lists: { name: text(160, true), description: text(4000), source: option('source', { only: ['claude_hunt', 'outlook_import', 'manual'] }), owner_email: email },
  campaigns: { name: text(160, true), list_id: ref, channel: option('channel'), status: one(['Draft', 'Active', 'Paused', 'Completed']), utm_campaign: tag, criteria: text(4000), message_subject: text(300), message_body: text(20_000), start_date: date, end_date: date, owner_email: email },
};

// Keeps only known fields. A blank choice falls back to the column's default.
// `stages` and `options` come from choicesFor() in options.js.
export function clean(resource, body, { partial = false, stages, options } = {}) {
  const data = {};
  for (const [key, field] of Object.entries(FIELDS[resource])) {
    if (!(key in body)) continue;
    const value = field.clean(body[key], key, stages, options);
    if (value === null && field.required) fail(`Enter a ${label(key)}.`);
    if (value === null && field.choice && !field.nullable) { if (partial) fail(`Choose a ${label(key)}.`); continue; }
    data[key] = value;
  }
  if (!partial) for (const [key, field] of Object.entries(FIELDS[resource])) if (field.required && !data[key]) fail(`Enter a ${label(key)}.`);
  if (data.start_date && data.end_date && data.end_date < data.start_date) fail('The end date is before the start date.');
  return data;
}
