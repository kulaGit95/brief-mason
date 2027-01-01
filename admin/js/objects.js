// What each CRM object is made of. Tables, boards, the drawer, forms, import and
// export are all drawn from these definitions.
import { dayKey, plural, number, money, toDate } from './dom.js';
import { collections, options, session, stages } from './store.js';

// Ask what a stage means, never what it is called: its label can be edited.
export const stageOf = (key) => stages.find((stage) => stage.key === key);
export const stageFor = (role) => stages.find((stage) => stage.role === role);
export const isWon = (row) => stageOf(row.stage)?.kind === 'won';
export const isLost = (row) => stageOf(row.stage)?.kind === 'lost';
const RFP_STAGES = ['Review', 'In-Progress', 'On Hold', 'Submitted', 'Disqualified', 'Won', 'Lost'];
const LABELS = { prospect: 'Prospect', customer: 'Customer', partner: 'Partner' };
export const labelOf = (value, item) => (item?.stages ? stageOf(value)?.label : item?.choices ? options.find((option) => option.field === item.choices && option.key === value)?.label : LABELS[value]) ?? value;

const TONES = { customer: 'good', Done: 'good', Completed: 'good', Active: 'good', Won: 'good', 'In progress': 'warm', Submitted: 'warm', 'In-Progress': 'warm', Lost: 'off', Paused: 'off', Draft: 'off', 'On Hold': 'off', Disqualified: 'off' };
export const toneOf = (value, item) => (item?.stages ? `c-${stageOf(value)?.color ?? 'gray'}` : item?.choices ? 'plain' : TONES[value] ?? 'plain');

const field = (key, label, type, group, more) => ({ key, label, type, group, ...more });
// Read when needed, because stages arrive after this file has run.
const stageField = (test, more) => Object.defineProperties(field('stage', 'Stage', 'select', 'General', { stages: true }), {
  options: { enumerable: true, get: () => stages.filter((stage) => !stage.archived_at && test(stage)).map((stage) => stage.key) },
  ...more,
});
// A filter named after a source, which can be renamed.
const fromClaude = () => `From ${labelOf('claude_hunt', { choices: 'source' })}`;
// A dropdown edited in CRM Settings. `only` limits it to some of the keys.
const choiceField = (key, label, group, choices, { only, ...more } = {}) => Object.defineProperty(field(key, label, 'select', group, { choices, ...more }), 'options', {
  enumerable: true, get: () => options.filter((option) => option.field === choices && !option.archived_at && (!only || only.includes(option.key))).map((option) => option.key),
});
const at = (key, label) => field(key, label, 'datetime', 'System', { readonly: true });
const OWNER = field('owner_email', 'Owner', 'email', 'Work', { owner: true });
const SYSTEM = [field('created_by', 'Created by', 'text', 'System', { readonly: true }), at('created_at', 'Created'), at('updated_at', 'Last updated'), field('updated_by', 'Updated by', 'text', 'System', { readonly: true })];
const COMPANY = field('account_id', 'Company', 'ref', 'Work', { to: 'companies', as: 'company' });
const LINKEDIN = field('linkedin', 'LinkedIn', 'link', 'Social', { max: 300 });
const readonly = (key, label, type = 'number') => field(key, label, type, 'Work', { readonly: true });

const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
const count = (rows, test) => number(rows.filter(test).length);
export const weighted = (rows) => rows.reduce((total, row) => total + (Number(row.value) || 0) * (row.probability / 100), 0);
export const pipelineValue = (rows) => sum(rows, 'value');
const daysTo = (value) => Math.round((toDate(value) - new Date().setHours(0, 0, 0, 0)) / 864e5);
export const dueLabel = (value) => {
  const days = daysTo(value);
  return days < 0 ? 'Overdue' : days === 0 ? 'Due today' : `Due in ${days}d`;
};
const within = (days) => (row) => Boolean(row.due_date) && daysTo(row.due_date) <= days;
export const isOpenDeal = (row) => !isWon(row) && !isLost(row);
// The one rule for follow-ups. The API clears the date when a deal closes, and
// nobody is reminded to chase someone marked Do not contact.
// A lost deal comes back on its try-again date.
export const isRetry = (row) => isLost(row) && Boolean(row.retry_on);
export const followUpDate = (row) => (isRetry(row) ? row.retry_on : row.next_follow_up_date);
export const needsFollowUp = (row) => Boolean(followUpDate(row)) && followUpDate(row) <= dayKey(new Date()) && !row.do_not_contact;
export const isOverdue = (task) => task.status !== 'Done' && Boolean(task.due_date) && task.due_date < dayKey(new Date());
const isOpenRfp = (row) => ['Review', 'In-Progress', 'On Hold'].includes(row.stage);
export const mine = (row) => Boolean(session.email) && row.owner_email === session.email;
const winRate = (rows, won, lost) => {
  const wins = rows.filter(won).length;
  const closed = wins + rows.filter(lost).length;
  return closed ? `${Math.round((wins / closed) * 100)}%` : 'None closed';
};

const RECORD_TABS = ['Home', 'Timeline', 'Tasks', 'Notes', 'Files', 'Emails', 'Calendar'];
const base = { layout: 'table', sort: { key: 'created_at', dir: 'desc' }, dateKey: 'created_at', stageKey: null, tabs: RECORD_TABS, calc: {}, bulk: ['owner'] };
const ACCOUNT_FIELDS = [
  field('name', 'Name', 'text', 'General', { required: true, max: 160, avatar: true }),
  field('domain', 'Domain', 'domain', 'General', { max: 253 }),
  field('account_type', 'Account type', 'select', 'Work', { options: ['prospect', 'customer', 'partner'], initial: 'prospect' }),
  field('address', 'Address', 'text', 'General', { max: 400 }), { ...OWNER, label: 'Account owner' }, LINKEDIN, readonly('opportunities', 'Opportunities'), ...SYSTEM,
];
const accounts = {
  ...base, collection: collections.accounts, fields: ACCOUNT_FIELDS, titleKey: 'name', stageKey: 'account_type', unique: 'domain', email: true, timeline: true,
  rail: ['domain', 'address', 'owner_email'], create: ['name', 'domain', 'account_type', 'address', 'linkedin', 'owner_email'], calc: { name: 'count', linkedin: 'empty', address: 'filled' },
};

const PICKED = field('picked_reason', 'Why picked', 'longtext', 'General', { max: 500 });
// The link or website that led to a brief. Empty means it was never collected.
const VISIT = ['source', 'medium', 'campaign', 'content'].map((name) => field(`utm_${name}`, `UTM ${name}`, 'text', 'System', { max: 200, readonly: true }));
const list = [
  {
    ...accounts, id: 'companies', label: 'Companies', one: 'company', icon: 'building', bulk: ['owner', 'list'], imports: 'companies',
    columns: ['name', 'domain', 'account_type', 'created_by', 'owner_email', 'created_at', 'linkedin', 'address', 'opportunities'],
    pills: [['All', null], ['Prospects', (row) => row.account_type === 'prospect'], ['Customers', (row) => row.account_type === 'customer'], ['Partners', (row) => row.account_type === 'partner'], ['My companies', mine], ['No owner', (row) => !row.owner_email]],
  },
  {
    ...base, id: 'people', label: 'People', one: 'person', icon: 'people', collection: collections.contacts, titleKey: 'name', stageKey: 'stage', unique: 'email', email: true, timeline: true, bulk: ['owner', 'list'], imports: 'people',
    fields: [
      field('name', 'Name', 'text', 'General', { required: true, max: 120, avatar: true }), field('email', 'Email', 'email', 'General', { max: 200, pill: true }), field('phones', 'Phones', 'text', 'General', { max: 200 }), PICKED,
      stageField((stage) => stage.kind === 'open'), COMPANY, field('job_title', 'Job title', 'text', 'Work', { max: 160 }), OWNER, LINKEDIN,
      choiceField('source', 'Source', 'System', 'source', { initial: 'manual' }),
      ...VISIT, ...SYSTEM,
    ],
    columns: ['name', 'email', 'created_by', 'account_id', 'picked_reason', 'phones', 'created_at', 'job_title', 'linkedin', 'source'], rail: ['email', 'phones', 'account_id', 'job_title', 'owner_email'],
    create: ['name', 'email', 'account_id', 'phones', 'job_title', 'linkedin', 'picked_reason', 'source', 'owner_email'], calc: { name: 'count', email: 'unique', phones: 'empty' },
    pills: [['All', null], ['My people', mine], ['From the website', (row) => ['website_form', 'website_booking'].includes(row.source)], [fromClaude, (row) => row.source === 'claude_hunt'], ['In the pipeline', (row) => Boolean(row.stage)], ['No email', (row) => !row.email], ['Do not contact', (row) => Boolean(row.do_not_contact)]],
  },
  {
    ...base, id: 'opportunities', label: 'Opportunities', one: 'opportunity', icon: 'target', collection: collections.deals, titleKey: 'title', stageKey: 'stage', dateKey: 'next_follow_up_date', layout: 'kanban', email: true, timeline: true, imports: 'opportunities',
    sort: { key: 'next_follow_up_date', dir: 'asc' }, money: true,
    fields: [
      field('title', 'Title', 'text', 'General', { required: true, max: 200 }), stageField(() => true, { initial: { enumerable: true, get: () => stageFor('entry')?.key } }), field('value', 'Est. value', 'money', 'General'),
      field('probability', 'Probability', 'percent', 'General'), COMPANY, field('contact_id', 'Primary contact', 'ref', 'Work', { to: 'people', as: 'contact' }),
      field('next_follow_up_date', 'Next follow-up', 'date', 'Work', { due: true }), OWNER,
      choiceField('lead_source', 'Lead source', 'System', 'source', { initial: 'manual' }),
      Object.assign(choiceField('lost_reason', 'Lost reason', 'Work', 'lost_reason', { required: true }), { only: isLost }), field('lost_note', 'Lost note', 'longtext', 'Work', { max: 4000, only: isLost }), field('retry_on', 'Try again on', 'date', 'Work', { due: true, only: isLost }), { ...PICKED, readonly: true },
      at('closed_at', 'Closed'), at('converted_at', 'Converted to client'), ...VISIT, ...SYSTEM,
    ],
    columns: ['title', 'stage', 'value', 'probability', 'account_id', 'contact_id', 'next_follow_up_date', 'lead_source', 'owner_email'], card: ['value', 'probability', 'lead_source', 'owner_email', 'next_follow_up_date', 'retry_on', 'account_id', 'contact_id'],
    rail: ['value', 'probability', 'next_follow_up_date', 'account_id', 'contact_id', 'owner_email'], create: ['title', 'stage', 'account_id', 'contact_id', 'value', 'probability', 'next_follow_up_date', 'lead_source', 'owner_email'],
    pills: [['All', null], ['All open', isOpenDeal], ['Needs follow-up', needsFollowUp], ['My deals', mine], ['Won', isWon], ['Lost', isLost]],
    kpis: (rows) => {
      const open = rows.filter(isOpenDeal);
      return [['Open pipeline', money(pipelineValue(open))], ['Weighted pipeline', money(weighted(open))], ['Needs follow-up', count(rows, needsFollowUp)], ['Win rate', winRate(rows, isWon, isLost)]];
    },
  },
  {
    ...accounts, id: 'customers', label: 'Customers', one: 'customer', icon: 'handshake', where: (row) => row.account_type === 'customer', preset: { account_type: 'customer' }, board: false, create: ['name', 'domain', 'address', 'linkedin', 'owner_email'],
    columns: ['name', 'domain', 'owner_email', 'address', 'opportunities', 'updated_at'], pills: [['All', null], ['My customers', mine]], emptyText: 'Win an opportunity and convert it to a client to see it here.',
  },
  {
    ...base, id: 'rfps', label: 'RFPs', one: 'RFP', icon: 'document', collection: collections.rfps, titleKey: 'name', stageKey: 'stage', dateKey: 'due_date', sort: { key: 'due_date', dir: 'asc' }, bulk: [],
    fields: [
      field('name', 'Name', 'text', 'General', { required: true }), field('agency', 'Agency', 'text', 'General'), field('solicitation', 'Solicitation', 'text', 'General'), field('stage', 'Stage', 'select', 'Work', { options: RFP_STAGES, initial: 'Review' }),
      field('due_date', 'Due', 'date', 'Work', { due: true }), field('value', 'Value', 'money', 'Work'), OWNER, at('created_at', 'Created'), at('updated_at', 'Last updated'),
    ],
    columns: ['name', 'agency', 'stage', 'due_date', 'value', 'owner_email'], rail: ['agency', 'solicitation', 'due_date', 'value', 'owner_email'], create: ['name', 'agency', 'solicitation', 'stage', 'due_date', 'value', 'owner_email'],
    closed: (row) => !isOpenRfp(row),
    pills: [['All', null], ['All open', isOpenRfp], ['Due in 7 days', (row) => isOpenRfp(row) && within(7)(row)], ['Submitted', (row) => row.stage === 'Submitted']],
    kpis: (rows) => [['Open', count(rows, isOpenRfp)], ['Open value', money(sum(rows.filter(isOpenRfp), 'value'))], ['Due in 7 days', count(rows, (row) => isOpenRfp(row) && within(7)(row))], ['Win rate', winRate(rows, (row) => row.stage === 'Won', (row) => row.stage === 'Lost')]],
  },
  {
    ...base, id: 'tasks', label: 'Tasks', one: 'task', icon: 'check', collection: collections.tasks, titleKey: 'title', stageKey: 'status', dateKey: 'due_date', layout: 'kanban', sort: { key: 'due_date', dir: 'asc' }, tabs: ['Home'], imports: 'tasks',
    fields: [
      field('title', 'Title', 'text', 'General', { required: true, max: 200 }), field('status', 'Status', 'select', 'General', { options: ['To do', 'In progress', 'Done'], initial: 'To do' }), field('due_date', 'Due date', 'date', 'General', { due: true }),
      { ...OWNER, label: 'Assignee' }, field('linked', 'Linked record', 'linked', 'Work', { as: 'linked_name' }), field('notes', 'Notes', 'longtext', 'General', { max: 20000 }), ...SYSTEM,
    ],
    columns: ['title', 'status', 'due_date', 'owner_email', 'linked'], rail: ['due_date', 'owner_email', 'linked'], create: ['title', 'status', 'due_date', 'owner_email', 'linked', 'notes'],
    closed: (row) => row.status === 'Done',
    pills: [['All', null], ['To finish', (row) => row.status !== 'Done'], ['My tasks', mine], ['Overdue', isOverdue], ['Due in 7 days', (row) => row.status !== 'Done' && within(7)(row)], ['Done', (row) => row.status === 'Done']],
  },
  {
    ...base, id: 'lists', label: 'Lists', one: 'list', icon: 'list', collection: collections.lists, titleKey: 'name', tabs: ['People', 'Home'], unique: 'name', imports: 'lists',
    fields: [
      field('name', 'Name', 'text', 'General', { required: true, max: 160 }), field('description', 'Description or criteria', 'longtext', 'General', { max: 4000 }), choiceField('source', 'Source', 'Work', 'source', { only: ['claude_hunt', 'outlook_import', 'manual'], initial: 'manual' }),
      readonly('members', 'Members'), readonly('campaigns', 'Campaigns', 'chips'), OWNER, ...SYSTEM,
    ],
    columns: ['name', 'description', 'source', 'members', 'campaigns', 'created_at'], rail: ['description', 'source', 'campaigns', 'owner_email'], create: ['name', 'description', 'source', 'owner_email'],
    pills: [['All', null], [fromClaude, (row) => row.source === 'claude_hunt'], ['No campaign', (row) => !row.campaigns.length], ['Empty lists', (row) => !row.members]], emptyText: 'Group people here before you contact them.', createLabel: 'Add a list',
  },
  {
    ...base, id: 'campaigns', label: 'Campaigns', one: 'campaign', icon: 'megaphone', collection: collections.campaigns, titleKey: 'name', stageKey: 'status', dateKey: 'start_date', tabs: ['Home', 'People'],
    fields: [
      field('name', 'Campaign name', 'text', 'General', { required: true, max: 160 }), field('list_id', 'Target list', 'ref', 'General', { to: 'lists', as: 'list' }), choiceField('channel', 'Channel', 'General', 'channel', { initial: 'cold_email' }),
      field('utm_campaign', 'UTM tag', 'text', 'General', { max: 80, readonly: true }), field('status', 'Status', 'select', 'Work', { options: ['Draft', 'Active', 'Paused', 'Completed'], initial: 'Draft' }), OWNER,
      field('start_date', 'Starts', 'date', 'Work'), field('end_date', 'Ends', 'date', 'Work'), field('criteria', 'Criteria', 'longtext', 'Work', { max: 4000 }), field('message_subject', 'Message subject', 'text', 'Work', { max: 300 }), field('message_body', 'Message', 'longtext', 'Work', { max: 20000 }),
      readonly('total', 'Contacts'), readonly('sent', 'Sent'), readonly('replied', 'Replied'), readonly('leads', 'Moved on after replying'), readonly('converted', 'Opportunities'),
      field('utm_source', 'Link source', 'text', 'System', { readonly: true }), field('utm_medium', 'Link medium', 'text', 'System', { readonly: true }), at('link_copied_at', 'Link last copied'), ...SYSTEM,
    ],
    columns: ['name', 'status', 'channel', 'list_id', 'utm_campaign', 'total', 'sent', 'replied', 'start_date', 'end_date', 'owner_email'], card: ['channel', 'list_id', 'start_date', 'owner_email'],
    rail: ['channel', 'list_id', 'utm_campaign', 'start_date', 'end_date', 'owner_email'], create: ['name', 'list_id', 'channel', 'utm_campaign', 'status', 'start_date', 'end_date', 'message_subject', 'message_body', 'criteria'],
    pills: [['All', null], ...['Draft', 'Active', 'Paused', 'Completed'].map((status) => [status, (row) => row.status === status]), ['My campaigns', mine]],
    kpis: (rows) => funnel(Object.fromEntries(['total', 'sent', 'replied', 'leads', 'converted'].map((key) => [key, sum(rows, key)]))),
  },
];
// Each step of a campaign, from the timeline of the people in it.
export const funnel = (row) => [['Total contacts', number(row.total)], ['Sent', number(row.sent)], ['Replied', number(row.replied)], [`Moved to ${stageFor('replied')?.label ?? 'replied'}`, number(row.leads)], ['Converted to opportunity', number(row.converted)]];

export const OBJECTS = Object.fromEntries(list.map((object) => [object.id, object]));
// Where the API's names lead in the app.
export const PAGES = { accounts: 'companies', contacts: 'people', deals: 'opportunities' };
export const fieldOf = (object, key) => object.fields.find((item) => item.key === key);
export const optionsOf = (item) => item.options ?? [];
// What a person reads: the linked record's name, not its id.
export const valueOf = (item, row) => (item.as ? row[item.as] : row[item.key]);
export const titleOf = (object, row) => row[object.titleKey] || 'Untitled';
export const rowsOf = (object, archived = false) => object.collection.rows.filter((row) => Boolean(row.archived_at) === archived && (!object.where || object.where(row)));
export const isBlank = (value) => value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
// RFPs accept nothing until sample data is on.
export const isUsable = (object) => object.collection.live || object.collection.state === 'ready';
export const nouns = (object) => (object.id === 'rfps' ? 'RFPs' : object.label.toLowerCase());
export const countLabel = (object, n) => plural(n, object.one, nouns(object));
