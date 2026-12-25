// The four service pillars. Used by the homepage, the footer and the JSON-LD.
export interface Pillar {
  id: string;
  title: string;
  note: string;
  href: string;
  link: string;
  items: [string, string][];
}

export const pillars: Pillar[] = [
  {
    id: 'pillar-readiness', title: 'Readiness and registrations', note: 'Be eligible, findable and clear about what you sell.',
    href: '/services#readiness', link: 'How readiness works',
    items: [
      ['Business and portal registrations', 'SAM.gov for Federal work, plus the state, local and education portals where your buyers post.'],
      ['NAICS and NIGP alignment', 'Codes matched to what you deliver, so the right solicitations reach you.'],
      ['Capability positioning', 'A capability statement that speaks to a buyer’s needs.'],
    ],
  },
  {
    id: 'pillar-guidance', title: 'Set-aside and vehicle guidance', note: 'Know which routes are open to you before you invest in one.',
    href: '/services#vehicles', link: 'What our guidance covers',
    items: [
      ['Set-aside pathways', 'Which small-business programs may fit, who decides, and what they will ask for.'],
      ['Application preparation', 'Documents gathered and organized for you to review and submit.'],
      ['Schedules and vehicles', 'Whether a GSA Schedule, state contract or cooperative agreement suits how your buyers purchase.'],
    ],
  },
  {
    id: 'pillar-win', title: 'Win and capture', note: 'Choose well, then answer everything they will score.',
    href: '/services#assessment', link: 'How we run a bid',
    items: [
      ['Opportunity assessment', 'Bid/no-bid qualification before your team commits its time.'],
      ['Capture strategy', 'Buyer priorities, likely competitors and the themes that set you apart.'],
      ['RFP and grant writing', 'Technical, management and narrative sections drafted from interviews with your experts.'],
      ['Compliance matrices', 'Every instruction traced to a page, and updated with each amendment.'],
    ],
  },
  {
    id: 'pillar-deliver', title: 'Deliver and grow', note: 'Stay covered from submission to the first day of work.',
    href: '/services#after-award', link: 'What happens after submission',
    items: [
      ['Post-submission support', 'Q&A responses, best and final offers, and preparation for oral presentations.'],
      ['Contract administration handoff', 'Obligations, dates and deliverables passed to the people who will run the contract.'],
      ['Staffing coordination', 'Cleared and technical roles mapped to the contract, and coordinated with your recruiters and partners.'],
    ],
  },
];
