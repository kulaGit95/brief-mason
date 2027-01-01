// Sales Dashboard. Deals that need a follow-up come first.
import { $, button, day, el, money, number, when } from './dom.js';
import { api } from './api.js';
import { badge, cell, recordChip } from './fields.js';
import { reopenDeal } from './dialogs.js';
import { describe } from './drawer.js';
import { fieldOf, followUpDate, isOpenDeal, isOverdue, isRetry, mine, needsFollowUp, OBJECTS, pipelineValue, rowsOf, titleOf, weighted } from './objects.js';
import { kpiStrip, openCreate, pill } from './record-view.js';
import { collections } from './store.js';
import { emptyState, menuItem, openMenu, skeleton } from './ui.js';

const SCOPES = [['All deals', () => true], ['My deals', mine]];
const { deals, tasks } = collections;
let shown = false;
let scope = 0;
let recent = null; // { rows } or { error }

const link = (object, row) => el('a', { className: 'record-link', href: `#crm/${object.id}/${row.id}` }, titleOf(object, row));
const panel = (title, content, more) => el('section', { className: 'card panel' }, el('div', { className: 'panel-head' }, el('h2', {}, title), more), content);
const quiet = (text) => el('p', { className: 'muted' }, text);
const due = fieldOf(OBJECTS.opportunities, 'next_follow_up_date');
const retry = fieldOf(OBJECTS.opportunities, 'retry_on');

function followUps(rows) {
  if (!rows.length) return quiet('You are caught up. Deals appear here when their follow-up or try-again date arrives.');
  return el('ul', { className: 'list follow-ups' }, ...rows.toSorted((a, b) => followUpDate(a).localeCompare(followUpDate(b))).map((row) => el('li', {}, link(OBJECTS.opportunities, row),
    el('div', { className: 'facts' }, row.account_id && row.company && recordChip('companies', row.account_id, row.company), row.value !== null && el('span', {}, money(row.value)), el('span', {}, row.owner_email || 'No owner')), cell(isRetry(row) ? retry : due, row), ...(isRetry(row) ? [el('span', { className: 'badge warm' }, 'Try again'), button('Reopen', { ariaLabel: `Reopen ${row.title}`, onclick: () => reopenDeal(row) })] : [badge(row.stage, fieldOf(OBJECTS.opportunities, 'stage'))]))));
}

const PLACE = [['deal_id', 'deal_title', 'opportunities'], ['contact_id', 'contact_name', 'people'], ['account_id', 'account_name', 'companies']];
function activity() {
  if (!recent) return skeleton('list');
  if (recent.error) return el('div', {}, quiet(`Could not load activity. ${recent.error.message}`), button('Try again', { onclick: () => { recent = null; draw(); loadRecent(); } }));
  if (!recent.rows.length) return quiet('Nothing has happened yet.');
  return el('ul', { className: 'list' }, ...recent.rows.map((item) => {
    const [id, name, page] = PLACE.find(([key]) => item[key]) ?? [];
    return el('li', {}, el('div', { className: 'event' }, el('strong', {}, describe(item)), id && item[name] && recordChip(page, item[id], item[name])), el('small', {}, `${when(item.occurred_at)}, ${item.actor_email}`));
  }));
}

function draw() {
  if (!shown) return;
  const focused = [...$('view-pills').children].indexOf(document.activeElement);
  $('view-pills').replaceChildren(...SCOPES.map(([label], i) => pill(label, i === scope, () => { scope = i; draw(); })));
  if (focused >= 0) $('view-pills').children[focused]?.focus();
  const body = $('dashboard-body');
  const failed = [deals, tasks].find((collection) => collection.state === 'error');
  const ready = deals.state === 'ready' && tasks.state === 'ready';
  $('view-kpis').hidden = !ready;
  $('dashboard-create').disabled = !ready;
  if (failed) return body.replaceChildren(emptyState('Could not load the dashboard', failed.error.message, { label: 'Try again', run: () => { deals.load({ again: true }); tasks.load({ again: true }); } }));
  if (!ready) return body.replaceChildren(skeleton());

  const test = SCOPES[scope][1];
  const mineOrAll = rowsOf(OBJECTS.opportunities).filter(test);
  const open = mineOrAll.filter(isOpenDeal);
  const waiting = mineOrAll.filter(needsFollowUp);
  const overdue = rowsOf(OBJECTS.tasks).filter((task) => isOverdue(task) && test(task));
  $('view-kpis').replaceChildren(...kpiStrip([['Open pipeline', money(pipelineValue(open))], ['Weighted pipeline', money(weighted(open))], ['Overdue tasks', number(overdue.length)], ['Needs follow-up', number(waiting.length)]]));
  body.replaceChildren(panel('Deals needing follow-up', followUps(waiting), el('a', { className: 'text-btn', href: '#crm/opportunities' }, 'Open pipeline')), el('div', { className: 'columns' },
    panel('Overdue tasks', overdue.length ? el('ul', { className: 'list' }, ...overdue.slice(0, 8).map((task) => el('li', {}, link(OBJECTS.tasks, task), el('div', { className: 'facts' }, el('span', {}, `Due ${day(task.due_date)}`), el('span', {}, task.owner_email || 'No assignee'))))) : quiet('No task is overdue.')),
    panel('Recent activity', activity())));
}

async function loadRecent() {
  try { recent = { rows: (await api('/api/activities?limit=10')).activities }; } catch (error) { recent = recent?.rows ? recent : { error }; }
  draw();
}

$('dashboard-create').addEventListener('click', (event) => openMenu(event.currentTarget, 'Create', (close) => ['opportunities', 'people', 'companies', 'tasks'].map((id) => menuItem(`Create ${OBJECTS[id].one}`, () => { close(); openCreate(OBJECTS[id]); }, { icon: OBJECTS[id].icon }))));
for (const collection of [deals, tasks]) collection.subscribe(draw);
export function showDashboard() {
  shown = true;
  draw();
  deals.load();
  tasks.load();
  loadRecent();
}
export function hideDashboard() { shown = false; }
