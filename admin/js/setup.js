// CRM Settings, Stages and dropdowns. Each change is saved as it is made.
import { $, button, el, icon, plural } from './dom.js';
import { api } from './api.js';
import { ask, labelled } from './dialogs.js';
import { loadChoices, options, refresh, stages } from './store.js';
import { emptyState, skeleton, toast } from './ui.js';

const COLORS = ['gray', 'blue', 'teal', 'green', 'amber', 'rose', 'violet', 'terracotta', 'slate'];
const ROLES = { entry: 'New deals start here.', contacted: 'Deals move here when you email someone.', replied: 'Deals move here when someone replies.', won: 'Deals here can be converted to clients.', lost: 'Deals here need a lost reason.' };
const LISTS = [
  ['lost_reason', 'Lost reasons', 'Asked for when a deal is lost.'],
  ['source', 'Sources', 'Where people and deals came from.'],
  ['channel', 'Campaign channels', 'How a campaign reaches people.'],
  ['utm_source', 'Link sources', 'The utm_source in tagged links. These names cannot be renamed, because links already shared would keep the old one.'],
  ['utm_medium', 'Link mediums', 'The utm_medium in tagged links. These names cannot be renamed either.'],
];
const body = $('setup-body');
const title = (text) => text[0].toUpperCase() + text.slice(1);
const open = () => stages.filter((stage) => !stage.archived_at && stage.kind === 'open');
const active = (rows) => rows.filter((row) => !row.archived_at);

// Redraws without losing the reader's place, or what they are typing.
function draw({ keep = true } = {}) {
  const held = body.contains(document.activeElement) ? document.activeElement : null;
  const [name, typed] = [held?.dataset.focus, held?.tagName === 'INPUT' ? held.value : null];
  const opened = [...body.querySelectorAll('details[open]')].map((node) => node.dataset.name);
  body.replaceChildren(stagePanel(), el('div', { className: 'columns setup-group' }, ...LISTS.map(listPanel)));
  for (const node of body.querySelectorAll('details')) node.open = opened.includes(node.dataset.name);
  if (!name) return;
  const next = [...body.querySelectorAll('[data-focus]')].find((node) => node.dataset.focus === name);
  // A row at the end of its list has no further to go, so its other arrow takes over.
  const target = next?.disabled ? next.parentElement.querySelector('button:not(:disabled)') : next;
  target?.focus({ preventScroll: true });
  if (keep && typed !== null && target?.tagName === 'INPUT') target.value = typed;
}

// One change at a time, in the order they were made.
let queue = Promise.resolve();
const save = (path, method, data, done) => (queue = queue.then(async () => {
  try {
    await api(path, method, typeof data === 'function' ? data() : data);
    await loadChoices();
    draw();
    toast(done);
  } catch (error) {
    draw({ keep: false });
    toast(`Not saved. ${error.message}`, { error: true });
  }
}));

const mark = (node, name) => { node.dataset.focus = name; return node; };
// A text or number box that saves when it is changed and left.
function box(value, name, label, props, commit) {
  const input = mark(el('input', { value, ariaLabel: label, required: true, ...props }), name);
  input.addEventListener('change', () => {
    if (!input.checkValidity()) { input.reportValidity(); return; }
    if (input.value.trim() !== String(value)) commit(input.value.trim());
  });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
  return input;
}
function arrows(path, rows, row, label) {
  const i = rows.indexOf(row);
  return [['up', -1, 'Move up'], ['down', 1, 'Move down']].map(([name, step, words]) => mark(button('', { icon: name, className: 'icon-btn', ariaLabel: `${words}: ${label}`, disabled: !rows[i + step], onclick: () => save(path, 'PUT', () => {
    // Worked out when it is sent, in case an earlier change moved things.
    const source = path.startsWith('/api/stages') ? active(stages) : active(options.filter((option) => option.field === row.field));
    const keys = source.map((item) => item.key);
    const from = keys.indexOf(row.key);
    if (keys[from + step] !== undefined) [keys[from], keys[from + step]] = [keys[from + step], keys[from]];
    return { keys };
  }, `Moved ${label}`) }), `${path}/${row.key}/${name}`));
}
function archivedList(name, rows, restore) {
  if (!rows.length) return null;
  const node = el('details', {}, el('summary', {}, `Archived (${rows.length})`, icon('chevron')),
  el('ul', { className: 'setup-rows' }, ...rows.map((row) => el('li', {}, el('span', { className: 'setup-name' }, row.label), button('Restore', { ariaLabel: `Restore ${row.label}`, onclick: () => restore(row) })))));
  node.dataset.name = name;
  return node;
}

function stagePanel() {
  const shown = active(stages);
  const rows = shown.map((stage) => {
    const path = `/api/stages/${stage.key}`;
    const edit = (change, done) => save(path, 'PATCH', change, done);
    const color = mark(el('select', { ariaLabel: `Color of ${stage.label}`, className: `badge c-${stage.color}` }, ...COLORS.map((name) => new Option(title(name), name))), `${path}/color`);
    color.value = stage.color;
    color.addEventListener('change', () => edit({ color: color.value }, `Changed the color of ${stage.label}`));
    const isOpen = stage.kind === 'open';
    const used = [stage.deals && plural(stage.deals, 'deal', 'deals'), stage.people && plural(stage.people, 'person', 'people')].filter(Boolean).join(', ');
    return el('li', {},
      box(stage.label, `${path}/label`, `Name of ${stage.label}`, { className: 'setup-name', maxLength: 40 }, (label) => edit({ label }, `Renamed to ${label}`)), color,
      isOpen ? box(stage.probability, `${path}/chance`, `Probability for ${stage.label}, percent`, { className: 'setup-chance', type: 'number', min: 0, max: 100, step: 1 }, (value) => edit({ probability: Number(value) }, `Changed the probability of ${stage.label}`)) : el('span', { className: 'setup-chance fixed' }, String(stage.probability)), el('span', { className: 'muted' }, '%'),
      el('small', {}, [ROLES[stage.role], used].filter(Boolean).join(' ')),
      el('div', { className: 'setup-moves' }, ...(isOpen ? [...arrows('/api/stages/order', open(), stage, stage.label), button('', { icon: 'archive', className: 'icon-btn', ariaLabel: `Archive ${stage.label}`, onclick: () => archiveStage(stage) })] : [])));
  });
  const archived = archivedList('stages', stages.filter((stage) => stage.archived_at), (stage) => save(`/api/stages/${stage.key}/restore`, 'POST', {}, `Restored ${stage.label}`));
  return el('article', { className: 'card panel' }, el('div', { className: 'panel-head' }, el('h2', {}, 'Sales pipeline stages'), button('Add stage', { icon: 'plus', onclick: addStage })),
    el('p', {}, 'Change names, colors, order and default probability whenever you like. Emails, replies and reports keep working. A new probability applies to deals that enter the stage from now on.'),
    el('ul', { className: 'setup-rows' }, ...rows), archived);
}

async function addStage() {
  const name = el('input', { maxLength: 40, required: true });
  const color = el('select', {}, ...COLORS.map((item) => new Option(title(item), item)));
  const chance = el('input', { type: 'number', min: 0, max: 100, step: 1, value: 50, required: true });
  const after = el('select', {}, new Option('At the start', 1), ...open().map((stage, i) => new Option(`After ${stage.label}`, i + 2)));
  after.value = String(open().length + 1);
  const added = await ask('Add a stage', [labelled('Name', name), labelled('Color', color), labelled('Default probability, percent', chance), labelled('Place', after)], 'Add stage', async () => {
    await api('/api/stages', 'POST', { label: name.value, color: color.value, probability: Number(chance.value), position: Number(after.value) });
    await loadChoices();
  });
  if (added) { draw(); toast(`Added ${name.value.trim()}`); }
}

async function archiveStage(stage) {
  const others = open().filter((item) => item.key !== stage.key);
  const free = others.filter((item) => !item.role);
  if (!others.length || (stage.role && !free.length)) return toast(`Add another stage first. ${stage.label} cannot be archived without one to take over from it.`, { error: true });
  const near = open()[open().indexOf(stage) + 1] ?? others.at(-1);
  const pick = (rows) => { const select = el('select', {}, ...rows.map((item) => new Option(item.label, item.key))); if (rows.includes(near)) select.value = near.key; return select; };
  const target = pick(others);
  const heir = stage.role && pick(free);
  const done = await ask(`Archive ${stage.label}`, [labelled('Move its deals and people to', target),
    heir && labelled({ entry: 'New deals will start in', contacted: 'Emailing someone will move deals to', replied: 'A reply will move deals to' }[stage.role], heir),
    el('p', { className: 'muted' }, 'You can restore the stage later. Deals and people stay where they were moved.')].filter(Boolean), 'Archive stage', async () => {
    await api(`/api/stages/${stage.key}/archive`, 'POST', { move_to: target.value, ...(heir && { role_to: heir.value }) });
    await loadChoices();
  });
  if (!done) return;
  refresh('deals', 'contacts');
  draw();
  toast(`Archived ${stage.label}`);
}

function listPanel([field, heading, text]) {
  const tag = field.startsWith('utm_');
  const all = options.filter((option) => option.field === field);
  const shown = active(all);
  const rows = shown.map((option) => {
    const path = `/api/options/${field}/${option.key}`;
    return el('li', {}, tag ? el('code', { className: 'setup-name' }, option.label)
      : box(option.label, `${path}/label`, `Name of ${option.label}`, { className: 'setup-name', maxLength: 60 }, (label) => save(path, 'PATCH', { label }, `Renamed to ${label}`)),
    el('div', { className: 'setup-moves' }, ...arrows(`/api/options/${field}/order`, shown, option, option.label),
      button('', { icon: 'archive', className: 'icon-btn', ariaLabel: `Archive ${option.label}`, disabled: Boolean(option.system) || shown.length === 1, title: option.system ? 'The app uses this one. It can be renamed, not archived.' : '', onclick: () => save(`${path}/archive`, 'POST', {}, `Archived ${option.label}`) })));
  });
  const name = mark(el('input', { maxLength: tag ? 40 : 60, required: true, placeholder: tag ? 'new-name' : 'New option', ariaLabel: `Add to ${heading.toLowerCase()}` }), `${field}/new`);
  const form = el('form', { className: 'setup-add' }, name, button('Add', { icon: 'plus', type: 'submit' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const label = name.value.trim();
    name.value = '';
    if (label) save(`/api/options/${field}`, 'POST', { label }, `Added ${label}`);
  });
  const archived = archivedList(field, all.filter((option) => option.archived_at), (option) => save(`/api/options/${field}/${option.key}/restore`, 'POST', {}, `Restored ${option.label}`));
  return el('article', { className: 'card panel' }, el('h2', {}, heading), el('p', {}, text), el('ul', { className: 'setup-rows' }, ...rows), form, archived);
}

export async function showSetup() {
  body.replaceChildren(skeleton('list'));
  try { await loadChoices(); draw(); } catch (error) { body.replaceChildren(emptyState('Could not load the settings', error.message, { label: 'Try again', run: showSetup })); }
}
