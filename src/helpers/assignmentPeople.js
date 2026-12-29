// The three people on a lead or job the Business Owner can reassign, and the
// plain logic around it (who to offer, what is missing, how the history reads).
// Mirrors prestige-be's modules/opportunity/service/assignmentPeople.js.

import { ROLE_HINTS, userRoles } from "@/constants/roles";

export const PEOPLE = [
  { role: "salesperson", label: "Salesperson", field: "salespersonId", hint: "sales" },
  { role: "estimator", label: "Estimator", field: "estimatorId", hint: "estimator" },
  { role: "coordinator", label: "Operations coordinator", field: "operationalCoordinatorId", hint: "siteOps" },
];

export const personFor = (role) => PEOPLE.find((p) => p.role === role) ?? PEOPLE[0];

/** Who holds a place on the job right now, as an id (or null). */
export const holderId = (opp, role) => opp?.[personFor(role).field] ?? null;

/** "Salesperson", "Salesperson and Estimator", "Salesperson, Estimator and Operations coordinator". */
export function joinLabels(roles = []) {
  const labels = roles.map((role) => personFor(role).label);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** Ids of the people who normally hold any of the chosen kinds of role — the ones worth suggesting first. */
export function suggestedIds(activeUsers = [], roles = []) {
  const codes = new Set(roles.flatMap((role) => ROLE_HINTS[personFor(role).hint] || []));
  return new Set(activeUsers.filter((u) => userRoles(u).some((c) => codes.has(c))).map((u) => u.id));
}

/**
 * The list the owner picks the new person from: suggested people first, then
 * everyone else, each group by name, narrowed by what was typed (name or title).
 */
export function candidateGroups(activeUsers = [], roles = [], query = "") {
  const term = String(query || "").trim().toLowerCase();
  const suggested = suggestedIds(activeUsers, roles);
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  const shown = term ? activeUsers.filter((u) => `${u.name} ${u.title ?? ""}`.toLowerCase().includes(term)) : activeUsers;
  return {
    suggested: shown.filter((u) => suggested.has(u.id)).sort(byName),
    others: shown.filter((u) => !suggested.has(u.id)).sort(byName),
  };
}

/** Of the chosen places, the ones that actually change hands — a place the new person already holds stays as it is. */
export const rolesToMove = (opp, roles = [], userId) =>
  roles.filter((role) => String(holderId(opp, role) ?? "") !== String(userId ?? ""));

/** What is still missing before the form can be sent: { roles?, userId?, reason? } — empty when ready. */
export function reassignProblems({ roles = [], userId, reason }, opp = null) {
  const problems = {};
  if (!roles.length) problems.roles = "Choose who to replace.";
  if (!userId) problems.userId = "Pick the new person.";
  else if (roles.length && opp && !rolesToMove(opp, roles, userId).length) problems.userId = "They already hold all of these. Pick someone else.";
  if (!String(reason ?? "").trim()) problems.reason = "Say why — it is kept in the job's history.";
  else if (String(reason).trim().length > 2000) problems.reason = "Keep the reason under 2000 characters.";
  return problems;
}

/** One line of the history, e.g. "Estimator moved from Ana to Raj". Rows from before roles were kept are the salesperson's. */
export function historyLine(entry) {
  const label = personFor(entry?.role || "salesperson").label;
  const from = entry?.from?.name ?? "someone";
  const to = entry?.to?.name ?? "someone";
  if (entry?.kind === "reassigned") return `${label} moved from ${from} to ${to}`;
  if (entry?.kind === "unassigned") return `${label} taken off ${from}`;
  return `${label} set to ${to}`;
}

/** Quick reasons offered above the note; the note itself is always required. */
export const QUICK_REASONS = ["On leave", "Off sick", "Too much on their plate", "No longer with the business"];
