// Dialogs for actions that touch more than one field or record.
import { $, button, dayKey, el, plural } from './dom.js';
import { api } from './api.js';
import { control, stopText } from './fields.js';
import { fieldOf, labelOf, OBJECTS, optionsOf, rowsOf, stageFor, stageOf } from './objects.js';
import { collections, refresh, session } from './store.js';
import { toast } from './ui.js';

export function openDialog(title, ...content) {
  const dialog = $('dialog');
  const close = button('', { icon: 'close', className: 'icon-btn', ariaLabel: 'Close', onclick: () => { if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close(); } });
  dialog.replaceChildren(el('div', { className: 'dialog-head' }, el('h2', { id: 'dialog-title' }, title), close), ...content);
  dialog.showModal();
  dialog.querySelector('input, select, textarea')?.focus();
  return dialog;
}

// A small form. `run` should throw to show a problem and keep the dialog open.
// Resolves to true once it has run, or false if the dialog is closed first.
export function ask(title, fields, label, run) {
  return new Promise((resolve) => {
    let done = false;
    const problem = el('p', { className: 'problem', role: 'alert' });
    const send = button(label, { className: 'btn primary', type: 'submit' });
    const form = el('form', { method: 'dialog' }, ...fields, problem, el('div', { className: 'actions' }, button('Cancel', { onclick: () => $('dialog').close() }), send));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      send.disabled = true;
      problem.textContent = '';
      try { await run(); done = true; $('dialog').close(); } catch (error) { problem.textContent = error.message; }
      send.disabled = false;
    });
    openDialog(title, form).addEventListener('close', () => resolve(done), { once: true });
  });
}
export const labelled = (label, input) => el('label', { className: 'field' }, el('span', {}, label), input);
const text = (words) => el('p', { className: 'muted' }, words);

// Every stage change goes through here, wherever it starts. A lost deal asks why
// first, and a won one offers to convert. Resolves to true if it was saved.
export async function moveTo(object, row, stage, save = (change, label) => object.collection.update(row.id, change, label)) {
  const label = `the move to ${labelOf(stage, fieldOf(object, object.stageKey))}`;
  if (object.collection !== collections.deals) return save({ [object.stageKey]: stage }, label);
  const { kind } = stageOf(stage) ?? {};
  if (kind === 'lost') {
    const why = fieldOf(OBJECTS.opportunities, 'lost_reason');
    const reason = el('select', { required: true }, new Option('Choose a reason', ''), ...optionsOf(why).map((key) => new Option(labelOf(key, why), key)));
    const note = el('textarea', { rows: 3, maxLength: 4000 });
    const retry = el('input', { type: 'date', min: dayKey(new Date()) });
    // /privacy promises this, so a date here does not hold it back.
    const website = ['website_form', 'website_booking'].includes(row.lead_source) && text('Website leads are deleted 6 months after your last contact, even with a later date here.');
    let change;
    await ask(`Close ${row.title} as lost`, [labelled('Lost reason', reason), labelled('Note (optional)', note), labelled('Try again on (optional)', retry), website].filter(Boolean), 'Close as lost', async () => { change = { stage, lost_reason: reason.value, lost_note: note.value.trim() || null, retry_on: retry.value || null }; });
    return change ? save(change, label) : false;
  }
  const saved = await save({ stage }, label);
  if (saved && kind === 'won' && !row.converted_at) convertDeal(row);
  return saved;
}

// Puts a lost deal back on the board. The API clears the lost reason and the date.
export async function reopenDeal(row, save) {
  const stage = fieldOf(OBJECTS.opportunities, 'stage');
  const open = optionsOf(stage).filter((key) => stageOf(key).kind === 'open');
  const pick = el('select', {}, ...open.map((key) => new Option(labelOf(key, stage), key)));
  const chosen = await ask(`Reopen ${row.title}`, [labelled('Stage', pick)], 'Reopen', async () => {});
  return chosen && moveTo(OBJECTS.opportunities, row, pick.value, save);
}

export function convertDeal(row) {
  if (!row.account_id) return void toast('Link a company to this opportunity, then convert it to a client.');
  return ask('Convert to client', [text(`${row.company} becomes a customer and appears under Customers. Its SharePoint folder will be created here once SharePoint is connected.`)], 'Convert to client', async () => {
    await api(`/api/deals/${row.id}/convert`, 'POST', {});
    refresh('deals', 'accounts');
    toast(`${row.company} is now a client`);
  });
}

export function assignOwner(object, ids) {
  const owner = control({ key: 'owner', type: 'email', owner: true }, { owner: session.email });
  return ask(`Assign an owner to ${plural(ids.length, object.one, object.label.toLowerCase())}`, [labelled('Owner email', owner), text('Leave it empty to remove the owner.')], 'Assign owner', async () => {
    const { updated } = await api(`/api/${object.collection.name}/bulk`, 'POST', { ids, owner_email: owner.value.trim() });
    refresh(object.collection.name);
    toast(`Updated ${plural(updated, object.one, object.label.toLowerCase())}`);
  });
}

// Adds people, or everyone at the chosen companies, to a list or campaign.
export async function addTo(kind, key, ids) {
  const page = `${kind}s`;
  await collections[page].load();
  const existing = rowsOf(OBJECTS[page]);
  const pick = el('select', {}, ...existing.map((row) => new Option(row.name, row.id)), new Option(`New ${kind}`, 'new'));
  const name = el('input', { maxLength: 160 });
  const naming = labelled(`New ${kind} name`, name);
  const show = () => { naming.hidden = pick.value !== 'new'; name.required = pick.value === 'new'; };
  pick.addEventListener('change', show);
  show();
  return ask(`Add to a ${kind}`, [labelled(kind === 'list' ? 'List' : 'Campaign', pick), naming, key === 'account_ids' && text('Adds everyone in People who works at the chosen companies.')].filter(Boolean), `Add to ${kind}`, async () => {
    const id = pick.value === 'new' ? (await collections[page].create({ name: name.value.trim() })).id : Number(pick.value);
    if (pick.value === 'new') { pick.prepend(new Option(name.value.trim(), id)); pick.value = id; show(); } // So trying again does not make two.
    const { added, found, blocked } = await api(`/api/${page}/${id}/members`, 'POST', { [key]: ids });
    refresh(page, 'contacts');
    toast(found === 0 ? 'No people are linked to those companies yet.' : `Added ${plural(added, 'person', 'people')}${found > added + blocked ? `. ${found - added - blocked} already there` : ''}${blocked ? `. ${blocked} left out: Do not contact` : ''}`);
  });
}

export function pushToPipeline(listId, ids) {
  const also = el('input', { type: 'checkbox' });
  return ask('Push to Sales Pipeline', [text(`${plural(ids.length, 'person enters', 'people enter')} the pipeline at ${stageFor('entry')?.label ?? 'the first stage'}. Anyone already further along stays where they are.`), el('label', { className: 'check' }, also, el('span', {}, 'Also create a linked Opportunity card'))], 'Push to pipeline', async () => {
    const result = await api(`/api/lists/${listId}/push-to-pipeline`, 'POST', { contact_ids: ids, create_opportunity: also.checked });
    refresh('contacts', 'deals', 'accounts', 'campaigns');
    toast(`Pushed ${plural(result.pushed, 'person', 'people')}${also.checked ? ` and created ${plural(result.opportunities, 'opportunity', 'opportunities')}` : ''}${result.blocked ? `. ${result.blocked} left out: Do not contact` : ''}`);
  });
}

// Marks or unmarks a person. Undoing a request to stop asks first.
export async function setDoNotContact(row, on) {
  const run = async () => {
    await api(`/api/contacts/${row.id}/do-not-contact`, 'POST', { on });
    refresh('contacts', 'deals');
    toast(on ? `${row.name} is marked Do not contact` : `${row.name} can be contacted again`, on ? { action: { label: 'Undo', run: () => setDoNotContact(row, false) } } : {});
  };
  if (!on && row.do_not_contact) return ask(`Contact ${row.name} again`, [text(`${stopText(row)} Remove the mark only if that has changed.`)], 'Remove the mark', run);
  try { await run(); return true; } catch (error) { toast(`Not saved. ${error.message}`, { error: true }); return false; }
}

// Logs a reply or a bounce for the person, or for the person on an opportunity.
export function logAnswer(object, row, type) {
  const reply = type === 'email_received';
  const today = dayKey(new Date());
  const date = el('input', { type: 'date', required: true, value: today, max: today, min: '2000-01-01' });
  const summary = el('textarea', { rows: 3, maxLength: 255, required: reply });
  const link = el('input', { type: 'url', maxLength: 2000, pattern: 'https://.+', placeholder: 'https://outlook.office.com/...' });
  const stop = el('input', { type: 'checkbox' });
  return ask(reply ? 'Log a reply' : 'Log a bounce', [labelled('Date', date), labelled(reply ? 'Short summary, up to 255 characters' : 'Note (optional)', summary), labelled('Link to the email in Outlook (optional)', link),
    reply ? el('label', { className: 'check' }, stop, el('span', {}, 'They asked me to stop. Mark them Do not contact.')) : text('This marks the address Do not contact. Correcting the email address later clears it.')], reply ? 'Log reply' : 'Log bounce', async () => {
    // Noon keeps the same calendar day wherever it is read.
    const occurred_at = date.value === dayKey(new Date()) ? undefined : new Date(`${date.value}T12:00`).toISOString();
    await api('/api/activities', 'POST', { on: object.collection.name, id: row.id, type, body: summary.value, occurred_at, web_link: link.value.trim(), ...(reply && { do_not_contact: stop.checked }) });
    refresh('contacts', 'deals', 'campaigns');
    toast(!reply || stop.checked ? 'Logged, and marked Do not contact' : 'Logged on the timeline');
  });
}

// Builds a link whose visits and briefs are credited to this campaign.
export async function taggedLink(row) {
  let found;
  try { found = await api(`/api/campaigns/${row.id}/link`); } catch (error) { toast(`Could not make a link. ${error.message}`, { error: true }); return false; }
  const select = (list, value) => { const node = el('select', {}, ...list.map((item) => new Option(item.label ?? item, item.path ?? item))); if (value) node.value = value; return node; };
  const page = select(found.pages);
  const source = select(found.sources, found.utm_source);
  const medium = select(found.mediums, found.utm_medium);
  const tag = el('input', { value: found.utm_campaign, maxLength: 80, required: true });
  const sure = el('input', { type: 'checkbox' });
  const warning = el('label', { className: 'check' }, sure, el('span', {}, 'A link with the old tag was already copied. Changing it splits this campaign\u2019s results in two. Change it anyway.'));
  const link = el('textarea', { rows: 3, readOnly: true, ariaLabel: 'Tagged link' });
  const typed = () => (tag.value.trim() === found.utm_campaign ? found.utm_campaign : tag.value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9_]+/g, '-').slice(0, 80).replace(/^[-_]+|[-_]+$/g, ''));
  const draw = () => {
    link.value = `${found.site}${page.value}?${new URLSearchParams({ utm_source: source.value, utm_medium: medium.value, utm_campaign: typed() })}`;
    warning.hidden = !found.shared || typed() === found.utm_campaign;
    sure.required = !warning.hidden;
  };
  for (const node of [page, source, medium, tag]) node.addEventListener('input', draw);
  draw();
  return ask('Copy tagged link', [labelled('Page', page), labelled('Source', source), labelled('Medium', medium), labelled('Campaign tag', tag), warning, labelled('Link', link), text('Sources and mediums are edited in CRM Settings, Stages and dropdowns.')], 'Copy link', async () => {
    const { url, item } = await api(`/api/campaigns/${row.id}/link`, 'POST', { page: page.value, utm_source: source.value, utm_medium: medium.value, utm_campaign: typed(), change_tag: sure.checked });
    Object.assign(found, { utm_campaign: item.utm_campaign, shared: true });
    tag.value = item.utm_campaign;
    draw();
    link.value = url;
    refresh('campaigns');
    try { await navigator.clipboard.writeText(url); } catch { link.select(); throw new Error('The link is ready, but your browser did not let it be copied. Copy it from the box above.'); }
    toast('Link copied');
  });
}

export async function cloneCampaign(row) {
  try {
    const { item } = await api(`/api/campaigns/${row.id}/clone`, 'POST', {});
    await collections.campaigns.load({ again: true });
    location.hash = `#crm/campaigns/${item.id}`;
    toast(`Duplicated ${row.name} as a draft`);
  } catch (error) { toast(`Could not duplicate the campaign. ${error.message}`, { error: true }); }
}

export async function syncOutlook() {
  try {
    const { stored } = await api('/api/integrations/outlook/sync', 'POST', {});
    refresh('contacts', 'deals', 'campaigns');
    toast(`Synced ${plural(stored, 'email', 'emails')}`);
  } catch (error) { toast(error.message, { error: true, action: { label: 'Open CRM settings', run: () => { location.hash = '#crm/settings'; } } }); }
}
