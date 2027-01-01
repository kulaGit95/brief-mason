// API for admin.briefmason.com. The dashboard itself is the static page in
// /admin, served by the same Worker.
import { addActivity, listActivities } from './activities.js';
import { hasApiKey, requireAccess } from './auth.js';
import { utmReport } from './ga4.js';
import { HttpError, json, readJson } from './http.js';
import { importRows } from './import.js';
import { syncOutlook } from './outlook.js';
import { receiveBrief, syncOutreach } from './outreach.js';
import { deleteExpiredBriefs } from './people.js';
import { assignOwner, create, getRow, isResource, list, remove, update } from './resources.js';
import { linkChoices, makeLink } from './links.js';
import { optionRoutes } from './options.js';
import { setMark } from './suppression.js';
import { stageRoutes } from './stages.js';
import { cloneCampaign, convert, me, members, pushToPipeline } from './sales.js';

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const { method } = request;
  const call = `${method} ${url.pathname}`;

  // Scripts and the website form use a key. Everything else needs a signed-in admin.
  if (call === 'POST /api/outreach/sync' || call === 'POST /api/leads') {
    if (!(await hasApiKey(request, env))) throw new HttpError(401, 'The API key is missing or wrong.');
    return call === 'POST /api/leads' ? receiveBrief(request, env) : syncOutreach(request, env);
  }

  const actor = await requireAccess(request, env);
  if (call === 'GET /api/ga4/utm') return utmReport(url, env, ctx);
  if (call === 'GET /api/me') return me(env, actor);
  if (call === 'GET /api/activities') return listActivities(url, env);
  if (call === 'POST /api/activities') return addActivity(request, env, actor);

  const [, resource, id, action, ...rest] = url.pathname.slice(1).split('/');
  if (resource === 'options' && rest.length < 2) return optionRoutes(id, action, rest[0], request, env, actor);
  if (rest.length) throw new HttpError(404, 'There is nothing at this address.');
  if (method === 'POST' && resource === 'import' && id && !action) return importRows(id, request, env, actor);
  // Reading a JSON body, even an empty one, is what keeps other sites from posting here.
  if (call === 'POST /api/integrations/outlook/sync') { await readJson(request); return syncOutlook(env, actor); }

  if (resource === 'stages') return stageRoutes(id, action, request, url, env, actor);

  if (isResource(resource)) {
    if (!id && method === 'GET') return list(resource, url, env);
    if (!id && method === 'POST') return create(resource, request, env, actor);
    if (id === 'bulk' && !action && method === 'POST') return assignOwner(resource, request, env, actor);
    const record = /^\d{1,15}$/.test(id ?? '') ? Number(id) : null;
    if (record && !action) {
      if (method === 'GET') return json({ item: await getRow(env, resource, record) });
      if (method === 'PATCH') return update(resource, record, request, env, actor);
      if (method === 'DELETE') return remove(resource, record, url, env, actor);
    }
    const act = `${method} ${resource}/${action}`;
    if (record && act === 'POST deals/convert') { await readJson(request); return convert(record, env, actor); }
    if (record && act === 'POST contacts/do-not-contact') return setMark(record, request, env, actor);
    if (record && act === 'GET campaigns/link') return linkChoices(record, env);
    if (record && act === 'POST campaigns/link') return makeLink(record, request, env, actor);
    if (record && act === 'POST campaigns/clone') { await readJson(request); return cloneCampaign(record, env, actor); }
    if (record && act === 'POST lists/push-to-pipeline') return pushToPipeline(record, request, env, actor);
    if (record && action === 'members' && ['lists', 'campaigns'].includes(resource) && ['GET', 'POST', 'DELETE'].includes(method)) return members(resource.slice(0, -1), record, request, env, actor);
  }
  throw new HttpError(404, 'There is nothing at this address.');
}

export default {
  // Runs on the cron schedule in wrangler.jsonc.
  async scheduled(controller, env) {
    await deleteExpiredBriefs(env, controller.scheduledTime);
  },

  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (error) {
      if (error instanceof HttpError) return json({ message: error.message }, error.status);
      console.error('Unhandled error', error);
      return json({ message: 'Something went wrong. The Worker logs have the details.' }, 500);
    }
  },
};
