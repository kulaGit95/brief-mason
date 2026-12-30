// API for admin.briefmason.com. The dashboard itself is the static page in
// /admin, served by the same Worker.
import { hasApiKey, requireAccess } from './auth.js';
import { utmReport } from './ga4.js';
import { HttpError, json } from './http.js';
import { createLead, deleteExpiredLeads, deleteLead, listLeads, updateLead } from './leads.js';
import { syncOutreach } from './outreach.js';

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const call = `${request.method} ${url.pathname}`;

  if (call === 'POST /api/outreach/sync') {
    if (!(await hasApiKey(request, env))) throw new HttpError(401, 'The API key is missing or wrong.');
    return syncOutreach(request, env);
  }
  if (call === 'POST /api/leads') {
    const fromSite = await hasApiKey(request, env);
    if (!fromSite) await requireAccess(request, env);
    return createLead(request, env, fromSite);
  }

  await requireAccess(request, env);
  if (call === 'GET /api/ga4/utm') return utmReport(url, env, ctx);
  if (call === 'GET /api/leads') return listLeads(url, env);
  const id = /^\/api\/leads\/(\d+)$/.exec(url.pathname)?.[1];
  if (id && request.method === 'PATCH') return updateLead(Number(id), request, env);
  if (id && request.method === 'DELETE') return deleteLead(Number(id), env);
  throw new HttpError(404, 'There is nothing at this address.');
}

export default {
  // Runs on the cron schedule in wrangler.jsonc.
  async scheduled(controller, env) {
    await deleteExpiredLeads(env, controller.scheduledTime);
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
