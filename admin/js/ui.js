// Toasts, popover menus and empty states.
import { $, button, el } from './dom.js';

// Errors stay until dismissed, because they may offer the only copy of a failed edit.
export function toast(message, { error = false, action } = {}) {
  const close = () => note.remove();
  const note = el('div', { className: `toast${error ? ' error' : ''}` }, el('p', {}, message),
    action && button(action.label, { className: 'text-btn', onclick: () => { close(); action.run(); } }),
    button('', { icon: 'close', className: 'icon-btn', ariaLabel: 'Dismiss', onclick: close }));
  $(error ? 'alerts' : 'toasts').append(note);
  if (!error) setTimeout(close, 5000);
}

// Opens a popover under `anchor`. `build(close)` returns its contents. Escape and
// clicking elsewhere are handled by the browser.
export function openMenu(anchor, label, build) {
  if (anchor.getAttribute('aria-expanded') === 'true') return;
  const panel = el('div', { className: 'menu', popover: 'auto', ariaLabel: label });
  panel.setAttribute('role', 'group');
  const close = () => panel.hidePopover();
  const place = () => {
    const box = anchor.getBoundingClientRect();
    const left = Math.min(Math.max(8, box.right - panel.offsetWidth), innerWidth - panel.offsetWidth - 8);
    const below = box.bottom + 6;
    panel.style.left = `${Math.max(8, left)}px`;
    panel.style.top = `${Math.max(8, Math.min(below, innerHeight - panel.offsetHeight - 8))}px`;
  };
  panel.redraw = () => { panel.replaceChildren(...[build(close, panel)].flat().filter(Boolean)); if (panel.isConnected) place(); };
  panel.addEventListener('toggle', (event) => {
    if (event.newState === 'open') return;
    anchor.setAttribute('aria-expanded', 'false');
    panel.remove();
  });
  document.body.append(panel);
  panel.redraw();
  panel.showPopover();
  place();
  anchor.setAttribute('aria-expanded', 'true');
  panel.querySelector('button:not(:disabled), select, input')?.focus();
}

export const menuItem = (label, onclick, { icon, disabled = false, title = '', danger = false } = {}) =>
  button(label, { className: `menu-item${danger ? ' danger' : ''}`, icon, disabled, title, onclick });

// One message and, at most, one way forward.
export const emptyState = (title, text, action) => el('div', { className: 'empty-state' },
  el('h2', {}, title), text && el('p', {}, text),
  action && button(action.label, { className: 'btn primary', onclick: action.run }));

export function skeleton(layout = 'table') {
  const line = (width) => { const node = el('span', { className: 'bone' }); node.style.width = width; return node; };
  const wrap = el('div', { className: `skeleton ${layout}`, role: 'status', ariaLabel: 'Loading' });
  if (layout === 'kanban') wrap.append(...[3, 2, 2, 1].map((cards) => el('div', { className: 'bone-col' }, line('40%'), ...Array.from({ length: cards }, () => el('div', { className: 'bone-card' }, line('70%'), line('45%'))))));
  else wrap.append(...Array.from({ length: 7 }, (_, i) => el('div', { className: 'bone-row' }, line(`${18 + (i * 5) % 11}%`), line('16%'), line('12%'), line(`${10 + (i * 3) % 9}%`))));
  return wrap;
}
