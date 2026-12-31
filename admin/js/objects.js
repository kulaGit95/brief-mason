// What each CRM object is made of. Tables, boards, the drawer, forms, import and
// export are all drawn from these definitions, so a later module mostly edits this file.
import { plural, number, money, toDate } from './dom.js';
import { collections } from './store.js';

// The statuses the leads table accepts (migrations/0001_init.sql).
export const LEAD_STAGES = ['New', 'Contacted', 'Replied', 'Proposal', 'Won', 'Lost'];
const RFP_STAGES = ['Review', 'In-Progress', 'On Hold', 'Submitted', 'Disqualified', 'Won', 'Lost'];

const TONES = { Won: 'good', Customer: 'good', Done: 'good', Completed: 'good', Active: 'good', Replied: 'warm', Proposal: 'warm', Submitted: 'warm', 'In-Progress': 'warm', 'On Hold': 'off', Paused: 'off', Lost: 'off', Disqualified: 'off', Draft: 'off', Bounced: 'off' };
export const toneOf = (value) => TONES[value] ?? 'plain';

const at = (key, label) => ({ key, label, type: 'datetime', readonly: true, group: 'System' });
const SYSTEM = [at('created_at', 'Added'), at('updated_at', 'Last updated')];
const owner = { key: 'owner_email', label: 'Owner', type: 'email', group: 'Work' };

const LEAD_FIELDS = [
  { key: 'name', label: 'Name', type: 'text', required: true, max: 120, group: 'General' },
  { key: 'company', label: 'Company', type: 'text', max: 160, group: 'General' },
  { key: 'email', label: 'Email', type: 'email', max: 200, group: 'General' },
  { key: 'status', label: 'Stage', type: 'select', options: LEAD_STAGES, group: 'Work' },
  { key: 'source', label: 'Source', type: 'text', max: 80, initial: 'manual', group: 'Work' },
  { key: 'notes', label: 'Notes', type: 'longtext', max: 20000, group: 'General' },
  { key: 'subject', label: 'Latest email', type: 'text', readonly: true, group: 'Work' },
  { key: 'sent_status', label: 'Email status', type: 'select', options: ['Draft', 'Scheduled', 'Sent', 'Bounced', 'Replied'], readonly: true, group: 'Work' },
  { key: 'wave', label: 'Wave', type: 'select', options: () => collections.leads.waves, readonly: true, group: 'Work' },
  { ...at('scheduled_at', 'Email scheduled'), group: 'Work' },
  { ...at('replied_at', 'Replied'), group: 'Work' },
  { key: 'utm_source', label: 'UTM source', type: 'text', max: 200, group: 'Work' },
  { key: 'utm_medium', label: 'UTM medium', type: 'text', max: 200, group: 'Work' },
  { key: 'utm_campaign', label: 'UTM campaign', type: 'text', max: 200, group: 'Work' },
  { key: 'utm_content', label: 'UTM content', type: 'text', max: 200, group: 'Work' },
  ...SYSTEM,
];

const count = (rows, key, ...values) => rows.filter((row) => values.includes(row[key])).length;
const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
const daysTo = (value) => Math.round((toDate(value) - new Date().setHours(0, 0, 0, 0)) / 864e5);
export const dueLabel = (value) => {
  const days = daysTo(value);
  return days < 0 ? 'Overdue' : days === 0 ? 'Due today' : `Due in ${days}d`;
};
const dueSoon = (row) => row.due_date && daysTo(row.due_date) <= 7;
const isOpenLead = (row) => !['Won', 'Lost'].includes(row.status);
const isOpenRfp = (row) => ['Review', 'In-Progress', 'On Hold'].includes(row.stage);
export const winRate = (rows, key) => {
  const won = count(rows, key, 'Won');
  const closed = won + count(rows, key, 'Lost');
  return closed ? `${Math.round((won / closed) * 100)}%` : 'None closed';
};
const waitingTasks = (row) => row.status !== 'Done';

const lead = { collection: collections.leads, fields: LEAD_FIELDS, unique: 'email', create: ['name', 'company', 'email', 'source', 'notes'], sort: { key: 'created_at', dir: 'desc' }, dateKey: 'created_at', stageKey: 'status' };

const list = [
  {
    ...lead, id: 'companies', label: 'Companies', one: 'company', icon: 'building', collection: collections.companies, unique: 'domain', stageKey: 'account_type', titleKey: 'name',
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true, group: 'General' },
      { key: 'domain', label: 'Domain', type: 'text', group: 'General' },
      { key: 'account_type', label: 'Type', type: 'select', options: ['Prospect', 'Customer', 'Partner'], initial: 'Prospect', group: 'Work' },
      { key: 'industry', label: 'Industry', type: 'text', group: 'Work' }, owner,
      { key: 'linkedin', label: 'LinkedIn', type: 'text', group: 'Social' }, ...SYSTEM,
    ],
    columns: ['name', 'domain', 'account_type', 'industry', 'owner_email', 'created_at'], rail: ['domain', 'industry', 'owner_email'], create: ['name', 'domain', 'account_type', 'industry', 'owner_email'],
    pills: [['All', null], ['Prospects', (row) => row.account_type === 'Prospect'], ['Customers', (row) => row.account_type === 'Customer'], ['No owner', (row) => !row.owner_email]],
  },
  {
    ...lead, id: 'people', label: 'People', one: 'person', icon: 'people', titleKey: 'name',
    columns: ['name', 'company', 'email', 'source', 'status', 'created_at'], rail: ['email', 'company', 'source'],
    pills: [['All', null], ['From the website', (row) => row.source === 'connect'], ['From outreach', (row) => row.source === 'outreach'], ['No email', (row) => !row.email]],
  },
  {
    ...lead, id: 'opportunities', label: 'Opportunities', one: 'opportunity', icon: 'target', titleKey: 'name', create: ['name', 'company', 'email', 'status', 'source', 'notes'],
    columns: ['name', 'company', 'status', 'subject', 'sent_status', 'source', 'updated_at'], rail: ['company', 'email', 'source', 'sent_status', 'wave'],
    pills: [['All', null], ['All open', isOpenLead], ['Needs follow-up', (row) => row.status === 'Replied'], ['Won', (row) => row.status === 'Won'], ['Lost', (row) => row.status === 'Lost']],
    kpis: (rows) => [['Open', number(rows.filter(isOpenLead).length)], ['Needs follow-up', number(count(rows, 'status', 'Replied'))], ['Won', number(count(rows, 'status', 'Won'))], ['Win rate', winRate(rows, 'status')]],
  },
  {
    ...lead, id: 'customers', label: 'Customers', one: 'customer', icon: 'handshake', titleKey: 'company', board: false,
    where: (row) => row.status === 'Won', preset: { status: 'Won' }, create: ['company', 'name', 'email', 'source', 'notes'],
    columns: ['company', 'name', 'email', 'source', 'updated_at'], rail: ['name', 'email', 'source'],
    pills: [['All', null], ['No email', (row) => !row.email]],
    emptyText: 'Opportunities you move to Won appear here.',
  },
  {
    ...lead, id: 'rfps', label: 'RFPs', one: 'RFP', icon: 'document', collection: collections.rfps, unique: 'solicitation', titleKey: 'name', stageKey: 'stage', dateKey: 'due_date', sort: { key: 'due_date', dir: 'asc' },
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true, group: 'General' },
      { key: 'agency', label: 'Agency', type: 'text', group: 'General' },
      { key: 'solicitation', label: 'Solicitation', type: 'text', group: 'General' },
      { key: 'stage', label: 'Stage', type: 'select', options: RFP_STAGES, initial: 'Review', group: 'Work' },
      { key: 'due_date', label: 'Due', type: 'date', due: true, group: 'Work' },
      { key: 'value', label: 'Value', type: 'money', group: 'Work' }, owner, ...SYSTEM,
    ],
    columns: ['name', 'agency', 'stage', 'due_date', 'value', 'owner_email'], rail: ['agency', 'solicitation', 'due_date', 'value', 'owner_email'], create: ['name', 'agency', 'solicitation', 'stage', 'due_date', 'value', 'owner_email'],
    closed: (row) => !isOpenRfp(row),
    pills: [['All', null], ['All open', isOpenRfp], ['Due in 7 days', (row) => isOpenRfp(row) && dueSoon(row)], ['Submitted', (row) => row.stage === 'Submitted']],
    kpis: (rows) => [['Open', number(rows.filter(isOpenRfp).length)], ['Open value', money(sum(rows.filter(isOpenRfp), 'value'))], ['Due in 7 days', number(rows.filter((row) => isOpenRfp(row) && dueSoon(row)).length)], ['Win rate', winRate(rows, 'stage')]],
  },
  {
    ...lead, id: 'tasks', label: 'Tasks', one: 'task', icon: 'check', collection: collections.tasks, unique: null, titleKey: 'name', dateKey: 'due_date', sort: { key: 'due_date', dir: 'asc' },
    fields: [
      { key: 'name', label: 'Task', type: 'text', required: true, group: 'General' },
      { key: 'status', label: 'Status', type: 'select', options: ['To do', 'Doing', 'Done'], initial: 'To do', group: 'Work' },
      { key: 'due_date', label: 'Due', type: 'date', due: true, group: 'Work' }, { ...owner, label: 'Assignee' }, ...SYSTEM,
    ],
    columns: ['name', 'status', 'due_date', 'owner_email'], rail: ['due_date', 'owner_email'], create: ['name', 'status', 'due_date', 'owner_email'],
    closed: (row) => row.status === 'Done',
    pills: [['All', null], ['To finish', waitingTasks], ['Due in 7 days', (row) => waitingTasks(row) && dueSoon(row)], ['Done', (row) => row.status === 'Done']],
  },
  {
    ...lead, id: 'notes', label: 'Notes', one: 'note', icon: 'note', collection: collections.notes, unique: null, titleKey: 'name', stageKey: null,
    fields: [{ key: 'name', label: 'Title', type: 'text', required: true, group: 'General' }, { key: 'body', label: 'Note', type: 'longtext', group: 'General' }, owner, ...SYSTEM],
    columns: ['name', 'body', 'owner_email', 'updated_at'], rail: ['body', 'owner_email'], create: ['name', 'body'],
    pills: [['All', null]],
  },
  {
    ...lead, id: 'campaigns', label: 'Campaigns', one: 'campaign', icon: 'megaphone', collection: collections.campaigns, unique: null, titleKey: 'name', dateKey: 'start_date', sort: { key: 'start_date', dir: 'desc' },
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true, group: 'General' },
      { key: 'channel', label: 'Channel', type: 'select', options: ['Cold Email', 'LinkedIn', 'Teaming Outreach'], initial: 'Cold Email', group: 'General' },
      { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Active', 'Paused', 'Completed'], initial: 'Draft', group: 'Work' },
      { key: 'target_list', label: 'Target list', type: 'text', group: 'Work' },
      { key: 'utm_campaign', label: 'UTM campaign', type: 'text', group: 'Work' },
      { key: 'start_date', label: 'Starts', type: 'date', group: 'Work' }, { key: 'end_date', label: 'Ends', type: 'date', group: 'Work' }, owner, ...SYSTEM,
    ],
    columns: ['name', 'channel', 'status', 'target_list', 'start_date', 'end_date', 'owner_email'], rail: ['channel', 'target_list', 'start_date', 'end_date', 'owner_email'], create: ['name', 'channel', 'status', 'target_list', 'start_date', 'end_date'],
    pills: [['All', null], ['Active', (row) => row.status === 'Active'], ['Draft', (row) => row.status === 'Draft'], ['Completed', (row) => row.status === 'Completed']],
  },
  {
    ...lead, id: 'lists', label: 'Lists', one: 'list', icon: 'list', collection: collections.lists, unique: null, titleKey: 'name', stageKey: null,
    fields: [
      { key: 'name', label: 'List name', type: 'text', required: true, group: 'General' },
      { key: 'criteria', label: 'Criteria', type: 'longtext', group: 'General' },
      { key: 'source', label: 'Source', type: 'text', group: 'Work' }, { key: 'members', label: 'Members', type: 'number', group: 'Work' }, ...SYSTEM,
    ],
    columns: ['name', 'criteria', 'source', 'members', 'created_at'], rail: ['criteria', 'source', 'members'], create: ['name', 'criteria', 'source'],
    pills: [['All', null], ['Empty lists', (row) => !row.members]],
  },
];

export const OBJECTS = Object.fromEntries(list.map((object) => [object.id, object]));
export const fieldOf = (object, key) => object.fields.find((field) => field.key === key);
export const optionsOf = (field) => (typeof field.options === 'function' ? field.options() : field.options) ?? [];
export const titleOf = (object, row) => row[object.titleKey] || row.name || 'Untitled';
export const rowsOf = (object) => object.collection.rows.filter((row) => !row.archived && (!object.where || object.where(row)));
export const isBlank = (value) => value === null || value === undefined || value === '';
// Objects the Worker cannot store yet accept nothing unless sample data is on.
export const isUsable = (object) => object.collection.live || object.collection.state === 'ready';
export const countLabel = (object, n) => plural(n, object.one, object.id === 'rfps' ? 'RFPs' : object.label.toLowerCase());
