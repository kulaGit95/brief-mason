// The record drawer. It opens from the address (#crm/people/12), so links and Back work.
import { $, button, day, el, icon, when } from './dom.js';
import { api } from './api.js';
import { addTo, cloneCampaign, convertDeal, logAnswer, moveTo, openDialog, pushToPipeline, reopenDeal, setDoNotContact, taggedLink } from './dialogs.js';
import { avatar, badge, control, liveField, stopBadge, stopText } from './fields.js';
import { isFavorite, toggleFavorite } from './favorites.js';
import { fieldOf, funnel, isBlank, isLost, isWon, OBJECTS, rowsOf, titleOf, toneOf } from './objects.js';
import { focusRecord, kpiStrip, openCreate } from './record-view.js';
import { collections, refresh } from './store.js';
import { emptyState, menuItem, openMenu, skeleton, toast } from './ui.js';

const GROUPS = ['General', 'Work', 'Social', 'System'];
let open = null; // { object, id, fields, tab, activities, members, stop }
const drafts = new Map(); // Notes typed but not added yet, by record.

const drawer = $('drawer');
const rowOf = () => open?.object.collection.find(open.id);
const close = () => { if (!open) return; const href = `#crm/${open.object.id}`; dismiss(); location.hash = href; };

let saves = 0;
async function save(change, label) {
  const mine = open;
  const state = drawer.querySelector('.save-state');
  const turn = ++saves;
  if (state) state.textContent = 'Saving';
  const ok = await mine.object.collection.update(mine.id, change, label);
  if (state && turn === saves) state.textContent = ok ? 'Saved' : 'Not saved';
  if (ok && open === mine) loadActivities();
  return ok;
}

// Loads something for the open record and redraws the tabs that show it.
async function fetchInto(key, path, read) {
  const mine = open;
  try { mine[key] = { rows: read(await api(path)) }; } catch (error) { mine[key] ??= { error }; }
  if (open === mine && mine.built && !['Home'].includes(mine.tab)) redrawActivity();
}
const loadActivities = () => { if (open?.object.timeline) return fetchInto('activities', `/api/activities?${open.object.collection.name}=${open.id}`, (data) => data.activities); };
const loadMembers = () => { if (open?.object.tabs.includes('People')) return fetchInto('members', `/api/${open.object.id}/${open.id}/members`, (data) => data.members); };
// Shows `draw(rows)` once they have arrived.
function whenLoaded(key, again, draw) {
  const state = open[key];
  if (!state) return skeleton('list');
  if (state.error) return emptyState('Could not load this', state.error.message, { label: 'Try again', run: () => { open[key] = undefined; drawTab(); again(); } });
  return draw(state.rows);
}

// Tabs
function homeTab(object, row) {
  const rest = object.fields.filter((field) => !object.rail.includes(field.key) && ![object.titleKey, object.stageKey].includes(field.key) && !(object.id === 'campaigns' && ['total', 'sent', 'replied', 'leads', 'converted'].includes(field.key)));
  const groups = GROUPS.map((name) => [name, rest.filter((field) => field.group === name && !(field.readonly && isBlank(row[field.key])))]).filter(([, fields]) => fields.length);
  const links = el('div', { id: 'drawer-links' }, ...linksOf(object, row));
  return [object.id === 'campaigns' && el('dl', { className: 'kpis steps-strip' }, ...kpiStrip(funnel(row))),
    object.id === 'campaigns' && !row.archived_at && button('Copy tagged link', { icon: 'link', onclick: () => taggedLink(rowOf()) }),
    object.id === 'opportunities' && isLost(row) && button('Reopen', { icon: 'sync', onclick: async () => { if (await reopenDeal(rowOf(), save) && open) drawTab(); } }),
    object.id === 'opportunities' && isWon(row) && !row.converted_at && button('Convert to client', { className: 'btn primary', icon: 'handshake', onclick: () => convertDeal(rowOf()) }),
    links, ...groups.map(([name, fields]) => el('details', { open: true }, el('summary', {}, name, icon('chevron')), ...fields.map((field) => {
      const item = liveField(field, row, save);
      open.fields.push(item);
      return item.node;
    })))];
}

function linksOf(object, row) {
  const chip = (page, id, name) => el('a', { className: 'pill', href: `#crm/${page}/${id}` }, icon(OBJECTS[page].icon), name);
  const chips = (page, rows) => rows.map((item) => chip(page, item.id, titleOf(OBJECTS[page], item)));
  const block = (title, nodes, add) => (nodes.length || add) && el('div', { className: 'linked' }, el('h3', {}, title), el('div', { className: 'chips' }, ...nodes, add && button('', { icon: 'plus', className: 'pill', ...add })));
  const company = row.account_id && row.company && [chip('companies', row.account_id, row.company)];
  const live = (page, test) => rowsOf(OBJECTS[page]).filter(test);
  const blocks = {
    accounts: () => [block('People', chips('people', live('people', (item) => item.account_id === row.id)), { ariaLabel: 'Create person here', onclick: () => openCreate(OBJECTS.people, { account_id: row.id }) }),
      block('Opportunities', chips('opportunities', live('opportunities', (item) => item.account_id === row.id)), { ariaLabel: 'Create opportunity here', onclick: () => openCreate(OBJECTS.opportunities, { account_id: row.id }) })],
    contacts: () => [block('Company', company || []), block('Opportunities', chips('opportunities', live('opportunities', (item) => item.contact_id === row.id)), { ariaLabel: 'Create opportunity for this person', onclick: () => openCreate(OBJECTS.opportunities, { contact_id: row.id, ...(row.account_id && { account_id: row.account_id }) }) }),
      block('Lists', (row.lists ?? []).map((item) => chip('lists', item.id, item.name)), { ariaLabel: 'Add to a list', onclick: () => addTo('list', 'contact_ids', [row.id]) })],
    deals: () => [block('Company', company || []), block('Primary contact', row.contact_id && row.contact ? [chip('people', row.contact_id, row.contact)] : [])],
    campaigns: () => [block('Target list', row.list_id && row.list ? [chip('lists', row.list_id, row.list)] : [])],
  }[object.collection.name]?.() ?? [];
  return blocks.filter(Boolean);
}

const EVENTS = { created: 'Record added', updated: 'Details edited', archived: 'Archived', restored: 'Restored', deal_created: 'Opportunity created', converted: 'Converted to client', note: 'Note', call: 'Call', email_draft: 'Email drafted', email_scheduled: 'Email scheduled', email_sent: 'Email sent', email_bounced: 'Email bounced', email_received: 'Reply received' };
export const describe = (item) => (item.type === 'stage_change' ? (!item.new_value ? `Left the pipeline from ${item.old_value}` : item.old_value ? `Moved from ${item.old_value} to ${item.new_value}` : `Entered the pipeline at ${item.new_value}`) : EVENTS[item.type] ?? item.type);
const byline = (item) => el('small', {}, `${when(item.occurred_at)}, ${item.actor_email}`);

const noTimeline = () => emptyState('Nothing to show yet', 'This arrives with the RFPs module.');
function timelineTab(object) {
  if (!object.timeline) return noTimeline();
  return whenLoaded('activities', loadActivities, (rows) => (rows.length ? el('ol', { className: 'timeline' }, ...rows.map((item) => el('li', {}, el('strong', {}, describe(item)), !['created', 'deal_created'].includes(item.type) && item.subject && el('p', {}, item.subject), (item.snippet || item.body) && el('p', { className: 'quote' }, item.snippet || item.body), byline(item)))) : emptyState('Nothing has happened yet')));
}

function tasksTab(object, row) {
  if (!object.timeline) return noTimeline();
  const linked = `${object.collection.name}/${row.id}`;
  const add = { label: 'Create task', run: () => openCreate(OBJECTS.tasks, { linked }) };
  if (collections.tasks.state === 'loading') return skeleton('list');
  const tasks = rowsOf(OBJECTS.tasks).filter((task) => task.linked === linked);
  if (!tasks.length) return emptyState('No tasks yet', '', add);
  return [el('ul', { className: 'checklist' }, ...tasks.map((task) => {
    const done = el('input', { type: 'checkbox', checked: task.status === 'Done' });
    done.dataset.task = task.id;
    done.addEventListener('change', () => collections.tasks.update(task.id, { status: done.checked ? 'Done' : 'To do' }, 'the task'));
    return el('li', {}, el('label', {}, done, el('span', {}, task.title)), el('small', {}, [task.due_date && `Due ${day(task.due_date)}`, task.owner_email].filter(Boolean).join(', ')));
  })), button(add.label, { icon: 'plus', onclick: add.run })];
}

function notesTab(object, row) {
  if (!object.timeline) return noTimeline();
  const key = `${object.collection.name}/${row.id}`;
  const box = el('textarea', { rows: 3, maxLength: 20000, value: drafts.get(key) ?? '', placeholder: 'Write a note', ariaLabel: 'New note' });
  box.addEventListener('input', () => drafts.set(key, box.value));
  const add = button('Add note', { className: 'btn primary', onclick: async () => {
    if (!box.value.trim()) return box.focus();
    add.disabled = true;
    try {
      await api('/api/activities', 'POST', { on: object.collection.name, id: row.id, type: 'note', body: box.value });
      drafts.delete(key);
      box.value = '';
      await loadActivities();
    } catch (error) { toast(`Could not add the note. ${error.message}`, { error: true }); }
    add.disabled = false;
  } });
  return [el('div', { className: 'note-form' }, box, add), whenLoaded('activities', loadActivities, (rows) => el('div', {}, ...rows.filter((item) => item.type === 'note').map((item) => el('article', { className: 'note' }, item.subject && el('strong', {}, item.subject), el('p', {}, item.body), byline(item)))))].flat();
}

const toSettings = { label: 'Open CRM settings', run: () => { location.hash = '#crm/settings'; } };
// An email's own page. Nobody can log one that is not https.
const mailLink = (url) => /^https:\/\//i.test(url ?? '') && el('a', { className: 'outside-link', href: url, target: '_blank', rel: 'noopener noreferrer' }, /^https:\/\/outlook\./i.test(url) ? 'Open in Outlook' : 'Open email');
const personOf = (object, row) => (object.id === 'people' ? row.id : object.id === 'opportunities' && row.contact_id);
const answer = async (object, row, type) => { if (await logAnswer(object, row, type)) loadActivities(); };
function emailsTab(object, row) {
  if (!object.timeline) return noTimeline();
  return whenLoaded('activities', loadActivities, (rows) => {
    const emails = rows.filter((item) => item.type.startsWith('email'));
    const actions = personOf(object, row) && el('div', { className: 'member-actions' }, button('Log a reply', { onclick: () => answer(object, rowOf(), 'email_received') }), button('Log a bounce', { onclick: () => answer(object, rowOf(), 'email_bounced') }));
    if (!emails.length) return [actions, emptyState('No emails yet', 'Outlook is not connected, so only outreach synced to the CRM and emails you log appear here.', toSettings)];
    // Messages in one Outlook conversation stay together, newest conversation first.
    return [actions, el('div', {}, ...Map.groupBy(emails, (item) => item.conversation_id ?? item.id).values().map((thread) => el('article', { className: 'note' }, thread[0].subject && el('strong', {}, thread[0].subject),
      ...thread.map((item) => el('div', { className: 'message' }, el('span', { className: `badge ${item.type === 'email_received' ? 'warm' : 'plain'}` }, EVENTS[item.type]), (item.snippet || item.body) && el('p', {}, item.snippet || item.body), byline(item), mailLink(item.web_link))))))];
  });
}

// People in a list or campaign, and what can be done with them.
function peopleTab(object, row) {
  return whenLoaded('members', loadMembers, (rows) => {
    const kind = object.one;
    if (!rows.length) return emptyState(`No people in this ${kind} yet`, `Tick people in People, then choose Add to list${kind === 'campaign' ? '. From a list, choose Add to campaign' : ''}.`, { label: 'Open People', run: () => { location.hash = '#crm/people'; } });
    const picked = (open.picked ??= new Set());
    for (const id of picked) if (!rows.some((person) => person.id === id)) picked.delete(id);
    const all = el('input', { type: 'checkbox', checked: picked.size === rows.length });
    const act = (label, run, props = {}) => button(label, { disabled: !picked.size, onclick: async () => { if (await run([...picked])) loadMembers(); }, ...props });
    const actions = el('div', { className: 'member-actions' });
    const drawActions = () => {
      all.checked = picked.size === rows.length;
      actions.replaceChildren(...[
        kind === 'list' && act('Push to Sales Pipeline', (ids) => pushToPipeline(row.id, ids), { className: 'btn primary' }),
        kind === 'list' && act('Add to campaign', (ids) => addTo('campaign', 'contact_ids', ids)),
        act('Remove', async (contact_ids) => {
          try { await api(`/api/${object.id}/${row.id}/members`, 'DELETE', { contact_ids }); picked.clear(); refresh(object.id, 'contacts'); return true; } catch (error) { toast(`Could not remove them. ${error.message}`, { error: true }); return false; }
        })].filter(Boolean));
    };
    const boxes = rows.map((person) => {
      const box = el('input', { type: 'checkbox', checked: picked.has(person.id) });
      box.addEventListener('change', () => { if (box.checked) picked.add(person.id); else picked.delete(person.id); drawActions(); });
      return [person, box];
    });
    all.addEventListener('change', () => { for (const [person, box] of boxes) { box.checked = all.checked; if (all.checked) picked.add(person.id); else picked.delete(person.id); } drawActions(); });
    drawActions();
    return [el('label', { className: 'check' }, all, el('span', {}, `Select all ${rows.length}`)), actions, el('ul', { className: 'members' }, ...boxes.map(([person, box]) => {
      box.ariaLabel = `Select ${person.name}`;
      return el('li', {}, box, el('div', {}, el('a', { className: 'record-link', href: `#crm/people/${person.id}` }, person.name), el('small', {}, [person.job_title, person.company, person.email].filter(Boolean).join(', '))), stopBadge(person), person.stage && badge(person.stage, fieldOf(OBJECTS.people, 'stage')));
    }))];
  });
}

const PANELS = {
  Home: homeTab, Timeline: timelineTab, Tasks: tasksTab, Notes: notesTab, Emails: emailsTab, People: peopleTab,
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

function composeEmail(object, row) {
  const to = control({ key: 'to', type: 'email', required: true }, { to: (object.collection.name === 'deals' ? row.contact_email : row.email) ?? '' });
  const subject = control({ key: 'subject', type: 'text', max: 500, required: true }, {});
  const message = control({ key: 'body', type: 'longtext', max: 20000 }, {}, { rows: 8 });
  const log = el('input', { type: 'checkbox', checked: true });
  const form = el('form', { method: 'dialog' }, ...[['To', to], ['Subject', subject], ['Message', message]].map(([label, input]) => el('label', { className: 'field' }, el('span', {}, label), input)),
    el('label', { className: 'check' }, log, el('span', {}, 'Log as sent on the timeline')), el('p', { className: 'muted' }, 'Opens a draft in Outlook on the web. You send it from there. The timeline keeps the subject and first 255 characters.'),
    el('div', { className: 'actions' }, button('Cancel', { onclick: () => $('dialog').close() }), button('Open in Outlook', { className: 'btn primary', type: 'submit' })));
  const problem = el('p', { className: 'problem', role: 'alert' });
  form.querySelector('.actions').before(problem);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const stopped = collections.contacts.rows.find((person) => person.do_not_contact && person.email?.toLowerCase() === to.value.trim().toLowerCase());
    if (stopped) { problem.textContent = `${stopped.name} is marked Do not contact. ${stopText(stopped)}`; return; }
    const query = Object.entries({ to: to.value.trim(), subject: subject.value, body: message.value }).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
    window.open(`https://outlook.office.com/mail/deeplink/compose?${query}`, '_blank', 'noopener');
    $('dialog').close();
    if (!log.checked) return;
    try {
      await api('/api/activities', 'POST', { on: object.collection.name, id: row.id, type: 'email_sent', subject: subject.value, body: message.value });
      refresh('contacts', 'deals', 'campaigns');
      loadActivities();
      toast('Logged on the timeline');
    } catch (error) { toast(`The email was not logged. ${error.message}`, { error: true }); }
  });
  openDialog('Send email', form);
}

function recordMenu(closeMenu) {
  const { object, id } = open;
  const row = rowOf();
  const name = titleOf(object, row);
  const { collection } = object;
  const archived = Boolean(row.archived_at);
  return [
    object.id === 'campaigns' && !archived && menuItem('Copy tagged link', () => { closeMenu(); taggedLink(row); }, { icon: 'link' }),
    object.id === 'campaigns' && menuItem('Duplicate campaign', () => { closeMenu(); cloneCampaign(row); }, { icon: 'copy' }),
    object.id === 'people' && menuItem(row.do_not_contact ? 'Allow contact again' : 'Mark Do not contact', () => { closeMenu(); setDoNotContact(rowOf(), !row.do_not_contact).then((saved) => saved && loadActivities()); }, { icon: 'mail', disabled: !row.email }),
    menuItem(archived ? 'Restore' : 'Archive', async () => {
      closeMenu();
      close();
      if (await collection.archive(id, !archived)) toast(`${archived ? 'Restored' : 'Archived'} ${name}`, { action: { label: 'Undo', run: () => collection.archive(id, archived) } });
    }, { icon: 'archive' }),
    // /privacy promises deletion on request, which archiving would not honor.
    collection.name === 'contacts' && menuItem('Erase personal data', async () => {
      closeMenu();
      if (!confirm(`Erase ${name} for good? This also deletes their timeline, their tasks and any opportunity of theirs that was not won. It cannot be undone.`)) return;
      try {
        await api(`/api/contacts/${id}?permanent=true`, 'DELETE');
        if (open) open.fields = []; // Nothing left to save.
        close();
        collection.forget(id);
        refresh('deals', 'tasks', 'accounts', 'lists', 'campaigns');
        toast('Erased. If they sent a brief, delete it from the INTAKE store too.');
      } catch (error) { toast(`Could not erase this person. ${error.message}`, { error: true }); }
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
    stage = control(field, row, { ariaLabel: field.label });
    const paint = (value) => { stage.value = value ?? ''; stage.className = `badge ${toneOf(value, field)}`; };
    paint(row[field.key]);
    stage.addEventListener('change', async () => {
      // Cancelling a lost deal puts the old stage back.
      if (stage.value) await moveTo(object, rowOf(), stage.value, save); else await save({ [field.key]: null }, field.label.toLowerCase());
      const next = rowOf();
      if (next) paint(next[field.key]);
    });
    open.fields.push({ rail: true, flush() {}, sync: (next) => paint(next[field.key]) });
  }
  const ownerText = el('span', {}, row.owner_email || 'No owner');
  const archived = el('span', { className: 'badge off', hidden: !row.archived_at }, 'Archived');
  open.fields.push({ rail: true, flush() {}, sync: (next) => { ownerText.textContent = next.owner_email || 'No owner'; archived.hidden = !next.archived_at; } });

  // The mark can change while the record is open.
  const marks = el('span', {});
  const send = object.email && object.collection.live && button('Send Email', { className: 'btn primary', icon: 'mail', onclick: () => composeEmail(object, rowOf()) });
  const why = el('p', { className: 'muted' });
  const drawMark = (next) => {
    marks.replaceChildren(...[stopBadge(next)].filter(Boolean));
    marks.hidden = why.hidden = !next.do_not_contact;
    why.textContent = next.do_not_contact ? `${stopText(next)} To email them, choose Allow contact again on the person first.` : '';
    if (send) send.disabled = Boolean(next.do_not_contact);
  };
  drawMark(row);
  open.fields.push({ rail: true, flush() {}, sync: drawMark });

  const rail = object.rail.map((key) => liveField(fieldOf(object, key), row, save));
  for (const item of rail) open.fields.push({ ...item, rail: true });

  const tabs = el('div', { className: 'tabs', role: 'tablist', ariaLabel: 'Record details' }, ...object.tabs.map((name) => {
    const tab = button(name, { className: 'tab', id: `tab-${name}`, onclick: () => chooseTab(name) });
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'drawer-panel');
    return tab;
  }));
  tabs.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    chooseTab(object.tabs[(object.tabs.indexOf(open.tab) + step + object.tabs.length) % object.tabs.length]);
    tabs.querySelector('[aria-selected=true]').focus();
  });

  const star = button('', { icon: 'star', className: 'icon-btn star', ariaLabel: 'Favorite' });
  star.ariaPressed = String(isFavorite(object, row));
  star.addEventListener('click', () => { toggleFavorite(object, rowOf()); star.ariaPressed = String(isFavorite(object, rowOf())); object.collection.changed(); });

  const menu = button('', { icon: 'more', className: 'icon-btn', ariaLabel: 'Record actions', onclick: (event) => openMenu(event.currentTarget, 'Record actions', recordMenu) });
  drawer.replaceChildren(
    el('header', {}, el('div', { className: 'drawer-top' }, titleField.avatar && avatar(titleOf(object, row)), title, menu, button('', { icon: 'close', className: 'icon-btn', ariaLabel: 'Close record', onclick: close })),
      el('div', { className: 'drawer-meta' }, stage, el('span', { className: 'pill still' }, icon('user'), ownerText), marks, archived, el('span', { className: 'save-state', role: 'status' }))),
    el('div', { className: 'drawer-body' }, el('div', { className: 'rail' }, ...rail.map((item) => item.node)),
      el('div', { className: 'activity' }, tabs, el('div', { id: 'drawer-panel', role: 'tabpanel', tabIndex: 0 }))),
    el('footer', {}, star, why, send));
  drawTab();
}

function refreshRecord() {
  if (!open) return;
  const row = rowOf();
  const { state } = open.object.collection;
  if (!row) {
    if (state === 'loading' || state === 'idle') return;
    if (state === 'ready') toast('That record is no longer here.');
    return close();
  }
  const key = `${row.stage}|${row.converted_at}|${row.total}|${row.sent}|${row.replied}`;
  if (!open.built) { Object.assign(open, { built: true, key }); build(); drawer.focus(); return; }
  for (const item of open.fields) item.sync(row);
  // The convert button and funnel depend on these. Typing is never interrupted.
  if (open.tab === 'Home' && open.key !== key && !$('drawer-panel').contains(document.activeElement)) drawTab();
  open.key = key;
  redrawActivity();
}
// Lists inside tabs are redrawn; fields sync themselves.
function redrawActivity() {
  if (!open?.built || !rowOf()) return;
  if (open.tab === 'Home') { $('drawer-links')?.replaceChildren(...linksOf(open.object, rowOf())); return; }
  const active = document.activeElement;
  const typing = open.tab === 'Notes' && active?.tagName === 'TEXTAREA' && $('drawer-panel').contains(active);
  const [task, caret] = [active?.dataset?.task, typing && active.selectionStart];
  drawTab();
  if (typing) { const box = $('drawer-panel').querySelector('textarea'); box.focus(); box.setSelectionRange(caret, caret); }
  if (task) drawer.querySelector(`[data-task="${task}"]`)?.focus();
}

export function openDrawer(objectId, id) {
  const object = OBJECTS[objectId];
  if (open?.object === object && open.id === id) return;
  dismiss();
  open = { object, id, tab: object.tabs[0], fields: [], built: false };
  const others = object.collection.live ? [collections.tasks, collections.accounts, collections.contacts, collections.deals, collections.lists].filter((collection) => collection !== object.collection) : [];
  const stops = [object.collection.subscribe(refreshRecord), ...others.map((collection) => collection.subscribe(redrawActivity))];
  open.stop = () => stops.forEach((stop) => stop());
  drawer.replaceChildren(skeleton('list'));
  $('drawer-layer').hidden = false;
  $('main').inert = true;
  drawer.focus();
  object.collection.load();
  for (const other of others) other.load();
  loadActivities();
  loadMembers();
  refreshRecord();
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
