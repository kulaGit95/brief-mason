// Import [Object]: choose a file, match its columns, then add the records.
import { $, button, el, plural } from './dom.js';
import { download, parseFile, toCsv } from './csv.js';
import { countLabel, fieldOf, isUsable, optionsOf } from './objects.js';
import { toast } from './ui.js';

const LIMIT = 500;
const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export function openImport(object) {
  if (!isUsable(object)) return;
  const dialog = $('dialog');
  const fields = object.fields.filter((field) => !field.readonly);
  const body = el('div', { className: 'import' });
  const problem = el('p', { className: 'problem', role: 'alert' });
  let running = false;
  const file = el('input', { type: 'file', accept: '.csv,.json,text/csv,application/json' });
  const start = el('div', { className: 'import' },
    el('p', {}, object.unique ? `Records whose ${fieldOf(object, object.unique).label.toLowerCase()} is already here are skipped.` : 'Every row becomes a new record.'),
    el('label', { className: 'field' }, el('span', {}, 'CSV or JSON file'), file),
    button('Download a template', { className: 'text-btn', onclick: () => download(`${object.id}-template.csv`, toCsv([fields.map((field) => field.key)])) }));

  file.addEventListener('change', async () => {
    body.replaceChildren();
    problem.textContent = '';
    if (!file.files[0]) return;
    try {
      const parsed = parseFile(file.files[0].name, await file.files[0].text());
      if (parsed.rows.length > LIMIT) throw new Error(`Import up to ${LIMIT} records at a time. This file has ${parsed.rows.length}.`);
      showMapping(parsed);
    } catch (error) { problem.textContent = error.message; }
  });

  function showMapping({ columns, rows }) {
    const summary = el('p', { className: 'muted', role: 'status' });
    const go = button('', { className: 'btn primary' });
    const selects = fields.map((field) => {
      const select = el('select', {}, new Option('Leave empty', ''), ...columns.map((column) => new Option(column, column)));
      select.value = columns.find((column) => [field.key, field.label].includes(column)) ?? columns.find((column) => [plain(field.key), plain(field.label)].includes(plain(column))) ?? '';
      select.addEventListener('change', check);
      return [field, select];
    });
    let ready = [];
    function check() {
      const seen = new Set(object.collection.rows.map((row) => String(row[object.unique] ?? '').toLowerCase()).filter(Boolean));
      const skipped = { incomplete: 0, repeated: 0 };
      ready = [];
      for (const row of rows) {
        const data = { ...object.preset };
        for (const [field, select] of selects) {
          const raw = select.value ? row[select.value] : '';
          const value = String(raw ?? '').trim();
          if (!value) { if (field.initial && !data[field.key]) data[field.key] = field.initial; continue; }
          data[field.key] = field.type === 'money' || field.type === 'number' ? Number(value.replace(/[$,]/g, '')) : value;
        }
        const invalid = fields.some((field) => (field.required && !data[field.key]) || Number.isNaN(data[field.key]) || (field.max && String(data[field.key] ?? '').length > field.max)
          || (field.type === 'date' && data[field.key] && !/^\d{4}-\d\d-\d\d$/.test(data[field.key]))
          || (field.type === 'email' && data[field.key] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data[field.key]))
          || (field.type === 'select' && data[field.key] && !optionsOf(field).includes(data[field.key])));
        const key = object.unique && String(data[object.unique] ?? '').toLowerCase();
        if (invalid) skipped.incomplete++;
        else if (key && seen.has(key)) skipped.repeated++;
        else { if (key) seen.add(key); ready.push(data); }
      }
      summary.textContent = [`${countLabel(object, ready.length)} ready to import.`,
        skipped.repeated && `${plural(skipped.repeated, 'duplicate', 'duplicates')} will be skipped.`,
        skipped.incomplete && `${plural(skipped.incomplete, 'row has', 'rows have')} a missing or invalid value and will be skipped.`].filter(Boolean).join(' ');
      go.replaceChildren(`Import ${countLabel(object, ready.length)}`);
      go.disabled = !ready.length;
    }
    go.addEventListener('click', async () => {
      go.disabled = running = true;
      file.disabled = true;
      for (const [, select] of selects) select.disabled = true;
      let done = 0;
      const failed = [];
      for (const data of ready) {
        try { await object.collection.create(data); done++; } catch (error) {
          failed.push(error.message);
          if (!error.status || error.status === 401) break; // Signed out or offline: the rest would fail too.
        }
        summary.textContent = `Imported ${done} of ${ready.length}`;
      }
      running = false;
      dialog.close();
      const missed = ready.length - done;
      toast(`Imported ${countLabel(object, done)}.${missed ? ` ${missed} could not be saved: ${failed[0]}` : ''}`, { error: missed > 0 });
    });
    check();
    body.replaceChildren(el('div', { className: 'mapping' }, ...selects.map(([field, select]) => el('label', { className: 'field' }, el('span', {}, field.label + (field.required ? ' (required)' : '')), select))), summary, el('div', { className: 'actions' }, go));
  }

  const hold = (event) => { if (running) event.preventDefault(); };
  dialog.addEventListener('cancel', hold);
  dialog.addEventListener('close', () => dialog.removeEventListener('cancel', hold), { once: true });
  openDialog(`Import ${object.id === 'rfps' ? 'RFPs' : object.label.toLowerCase()}`, start, problem, body);
}

export function openDialog(title, ...content) {
  const dialog = $('dialog');
  const close = button('', { icon: 'close', className: 'icon-btn', ariaLabel: 'Close', onclick: () => { if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close(); } });
  dialog.replaceChildren(el('div', { className: 'dialog-head' }, el('h2', { id: 'dialog-title' }, title), close), ...content);
  dialog.showModal();
  dialog.querySelector('input, select, textarea')?.focus();
  return dialog;
}
