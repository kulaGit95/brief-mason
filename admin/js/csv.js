// CSV and JSON in, CSV out.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { value += '"'; i++; } else if (c === '"') quoted = false; else value += c;
    } else if (c === '"' && value === '') quoted = true;
    else if (c === ',') { row.push(value); value = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(value); rows.push(row); row = []; value = '';
    } else value += c;
  }
  if (quoted) throw new Error('A quoted value never ends. Check the file for a missing " mark.');
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

// Both formats become { columns, rows }, with one object per record.
export function parseFile(name, text) {
  if (/\.json$/i.test(name)) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
    const rows = Array.isArray(data) ? data : Object.values(data ?? {}).find(Array.isArray);
    if (!rows?.length || rows.some((row) => !row || typeof row !== 'object')) throw new Error('The JSON file needs a list of records.');
    return { columns: [...new Set(rows.flatMap(Object.keys))], rows };
  }
  const [head, ...body] = parseCsv(text);
  if (!head || !body.length) throw new Error('The file needs a heading row and at least one record.');
  const columns = head.map((column) => column.trim());
  // Undoes the marker toCsv adds.
  return { columns, rows: body.map((cells) => Object.fromEntries(columns.map((column, i) => [column, (cells[i] ?? '').replace(/^'(?=[=+\-@\t\r])/, '')]))) };
}

// Spreadsheets run text that starts like a formula, and briefs come from strangers.
const safe = (value) => {
  const text = String(value ?? '');
  const inert = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(inert) ? `"${inert.replaceAll('"', '""')}"` : inert;
};
export const toCsv = (rows) => rows.map((cells) => cells.map(safe).join(',')).join('\r\n');

export function download(name, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
