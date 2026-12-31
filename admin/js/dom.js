// Small DOM and formatting helpers shared by every module.
export const $ = (id) => document.getElementById(id);

// Text always goes in as text, never as HTML: UTM tags and briefs come from strangers.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export function button(label, { icon: name, className = 'btn', ...props } = {}) {
  return el('button', { type: 'button', className, ...props }, name && icon(name), label && el('span', {}, label));
}

export const number = (value) => value.toLocaleString('en-US');
export const money = (value) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`;
export const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
// A date without a time is a calendar day, not midnight UTC.
export const toDate = (value) => new Date(/^\d{4}-\d\d-\d\d$/.test(value) ? `${value}T00:00` : value);
export const day = (value) => toDate(value).toLocaleDateString(undefined, { dateStyle: 'medium' });
export const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function duration(seconds) {
  const total = Math.round(seconds);
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}

// Per-browser display preferences. Storage can be blocked, so failures are ignored.
export function readPref(key, fallback) {
  try { return JSON.parse(localStorage.getItem(`bm.${key}`)) ?? fallback; } catch { return fallback; }
}
export function writePref(key, value) {
  try { localStorage.setItem(`bm.${key}`, JSON.stringify(value)); } catch { /* Not remembered. */ }
}
