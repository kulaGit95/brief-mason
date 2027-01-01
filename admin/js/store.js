// Record collections. Views read `rows`, subscribe to changes, and write through
// `update`, which shows an edit at once and takes it back if the server refuses it.
import { api } from './api.js';
import { toast } from './ui.js';

class Collection {
  rows = [];
  state = 'idle'; // idle, loading, ready, error or unavailable
  error = null;
  #listeners = new Set();
  #known = new Map(); // What the server last confirmed, by id.
  #queues = new Map();
  #loading = null;
  #generation = 0;

  constructor(name) { this.name = name; }
  subscribe(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  changed() { for (const listener of this.#listeners) listener(this); }
  find(id) { return this.rows.find((row) => String(row.id) === String(id)); }

  load({ again = false } = {}) {
    if (!again && (this.#loading || this.state === 'ready')) return this.#loading ?? Promise.resolve();
    const generation = ++this.#generation;
    if (this.state !== 'ready') { this.state = 'loading'; this.changed(); }
    const loading = this.fetchRows().then((rows) => {
      if (generation !== this.#generation) return;
      this.state = rows ? 'ready' : 'unavailable';
      this.rows = rows ?? [];
      this.#known = new Map(this.rows.map((row) => [row.id, { ...row }]));
    }, (error) => {
      if (generation !== this.#generation) return;
      this.state = 'error';
      this.error = error;
    }).finally(() => {
      if (generation !== this.#generation) return;
      this.#loading = null;
      this.changed();
    });
    return (this.#loading = loading);
  }

  // Optimistic. Resolves to true once saved, or false after a rollback.
  async update(id, change, label = 'the change') {
    const row = this.find(id);
    if (!row) return false;
    Object.assign(row, change);
    this.changed();
    // One request at a time per record, so an older edit cannot land last.
    const request = (this.#queues.get(row.id) ?? Promise.resolve()).then(() => this.saveRow(row.id, change));
    this.#queues.set(row.id, request.catch(() => {}));
    try {
      const saved = await request;
      const known = this.#known.get(row.id) ?? {};
      for (const key of [...Object.keys(change), 'updated_at']) {
        if (!(key in saved)) continue;
        known[key] = saved[key];
        // Leave the field alone if it has been edited again in the meantime.
        if (key === 'updated_at' || row[key] === change[key]) row[key] = saved[key];
      }
      this.changed();
      return true;
    } catch (error) {
      const known = this.#known.get(row.id) ?? {};
      for (const key of Object.keys(change)) if (row[key] === change[key]) row[key] = known[key];
      this.changed();
      toast(`Could not save ${label}. ${error.message}`, { error: true, action: { label: 'Try again', run: () => this.update(id, change, label) } });
      return false;
    }
  }

  async create(data) {
    const row = await this.createRow(data);
    this.rows.unshift(row);
    this.#known.set(row.id, { ...row });
    this.changed();
    return row;
  }

  async remove(id) {
    const index = this.rows.findIndex((row) => String(row.id) === String(id));
    if (index < 0) return false;
    const [row] = this.rows.splice(index, 1);
    this.changed();
    try {
      await this.removeRow(row.id);
      return true;
    } catch (error) {
      this.rows.splice(index, 0, row);
      this.changed();
      toast(`Could not delete the record. ${error.message}`, { error: true, action: { label: 'Try again', run: () => this.remove(id) } });
      return false;
    }
  }
}

const PAGE = 500; // The most /api/leads returns at once.
async function allLeads(wave = '') {
  const found = new Map();
  let waves = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await api(`/api/leads?${new URLSearchParams({ wave, limit: PAGE, offset })}`);
    for (const lead of page.leads) found.set(lead.id, lead);
    waves = page.waves;
    if (page.leads.length < PAGE) return { leads: [...found.values()], waves };
  }
}

// Live, through the admin Worker. People, Opportunities and Customers all read it.
class Leads extends Collection {
  live = true;
  waves = [];
  async fetchRows() {
    const { leads, waves } = await allLeads();
    this.waves = waves;
    return leads;
  }
  // Leads emailed in `wave`, each with its newest email from that wave.
  async inWave(wave) { return new Map((await allLeads(wave)).leads.map((lead) => [lead.id, lead])); }
  async saveRow(id, change) { return (await api(`/api/leads/${id}`, 'PATCH', change)).lead; }
  async createRow(data) { return (await api('/api/leads', 'POST', data)).lead; }
  removeRow(id) { return api(`/api/leads/${id}`, 'DELETE'); }
}

// Objects the Worker cannot store yet. Empty unless sample data has been switched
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
  async removeRow() {}
}

export const collections = {
  leads: new Leads('leads'),
  ...Object.fromEntries(['companies', 'rfps', 'tasks', 'notes', 'campaigns', 'lists'].map((name) => [name, new Sample(name)])),
};

export const sampleOn = () => sample;
export function setSample(on) {
  sample = on;
  try { sessionStorage.setItem(SAMPLE_KEY, on ? 'on' : 'off'); } catch { /* Lasts until reload. */ }
  return Promise.all(Object.values(collections).filter((c) => !c.live).map((c) => c.load({ again: true })));
}
