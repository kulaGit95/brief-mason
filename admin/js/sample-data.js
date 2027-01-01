// PLACEHOLDER DATA for previewing RFPs, which have no table until Module 03. It loads
// only after "Show sample data", is never sent to the server, and is invented.
const from = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return date; };
const on = (days) => { const d = from(days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const stamp = (days) => ({ created_at: from(days).toISOString(), updated_at: from(Math.min(0, days + 3)).toISOString() });
const A = 'sample.admin@example.com';
const B = 'sample.writer@example.com';
const number = (rows) => rows.map((row, i) => ({ id: i + 1, ...row }));

export const SAMPLE = {
  rfps: number([
    { name: 'Sample road resurfacing', agency: 'Sample County', solicitation: 'SAMPLE-001', stage: 'In-Progress', due_date: on(5), value: 420000, owner_email: A, ...stamp(-14) },
    { name: 'Sample custodial services', agency: 'Sample School District', solicitation: 'SAMPLE-002', stage: 'Review', due_date: on(12), value: 185000, owner_email: B, ...stamp(-6) },
    { name: 'Sample help desk support', agency: 'Sample State Agency', solicitation: 'SAMPLE-003', stage: 'Submitted', due_date: on(-4), value: 960000, owner_email: A, ...stamp(-33) },
    { name: 'Sample nurse staffing', agency: 'Sample City Hospital', solicitation: 'SAMPLE-004', stage: 'On Hold', due_date: on(-1), value: 310000, owner_email: B, ...stamp(-20) },
    { name: 'Sample guard services', agency: 'Sample Port Authority', solicitation: 'SAMPLE-005', stage: 'Won', due_date: on(-45), value: 540000, owner_email: A, ...stamp(-90) },
    { name: 'Sample fleet repair', agency: 'Sample County', solicitation: 'SAMPLE-006', stage: 'Lost', due_date: on(-38), value: 220000, owner_email: '', ...stamp(-80) },
  ]),
};
