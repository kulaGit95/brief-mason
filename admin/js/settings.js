// Settings: Integrations. Each check is a real call to the endpoint the views use.
import { $, el, plural, when } from './dom.js';
import { api } from './api.js';

let integrationsCall = 0;
export async function loadIntegrations() {
  const call = ++integrationsCall;
  const show = (id, state, detail = '') => {
    if (call === integrationsCall) $(id).replaceChildren(el('strong', {}, state), el('small', {}, detail));
  };
  for (const id of ['ga4-state', 'db-state', 'sync-state']) show(id, 'Checking');
  await Promise.all([
    api('/api/ga4/utm?days=28&exclude_country=IN').then(
      ({ fetchedAt }) => show('ga4-state', 'Working', `Last report ${when(fetchedAt)}`),
      (error) => show('ga4-state', 'Not working', error.message)),
    api('/api/leads?limit=1').then(({ total, waves }) => {
      show('db-state', 'Working', plural(total, 'lead', 'leads'));
      if (waves.length) show('sync-state', 'Has synced', `Waves in the CRM: ${waves.join(', ')}`);
      else show('sync-state', 'No waves yet', 'Run the outreach sync to add them.');
    }, (error) => {
      show('db-state', 'Not working', error.message);
      show('sync-state', 'Unknown', 'The CRM database has to work first.');
    }),
  ]);
}
$('recheck').addEventListener('click', loadIntegrations);
