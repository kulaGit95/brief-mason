// UTM & Analytics. One report feeds Overview, Campaigns and Sources.
import { $, duration, el, number, when } from './dom.js';
import { api } from './api.js';

const cells = (...nodes) => el('tr', {}, ...nodes);
const td = (text) => el('td', {}, text);
const num = (text) => el('td', { className: 'num' }, text);
function bar(value, most) {
  const fill = el('span', { className: 'fill' });
  fill.style.width = `${(value / most) * 100}%`;
  return fill;
}
const meter = (value, most) => el('td', {}, el('div', { className: 'meter' }, bar(value, most), el('span', { className: 'num' }, number(value))));

// Page views can be added up across rows. Active users cannot, because one
// person can appear in several, so grouped lists only use page views.
function viewsBy(rows, key) {
  const groups = new Map();
  for (const item of rows) {
    const group = groups.get(item[key]) ?? { name: item[key], views: 0, campaigns: new Set() };
    group.views += item.screenPageViews;
    group.campaigns.add(item.sessionCampaignName);
    groups.set(item[key], group);
  }
  return [...groups.values()].sort((a, b) => b.views - a.views);
}
const ranking = (groups) => groups.slice(0, 5).map((group) => el('li', {},
  el('div', {}, el('span', {}, group.name), el('strong', { className: 'num' }, number(group.views))), bar(group.views, groups[0].views || 1)));

function renderTraffic({ rows, rowCount, totals, fetchedAt }) {
  $('total-users').textContent = number(totals.activeUsers);
  $('total-views').textContent = number(totals.screenPageViews);
  $('total-duration').textContent = duration(totals.averageSessionDuration);
  const shown = rows.length < rowCount ? `Based on the top ${number(rows.length)} of ${number(rowCount)} rows. ` : '';
  $('traffic-note').textContent = `${shown}Updated ${when(fetchedAt)}`;

  const sources = viewsBy(rows, 'sessionSourceMedium');
  $('top-sources').replaceChildren(...ranking(sources));
  $('top-campaigns').replaceChildren(...ranking(viewsBy(rows, 'sessionCampaignName')));

  const mostUsers = Math.max(1, ...rows.map((item) => item.activeUsers));
  $('traffic-rows').replaceChildren(...rows.map((item) => cells(td(item.sessionSourceMedium), td(item.sessionCampaignName), td(item.sessionManualAdContent),
    meter(item.activeUsers, mostUsers), num(number(item.screenPageViews)), num(duration(item.averageSessionDuration)))));

  const allViews = sources.reduce((sum, source) => sum + source.views, 0) || 1;
  $('source-rows').replaceChildren(...sources.map((source) => cells(td(source.name), meter(source.views, sources[0].views || 1),
    num(`${Math.round((source.views / allViews) * 100)}%`), num(number(source.campaigns.size)))));
  $('traffic-empty').hidden = rows.length > 0;
}

function showError(error) {
  $('traffic-error').hidden = !error;
  $('traffic-error-text').textContent = error?.message ?? '';
}

let trafficCall = 0;
async function loadTraffic() {
  const call = ++trafficCall;
  $('traffic-body').classList.add('busy');
  $('traffic-skeleton').hidden = !$('traffic-body').hidden;
  showError();
  try {
    const report = await api(`/api/ga4/utm?days=${$('days').value}${$('exclude').checked ? '&exclude_country=IN' : ''}`);
    if (call !== trafficCall) return;
    renderTraffic(report);
    $('traffic-body').hidden = false;
  } catch (error) {
    if (call !== trafficCall) return;
    // Old numbers under new filters would mislead.
    $('traffic-body').hidden = true;
    showError(error);
  }
  $('traffic-skeleton').hidden = true;
  $('traffic-body').classList.remove('busy');
}
$('days').addEventListener('change', loadTraffic);
$('exclude').addEventListener('change', loadTraffic);
$('traffic-retry').addEventListener('click', loadTraffic);

let started = false;
export function openTraffic() {
  if (started) return;
  started = true;
  loadTraffic();
}
