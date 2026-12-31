// The record drawer. It opens from the address (#crm/people/12), so links and Back work.
import { $, button, day, el, icon, toDate, when } from './dom.js';
import { control, liveField } from './fields.js';
import { isFavorite, toggleFavorite } from './favorites.js';
import { fieldOf, isBlank, isUsable, OBJECTS, titleOf, toneOf } from './objects.js';
import { focusRecord, openCreate } from './record-view.js';
import { collections } from './store.js';
import { openDialog } from './import.js';
import { emptyState, menuItem, openMenu, skeleton, toast } from './ui.js';

const TABS = ['Home', 'Timeline', 'Tasks', 'Notes', 'Files', 'Emails', 'Calendar'];
const GROUPS = ['General', 'Work', 'Social', 'System'];
let open = null; // { object, id, fields, tab, stop }

const drawer = $('drawer');
const rowOf = () => open?.object.collection.find(open.id);
const closeHref = () => `#crm/${open.object.id}`;
const close = () => { if (!open) return; const href = closeHref(); dismiss(); location.hash = href; };

let saves = 0;
async function save(change, label) {
  const { collection } = open.object;
  const state = drawer.querySelector('.save-state');
  const mine = ++saves;
  if (state) state.textContent = 'Saving';
  const ok = await collection.update(open.id, change, label);
  if (state && mine === saves) state.textContent = ok ? 'Saved' : 'Not saved';
}

// Tabs
function homeTab(object, row) {
  const rest = object.fields.filter((field) => !object.rail.includes(field.key) && ![object.titleKey, object.stageKey, 'notes'].includes(field.key));
  const groups = GROUPS.map((name) => [name, rest.filter((field) => field.group === name && !(field.readonly && isBlank(row[field.key])))]).filter(([, fields]) => fields.length);
  const linked = linksOf(object, row);
  return [linked.length > 0 && el('div', { className: 'linked' }, el('h3', {}, 'Linked records'), el('div', { className: 'chips' }, ...linked)),
    ...groups.map(([name, fields]) => el('details', { open: true }, el('summary', {}, name, icon('chevron')), ...fields.map((field) => {
      const item = liveField(field, row, save);
      open.fields.push(item);
      return item.node;
    })))];
}

function linksOf(object, row) {
  const chip = (id, record) => el('a', { className: 'pill', href: `#crm/${id}/${record.id}` }, icon(OBJECTS[id].icon), titleOf(OBJECTS[id], record));
  if (object.collection.live) return ['people', 'opportunities', 'customers'].filter((id) => id !== object.id && (!OBJECTS[id].where || OBJECTS[id].where(row))).map((id) => {
    const node = chip(id, row);
    node.lastChild.replaceWith(OBJECTS[id].one[0].toUpperCase() + OBJECTS[id].one.slice(1));
    return node;
  });
  const [parentId, recordId] = (row.related ?? '').split('/');
  const parent = OBJECTS[parentId]?.collection.find(recordId);
  return parent ? [chip(parentId, parent)] : [];
}

function timelineTab(object, row) {
  const events = [[row.created_at, 'Record added', object.collection.live && row.source ? `Source: ${row.source}` : '']];
  if (row.scheduled_at) events.push([row.scheduled_at, row.sent_status === 'Draft' ? 'Email drafted' : toDate(row.scheduled_at) > new Date() ? 'Email scheduled' : 'Email send time', row.subject]);
  if (row.replied_at) events.push([row.replied_at, 'Reply received', row.subject]);
  if (row.updated_at && row.updated_at !== row.created_at) events.push([row.updated_at, 'Last updated', '']);
  return [el('ol', { className: 'timeline' }, ...events.filter(([at]) => at).toSorted((a, b) => toDate(b[0]) - toDate(a[0])).map(([at, title, text]) => el('li', {}, el('strong', {}, title), text && el('p', {}, text), el('time', { dateTime: at }, when(at))))),
    el('p', { className: 'muted' }, 'Calls, stage changes and who made them will appear once the API records activity.')];
}

const related = (object, row, collection) => collection.rows.filter((item) => !item.archived && item.related === `${object.id}/${row.id}`);
const noStore = (what) => emptyState(`${what} are not stored yet`, 'The database has no table for them.');

function tasksTab(object, row) {
  if (object.collection.live || !isUsable(OBJECTS.tasks)) return noStore('Tasks');
  const tasks = related(object, row, collections.tasks);
  const add = { label: 'Create task', run: () => openCreate(OBJECTS.tasks, { related: `${object.id}/${row.id}` }) };
  if (!tasks.length) return emptyState('No tasks yet', '', add);
  return [el('ul', { className: 'checklist' }, ...tasks.map((task) => {
    const done = el('input', { type: 'checkbox', checked: task.status === 'Done' });
    done.dataset.task = task.id;
    done.addEventListener('change', () => collections.tasks.update(task.id, { status: done.checked ? 'Done' : 'To do' }, 'the task'));
    return el('li', {}, el('label', {}, done, el('span', {}, task.name)), el('small', {}, [task.due_date && `Due ${day(task.due_date)}`, task.owner_email].filter(Boolean).join(', ')));
  })), button(add.label, { icon: 'plus', onclick: add.run })];
}

function notesTab(object, row) {
  const own = fieldOf(object, 'notes');
  if (own) {
    const item = liveField({ ...own, label: 'Notes on this record' }, row, save);
    open.fields.push(item);
    item.node.classList.add('tall');
    return item.node;
  }
  if (!isUsable(OBJECTS.notes)) return noStore('Notes');
  const notes = related(object, row, collections.notes);
  const add = { label: 'Create note', run: () => openCreate(OBJECTS.notes, { related: `${object.id}/${row.id}` }) };
  if (!notes.length) return emptyState('No notes yet', '', add);
  return [...notes.map((note) => el('article', { className: 'note' }, el('strong', {}, note.name), el('p', {}, note.body), el('small', {}, when(note.updated_at)))), button(add.label, { icon: 'plus', onclick: add.run })];
}

const toSettings = { label: 'Open integrations', run: () => { location.hash = '#settings/integrations'; } };
function emailsTab(object, row) {
  if (!row.sent_status) return emptyState('No emails yet', 'Outlook is not connected, so only outreach synced to the CRM appears here.', toSettings);
  return [el('article', { className: 'note' }, el('strong', {}, row.subject), el('p', {}, [row.sent_status, row.wave].filter(Boolean).join(', ')),
    row.scheduled_at && el('small', {}, `Scheduled ${when(row.scheduled_at)}`), row.replied_at && el('small', {}, `Replied ${when(row.replied_at)}`)),
  el('p', { className: 'muted' }, 'This is the latest outreach email. Full threads need Outlook, which is not connected.')];
}

const PANELS = {
  Home: homeTab, Timeline: timelineTab, Tasks: tasksTab, Notes: notesTab, Emails: emailsTab,
  Files: () => emptyState('No files to show', 'SharePoint is not connected.', toSettings),
  Calendar: () => emptyState('No meetings to show', 'Outlook and Teams calendars are not connected.', toSettings),
};

function drawTab() {
  const row = rowOf();
  open.fields = open.fields.filter((item) => item.rail);
  for (const tab of drawer.querySelectorAll('[role=tab]')) {
    const chosen = tab.textContent === open.tab;
    tab.ariaSelected = String(chosen);
    tab.tabIndex = chosen ? 0 : -1;
    if (chosen) { $('drawer-panel').setAttribute('aria-labelledby', tab.id); tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  $('drawer-panel').replaceChildren(...[PANELS[open.tab](open.object, row)].flat().filter(Boolean));
}
function chooseTab(name) {
  for (const item of open.fields) if (!item.rail) item.flush();
  open.tab = name;
  drawTab();
}

function composeEmail(row) {
  const to = control({ type: 'email', required: true }, row.email ?? '');
  const subject = control({ type: 'text' }, '');
  const message = control({ type: 'longtext' }, '', { rows: 8 });
  const form = el('form', { method: 'dialog' }, ...[['To', to], ['Subject', subject], ['Message', message]].map(([label, input]) => el('label', { className: 'field' }, el('span', {}, label), input)),
    el('p', { className: 'muted' }, 'Opens a draft in Outlook on the web. You send it from there, and it is not logged here yet.'),
    el('div', { className: 'actions' }, button('Cancel', { onclick: () => $('dialog').close() }), button('Open in Outlook', { className: 'btn primary', type: 'submit' })));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = Object.entries({ to: to.value.trim(), subject: subject.value, body: message.value }).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
    window.open(`https://outlook.office.com/mail/deeplink/compose?${query}`, '_blank', 'noopener');
    $('dialog').close();
  });
  openDialog('Send email', form);
}

function recordMenu(closeMenu) {
  const { object, id } = open;
  const row = rowOf();
  const name = titleOf(object, row);
  const { collection } = object;
  return [
    menuItem('Archive', async () => {
      closeMenu();
      close();
      if (await collection.update(id, { archived: true }, 'the archive')) toast(`Archived ${name}`, { action: { label: 'Undo', run: () => collection.update(id, { archived: false }, 'the change') } });
    }, { icon: 'archive', disabled: collection.live, title: collection.live ? 'The API cannot archive leads yet' : '' }),
    menuItem('Delete', async () => {
      closeMenu();
      const warning = collection.live ? `Delete ${name} and their outreach history? This removes them from People, Opportunities and Customers and cannot be undone.` : `Delete ${name}? This cannot be undone.`;
      if (!confirm(warning)) return;
      if (open) open.fields = []; // Nothing left to save.
      close();
      if (await collection.remove(id)) toast(`Deleted ${name}`);
    }, { icon: 'trash', danger: true }),
  ];
}

function build() {
  const { object } = open;
  const row = rowOf();
  open.fields = [];

  const title = el('input', { className: 'title', ariaLabel: 'Record title', value: titleOf(object, row) });
  const titleField = fieldOf(object, object.titleKey);
  if (titleField.max) title.maxLength = titleField.max;
  let titleRow = row;
  const saveTitle = () => {
    const value = title.value.trim();
    if (!value) { title.value = titleOf(object, titleRow); return; }
    if (value !== titleOf(object, titleRow)) save({ [object.titleKey]: value }, 'the title');
  };
  title.addEventListener('change', saveTitle);
  title.addEventListener('keydown', (event) => { if (event.key === 'Enter') title.blur(); });
  open.fields.push({ rail: true, flush: saveTitle, sync: (next) => { titleRow = { ...next }; if (document.activeElement !== title) title.value = titleOf(object, next); } });

  let stage = null;
  if (object.stageKey) {
    const field = fieldOf(object, object.stageKey);
    stage = control(field, row[field.key], { ariaLabel: field.label });
    const paint = (value) => { stage.className = `badge ${toneOf(value)}`; };
    paint(row[field.key]);
    stage.addEventListener('change', () => save({ [field.key]: stage.value }, field.label.toLowerCase()));
    open.fields.push({ rail: true, flush() {}, sync: (next) => { stage.value = next[field.key]; paint(next[field.key]); } });
  }
  const ownerText = el('span', {}, row.owner_email || 'No owner');
  open.fields.push({ rail: true, flush() {}, sync: (next) => { ownerText.textContent = next.owner_email || 'No owner'; } });

  const rail = object.rail.map((key) => liveField(fieldOf(object, key), row, save));
  for (const item of rail) open.fields.push({ ...item, rail: true });

  const tabs = el('div', { className: 'tabs', role: 'tablist', ariaLabel: 'Record details' }, ...TABS.map((name) => {
    const tab = button(name, { className: 'tab', id: `tab-${name}`, onclick: () => chooseTab(name) });
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'drawer-panel');
    return tab;
  }));
  tabs.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    chooseTab(TABS[(TABS.indexOf(open.tab) + step + TABS.length) % TABS.length]);
    tabs.querySelector('[aria-selected=true]').focus();
  });

  const star = button('', { icon: 'star', className: 'icon-btn star', ariaLabel: 'Favorite' });
  star.ariaPressed = String(isFavorite(object, row));
  star.addEventListener('click', () => { toggleFavorite(object, rowOf()); star.ariaPressed = String(isFavorite(object, rowOf())); object.collection.changed(); });

  const menu = button('', { icon: 'more', className: 'icon-btn', ariaLabel: 'Record actions', onclick: (event) => openMenu(event.currentTarget, 'Record actions', recordMenu) });
  drawer.replaceChildren(
    el('header', {}, el('div', { className: 'drawer-top' }, title, menu, button('', { icon: 'close', className: 'icon-btn', ariaLabel: 'Close record', onclick: close })),
      el('div', { className: 'drawer-meta' }, stage, el('span', { className: 'pill still' }, icon('user'), ownerText), el('span', { className: 'save-state', role: 'status' }))),
    el('div', { className: 'drawer-body' }, el('div', { className: 'rail' }, ...rail.map((item) => item.node)),
      el('div', { className: 'activity' }, tabs, el('div', { id: 'drawer-panel', role: 'tabpanel', tabIndex: 0 }))),
    el('footer', {}, star, button('Send Email', { className: 'btn primary', icon: 'mail', onclick: () => composeEmail(rowOf()) })));
  drawTab();
}

function refresh() {
  if (!open) return;
  const row = rowOf();
  const { state } = open.object.collection;
  if (!row) {
    if (state === 'loading' || state === 'idle') return;
    if (state === 'ready') toast('That record is no longer here.');
    return close();
  }
  if (!open.built) { open.built = true; build(); drawer.focus(); return; }
  for (const item of open.fields) item.sync(row);
  redrawActivity();
}
// Lists inside tabs are redrawn; tabs with inputs sync themselves.
function redrawActivity() {
  if (!open?.built || !rowOf() || ['Home', 'Notes'].includes(open.tab) && fieldOf(open.object, 'notes')) return;
  if (open.tab === 'Home') return;
  const task = document.activeElement?.dataset?.task;
  drawTab();
  if (task) drawer.querySelector(`[data-task="${task}"]`)?.focus();
}

export function openDrawer(objectId, id) {
  const object = OBJECTS[objectId];
  if (open?.object === object && open.id === id) return;
  dismiss();
  open = { object, id, tab: 'Home', fields: [], built: false };
  const stops = [...new Set([object.collection, collections.tasks, collections.notes])].map((collection) => collection.subscribe(collection === object.collection ? refresh : redrawActivity));
  open.stop = () => stops.forEach((stop) => stop());
  drawer.replaceChildren(skeleton('list'));
  $('drawer-layer').hidden = false;
  $('main').inert = true;
  drawer.focus();
  object.collection.load();
  if (!object.collection.live) for (const other of [collections.tasks, collections.notes, collections.companies, collections.rfps]) other.load();
  refresh();
}

// Called when the address no longer names a record. Unsaved typing is saved first.
export function dismiss() {
  if (!open) return;
  const { id, fields, stop } = open;
  for (const item of fields) item.flush();
  stop();
  open = null;
  $('drawer-layer').hidden = true;
  $('main').inert = false;
  focusRecord(id);
}

$('drawer-backdrop').addEventListener('click', close);
addEventListener('keydown', (event) => {
  // A menu, dialog or open list takes Escape first.
  if (event.key === 'Escape' && open && !event.defaultPrevented && !document.querySelector(':popover-open, dialog[open]')) close();
});
