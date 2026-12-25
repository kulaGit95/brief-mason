// The seven stages of a bid, in order. Used by the homepage hero and stepper,
// the services page, the footer and the JSON-LD service list.
export interface Stage {
  id: string;
  /** One or two words, for tight spaces. */
  short: string;
  title: string;
  detail: string;
  weDo: string[];
  /** The one-line answer to "what do I get?" */
  get: string;
  receive: string[];
  need: string;
  /** Marketing copy for the homepage "How we do it" section only. The fields
      above are the plain-language version used on /services. */
  pitch: { headline: string; summary: string; weDo: string[]; get: string };
  /** The main document from this stage, and what each part of it covers. */
  document: { title: string; rows: [string, string][] };
}

export const stages: Stage[] = [
  {
    id: 'readiness',
    short: 'Readiness',
    title: 'Market and registration readiness',
    detail: 'A missing or lapsed registration can rule you out before anyone reads the bid. We set up the accounts, match your services to the codes buyers search by, and position what you do in terms they recognize.',
    weDo: ['Set up SAM.gov, state and local vendor accounts', 'Align NAICS and NIGP codes with what you sell', 'Write your capability positioning'],
    get: 'Active registrations and a bid-ready profile.',
    receive: ['Active accounts, held in your name', 'A register of logins, owners and renewal dates', 'A capability statement ready to send to buyers'],
    need: 'Legal, tax and banking details, and someone authorized to certify them.',
    pitch: {
      headline: 'Built to bid before the RFP drops',
      summary: 'Too many teams lose weeks scrambling for portal access after a solicitation hits the street. We eliminate the administrative bottleneck upfront so you enter every window eligible and ready to compete.',
      weDo: ['Clear SAM.gov and state/local portal hurdles before deadlines tighten', 'Align NAICS/NIGP codes to where real buyer budgets sit', 'Shape capability positioning that signals immediate credibility'],
      get: 'A fully registered, bid-ready market profile.',
    },
    document: { title: 'Registration register', rows: [['Accounts', 'Every portal you are registered on'], ['Status', 'Active, pending or lapsed'], ['Renewals', 'Dates and who is responsible'], ['Codes', 'NAICS and NIGP, by service']] },
  },
  {
    id: 'assessment',
    short: 'Assessment',
    title: 'Opportunity assessment',
    detail: 'The cheapest bid to lose is the one you never write. We track relevant Federal and SLED solicitations, work through the amendments, and score each opportunity before you commit your team.',
    weDo: ['Track solicitations across the portals that matter to you', 'Read and summarize every amendment', 'Run a structured go/no-go evaluation'],
    get: 'A clear bid/no-bid brief with risk and deadline flags.',
    receive: ['A recommendation, with the reasons behind it', 'Risks, mandatory requirements and disqualifiers', 'Key dates, from questions due to submission'],
    need: 'What you sell, where you can deliver, and the contracts you have performed.',
    pitch: {
      headline: 'Pursue the bids worth winning',
      summary: 'Chasing every RFP drains your best people and stalls growth. We cut through dense solicitations and amendments quickly so you commit resources only where your odds justify the effort.',
      weDo: ['Surface qualified Federal and SLED opportunities early', 'Flag hidden disqualifiers, tight turnarounds, and amendment shifts', 'Deliver sharp go/no-go recommendations backed by solicitation reality'],
      get: 'Decisive bid clarity without the guesswork.',
    },
    document: { title: 'Bid/no-bid brief', rows: [['Recommendation', 'Bid or no-bid, with reasons'], ['Fit', 'Scope, size and past work'], ['Risk flags', 'Gaps and mandatory terms'], ['Deadlines', 'Questions, site visits, due date']] },
  },
  {
    id: 'strategy',
    short: 'Win strategy',
    title: 'Capture and win strategy',
    detail: 'Evaluators compare. Before drafting starts we work out what this buyer cares about, who else is likely to bid, and the few points that should decide it in your favor.',
    weDo: ['Map the buyer’s priorities and pain points', 'Research the incumbent and likely competitors', 'Settle differentiators and win themes with you'],
    get: 'A concise win strategy and outline blueprint.',
    receive: ['Win themes, each tied to evidence you can show', 'A competitor and incumbent summary', 'An outline blueprint for the response'],
    need: 'An hour or two with the people who know the buyer and the work.',
    pitch: {
      headline: 'Shape the narrative before writing begins',
      summary: 'Compliant proposals tie; strategic proposals win. Before a single page is drafted, we lock onto what evaluators actually reward and position your team as the obvious low-risk choice.',
      weDo: ['Decode buyer priorities, evaluation weights, and competitive pressure', 'Define differentiated win themes that run through every section', 'Blueprint an outline built specifically around scoring criteria'],
      get: 'A sharper story than the incumbents.',
    },
    document: { title: 'Win strategy', rows: [['Buyer', 'Priorities and concerns'], ['Competition', 'Incumbent and likely bidders'], ['Win themes', 'Your strongest points'], ['Evidence', 'Proof behind each theme']] },
  },
  {
    id: 'planning',
    short: 'Planning',
    title: 'Proposal planning and kickoff',
    detail: 'We take the solicitation apart line by line, so every instruction and scoring rule has an owner, a date and a place in the outline. On Federal bids that usually means Sections L and M; on SLED bids, the buyer’s own scoring rules.',
    weDo: ['Build the compliance matrix', 'Assign writing tasks and set the schedule', 'Annotate the outline against the scoring criteria'],
    get: 'A tracked compliance matrix and submission calendar.',
    receive: ['A compliance matrix, updated with each amendment', 'An annotated outline', 'A calendar of drafts, reviews and sign-offs'],
    need: 'A named contact, and your subject experts at the kickoff.',
    pitch: {
      headline: 'Zero chaos between kickoff and deadline',
      summary: 'Complex bids derail when requirements live in five different inboxes. We establish the operating rhythm, ownership, and compliance backbone that keeps your SMEs focused and schedules intact.',
      weDo: ['Map every solicitation requirement into a single live compliance matrix', 'Assign clear section ownership with realistic review checkpoints', 'Anchor the team to a reverse-engineered submission calendar'],
      get: 'One source of truth from day one.',
    },
    document: { title: 'Compliance matrix', rows: [['Instruction', 'What the buyer asks for'], ['Scoring rule', 'How it will be evaluated'], ['Response', 'Volume, section and page'], ['Owner', 'Who drafts it, and by when']] },
  },
  {
    id: 'drafting',
    short: 'Drafting',
    title: 'Drafting and visual production',
    detail: 'Your experts know the work. We interview them, then write it so an evaluator can find the answer, score it and move on. Graphics are there to explain, not to decorate.',
    weDo: ['Write the technical and management volumes', 'Prepare the executive summary, resumes and past performance', 'Design clear diagrams, tables and page layouts'],
    get: 'Complete, professionally formatted draft volumes.',
    receive: ['Technical and management volumes', 'Executive summary, resumes and past performance', 'Finished graphics in the required format'],
    need: 'A few hours of interviews, and comments on each draft.',
    pitch: {
      headline: 'Technical depth that reads like an executive pitch',
      summary: 'Evaluators skim hundreds of pages under fatigue. We translate your team’s real expertise into crisp, persuasive, easy-to-score volumes backed by clean visuals that prove comprehension on sight.',
      weDo: ['Draft authoritative executive summaries, technical, and management volumes', 'Tailor resumes and past performance to mirror evaluation language', 'Design clean architectural diagrams and callouts that hold attention'],
      get: 'Evaluator-ready volumes built to score.',
    },
    document: { title: 'Draft volumes', rows: [['Executive summary', 'The case for choosing you'], ['Technical', 'How you will do the work'], ['Management', 'People, plan and controls'], ['Past performance', 'Relevant work and references']] },
  },
  {
    id: 'review',
    short: 'Review and submit',
    title: 'Structured quality reviews and submission',
    detail: 'The draft goes through separate reviews for compliance, for scoring strength and for executive readiness. Then we check that the pricing and the narrative agree, and submit with time to spare.',
    weDo: ['Run compliance, editorial and executive reviews', 'Align the pricing volume with the technical approach', 'Assemble, upload and confirm before the deadline'],
    get: 'A fully verified, submission-ready package and submission confirmation.',
    receive: ['Review comments, and how each was resolved', 'The final package, checked against the matrix', 'Proof of submission'],
    need: 'Final pricing, signatures and approval to submit.',
    pitch: {
      headline: 'Pressure-tested before it hits the portal',
      summary: 'A single missed requirement can erase months of work. We run disciplined quality gates, tighten every claim against the rubric, and execute final packaging well ahead of portal cutoffs.',
      weDo: ['Stress-test compliance, clarity, and voice across structured review cycles', 'Reconcile technical promises directly with pricing assumptions', 'Package, verify, and submit cleanly—with buffer time intact'],
      get: 'Total confidence when you press submit.',
    },
    document: { title: 'Submission check', rows: [['Compliance', 'Each requirement answered'], ['Format', 'Page limits, fonts and files'], ['Pricing', 'Consistent with the narrative'], ['Receipt', 'Proof the buyer has it']] },
  },
  {
    id: 'award',
    short: 'Contract award',
    title: 'Post-submission and contract award',
    detail: 'Submitting is not the end. Buyers ask questions, call presentations and request revised offers, often with only days to respond. We stay on the bid until the contract is signed, or until you have learned why it was not.',
    weDo: ['Answer clarifications and update best and final offers', 'Prepare your team for oral presentations', 'Support award paperwork, signing and debriefs'],
    get: 'Ongoing response coverage through contract execution.',
    receive: ['Clarification and BAFO responses', 'Presentation materials and rehearsal', 'A debrief review, or a contract ready to sign'],
    need: 'An authorized signatory, and legal advice from your own counsel.',
    pitch: {
      headline: 'Steady hands through the final mile',
      summary: 'Submission opens the most time-sensitive stretch of the bid. When clarifications, orals, or a BAFO land with days to respond, we keep your answers fast, consistent, and aligned with what you proposed.',
      weDo: ['Turn clarifications and BAFO revisions around on the buyer’s clock', 'Prepare your presenters for the questions evaluators will press', 'Carry award paperwork through signing, and turn every debrief into leverage'],
      get: 'Coverage that holds until the contract is signed.',
    },
    document: { title: 'Post-submission log', rows: [['Questions', 'Buyer requests and replies'], ['Presentations', 'Materials and rehearsal notes'], ['Revised offers', 'What changed, and why'], ['Award', 'Documents through signing']] },
  },
];
