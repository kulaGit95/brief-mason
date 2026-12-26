// Shared by the brief form on /connect and the Cloudflare function that validates it.
export const opportunityTypes = ['Federal', 'SLED (state, local, education)', 'Registration', 'Full lifecycle'];
export const limits = { name: 120, organization: 160, email: 200, timeline: 160, notes: 4000 };
// Promised on /privacy and beside the form. Stored briefs delete themselves after this.
export const retentionMonths = 6;
