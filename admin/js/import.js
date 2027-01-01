// Import [Object]: choose a file, match its columns, preview, then save. The
// preview is a dry run on the server, which applies the same rules as the save.
import { $, button, el, plural } from './dom.js';
import { api } from './api.js';
import { download, parseFile, toCsv } from './csv.js';
import { openDialog } from './dialogs.js';
import { countLabel, nouns } from './objects.js';
import { refresh } from './store.js';
import { toast } from './ui.js';

const LIMIT = 1000;
const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
// The column names a file can supply, as the API knows them.
const COLUMNS = {
  companies: [['name', 'Name'], ['domain', 'Domain'], ['account_type', 'Account type'], ['owner_email', 'Account owner'], ['linkedin', 'LinkedIn'], ['address', 'Address']],
  people: [['name', 'Name'], ['email', 'Email', 'Emails'], ['company', 'Company'], ['company_domain', 'Company domain'], ['phones', 'Phones', 'Phone'], ['job_title', 'Job title', 'Title'], ['linkedin', 'LinkedIn'], ['picked_reason', 'Why picked', 'Picked reason'], ['source', 'Source'], ['owner_email', 'Owner']],
  opportunities: [['title', 'Title'], ['company', 'Company'], ['company_domain', 'Company domain'], ['contact_email', 'Contact email'], ['stage', 'Stage'], ['value', 'Est. value', 'Value'], ['probability', 'Probability'], ['lead_source', 'Lead source'], ['next_follow_up_date', 'Next follow-up'], ['lost_reason', 'Lost reason'], ['lost_note', 'Lost note'], ['retry_on', 'Try again on'], ['owner_email', 'Owner']],
  tasks: [['title', 'Title'], ['status', 'Status'], ['due_date', 'Due date'], ['owner_email', 'Assignee'], ['contact_email', 'Contact email'], ['company', 'Company'], ['notes', 'Notes']],
  lists: [['name', 'Name'], ['description', 'Description or criteria', 'Description'], ['source', 'Source'], ['owner_email', 'Owner']],
};
const HINTS = {
  companies: 'Companies with the same domain are skipped.',
  people: 'People with the same email are skipped. Companies that are not here yet are added.',
  opportunities: 'Import companies and people first, so each opportunity can be linked.',
  tasks: 'Import people and companies first, so each task can be linked.',
  lists: 'Lists with the same name are skipped.',
};

export function openImport(object) {
  const columns = COLUMNS[object.imports];
  if (!columns) return;
  const dialog = $('dialog');
  const body = el('div', { className: 'import' });
  const problem = el('p', { className: 'problem', role: 'alert' });
  let running = false;
  const file = el('input', { type: 'file', accept: '.csv,.json,text/csv,application/json' });
  file.addEventListener('change', async () => {
    body.replaceChildren();
    problem.textContent = '';
    if (!file.files[0]) return;
    try {
      const parsed = parseFile(file.files[0].name, await file.files[0].text());
      if (parsed.rows.length > LIMIT) throw new Error(`Import up to ${LIMIT} records at a time. This file has ${parsed.rows.length}.`);
      match(parsed);
    } catch (error) { problem.textContent = error.message; }
  });

  function match({ columns: found, rows }) {
    const result = el('div', { className: 'import', role: 'status' });
    const selects = columns.map(([key, ...names]) => {
      const select = el('select', {}, new Option('Leave empty', ''), ...found.map((column) => new Option(column, column)));
      select.value = found.find((column) => [key, ...names].includes(column)) ?? found.find((column) => [key, ...names].map(plain).includes(plain(column))) ?? '';
      select.addEventListener('change', () => result.replaceChildren());
      return [key, names[0], select];
    });
    const list = object.imports === 'people' && el('input', { maxLength: 160, placeholder: 'Optional', oninput: () => result.replaceChildren() });
    const send = (dry_run) => {
      // Only the matched columns leave the file.
      const mapping = Object.fromEntries(selects.filter(([, , select]) => select.value).map(([key, , select]) => [key, select.value]));
      const used = [...new Set(Object.values(mapping))];
      return api(`/api/import/${object.imports}`, 'POST', { rows: rows.map((row) => Object.fromEntries(used.map((column) => [column, row[column]]))), mapping, dry_run, ...(list?.value.trim() && { list: list.value.trim() }) });
    };
    const busy = async (work) => {
      running = true;
      problem.textContent = '';
      for (const node of dialog.querySelectorAll('button, select, input')) node.disabled = true;
      try { await work(); } catch (error) { problem.textContent = error.message; }
      running = false;
      for (const node of dialog.querySelectorAll('button, select, input')) node.disabled = false;
    };
    const preview = button('Preview import', { className: 'btn', onclick: () => busy(async () => {
      const report = await send(true);
      const go = button(report.new ? `Import ${countLabel(object, report.new)}` : 'Add to the list', { className: 'btn primary', onclick: () => busy(async () => {
        const done = await send(false);
        refresh('accounts', 'contacts', 'deals', 'tasks', 'lists');
        dialog.close();
        toast(`Imported ${countLabel(object, done.created)}`);
      }) });
      // People already here can still join the list.
      const useful = report.new > 0 || (list?.value.trim() && report.skipped > 0);
      result.replaceChildren(el('dl', { className: 'tally' }, ...[['New', report.new], ['Skipped', report.skipped], ['Invalid', report.invalid]].map(([name, n]) => el('div', {}, el('dt', {}, name), el('dd', {}, String(n))))),
        ...(report.rows.length ? [el('ul', { className: 'reasons' }, ...report.rows.slice(0, 3).map(({ row, reason }) => el('li', {}, `Row ${row + 1}: ${reason}`)), report.rows.length > 3 && el('li', {}, `${report.rows.length - 3} more in the file below`)),
          button(`Download ${plural(report.rows.length, 'skipped row', 'skipped rows')} (CSV)`, { className: 'text-btn', onclick: () => download(`${object.imports}-skipped.csv`, toCsv([[...found, 'reason'], ...report.rows.map(({ row, reason }) => [...found.map((column) => rows[row][column]), reason])])) })] : []),
        useful ? el('div', { className: 'actions' }, go) : el('p', { className: 'muted' }, 'There is nothing new to import.'));
      result.scrollIntoView({ block: 'nearest' });
    }) });
    body.replaceChildren(el('div', { className: 'mapping' }, ...selects.map(([, label, select]) => el('label', { className: 'field' }, el('span', {}, label), select))),
      ...(list ? [el('label', { className: 'field' }, el('span', {}, 'Add everyone to this list'), list)] : []), el('div', { className: 'actions' }, preview), result);
  }

  const hold = (event) => { if (running) event.preventDefault(); };
  dialog.addEventListener('cancel', hold);
  dialog.addEventListener('close', () => dialog.removeEventListener('cancel', hold), { once: true });
  openDialog(`Import ${nouns(object)}`, el('div', { className: 'import' }, el('p', { className: 'muted' }, HINTS[object.imports]), el('label', { className: 'field' }, el('span', {}, 'CSV or JSON file'), file),
    button('Download a template', { className: 'text-btn', onclick: () => download(`${object.imports}-template.csv`, toCsv([columns.map(([key]) => key)])) })), body, problem);
}
