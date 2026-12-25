// The status badge on a pipeline card.
//
// Two of these matter more than the rest:
//
//   New     — a lead as it was captured and nothing more. No salesperson has
//             picked it up, so the mandatory checklist has not been opened and
//             all anyone has is the basic details.
//   Blocked — the job is sitting with somebody else. The stage is still ours,
//             but the next move is not: operations has the site visit, or
//             sales is chasing the client. The badge says so and its tooltip
//             names who it is with.
//   Re-quote — back in estimation from proposal because the customer asked
//             for changes; the estimator's screen has their message.
//
// Everything here is derived from fields the opportunity list already returns
// — same rule as helpers/waitingFor.js — so the board costs no extra request.

import { FIRST_STAGE } from "@/constants/stages";

const ESTIMATION_STAGE = 2;

/**
 * Who the job is waiting on at its current stage, as a sentence, or null when
 * nobody outside the stage owner is holding it.
 */
export function blockedOn(opp, userName) {
  if (!opp) return null;
  const stage = Number(opp.stage);
  const name = (id) => (id ? userName?.(id) : null);

  // Operations has the site visit until it comes back completed.
  if (
    stage === ESTIMATION_STAGE &&
    opp.estimationPreSiteInspectionRequired === true &&
    opp.estimationSiteVisitCompleted !== true
  ) {
    const crew = name(opp.estimationSiteVisitAssigneeId);
    if (crew) return `Assigned to ${crew} for the pre-site inspection`;
    const coordinator = name(opp.operationalCoordinatorId);
    if (coordinator) return `Assigned to ${coordinator} (operations coordinator) for the pre-site inspection`;
    return "Assigned to operations for the pre-site inspection - no coordinator yet";
  }

  // Sales is chasing the client for what estimation cannot price without.
  if (stage === ESTIMATION_STAGE && opp.estimationClientInfoNeeded === true) {
    const salesperson = name(opp.salespersonId);
    return salesperson
      ? `Assigned to ${salesperson} - waiting on client information`
      : "Assigned to sales - waiting on client information";
  }

  return null;
}

/**
 * The statuses a job can show, for the pipeline's Status filter, with the
 * stages each one can occur at (`from`–`to`, inclusive; null = no limit), so a
 * board offers only what its records can carry: New is a lead at Leads,
 * Blocked and Re-quote belong to Estimation, Closed is a finished job (offered
 * where closed jobs can be on screen — see StageBoard). Variation is not
 * offered (`offered: false`): nothing in the app sets variationPending, so it
 * always came back empty; a link that carries it still works.
 */
export const JOB_STATUS_OPTIONS = [
  { key: "closed", label: "Closed", from: null, to: null },
  { key: "new", label: "New", from: FIRST_STAGE, to: FIRST_STAGE },
  { key: "blocked", label: "Blocked", from: ESTIMATION_STAGE, to: ESTIMATION_STAGE },
  { key: "requote", label: "Re-quote", from: ESTIMATION_STAGE, to: ESTIMATION_STAGE },
  { key: "variation", label: "Variation", from: null, to: null, offered: false },
  { key: "none", label: "No status", from: null, to: null },
];

/** Whether a status option can occur in the stage range min–max (inclusive; null = open). */
export function statusFitsStages(option, min = null, max = null) {
  if (!option || option.offered === false) return false;
  const lo = option.from ?? -Infinity;
  const hi = option.to ?? Infinity;
  return (max === null || lo <= Number(max)) && (min === null || hi >= Number(min));
}

/** Who captured the lead. Falls back to the lead owner where the API sends no author. */
export function createdById(opp) {
  return opp?.createdById ?? opp?.leadOwnerId ?? null;
}

/** A lead that is still only the details it was captured with. */
export function isNewLead(opp) {
  return Number(opp?.stage) === FIRST_STAGE && !opp?.salespersonId;
}

/**
 * The one status a card shows. Blocked outranks the rest — who is holding the
 * job is the thing worth seeing from across the board.
 */
export function jobStatus(opp, { userName } = {}) {
  // A finished job stays on the Jobs Board for tracking; the badge says it is over.
  if (opp?.lifecycle === "Closed")
    return { key: "closed", label: "Closed", tone: "success", title: "This job is finished - kept here for tracking" };

  const blocked = blockedOn(opp, userName);
  if (blocked) return { key: "blocked", label: "Blocked", tone: "danger", title: blocked };

  if (opp?.requoteRequestedAt && Number(opp.stage) === ESTIMATION_STAGE)
    return {
      key: "requote",
      label: "Re-quote",
      tone: "warning",
      title: "Sent back by sales - the customer asked for changes to their proposal",
    };

  if (isNewLead(opp))
    return {
      key: "new",
      label: "New",
      tone: "info",
      title: "Captured with the basic details only - no salesperson assigned yet",
    };

  if (opp?.variationPending)
    return { key: "variation", label: "Variation", tone: "warning", title: "A variation is waiting to be checked" };

  return null;
}
