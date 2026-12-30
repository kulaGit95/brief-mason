// Shared by the brief form on /connect and the Cloudflare function that validates it.
export const opportunityTypes = ['Federal', 'SLED (state, local, education)', 'Registration', 'Full lifecycle'];
// Optional on the form.
export const bidVolumes = ['1–2 bids/mo (Core)', '3–4 bids/mo (Growth)', 'Full Capture', 'Not sure yet'];
export const limits = { name: 120, organization: 160, email: 200, notes: 4000 };
// Promised on /privacy and beside the form. Stored briefs delete themselves after this.
export const retentionMonths = 6;
