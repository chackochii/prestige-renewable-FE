// The pipeline stages, matching prestige-be (Opportunity.stage) and named for
// the process chart: Leads & Marketing, Estimation, Proposals, Approvals,
// Procurement & Delivery, Construction, Close. Stage numbers are never
// reused, so 4, 8, 10 and 11 are simply absent: a client accepting the proposal
// sends the job straight to Approvals (4), and invoicing (8), referrals (10)
// and DLP/O&M (11) are worked from their own sidebar pages, not as stages.
//
// Business units may disable stages via config (enabledStages); disabled
// stages are skipped, never renumbered.

export const STAGES = [
  {
    id: 1,
    key: "lead",
    short: "Leads",
    label: "Leads & Marketing",
    description:
      "Capture the customer, site and decision-maker, then qualify the lead and assign an estimator before it moves on.",
  },
  {
    id: 2,
    key: "estimation",
    short: "Estimation",
    label: "Estimation",
    description: "Build and cost solution options, set the sell price and margin, and verify everything before a proposal is prepared.",
  },
  {
    id: 3,
    key: "proposal",
    short: "Proposal",
    label: "Proposal & negotiation",
    description:
      "Sales reviews the final quote, applies any approved discount and sends it to the client, then follows up until the client accepts (moves to Approvals), requests changes (returns to Estimation) or declines (job closed).",
  },
  {
    id: 5,
    key: "approvals",
    short: "Approvals",
    label: "Approvals",
    description: "Gather the approvals this job needs, such as council, network, finance or rebate, before it moves to Product Allocation.",
  },
  {
    id: 6,
    key: "procurement",
    short: "Product Allocation",
    label: "Product Allocation",
    description: "Purchase orders raised and delivery dates confirmed so site windows line up with what is arriving.",
  },
  {
    id: 7,
    key: "site_works",
    short: "Construction",
    label: "Construction",
    description: "Pre-start, materials, installation and commissioning sub-stages signed off on site.",
  },
  {
    id: 9,
    key: "warranty",
    short: "Close",
    label: "Close",
    description: "Final checks: paid in full and the client has their documents. Finish the job once every item is done.",
  },
];

export const FIRST_STAGE = 1;
export const LAST_STAGE = 9;

// The Lead Board holds the sales stages, Leads to Proposal. The moment the customer accepts the
// proposal the record is a job (it gets a job number) and sits on the Jobs Board, from Approvals on.
export const LEAD_BOARD_LAST_STAGE = 3;

/** The board a record at `stage` sits on: "/leads" (the Lead Board) or "/pipeline" (the Jobs Board). */
export const boardPathFor = (stage) => (Number(stage) <= LEAD_BOARD_LAST_STAGE ? "/leads" : "/pipeline");

// Where a record still at a retired stage reads as sitting: 4 was already won, so
// Approvals; 8, 10 and 11 were past Construction, so Close.
const RETIRED_TO = { 4: 5, 8: 9, 10: 9, 11: 9 };

export function stageById(id) {
  const n = RETIRED_TO[Number(id)] ?? Number(id);
  return STAGES.find((s) => s.id === n) || STAGES[0];
}

/** Stages a business unit runs, in order. */
export function enabledStagesFor(unit) {
  const enabled = Array.isArray(unit?.enabledStages) ? unit.enabledStages.map(Number) : [];
  if (!enabled.length) return STAGES;
  return STAGES.filter((s) => enabled.includes(s.id));
}

/** The next stage the unit runs after `stage`, or null at the end. */
export function nextStageFor(stage, unit) {
  const enabled = enabledStagesFor(unit).map((s) => s.id);
  return enabled.find((id) => id > Number(stage)) ?? null;
}

export const LIFECYCLES = {
  Active: { label: "Active", tone: "success" },
  Won: { label: "Won", tone: "info" },
  Lost: { label: "Lost", tone: "neutral" },
  Closed: { label: "Closed", tone: "info" },
};

export const CLOSED_LIFECYCLES = ["Won", "Lost", "Closed"];

/** The lifecycle filter the Jobs Board opens on: running jobs and finished ones, so a job stays there for tracking after it is closed. */
export const ACTIVE_AND_CLOSED = "Active,Closed";

export function lifecycleMeta(lifecycle) {
  return LIFECYCLES[lifecycle] || LIFECYCLES.Active;
}

export const QUALIFICATIONS = [
  { key: "qualified", label: "Qualified", tone: "success" },
  { key: "nurture", label: "Nurture", tone: "warning" },
  { key: "disqualified", label: "Disqualified", tone: "danger" },
];

export function qualificationMeta(key) {
  return QUALIFICATIONS.find((q) => q.key === key) || QUALIFICATIONS[1];
}

export const AU_STATES = ["NSW", "ACT", "VIC", "QLD", "SA", "WA", "TAS", "NT"];
