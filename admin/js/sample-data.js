// PLACEHOLDER DATA for previewing screens whose tables do not exist yet. It loads
// only after "Show sample data", is never sent to the server, and is invented.
const from = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return date; };
const on = (days) => { const d = from(days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const stamp = (days) => ({ created_at: from(days).toISOString(), updated_at: from(Math.min(0, days + 3)).toISOString() });
const A = 'sample.admin@example.com';
const B = 'sample.writer@example.com';
const number = (rows) => rows.map((row, i) => ({ id: i + 1, ...row }));

export const SAMPLE = {
  companies: number([
    { name: 'Sample Paving Co.', domain: 'paving.example.com', account_type: 'Customer', industry: 'Civil works', owner_email: A, linkedin: '', ...stamp(-64) },
    { name: 'Sample Janitorial Group', domain: 'janitorial.example.com', account_type: 'Prospect', industry: 'Facilities', owner_email: B, linkedin: '', ...stamp(-41) },
    { name: 'Sample IT Partners', domain: 'it.example.com', account_type: 'Partner', industry: 'IT services', owner_email: A, linkedin: '', ...stamp(-30) },
    { name: 'Sample Medical Staffing', domain: 'staffing.example.com', account_type: 'Prospect', industry: 'Healthcare', owner_email: '', linkedin: '', ...stamp(-12) },
    { name: 'Sample Security Services', domain: '', account_type: 'Prospect', industry: '', owner_email: '', linkedin: '', ...stamp(-3) },
  ]),
  rfps: number([
    { name: 'Sample road resurfacing', agency: 'Sample County', solicitation: 'SAMPLE-001', stage: 'In-Progress', due_date: on(5), value: 420000, owner_email: A, ...stamp(-14) },
    { name: 'Sample custodial services', agency: 'Sample School District', solicitation: 'SAMPLE-002', stage: 'Review', due_date: on(12), value: 185000, owner_email: B, ...stamp(-6) },
    { name: 'Sample help desk support', agency: 'Sample State Agency', solicitation: 'SAMPLE-003', stage: 'Submitted', due_date: on(-4), value: 960000, owner_email: A, ...stamp(-33) },
    { name: 'Sample nurse staffing', agency: 'Sample City Hospital', solicitation: 'SAMPLE-004', stage: 'On Hold', due_date: on(-1), value: 310000, owner_email: B, ...stamp(-20) },
    { name: 'Sample guard services', agency: 'Sample Port Authority', solicitation: 'SAMPLE-005', stage: 'Won', due_date: on(-45), value: 540000, owner_email: A, ...stamp(-90) },
    { name: 'Sample fleet repair', agency: 'Sample County', solicitation: 'SAMPLE-006', stage: 'Lost', due_date: on(-38), value: 220000, owner_email: '', ...stamp(-80) },
  ]),
  tasks: number([
    { name: 'Draft the compliance matrix', status: 'Doing', due_date: on(1), owner_email: A, related: 'rfps/1', ...stamp(-3) },
    { name: 'Request past performance forms', status: 'To do', due_date: on(-1), owner_email: B, related: 'rfps/1', ...stamp(-4) },
    { name: 'Confirm the site visit', status: 'To do', due_date: on(4), owner_email: B, related: 'rfps/2', ...stamp(-2) },
    { name: 'Send the kickoff agenda', status: 'Done', due_date: on(-6), owner_email: A, related: 'companies/1', ...stamp(-9) },
  ]),
  notes: number([
    { name: 'Kickoff call', body: 'Wants two color-team reviews before submission.', owner_email: A, related: 'companies/1', ...stamp(-8) },
    { name: 'Page limit', body: 'Technical volume is capped at 25 pages.', owner_email: B, related: 'rfps/1', ...stamp(-2) },
  ]),
  campaigns: number([
    { name: 'Sample facilities outreach', channel: 'Cold Email', status: 'Active', target_list: 'Sample facilities firms', utm_campaign: 'sample-facilities', start_date: on(-10), end_date: on(20), owner_email: A, ...stamp(-12) },
    { name: 'Sample teaming invitations', channel: 'Teaming Outreach', status: 'Draft', target_list: 'Sample IT primes', utm_campaign: '', start_date: on(9), end_date: '', owner_email: B, ...stamp(-4) },
    { name: 'Sample LinkedIn introductions', channel: 'LinkedIn', status: 'Completed', target_list: 'Sample facilities firms', utm_campaign: 'sample-linkedin', start_date: on(-60), end_date: on(-30), owner_email: A, ...stamp(-62) },
  ]),
  lists: number([
    { name: 'Sample facilities firms', criteria: 'Under 100 staff, public-sector work in the last year', source: 'Claude hunting', members: 48, ...stamp(-15) },
    { name: 'Sample IT primes', criteria: 'Hold a state IT schedule', source: 'CSV import', members: 21, ...stamp(-7) },
    { name: 'Sample renewals', criteria: '', source: 'Manual', members: 0, ...stamp(-1) },
  ]),
};
