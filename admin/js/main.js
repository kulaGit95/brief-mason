// The shell. The address says what is open (#crm/people/12), so Back, reload and
// bookmarks work. No address, as after signing in, is the launcher.
import { $, el, icon, readPref, writePref } from './dom.js';
import { APPS } from './apps.js';
import { openTraffic } from './analytics.js';
import { hideDashboard, showDashboard } from './dashboard.js';
import { dismiss, openDrawer } from './drawer.js';
import { OBJECTS } from './objects.js';
import { showSetup } from './setup.js';
import { loadSession } from './store.js';
import { openPalette } from './palette.js';
import { hideObject, showObject } from './record-view.js';

const MOVED = { 'crm/sales': 'crm/dashboard', 'crm/notes': 'crm/dashboard', 'settings/integrations': 'settings/platform', 'settings/api-keys': 'settings/platform' }; // Old bookmarks.
const LOADERS = { 'crm/dashboard': showDashboard, 'crm/setup': showSetup, 'analytics/overview': openTraffic, 'analytics/campaigns': openTraffic, 'analytics/sources': openTraffic };
const small = matchMedia('(max-width: 47.99rem)');
const shell = $('workspace');
let currentApp;
let currentRoute;
let currentSub = 'sales'; // CRM Settings keeps the sub-app you came from.

function drawSidebar(appId) {
  const app = APPS[appId];
  $('nav').ariaLabel = app.name;
  $('sub-apps').hidden = !app.subs;
  $('sub-apps').replaceChildren(...(app.subs ?? []).map(([id, label, name]) => {
    const first = app.groups.find(([, , sub]) => sub === id)[1][0][0];
    const link = el('a', { href: `#${appId}/${first}`, title: label }, icon(name), el('span', {}, label));
    if (id === currentSub) link.setAttribute('aria-current', 'true');
    return link;
  }));
  $('nav').replaceChildren(...app.groups.filter(([, , sub]) => !sub || sub === currentSub).map(([group, views]) => el('div', { className: 'nav-group' }, el('h2', {}, group),
    ...views.map(([id, label, name]) => {
      const link = el('a', { href: `#${appId}/${id}`, title: label }, icon(name), el('span', {}, label));
      link.dataset.route = `${appId}/${id}`;
      return link;
    }))));
}

function openRoute() {
  const parts = location.hash.slice(1).split('/');
  const moved = MOVED[parts.slice(0, 2).join('/')];
  if (moved) return location.replace(`#${moved}`);
  const [appId, wanted, recordId] = parts;
  const app = Object.hasOwn(APPS, appId) ? APPS[appId] : null;
  $('switcher').hidePopover();
  toggleMenu(false);
  $('launcher').hidden = Boolean(app);
  shell.hidden = !app;
  const changedApp = currentApp !== undefined && currentApp !== (app ? appId : null);
  if (!app) {
    dismiss();
    hideObject();
    hideDashboard();
    currentApp = null;
    currentRoute = null;
    document.title = 'Brief Mason';
    if (changedApp) $('launcher').focus();
    return;
  }

  const views = app.groups.flatMap(([, list]) => list);
  const [viewId, title] = views.find(([id]) => id === wanted) ?? views[0];
  const route = `${appId}/${viewId}`;
  if (route !== currentRoute) {
    dismiss();
    const sub = app.groups.find(([, list]) => list.some(([id]) => id === viewId))[2] ?? currentSub;
    if (currentApp !== appId || sub !== currentSub) {
      const held = $('sub-apps').contains(document.activeElement);
      currentSub = sub;
      drawSidebar(appId);
      if (held) $('sub-apps').querySelector('[aria-current]')?.focus();
    }
    currentApp = appId;
    currentRoute = route;
    document.title = `${title} | ${app.name} | Brief Mason`;
    $('view-title').textContent = $('crumb-view').textContent = title;
    $('crumb-app').textContent = $('trigger-name').textContent = app.name;
    $('crumb-app').href = `#${appId}`;
    $('trigger-icon').setAttribute('href', `#i-${appId}`);
    for (const link of $('nav').querySelectorAll('a')) {
      if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    for (const tile of document.querySelectorAll('.tiles a')) {
      if (tile.dataset.app === appId) tile.setAttribute('aria-current', 'true');
      else tile.removeAttribute('aria-current');
    }

    const object = appId === 'crm' && Object.hasOwn(OBJECTS, viewId) ? viewId : null;
    const dashboard = route === 'crm/dashboard';
    for (const view of document.querySelectorAll('[data-view]')) view.hidden = view.dataset.view !== route;
    $('object-tools').hidden = $('surface').hidden = !object;
    $('dashboard-create').hidden = !dashboard;
    $('view-pills').hidden = !object && !dashboard;
    $('view-kpis').hidden = true;
    $('view-count').textContent = '';
    $('sample-note').hidden = true;
    $('analytics-live').hidden = $('analytics-tools').hidden = LOADERS[route] !== openTraffic;
    hideObject();
    hideDashboard();
    if (object) showObject(object);
    LOADERS[route]?.();
    scrollTo(0, 0);
    if (changedApp) $('main').focus({ preventScroll: true });
  }
  if (recordId && appId === 'crm' && Object.hasOwn(OBJECTS, viewId)) openDrawer(viewId, recordId);
  else dismiss();
}

// Sidebar: a rail or full panel on wide screens, a drawer on phones.
let menuOpen = false;
function toggleMenu(on) {
  const was = menuOpen;
  menuOpen = on && small.matches;
  shell.classList.toggle('menu-open', menuOpen);
  $('content').inert = menuOpen;
  updateToggle();
  if (menuOpen) $('sidebar').querySelector('button, a').focus();
  else if (was && small.matches) $('menu-btn').focus();
}
function updateToggle() {
  const expanded = small.matches ? menuOpen : !shell.classList.contains('collapsed');
  $('menu-btn').ariaExpanded = String(expanded);
}
shell.classList.toggle('collapsed', readPref('collapsed', false));
$('menu-btn').addEventListener('click', () => {
  if (small.matches) return toggleMenu(!menuOpen);
  writePref('collapsed', shell.classList.toggle('collapsed'));
  updateToggle();
});
$('menu-backdrop').addEventListener('click', () => toggleMenu(false));
small.addEventListener('change', () => toggleMenu(false));
addEventListener('keydown', (event) => { if (event.key === 'Escape' && menuOpen && !document.querySelector(':popover-open, dialog[open]')) { event.preventDefault(); toggleMenu(false); } });
// Choosing the page that is already open changes no address, so close here too.
$('sidebar').addEventListener('click', (event) => { if (event.target.closest('a')) toggleMenu(false); });
$('switcher').addEventListener('click', (event) => { if (event.target.closest('a')) $('switcher').hidePopover(); });

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
for (const key of document.querySelectorAll('kbd')) key.textContent = mac ? '⌘K' : 'Ctrl K';
for (const id of ['sidebar-search', 'top-search']) $(id).addEventListener('click', openPalette);

addEventListener('hashchange', openRoute);
updateToggle();
loadSession();
openRoute();
