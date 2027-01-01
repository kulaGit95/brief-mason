// Tagged links for campaigns. Each campaign has a tag of its own, which is what a
// brief brings back in `utm_campaign`, so a tag in use should not change.
import { site } from '../../../site.config.mjs';
import { now } from './activities.js';
import { HttpError, json, readJson } from './http.js';
import { toTag } from './fields.js';
import { loadOptions } from './options.js';
import { explain, getRow } from './resources.js';

const PAGES = [['/connect', 'Connect'], ['/services', 'Services'], ['/', 'Home']];
// Where a channel starts, until someone has copied a link for it.
const USUAL = { cold_email: ['outreach', 'email'], linkedin: ['linkedin', 'social'], teaming_outreach: ['partner', 'email'] };
const fail = (message, status = 422) => { throw new HttpError(status, message); };

// A tag from a campaign's name that no other campaign has, archived ones included.
export async function freeTag(env, name, id = 0) {
  // Leaves room for a number within the 80 characters a tag can have.
  const base = toTag((toTag(name) ?? 'campaign').slice(0, 74));
  const { results } = await env.DB.prepare('SELECT utm_campaign AS tag FROM campaigns WHERE id <> ? AND utm_campaign IS NOT NULL').bind(id).all();
  const taken = new Set(results.map((row) => row.tag.toLowerCase()));
  for (let n = 1; ; n++) {
    const tag = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(tag)) return tag;
  }
}

// What this campaign may use: options in use, plus its own if that was archived since.
function choices(options, campaign, field) {
  const active = options.active(field).map((row) => row.key);
  return campaign[field] && !active.includes(campaign[field]) ? [...active, campaign[field]] : active;
}

// GET /api/campaigns/:id/link: what to offer.
export async function linkChoices(id, env) {
  const campaign = await getRow(env, 'campaigns', id);
  const [options, last] = await Promise.all([loadOptions(env),
    env.DB.prepare('SELECT utm_source, utm_medium FROM campaigns WHERE channel = ? AND link_copied_at IS NOT NULL ORDER BY link_copied_at DESC LIMIT 1').bind(campaign.channel).first()]);
  const sources = choices(options, campaign, 'utm_source');
  const mediums = choices(options, campaign, 'utm_medium');
  const pick = (list, ...wanted) => wanted.find((key) => list.includes(key)) ?? list[0];
  const [source, medium] = USUAL[campaign.channel] ?? [];
  return json({
    site: site.url, pages: PAGES.map(([path, label]) => ({ path, label })), sources, mediums,
    utm_source: pick(sources, campaign.utm_source, last?.utm_source, source), utm_medium: pick(mediums, campaign.utm_medium, last?.utm_medium, medium),
    utm_campaign: campaign.utm_campaign ?? await freeTag(env, campaign.name, id), shared: Boolean(campaign.link_copied_at),
  });
}

// A new tag after a link went out splits the results, so it has to be meant.
export function checkTagChange(campaign, tag, confirmed) {
  if (campaign.link_copied_at && campaign.utm_campaign && tag?.toLowerCase() !== campaign.utm_campaign.toLowerCase() && confirmed !== true) fail('A link with the current tag was already copied. Changing it splits the results in two. Send change_tag as true to do it anyway.', 409);
}

// POST /api/campaigns/:id/link { page, utm_source, utm_medium, utm_campaign?, change_tag? }
export async function makeLink(id, request, env, actor) {
  const body = await readJson(request);
  const campaign = await getRow(env, 'campaigns', id);
  if (campaign.archived_at) fail('Restore this campaign before making a link.');
  if (!PAGES.some(([path]) => path === body.page)) fail(`page must be one of ${PAGES.map(([path]) => path).join(', ')}.`);
  const options = await loadOptions(env);
  for (const field of ['utm_source', 'utm_medium']) {
    const allowed = choices(options, campaign, field);
    if (!allowed.includes(body[field])) fail(`${field} must be one of ${allowed.join(', ')}.`);
  }
  const given = body.utm_campaign ?? campaign.utm_campaign ?? await freeTag(env, campaign.name, id);
  // An older tag may not fit today's rules. It is out there, so it stays as it is.
  const tag = given === campaign.utm_campaign ? given : typeof given === 'string' ? toTag(given) : null;
  if (!tag) fail('Use letters and numbers in the campaign tag.');
  checkTagChange(campaign, tag, body.change_tag);
  try {
    await env.DB.prepare('UPDATE campaigns SET utm_source = ?1, utm_medium = ?2, utm_campaign = ?3, link_copied_at = ?4, updated_at = ?4, updated_by = ?5 WHERE id = ?6').bind(body.utm_source, body.utm_medium, tag, now(), actor, id).run();
  } catch (error) { throw explain(error); }
  const query = new URLSearchParams({ utm_source: body.utm_source, utm_medium: body.utm_medium, utm_campaign: tag });
  return json({ url: `${site.url}${body.page}?${query}`, item: await getRow(env, 'campaigns', id) });
}
