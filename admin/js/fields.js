// Reading and editing one field of a record.
import { button, day, el, money, number, when } from './dom.js';
import { dueLabel, isBlank, optionsOf, toneOf } from './objects.js';

// As text, for search, sorting labels and calculations.
export function display(field, value) {
  if (isBlank(value)) return '';
  if (field.type === 'money') return money(Number(value));
  if (field.type === 'number') return number(Number(value));
  if (field.type === 'date') return day(value);
  if (field.type === 'datetime') return when(value);
  return String(value);
}

export const badge = (value) => el('span', { className: `badge ${toneOf(value)}` }, value);

export function cell(field, row, { closed = false, short = false } = {}) {
  const value = row[field.key];
  if (isBlank(value)) return el('span', { className: 'blank', ariaLabel: 'Empty' }, '–');
  if (field.type === 'select') return badge(value);
  if (field.due && !closed) {
    const label = dueLabel(value);
    return el('span', { className: 'due' }, day(value), el('span', { className: `badge ${label === 'Overdue' || label === 'Due today' ? 'warm' : 'plain'}` }, label));
  }
  if (short && field.type === 'datetime') return day(value);
  return display(field, value);
}

export function control(field, value, props = {}) {
  const common = { value: value ?? '', ...props };
  let input;
  if (field.type === 'select') {
    const options = optionsOf(field);
    input = el('select', {}, isBlank(value) && new Option('None', ''), !isBlank(value) && !options.includes(value) && new Option(value, value), ...options.map((option) => new Option(option, option)));
    Object.assign(input, common);
  } else if (field.type === 'longtext') {
    input = el('textarea', { rows: 3, ...common });
  } else {
    input = el('input', { type: { email: 'email', date: 'date', number: 'number', money: 'number' }[field.type] ?? 'text', ...common });
    if (field.type === 'money' || field.type === 'number') Object.assign(input, { min: 0, step: 'any' });
  }
  if (field.max && field.type !== 'select') input.maxLength = field.max;
  if (field.required) input.required = true;
  return input;
}

export function readControl(field, input) {
  const value = input.value.trim();
  if (value && (field.type === 'money' || field.type === 'number')) return Number(value);
  return value;
}

const TYPING_PAUSE = 900;
// A click-to-edit field that saves itself. `save(change)` resolves to true or false.
export function liveField(field, row, save) {
  if (field.readonly) {
    const output = el('div', { className: 'value' }, cell(field, row));
    return {
      node: el('div', { className: 'edit readonly' }, el('span', { className: 'name' }, field.label), output),
      sync: (next) => output.replaceChildren(cell(field, next)), flush() {},
    };
  }
  const problem = el('span', { className: 'problem', role: 'alert' });
  const input = control(field, row[field.key], { placeholder: 'Empty' });
  let current = row;
  let timer;
  const flush = () => {
    clearTimeout(timer);
    const value = readControl(field, input);
    if (value === (current[field.key] ?? '')) { problem.textContent = ''; return; }
    if (!input.checkValidity()) { problem.textContent = input.validationMessage; return; }
    problem.textContent = '';
    save({ [field.key]: value }, field.label.toLowerCase());
  };
  input.addEventListener('change', flush);
  if (field.type === 'longtext') input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(flush, TYPING_PAUSE); });
  return {
    node: el('label', { className: 'edit' }, el('span', { className: 'name' }, field.label), input, problem),
    // Never overwrite what someone is typing.
    sync(next) {
      const before = current[field.key] ?? '';
      current = { ...next };
      if (document.activeElement === input && String(readControl(field, input)) !== String(before) && field.type !== 'select') return;
      if (input.value !== String(next[field.key] ?? '')) input.value = next[field.key] ?? '';
    },
    flush,
  };
}

// A create form. `submit(data)` should throw to keep the dialog open.
export function recordForm(object, fields, preset, submit, close) {
  const inputs = fields.map((field) => [field, control(field, preset[field.key] ?? field.initial ?? '')]);
  const error = el('p', { className: 'problem', role: 'alert' });
  const send = button(`Create ${object.one}`, { className: 'btn primary', type: 'submit' });
  const form = el('form', { method: 'dialog' }, ...inputs.map(([field, input]) => el('label', { className: 'field' }, el('span', {}, field.label), input)), error,
    el('div', { className: 'actions' }, button('Cancel', { onclick: close }), send));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    send.disabled = true;
    error.textContent = '';
    const data = { ...preset };
    for (const [field, input] of inputs) data[field.key] = readControl(field, input);
    try { await submit(data); } catch (problem) { error.textContent = problem.message; }
    send.disabled = false;
  });
  return form;
}
