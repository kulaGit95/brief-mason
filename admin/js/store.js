// Record collections. Views read `rows`, subscribe to changes, and write through
// `update`, which shows an edit at once and takes it back if the server refuses it.
import { api } from './api.js';
import { toast } from './ui.js';

const PAGE = 500; // The most the API returns at once.
const FRESH = 60_000; // Another admin may be working too, so older data is fetched again.

class Collection {
  rows = [];
  state = 'idle'; // idle, loading, ready, error or unavailable
  error = null;
  #listeners = new Set();
  #known = new Map(); // What the server last confirmed, by id.
  #queues = new Map();
  #loading = null;
  #loadedAt = 0;
  #writes = 0;

  constructor(name) { this.name = name; }
  subscribe(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  changed() { for (const listener of [...this.#listeners]) listener(this); }
  find(id) { return this.rows.find((row) => String(row.id) === String(id)); }
  // Something else changed these records, such as a deal closing or people being pushed.
  stale() { this.#loadedAt = 0; if (this.state === 'ready' && this.#listeners.size) this.load(); }

  load({ again = false } = {}) {
    if (this.#loading) return again ? this.#loading.then(() => this.load()) : this.#loading;
    if (this.state === 'ready' && !again && Date.now() - this.#loadedAt < FRESH) return Promise.resolve();
    if (this.state !== 'ready') { this.state = 'loading'; this.changed(); }
    const writes = this.#writes;
    return (this.#loading = this.fetchRows().then((rows) => {
      // An edit made while this was loading is newer than what came back.
      if (writes !== this.#writes && this.state === 'ready') return;
      this.state = rows ? 'ready' : 'unavailable';
      this.rows = rows ?? [];
      this.#loadedAt = Date.now();
      this.#known = new Map(this.rows.map((row) => [row.id, { ...row }]));
    }, (error) => {
      if (this.state === 'ready') return; // Keep showing what was there.
      this.state = 'error';
      this.error = error;
    }).finally(() => { this.#loading = null; this.changed(); }));
  }

  // Optimistic. Resolves to true once saved, or false after a rollback.
  async update(id, change, label = 'the change') {
    const row = this.find(id);
    if (!row) return false;
    this.#writes++;
    Object.assign(row, change);
    this.changed();
    // One request at a time per record, so an older edit cannot land last.
    const request = (this.#queues.get(row.id) ?? Promise.resolve()).then(() => this.saveRow(row.id, change));
    const settled = request.catch(() => {});
    this.#queues.set(row.id, settled);
    try {
      const saved = await request;
      const last = this.#queues.get(row.id) === settled;
      this.#known.set(row.id, { ...this.#known.get(row.id), ...saved });
      // The server fills in names and totals. A later edit still on its way wins.
      for (const key of Object.keys(saved)) if (key in change ? row[key] === change[key] : last) row[key] = saved[key];
      this.changed();
      for (const name of AFFECTS[this.name] ?? []) collections[name].stale();
      return true;
    } catch (error) {
      const known = this.#known.get(row.id) ?? {};
      for (const key of Object.keys(change)) if (row[key] === change[key]) row[key] = known[key];
      this.changed();
      toast(`Could not save ${label}. ${error.message}`, { error: true, action: { label: 'Try again', run: () => this.update(id, change, label) } });
      return false;
    } finally { this.#writes++; }
  }

  archive(id, on) { return this.update(id, { archived_at: on ? new Date().toISOString() : null }, on ? 'the archive' : 'the restore'); }

  async create(data) {
    const row = await this.createRow(data);
    this.#writes++;
    this.rows = [row, ...this.rows];
    this.#known.set(row.id, { ...row });
    this.changed();
    for (const name of AFFECTS[this.name] ?? []) collections[name].stale();
    return row;
  }

  forget(id) {
    this.#writes++;
    this.rows = this.rows.filter((row) => String(row.id) !== String(id));
    this.changed();
  }
}

class Live extends Collection {
  live = true;
  async fetchRows() {
    // Fetched each time, since another admin may have changed them.
    if (['contacts', 'deals', 'lists', 'campaigns'].includes(this.name)) await loadChoices();
    const found = new Map();
    for (let offset = 0; ; offset += PAGE) {
      const { items } = await api(`/api/${this.name}?${new URLSearchParams({ archived: 'all', limit: PAGE, offset })}`);
      for (const item of items) found.set(item.id, item);
      if (items.length < PAGE) return [...found.values()];
    }
  }
  async saveRow(id, { archived_at, ...change }) {
    return (await api(`/api/${this.name}/${id}`, 'PATCH', archived_at === undefined ? change : { ...change, archived: archived_at !== null })).item;
  }
  async createRow(data) { return (await api(`/api/${this.name}`, 'POST', data)).item; }
}

// Stages of the sales pipeline, as set up in the CRM. Records hold a stage's key.
// Archived ones are kept, so an old record can still be read.
export const stages = [];
// The choices in editable dropdowns: { field, key, label, system, archived_at }.
export const options = [];
let loadingChoices = null;
// Several pages may ask at once, so they share one request.
export const loadChoices = () => (loadingChoices ??= Promise.all([api('/api/stages?archived=1'), api('/api/options')]).then(([first, second]) => {
  stages.splice(0, stages.length, ...first.stages);
  options.splice(0, options.length, ...second.options);
}).finally(() => { loadingChoices = null; }));

// RFPs have no table until Module 03. Empty unless sample data has been switched
// on for this tab, and then kept in memory only.
const SAMPLE_KEY = 'bm.sample';
let sample = false;
try { sample = sessionStorage.getItem(SAMPLE_KEY) === 'on'; } catch { /* Stays off. */ }

class Sample extends Collection {
  live = false;
  async fetchRows() {
    if (!sample) return null;
    return structuredClone((await import('./sample-data.js')).SAMPLE[this.name]);
  }
  async saveRow(id, change) { return { ...change, updated_at: new Date().toISOString() }; }
  async createRow(data) {
    const at = new Date().toISOString();
    return { ...data, id: Math.max(0, ...this.rows.map((row) => row.id)) + 1, created_at: at, updated_at: at };
  }
}

export const collections = {
  ...Object.fromEntries(['accounts', 'contacts', 'deals', 'tasks', 'lists', 'campaigns'].map((name) => [name, new Live(name)])),
  rfps: new Sample('rfps'),
};
// Names, counts and funnels shown in one place come from another.
const AFFECTS = { accounts: ['contacts', 'deals', 'tasks'], contacts: ['accounts', 'deals', 'tasks', 'lists', 'campaigns'], deals: ['accounts', 'contacts', 'tasks', 'campaigns'], lists: ['campaigns', 'contacts'], campaigns: ['lists'] };
export const refresh = (...names) => { for (const name of names) collections[name].stale(); };

export const sampleOn = () => sample;
export function setSample(on) {
  sample = on;
  try { sessionStorage.setItem(SAMPLE_KEY, on ? 'on' : 'off'); } catch { /* Lasts until reload. */ }
  return collections.rfps.load({ again: true });
}

// Who is signed in, for "My deals" and for suggesting owners. Only ever read: the
// Worker decides who made a change.
export const session = { email: null, admins: [] };
export async function loadSession() {
  try { Object.assign(session, await api('/api/me')); } catch { return; /* The view's own request reports the problem. */ }
  document.getElementById('admins').replaceChildren(...session.admins.map((email) => new Option(email, email)));
  try { if (!stages.length) await loadChoices(); } catch { /* Each page asks again. */ }
  for (const collection of Object.values(collections)) if (collection.state === 'ready') collection.changed();
}
