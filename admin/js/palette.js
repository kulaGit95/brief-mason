// Cmd+K: go to a page, run an action, or open a record.
import { $, el, icon } from './dom.js';
import { APPS } from './apps.js';
import { isUsable, OBJECTS, rowsOf, titleOf } from './objects.js';
import { canLayout, currentObject, exportView, LAYOUTS, openCreate, setLayout } from './record-view.js';
import { openImport } from './import.js';
import { sampleOn } from './store.js';

const palette = $('palette');
const input = $('palette-input');
const results = $('palette-results');
let items = [];
let active = 0;

const go = (hash) => () => { location.hash = hash; };
const nouns = (object) => (object.id === 'rfps' ? 'RFPs' : object.label.toLowerCase());

function actions() {
  const here = currentObject();
  const objects = Object.values(OBJECTS).filter(isUsable).toSorted((a, b) => (b === here) - (a === here));
  return [
    ...objects.map((object) => ({ label: `Create ${object.one}`, icon: 'plus', run: () => openCreate(object) })),
    ...(here?.collection.state === 'ready' ? [{ label: `Export view (CSV): ${here.label}`, icon: 'download', run: exportView }] : []),
    ...objects.map((object) => ({ label: `Import ${nouns(object)} (CSV/JSON)`, icon: 'upload', run: () => openImport(object) })),
    ...(here ? LAYOUTS.filter(([id]) => canLayout(here, id)).map(([id, label, name]) => ({ label: `Show as ${label.toLowerCase()}`, icon: name, run: () => setLayout(id) })) : []),
  ];
}
const pages = () => Object.entries(APPS).flatMap(([appId, app]) => app.groups.flatMap(([, views]) => views).map(([id, label, name]) => ({ label, hint: app.name, icon: name, run: go(`#${appId}/${id}`) })));

function records(q) {
  const found = [];
  for (const object of Object.values(OBJECTS)) {
    // Every lead is a person, so leads are listed once.
    if (['opportunities', 'customers'].includes(object.id)) continue;
    for (const row of rowsOf(object)) {
      if (!['name', 'company', 'email', 'domain', 'agency', 'solicitation'].some((key) => String(row[key] ?? '').toLowerCase().includes(q))) continue;
      found.push({ label: titleOf(object, row), hint: [row.company, object.collection.live ? object.label : `${object.label}, sample`].filter(Boolean).join(', '), icon: object.icon, run: go(`#crm/${object.id}/${row.id}`) });
      if (found.length === 8) return found;
    }
  }
  return found;
}

function highlight() {
  results.querySelectorAll('[role=option]').forEach((node, i) => {
    node.ariaSelected = String(i === active);
    if (i === active) { input.setAttribute('aria-activedescendant', node.id); node.scrollIntoView({ block: 'nearest' }); }
  });
  if (!items.length) input.removeAttribute('aria-activedescendant');
}
function choose(item) {
  palette.close();
  item?.run();
}
function draw() {
  const q = input.value.trim().toLowerCase();
  const matches = (item) => q.split(/\s+/).every((word) => `${item.label} ${item.hint ?? ''}`.toLowerCase().includes(word));
  const { leads } = { leads: OBJECTS.people.collection };
  const groups = [['Records', q ? records(q) : []], ['Pages', pages().filter(matches)], ['Actions', actions().filter(matches).slice(0, q ? 12 : 5)]].filter(([, list]) => list.length);
  items = groups.flatMap(([, list]) => list);
  active = 0;
  let n = 0;
  results.replaceChildren(...groups.map(([name, list]) => {
    const group = el('div', {}, el('p', { className: 'menu-title' }, name), ...list.map((item) => {
      const node = el('div', { id: `option-${n++}`, className: 'option' }, icon(item.icon), el('span', {}, item.label), item.hint && el('small', {}, item.hint));
      node.setAttribute('role', 'option');
      node.addEventListener('click', () => choose(item));
      return node;
    }));
    group.setAttribute('role', 'group');
    group.ariaLabel = name;
    return group;
  }));
  $('palette-note').textContent = leads.state === 'loading' ? 'Loading records' : leads.state === 'error' ? 'Records could not be loaded.' : items.length ? '' : 'Nothing matches. Search finds pages, actions and records. It cannot answer questions yet.';
  highlight();
}

export function openPalette() {
  if (palette.open || $('dialog').open) return;
  document.querySelector(':popover-open')?.hidePopover();
  input.value = '';
  palette.showModal();
  draw();
  OBJECTS.people.collection.load();
  if (sampleOn()) for (const object of Object.values(OBJECTS)) object.collection.load();
}
for (const collection of new Set(Object.values(OBJECTS).map((object) => object.collection))) collection.subscribe(() => { if (palette.open) draw(); });

input.addEventListener('input', draw);
input.addEventListener('keydown', (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step && items.length) { event.preventDefault(); active = (active + step + items.length) % items.length; highlight(); }
  if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); if (items.length) choose(items[active]); }
});
palette.addEventListener('click', (event) => { if (event.target === palette) palette.close(); });
addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (palette.open) palette.close(); else openPalette();
  }
});
