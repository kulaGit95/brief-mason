// Reading and editing one field of a record.
import { button, day, el, money, number, when } from './dom.js';
import { dueLabel, isBlank, labelOf, OBJECTS, optionsOf, PAGES, rowsOf, titleOf, toneOf, valueOf } from './objects.js';
import { toast } from './ui.js';

export const badge = (value, field) => el('span', { className: `badge ${toneOf(value, field)}` }, labelOf(value, field));
export const stopText = (row) => (row.do_not_contact === 'bounced' ? 'Emails to this address bounce.' : 'They asked you to stop.');
export const stopBadge = (row) => (row.do_not_contact ? el('span', { className: 'badge stop', title: stopText(row) }, 'Do not contact') : null);
export const avatar = (name) => el('span', { className: 'avatar', ariaHidden: 'true' }, name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase());
// Opens the other record. Addresses come from our own ids.
export const recordChip = (page, id, name) => el('a', { className: 'record-chip', href: `#crm/${page}/${id}` }, name);
const outside = (href, text) => el('a', { className: 'outside-link', href, target: '_blank', rel: 'noopener noreferrer' }, text);

// `short` leaves out the time and marks dates that are due.
export function cell(field, row, { closed = false, short = false } = {}) {
  const value = valueOf(field, row);
  if (isBlank(value)) return el('span', { className: 'blank', ariaLabel: 'Empty' }, '–');
  switch (field.type) {
    case 'select': return badge(value, field);
    case 'money': return money(Number(value));
    case 'percent': return `${value}%`;
    case 'number': return number(Number(value));
    case 'datetime': return short ? day(value) : when(value);
    case 'ref': return recordChip(field.to, row[field.key], value);
    case 'linked': return recordChip(PAGES[row.linked_type], row.linked_id, value);
    case 'chips': return el('span', { className: 'chips tight' }, ...value.map((name) => el('span', { className: 'badge plain' }, name)));
    // People type these, so anything that is not plainly a web address stays text.
    case 'domain': return /^[a-z0-9.-]+$/i.test(value) ? outside(`https://${value}`, value) : value;
    case 'link': return /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(value) ? outside(value, value.replace(/^https?:\/\/([a-z]+\.)?linkedin\.com\//i, '').replace(/\/$/, '') || 'LinkedIn') : value;
    case 'date': {
      if (!field.due || closed || row.do_not_contact) return day(value);
      const label = dueLabel(value);
      return el('span', { className: 'due' }, day(value), el('span', { className: `badge ${label.startsWith('Due in') ? 'plain' : 'warm'}` }, label));
    }
    default: if (field.key === 'utm_source' && value === 'unknown') return 'Unknown';
      return field.pill ? el('span', { className: 'badge plain' }, value) : String(value);
  }
}

// For files: names instead of ids, and plain values that can be imported again.
export function exported(field, row) {
  const value = valueOf(field, row);
  if (isBlank(value)) return '';
  if (Array.isArray(value)) return value.join('; ');
  return field.type === 'select' ? labelOf(value, field) : value;
}

// Fills a record picker, and again when its records arrive.
function fillPicker(select, field, row) {
  const sources = field.type === 'ref' ? [[field.to, '']] : Object.entries(PAGES).map(([resource, page]) => [page, `${resource}/`]);
  const draw = () => {
    const value = select.value || String(row[field.key] ?? '');
    const groups = sources.map(([page, prefix]) => {
      const options = rowsOf(OBJECTS[page]).map((item) => new Option(titleOf(OBJECTS[page], item), `${prefix}${item.id}`)).sort((a, b) => a.text.localeCompare(b.text));
      return prefix ? Object.assign(el('optgroup', {}, ...options), { label: OBJECTS[page].label }) : options;
    });
    select.replaceChildren(new Option('None', ''), ...groups.flat());
    if (value && ![...select.options].some((option) => option.value === value)) select.append(new Option(valueOf(field, row) ?? 'Archived record', value));
    select.value = value;
  };
  draw();
  for (const [page] of sources) OBJECTS[page].collection.load().then(() => { if (document.activeElement !== select) draw(); });
}

export function control(field, row, props = {}) {
  const value = row[field.key];
  const common = { value: value ?? '', ...props };
  let input;
  if (field.type === 'ref' || field.type === 'linked') {
    input = el('select', props);
    fillPicker(input, field, row);
  } else if (field.type === 'select') {
    const options = optionsOf(field);
    input = el('select', {}, (isBlank(value) || !(field.initial || field.required)) && new Option('None', ''), !isBlank(value) && !options.includes(value) && new Option(labelOf(value, field), value), ...options.map((option) => new Option(labelOf(option, field), option)));
    Object.assign(input, common);
  } else if (field.type === 'longtext') {
    input = el('textarea', { rows: 3, ...common });
  } else {
    input = el('input', { type: { email: 'email', date: 'date', number: 'number', money: 'number', percent: 'number' }[field.type] ?? 'text', ...common });
    if (['money', 'number', 'percent'].includes(field.type)) Object.assign(input, { min: 0, step: field.type === 'percent' ? 1 : 'any' });
    if (field.type === 'percent') input.max = 100;
  }
  if (field.owner) input.setAttribute('list', 'admins');
  if (field.max && field.type !== 'select') input.maxLength = field.max;
  if (field.required) input.required = true;
  return input;
}

export function readControl(field, input) {
  const value = input.value.trim();
  if (value && ['money', 'number', 'percent', 'ref'].includes(field.type)) return Number(value);
  return value;
}

const TYPING_PAUSE = 900;
// A click-to-edit field that saves itself. `save(change)` resolves to true or false.
export function liveField(field, row, save) {
  const visible = (node, next) => { if (field.only) node.hidden = !field.only(next); return node; };
  if (field.readonly) {
    const output = el('div', { className: 'value' }, cell(field, row));
    return { node: el('div', { className: 'edit readonly' }, el('span', { className: 'name' }, field.label), output), sync: (next) => output.replaceChildren(cell(field, next)), flush() {} };
  }
  const problem = el('span', { className: 'problem', role: 'alert' });
  const input = control(field, row, field.type === 'select' ? {} : { placeholder: 'Empty' });
  let current = { ...row };
  let timer;
  const flush = () => {
    clearTimeout(timer);
    const value = readControl(field, input);
    if (value === (current[field.key] ?? '')) { problem.textContent = ''; return; }
    if (!input.checkValidity()) { problem.textContent = input.validationMessage; return; }
    problem.textContent = '';
    save({ [field.key]: value === '' ? null : value }, field.label.toLowerCase());
  };
  input.addEventListener('change', flush);
  if (field.type === 'longtext') input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(flush, TYPING_PAUSE); });
  const copy = field.type === 'email' && !field.owner && button('', { icon: 'copy', className: 'icon-btn copy', ariaLabel: `Copy ${field.label.toLowerCase()}`, onclick: async () => {
    try { await navigator.clipboard.writeText(input.value); toast('Copied'); } catch { toast('Could not copy. Select the text instead.', { error: true }); }
  } });
  const node = el('div', { className: 'edit' }, el('label', {}, el('span', { className: 'name' }, field.label), input), copy, problem);
  const isPicker = field.type === 'ref' || field.type === 'linked';
  return {
    node: visible(node, row),
    // Never overwrite what someone is typing.
    sync(next) {
      visible(node, next);
      const before = current[field.key] ?? '';
      current = { ...next };
      if (document.activeElement === input && input.tagName !== 'SELECT' && String(readControl(field, input)) !== String(before)) return;
      const value = String(next[field.key] ?? '');
      if (input.value === value) return;
      if (isPicker) { input.value = ''; fillPicker(input, field, next); } else input.value = value;
    },
    flush,
  };
}

// A create form. `submit(data)` should throw to keep the dialog open.
export function recordForm(object, fields, preset, submit, close) {
  const inputs = fields.map((field) => [field, control(field, { [field.key]: field.initial, ...preset })]);
  const error = el('p', { className: 'problem', role: 'alert' });
  const send = button(`Create ${object.one}`, { className: 'btn primary', type: 'submit' });
  const form = el('form', { method: 'dialog' }, ...inputs.map(([field, input]) => el('label', { className: 'field' }, el('span', {}, field.label), input)), error,
    el('div', { className: 'actions' }, button('Cancel', { onclick: close }), send));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    send.disabled = true;
    error.textContent = '';
    const data = { ...preset };
    for (const [field, input] of inputs) {
      const value = readControl(field, input);
      if (value !== '') data[field.key] = value; else delete data[field.key]; // The server fills in defaults.
    }
    try { await submit(data); } catch (problem) { error.textContent = problem.message; }
    send.disabled = false;
  });
  return form;
}
