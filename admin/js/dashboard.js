// CRM Dashboard, from live leads.
import { $, button, day, el, number, when } from './dom.js';
import { badge } from './fields.js';
import { titleOf, OBJECTS, winRate } from './objects.js';
import { kpiStrip, openCreate, pill } from './record-view.js';
import { collections } from './store.js';
import { emptyState, menuItem, openMenu, skeleton } from './ui.js';

const RANGES = [['All time', 0], ['Last 90 days', 90], ['Last 30 days', 30]];
const { leads } = collections;
let shown = false;
let range = 0;

const lead = (row) => el('a', { className: 'record-link', href: `#crm/opportunities/${row.id}` }, titleOf(OBJECTS.opportunities, row));

function draw() {
  if (!shown) return;
  const focused = [...$('view-pills').children].indexOf(document.activeElement);
  $('view-pills').replaceChildren(...RANGES.map(([label], i) => pill(label, i === range, () => { range = i; draw(); })));
  if (focused >= 0) $('view-pills').children[focused]?.focus();
  const body = $('dashboard-body');
  $('view-kpis').hidden = leads.state !== 'ready';
  $('dashboard-create').disabled = leads.state !== 'ready';
  if (leads.state === 'error') return body.replaceChildren(emptyState('Could not load the dashboard', leads.error.message, { label: 'Try again', run: () => leads.load({ again: true }) }));
  if (leads.state !== 'ready') return body.replaceChildren(skeleton());

  const days = RANGES[range][1];
  const rows = days ? leads.rows.filter((row) => Date.parse(row.created_at) >= Date.now() - days * 864e5) : leads.rows;
  const open = rows.filter((row) => !['Won', 'Lost'].includes(row.status));
  const waiting = rows.filter((row) => row.status === 'Replied');
  $('view-kpis').replaceChildren(...kpiStrip([['Open opportunities', number(open.length)], ['Needs follow-up', number(waiting.length)], ['Won', number(rows.filter((row) => row.status === 'Won').length)], ['Win rate', winRate(rows, 'status')]]));
  if (!rows.length) {
    return body.replaceChildren(leads.rows.length
      ? emptyState('Nothing was added in this period', '', { label: 'Show all time', run: () => { range = 0; draw(); } })
      : emptyState('No opportunities yet', 'Create one here, or run the outreach sync.', { label: 'Create opportunity', run: () => openCreate(OBJECTS.opportunities) }));
  }
  const events = rows.flatMap((row) => [[row.created_at, 'Added', row], ...(row.replied_at ? [[row.replied_at, 'Replied', row]] : [])]).toSorted((a, b) => Date.parse(b[0]) - Date.parse(a[0])).slice(0, 8);
  const panel = (title, content) => el('section', { className: 'card panel' }, el('h2', {}, title), content);
  body.replaceChildren(el('div', { className: 'columns' },
    panel('Needs follow-up', waiting.length ? el('ul', { className: 'list' }, ...waiting.slice(0, 8).map((row) => el('li', {}, lead(row), el('div', { className: 'facts' }, el('span', {}, row.replied_at ? `Replied ${day(row.replied_at)}` : row.company)), badge(row.status)))) : el('p', { className: 'muted' }, 'No one is waiting for an answer.')),
    panel('Recent activity', el('ul', { className: 'list' }, ...events.map(([at, what, row]) => el('li', {}, lead(row), el('div', { className: 'facts' }, el('span', {}, what)), el('time', { dateTime: at, className: 'muted' }, when(at))))))));
}

$('dashboard-create').addEventListener('click', (event) => openMenu(event.currentTarget, 'Create', (close) => ['opportunities', 'people', 'customers'].map((id) => menuItem(`Create ${OBJECTS[id].one}`, () => { close(); openCreate(OBJECTS[id]); }, { icon: OBJECTS[id].icon }))));
leads.subscribe(draw);
export function showDashboard() { shown = true; draw(); leads.load(); }
export function hideDashboard() { shown = false; }
