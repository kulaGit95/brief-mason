// The standard page for every CRM object: header, saved filters, KPI strip, surface.
import { $, button, dayKey, el, money, number, readPref, toDate, writePref } from './dom.js';
import { avatar, badge, cell, control, exported, recordForm, stopBadge } from './fields.js';
import { download, toCsv } from './csv.js';
import { countLabel, fieldOf, isBlank, isLost, isUsable, labelOf, needsFollowUp, nouns, OBJECTS, optionsOf, pipelineValue, rowsOf, stageOf, titleOf, valueOf, weighted } from './objects.js';
import { addTo, assignOwner, moveTo, openDialog, syncOutlook } from './dialogs.js';
import { openImport } from './import.js';
import { emptyState, menuItem, openMenu, skeleton, toast } from './ui.js';
import { sampleOn, setSample } from './store.js';
import { isFavorite } from './favorites.js';

export const LAYOUTS = [['table', 'Table', 'table'], ['list', 'List', 'list'], ['calendar', 'Calendar', 'calendar'], ['kanban', 'Kanban', 'kanban']];
const CHUNK = 100;
const views = new Map();
let object; // The object on screen, or null.
let view;

// Each admin's own choice, or the one built in.
const defaultLayout = (target) => readPref(`default.${target.id}`, null) ?? target.layout;
const viewOf = (id) => {
  if (!views.has(id)) views.set(id, { pill: 0, q: '', filters: [], sort: OBJECTS[id].sort, shown: CHUNK, month: null, picked: new Set(), compact: false, calc: {}, ...readPref(`view.${id}`, {}), layout: defaultLayout(OBJECTS[id]) });
  return views.get(id);
};
const remember = () => writePref(`view.${object.id}`, { compact: view.compact, calc: view.calc });
export const canLayout = (target, layout) => layout !== 'kanban' || Boolean(target.stageKey && target.board !== false);
export const currentObject = () => object;
const recordHref = (row) => `#crm/${object.id}/${row.id}`;

const ARCHIVED = 'Archived';
const pillsOf = (target) => [...target.pills.map(([name, test]) => [typeof name === 'function' ? name() : name, test]), ['Favorites', (row) => isFavorite(target, row)], [ARCHIVED, null]];
const showingArchive = () => pillsOf(object)[view.pill]?.[0] === ARCHIVED;

const OPS = {
  is: ['is', (value, wanted) => String(value ?? '').toLowerCase() === wanted.toLowerCase()],
  has: ['contains', (value, wanted) => String(value ?? '').toLowerCase().includes(wanted.toLowerCase())],
  before: ['is before', (value, wanted) => !isBlank(value) && dayKey(toDate(value)) < wanted],
  after: ['is after', (value, wanted) => !isBlank(value) && dayKey(toDate(value)) > wanted],
  over: ['is at least', (value, wanted) => !isBlank(value) && Number(value) >= Number(wanted)],
  empty: ['is empty', (value) => isBlank(value)],
  filled: ['is not empty', (value) => !isBlank(value)],
};
const opsFor = (field) => [...({ select: ['is'], date: ['before', 'after'], datetime: ['before', 'after'], number: ['over'], money: ['over'], percent: ['over'], chips: ['has'] }[field.type] ?? ['has', 'is']), 'empty', 'filled'];

function visibleRows() {
  let rows = rowsOf(object, showingArchive());
  const test = pillsOf(object)[view.pill]?.[1];
  if (test) rows = rows.filter(test);
  for (const { key, op, value } of view.filters) rows = rows.filter((row) => OPS[op][1](valueOf(fieldOf(object, key), row), value));
  const q = view.q.trim().toLowerCase();
  if (q) rows = rows.filter((row) => object.fields.some((field) => field.type !== 'datetime' && `${valueOf(field, row) ?? ''} ${field.type === 'select' ? labelOf(row[field.key], field) : ''}`.toLowerCase().includes(q)));
  const { key, dir } = view.sort;
  const field = fieldOf(object, key);
  const rank = (value) => (field.type === 'select' ? optionsOf(field).indexOf(value) : value);
  return rows.toSorted((a, b) => {
    const [x, y] = [valueOf(field, a), valueOf(field, b)];
    if (isBlank(x) || isBlank(y)) return isBlank(x) - isBlank(y); // Blanks last, either way.
    const order = typeof rank(x) === 'number' ? rank(x) - rank(y) : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
    return dir === 'asc' ? order : -order;
  });
}

const columnsOf = () => object.columns.map((key) => fieldOf(object, key));
const link = (row, ...children) => el('a', { href: recordHref(row), className: 'record-link', draggable: false }, ...children);

function pickBox(row) {
  const box = el('input', { type: 'checkbox', ariaLabel: `Select ${titleOf(object, row)}`, checked: view.picked.has(row.id) });
  box.addEventListener('change', () => { if (box.checked) view.picked.add(row.id); else view.picked.delete(row.id); drawBulk(); });
  return box;
}

// Actions on the ticked rows.
function drawBulk() {
  // Rows that are no longer in view are not acted on.
  const ids = visibleRows().filter((row) => view.picked.has(row.id)).map((row) => row.id);
  const bar = $('bulk-bar');
  bar.hidden = !ids.length;
  if (!ids.length) return;
  const target = object;
  const clear = () => { view.picked.clear(); drawSurface(); };
  const run = (action) => async () => { if (await action()) clear(); };
  bar.replaceChildren(el('strong', { role: 'status' }, `${number(ids.length)} selected`),
    target.bulk.includes('owner') && !showingArchive() && button('Assign owner', { onclick: run(() => assignOwner(target, ids)) }),
    target.bulk.includes('list') && !showingArchive() && button('Add to list', { onclick: run(() => addTo('list', target.id === 'people' ? 'contact_ids' : 'account_ids', ids)) }),
    button('Export selection (CSV)', { onclick: () => exportView(new Set(ids)) }), button('Clear', { className: 'text-btn', onclick: clear }));
  for (const node of [...bar.childNodes]) if (node.nodeType === Node.TEXT_NODE) node.remove();
}

// Table
const CALCS = {
  '': ['Calculate', () => ''],
  count: ['Count all', (rows) => number(rows.length)],
  unique: ['Unique', (rows, key) => number(new Set(rows.map((row) => row[key]).filter((value) => !isBlank(value)).map((value) => String(value).toLowerCase())).size)],
  empty: ['Empty %', (rows, key) => (rows.length ? `${Math.round((rows.filter((row) => isBlank(row[key])).length / rows.length) * 100)}%` : '0%')],
  filled: ['Not empty', (rows, key) => number(rows.filter((row) => !isBlank(row[key])).length)],
};
const numeric = (field) => (['money', 'number', 'percent'].includes(field.type) ? 'num' : '');

function tableView(rows) {
  const columns = columnsOf();
  const head = columns.map((field) => {
    const sorted = view.sort.key === field.key;
    const th = el('th', { scope: 'col', className: numeric(field) }, button(field.label, { className: 'sorter', icon: sorted ? (view.sort.dir === 'asc' ? 'up' : 'down') : null, onclick: () => {
      setSort(field.key, sorted && view.sort.dir === 'asc' ? 'desc' : 'asc');
      $('surface').querySelectorAll('.sorter')[columns.indexOf(field)]?.focus();
    } }));
    if (sorted) th.ariaSort = view.sort.dir === 'asc' ? 'ascending' : 'descending';
    return th;
  });
  const body = rows.slice(0, view.shown).map((row) => {
    const tr = el('tr', {}, ...columns.map((field, i) => el('td', { className: numeric(field) }, i === 0 ? el('div', { className: 'titled' }, field.avatar && avatar(titleOf(object, row)), link(row, titleOf(object, row)), stopBadge(row)) : el('div', { className: 'clip' }, cell(field, row, { closed: object.closed?.(row), short: true })))));
    if (object.collection.live) tr.prepend(el('td', { className: 'pick' }, pickBox(row)));
    tr.dataset.id = row.id;
    return tr;
  });
  const foot = columns.map((field, i) => {
    const choice = view.calc[field.key] ?? object.calc[field.key] ?? (i === 0 ? 'count' : '');
    const select = el('select', { ariaLabel: `Calculate for ${field.label}` }, ...Object.entries(CALCS).map(([id, [label]]) => new Option(label, id)));
    select.value = choice;
    select.addEventListener('change', () => {
      view.calc = { ...view.calc, [field.key]: select.value };
      remember();
      drawSurface();
      $('surface').querySelectorAll('tfoot select')[i]?.focus();
    });
    return el('td', { className: choice ? 'chosen' : '' }, el('div', { className: 'calc' }, select, el('strong', {}, CALCS[choice][1](rows.map((row) => ({ [field.key]: valueOf(field, row) })), field.key))));
  });
  if (object.collection.live) {
    const shown = rows.slice(0, view.shown);
    const all = el('input', { type: 'checkbox', ariaLabel: 'Select every row shown', checked: shown.every((row) => view.picked.has(row.id)) });
    all.addEventListener('change', () => { for (const row of shown) if (all.checked) view.picked.add(row.id); else view.picked.delete(row.id); drawSurface(); $('surface').querySelector('th input')?.focus(); });
    head.unshift(el('th', { scope: 'col', className: 'pick' }, all));
    foot.unshift(el('td', { className: 'pick' }));
  }
  if (!showingArchive()) body.push(el('tr', { className: 'add-row' }, el('td', { colSpan: head.length }, button('Add new', { icon: 'plus', className: 'text-plain', onclick: () => openCreate(object) }))));
  return el('div', { className: 'card scroll', tabIndex: 0, role: 'region', ariaLabel: `${object.label} table` }, el('table', { className: 'records' }, el('thead', {}, el('tr', {}, ...head)), el('tbody', {}, ...body), el('tfoot', {}, el('tr', {}, ...foot))));
}

const details = (row, limit) => (object.card ?? object.columns).map((key) => fieldOf(object, key)).filter((field) => field.key !== object.titleKey && field.key !== object.stageKey && !isBlank(valueOf(field, row))).slice(0, object.card ? undefined : limit)
  .map((field) => el('span', { title: field.label }, cell(field, row, { closed: object.closed?.(row), short: true })));

const listView = (rows) => el('ul', { className: 'card list' }, ...rows.slice(0, view.shown).map((row) => {
  const item = el('li', {}, link(row, titleOf(object, row)), stopBadge(row), el('div', { className: 'facts' }, ...details(row, 3)), object.stageKey && row[object.stageKey] && badge(row[object.stageKey], fieldOf(object, object.stageKey)));
  item.dataset.id = row.id;
  return item;
}));

// Stage totals, and what open stages are worth after probability.
const rollup = (stage, rows) => el('div', { className: 'rollup' }, el('strong', {}, money(pipelineValue(rows))), stageOf(stage)?.kind === 'open' && el('span', { className: 'muted' }, `${money(weighted(rows))} weighted`));

function kanbanView(rows) {
  const stage = fieldOf(object, object.stageKey);
  return el('div', { className: 'board', tabIndex: 0, role: 'region', ariaLabel: `${object.label} by ${stage.label.toLowerCase()}` }, ...optionsOf(stage).map((name) => {
    const mine = rows.filter((row) => row[stage.key] === name);
    const column = el('section', { className: 'column', ariaLabel: labelOf(name, stage) }, el('header', {}, el('div', {}, badge(name, stage), el('span', { className: 'muted' }, number(mine.length))), object.money && rollup(name, mine)),
      ...mine.slice(0, view.shown).map((row) => {
        const card = el('article', { className: `card record-card${object.money && needsFollowUp(row) ? ' flagged' : ''}`, draggable: !row.archived_at }, link(row, titleOf(object, row)), el('div', { className: 'facts' }, stopBadge(row), ...details(row, 3)));
        card.dataset.id = row.id;
        card.addEventListener('dragstart', (event) => { event.dataTransfer.setData('text/plain', String(row.id)); event.dataTransfer.effectAllowed = 'move'; });
        return card;
      }), !showingArchive() && button('New', { icon: 'plus', className: 'text-plain', ariaLabel: `New ${object.one} in ${labelOf(name, stage)}`, onclick: () => openCreate(object, { [stage.key]: name }) }));
    column.addEventListener('dragover', (event) => { event.preventDefault(); column.classList.add('over'); });
    column.addEventListener('dragleave', (event) => { if (!column.contains(event.relatedTarget)) column.classList.remove('over'); });
    column.addEventListener('drop', (event) => {
      event.preventDefault();
      column.classList.remove('over');
      const row = object.collection.find(event.dataTransfer.getData('text/plain'));
      if (row && !row.archived_at && row[stage.key] !== name) moveTo(object, row, name);
    });
    return column;
  }));
}

function calendarView(rows) {
  const month = view.month ?? new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const dates = fieldOf(object, object.dateKey);
  const byDay = Map.groupBy(rows.filter((row) => !isBlank(row[dates.key])), (row) => dayKey(toDate(row[dates.key])));
  const move = (step) => () => {
    view.month = step ? new Date(month.getFullYear(), month.getMonth() + step, 1) : null;
    drawSurface();
    $('surface').querySelectorAll('.calendar-head button')[step === -1 ? 0 : step === 1 ? 2 : 1].focus();
  };
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const today = dayKey(new Date());
  const days = Array.from({ length: weeks * 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const table = el('table', { className: 'calendar' }, el('thead', {}, el('tr', {}, ...days.slice(0, 7).map((date) => el('th', { scope: 'col' }, date.toLocaleDateString(undefined, { weekday: 'short' }))))),
    el('tbody', {}, ...Array.from({ length: weeks }, (_, week) => el('tr', {}, ...days.slice(week * 7, week * 7 + 7).map((date) => {
      const mine = byDay.get(dayKey(date)) ?? [];
      const box = el('td', { className: date.getMonth() === month.getMonth() ? '' : 'outside' }, el('span', { className: `date${dayKey(date) === today ? ' today' : ''}` }, String(date.getDate())), ...mine.slice(0, 3).map((row) => link(row, titleOf(object, row))));
      if (mine.length > 3) box.append(button(`${mine.length - 3} more`, { className: 'text-btn', onclick: (event) => openMenu(event.currentTarget, 'Records on this day', () => mine.map((row) => link(row, titleOf(object, row)))) }));
      return box;
    })))));
  return el('div', { className: 'card' }, el('div', { className: 'calendar-head' }, el('h2', { role: 'status' }, month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), el('span', { className: 'muted' }, `By ${dates.label.toLowerCase().replace(/ date$/, '')} date`),
    button('', { icon: 'left', className: 'icon-btn', ariaLabel: 'Previous month', onclick: move(-1) }), button('Today', { onclick: move(0) }), button('', { icon: 'right', className: 'icon-btn', ariaLabel: 'Next month', onclick: move(1) })),
  el('div', { className: 'scroll', tabIndex: 0, role: 'region', ariaLabel: 'Calendar' }, table));
}

// Actions, shared by the header, the overflow menu and Cmd+K.
export function openCreate(target, preset = {}) {
  if (!isUsable(target)) return;
  // A deal created as lost still needs its reason.
  const lost = target.id === 'opportunities' && isLost(preset) ? ['lost_reason', 'lost_note', 'retry_on'] : [];
  const fields = [...target.create, ...lost].map((key) => fieldOf(target, key)).map((field) => (target.id === 'opportunities' && field.key === 'stage' && !lost.length ? { ...field, options: field.options.filter((key) => stageOf(key).kind !== 'lost') } : field));
  const form = recordForm(target, fields, { ...target.preset, ...preset }, async (data) => {
    const row = await target.collection.create(data);
    $('dialog').close();
    toast(`Created ${titleOf(target, row)}`);
  }, () => $('dialog').close());
  openDialog(`Create ${target.one}`, form);
}

const AUDIT = ['created_by', 'created_at', 'owner_email'];
// What is on screen, plus the audit columns. `only` limits it to ticked rows.
export function exportView(only) {
  const rows = visibleRows().filter((row) => !(only instanceof Set) || only.has(row.id));
  const columns = [...columnsOf().filter((field) => !AUDIT.includes(field.key)).map((field) => [field.label, (row) => exported(field, row)]), ...AUDIT.map((key) => [key, (row) => row[key]]),
    // Always there, so a file used outside the CRM still says who not to email.
    ...(['people', 'opportunities'].includes(object.id) ? [['Do not contact', (row) => (row.do_not_contact ? 'Yes' : '')]] : [])];
  download(`${object.id}-${dayKey(new Date())}.csv`, toCsv([columns.map(([label]) => label), ...rows.map((row) => columns.map(([, read]) => read(row)))]));
  toast(`Exported ${countLabel(object, rows.length)}`);
}

export function setLayout(layout) {
  view.layout = layout;
  draw();
}
function setSort(key, dir) {
  view.sort = { key, dir };
  draw();
}

function clearFilters() {
  Object.assign(view, { pill: 0, q: '', filters: [], shown: CHUNK });
  $('view-search').value = '';
  draw();
}

function addFilter(filter) {
  view.filters = [...view.filters.filter((other) => other.key !== filter.key), filter];
  view.shown = CHUNK;
  draw();
}
function removeFilter(filter) {
  view.filters = view.filters.filter((other) => other !== filter);
  draw();
  $('filter-btn').focus();
}

function filterMenu(close, panel) {
  const choice = panel.choice ??= { key: fieldOf(object, object.stageKey)?.key ?? object.columns[0], op: null };
  const field = fieldOf(object, choice.key);
  const ops = opsFor(field);
  if (!ops.includes(choice.op)) choice.op = ops[0];
  const pick = (label, options, value, set) => {
    const select = el('select', {}, ...options.map(([id, text]) => new Option(text, id)));
    select.value = value;
    select.addEventListener('change', () => { set(select.value); panel.redraw(); [...panel.querySelectorAll('select')].find((other) => other.dataset.name === label)?.focus(); });
    select.dataset.name = label;
    return el('label', { className: 'field' }, el('span', {}, label), select);
  };
  const type = { datetime: 'date', date: 'date', select: 'select', number: 'number', money: 'number', percent: 'number' }[field.type] ?? 'text';
  const value = ['empty', 'filled'].includes(choice.op) ? null : control({ ...field, key: 'value', type, required: true, max: undefined }, { value: type === 'select' ? optionsOf(field)[0] : '' });
  const form = el('form', { className: 'menu-form' },
    pick('Field', object.fields.map((item) => [item.key, item.label]), choice.key, (key) => { choice.key = key; choice.op = null; }),
    pick('Condition', ops.map((op) => [op, OPS[op][0]]), choice.op, (op) => { choice.op = op; }),
    value && el('label', { className: 'field' }, el('span', {}, 'Value'), value),
    button('Apply filter', { className: 'btn primary', type: 'submit' }));
  form.addEventListener('submit', (event) => { event.preventDefault(); close(); addFilter({ key: choice.key, op: choice.op, value: value?.value.trim() ?? '' }); });
  return form;
}

function sortMenu(close, panel) {
  const choose = (key, dir) => { setSort(key, dir); panel.redraw(); };
  const select = el('select', { ariaLabel: 'Sort by' }, ...object.fields.map((field) => new Option(field.label, field.key)));
  select.value = view.sort.key;
  select.addEventListener('change', () => { choose(select.value, view.sort.dir); panel.querySelector('select').focus(); });
  return [el('label', { className: 'field' }, el('span', {}, 'Sort by'), select), el('div', { className: 'segments two' }, ...[['asc', 'Ascending'], ['desc', 'Descending']].map(([dir, label]) => {
    const option = button(label, { className: 'segment', onclick: () => { choose(view.sort.key, dir); panel.querySelector('[aria-pressed=true]').focus(); } });
    option.ariaPressed = String(view.sort.dir === dir);
    return option;
  }))];
}

function optionsMenu(close, panel) {
  const compact = el('input', { type: 'checkbox', role: 'switch', checked: view.compact });
  compact.addEventListener('change', () => { view.compact = compact.checked; remember(); drawSurface(); });
  const preferred = el('input', { type: 'checkbox', role: 'switch', checked: defaultLayout(object) === view.layout, disabled: object.layout === view.layout && defaultLayout(object) === view.layout });
  preferred.addEventListener('change', () => {
    writePref(`default.${object.id}`, preferred.checked ? view.layout : null);
    toast(preferred.checked ? `${object.label} will open as ${view.layout}` : `${object.label} will open as ${object.layout}`);
    panel.redraw();
  });
  return [el('p', { className: 'menu-title' }, 'Layout'), el('div', { className: 'segments' }, ...LAYOUTS.map(([id, label, name]) => {
    const allowed = canLayout(object, id);
    const option = button(label, { className: 'segment', icon: name, disabled: !allowed, title: allowed ? '' : `${object.label} have no stages to group by`, onclick: () => { setLayout(id); panel.redraw(); panel.querySelector('[aria-pressed=true]').focus(); } });
    option.ariaPressed = String(view.layout === id);
    return option;
  })), el('label', { className: 'switch' }, el('span', {}, 'Set as default view'), preferred), el('label', { className: 'switch' }, el('span', {}, 'Compact view'), compact)];
}

const moreMenu = (close) => [
  menuItem(`Import ${nouns(object)} (CSV/JSON)`, () => { close(); openImport(object); }, { icon: 'upload', disabled: !object.imports }),
  object.email && object.collection.live && menuItem('Sync Outlook', () => { close(); syncOutlook(); }, { icon: 'sync' }),
  menuItem('Export view (CSV)', () => { close(); exportView(); }, { icon: 'download', disabled: object.collection.state !== 'ready' }),
];

function drawSurface() {
  const { collection } = object;
  const surface = $('surface');
  const scroller = surface.querySelector('.scroll, .board');
  const [x, y] = [scroller?.scrollLeft ?? 0, scroller?.scrollTop ?? 0];
  surface.classList.toggle('compact', view.compact);
  $('bulk-bar').hidden = true;
  const note = $('view-count');
  note.textContent = '';
  if (collection.state === 'loading' || collection.state === 'idle') return surface.replaceChildren(skeleton(view.layout));
  if (collection.state === 'error') return surface.replaceChildren(emptyState(`Could not load ${nouns(object)}`, collection.error.message, { label: 'Try again', run: () => collection.load({ again: true }) }));
  if (collection.state === 'unavailable') return surface.replaceChildren(emptyState(`${object.label} are not stored yet`, 'The database has no table for them. You can preview this page with invented records.', { label: 'Show sample data', run: () => setSample(true) }));
  const all = rowsOf(object, showingArchive());
  const rows = visibleRows();
  drawBulk();
  note.textContent = rows.length === all.length ? countLabel(object, all.length) : `${number(rows.length)} of ${countLabel(object, all.length)}`;
  if (!all.length && showingArchive()) return surface.replaceChildren(emptyState('Nothing is archived', `Archived ${nouns(object)} can be restored from here.`, { label: `Show all ${nouns(object)}`, run: clearFilters }));
  if (!all.length) return surface.replaceChildren(emptyState(`No ${nouns(object)} yet`, object.emptyText, { label: object.createLabel ?? `Create ${object.one}`, run: () => openCreate(object) }));
  if (!rows.length) return surface.replaceChildren(emptyState(`No ${nouns(object)} match`, 'Nothing fits the current search and filters.', { label: 'Clear filters', run: clearFilters }));
  // A save that lands late redraws the rows, so keep the reader's place.
  const held = surface.contains(document.activeElement) ? document.activeElement : null;
  const focused = held?.closest('[data-id]')?.dataset.id;
  const ticking = held?.type === 'checkbox';
  const drawn = { table: tableView, list: listView, calendar: calendarView, kanban: kanbanView }[view.layout](rows);
  surface.replaceChildren(drawn);
  const most = view.layout === 'kanban' ? Math.max(...Object.values(Object.groupBy(rows, (row) => row[object.stageKey])).map((group) => group.length)) : rows.length;
  if (view.layout !== 'calendar' && most > view.shown) surface.append(button('Show more', { className: 'btn more', onclick: () => { view.shown += CHUNK; drawSurface(); } }));
  const next = surface.querySelector('.scroll, .board');
  if (next) { next.scrollLeft = x; next.scrollTop = y; }
  if (focused && ticking) surface.querySelector(`[data-id="${CSS.escape(focused)}"] .pick input`)?.focus({ preventScroll: true });
  else if (focused) focusRecord(focused);
}

export function pill(label, pressed, onclick) {
  const node = button(label, { className: 'pill', onclick });
  node.ariaPressed = String(pressed);
  return node;
}
export const kpiStrip = (items) => items.map(([label, value], i) => el('div', { className: `kpi k${i}` }, el('dt', {}, label), el('dd', {}, value)));

function draw() {
  const usable = isUsable(object);
  $('create-btn').disabled = !usable;
  $('create-btn').title = usable ? '' : `${object.label} are not stored yet`;
  const chips = view.filters.map((filter) => button(`${fieldOf(object, filter.key).label} ${OPS[filter.op][0]}${filter.value ? ` ${labelOf(filter.value, fieldOf(object, filter.key))}` : ''}`, { icon: 'close', className: 'pill chip', ariaLabel: `Remove filter: ${fieldOf(object, filter.key).label} ${OPS[filter.op][0]} ${filter.value}`, onclick: () => removeFilter(filter) }));
  const focused = [...$('view-pills').children].indexOf(document.activeElement);
  $('view-pills').replaceChildren(...pillsOf(object).map(([label], i) => pill(label, view.pill === i, () => { view.pill = i; view.shown = CHUNK; draw(); })), ...chips);
  if (focused >= 0) $('view-pills').children[focused]?.focus();
  const ready = object.collection.state === 'ready';
  $('view-kpis').hidden = !object.kpis || !ready;
  if (object.kpis && ready) $('view-kpis').replaceChildren(...kpiStrip(object.kpis(rowsOf(object))));
  $('sample-note').hidden = object.collection.live || !sampleOn();
  drawSurface();
}

// Puts focus back on the record whose drawer just closed.
export const focusRecord = (id) => $('surface').querySelector(`[data-id="${CSS.escape(String(id))}"] .record-link`)?.focus({ preventScroll: true });

export function showObject(id) {
  object = OBJECTS[id];
  view = viewOf(id);
  if (!canLayout(object, view.layout) || !LAYOUTS.some(([name]) => name === view.layout)) view.layout = 'table';
  $('view-search').value = view.q;
  $('view-search').placeholder = `Search ${nouns(object)}`;
  $('view-search').ariaLabel = `Search ${nouns(object)}`;
  draw();
  object.collection.load();
}
export function hideObject() { object = null; view = null; $('bulk-bar').hidden = true; }

for (const collection of new Set(Object.values(OBJECTS).map((item) => item.collection))) {
  collection.subscribe(() => { if (object?.collection === collection) draw(); });
}
$('view-search').addEventListener('input', () => { if (view) { view.q = $('view-search').value; view.shown = CHUNK; drawSurface(); } });
$('create-btn').addEventListener('click', () => { if (object) openCreate(object); });
for (const [id, label, menu] of [['options-btn', 'View options', optionsMenu], ['filter-btn', 'Filter', filterMenu], ['sort-btn', 'Sort', sortMenu], ['more-btn', 'More actions', moreMenu]]) {
  $(id).addEventListener('click', (event) => { if (object) openMenu(event.currentTarget, label, menu); });
}
$('hide-sample').addEventListener('click', () => setSample(false));
// The whole row or card opens the record; the title inside is the real link.
$('surface').addEventListener('click', (event) => {
  if (event.target.closest('a, button, select, input, tfoot, .pick, .add-row') || String(getSelection())) return;
  event.target.closest('[data-id]')?.querySelector('.record-link')?.click();
});
