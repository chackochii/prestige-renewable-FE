// Opportunities (a "lead" is an opportunity at stage 1). Guarded server-side
// by the leads.* permissions.

import { apiClient, unwrap, unwrapList } from "./client";
import { sharedBlob } from "./blobCache";

/** params: { businessUnitId (required), stage?, lifecycle?, search?, page?, pageSize? } */
export async function listOpportunities(params) {
  return unwrapList(await apiClient.get("/opportunities", { params }));
}

/**
 * The Home page's figures, counted across every record.
 * params: { businessUnitId, closedSince, idleDays } → { counts, mine, activity, attention }
 */
export async function getHomeSummary(params) {
  return unwrap(await apiClient.get("/opportunities/summary", { params }));
}

export async function getOpportunity(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}`));
}

/** body: lead fields + businessUnitId */
export async function createLead(body) {
  return unwrap(await apiClient.post("/opportunities", body));
}

/** body: lead fields (all optional) and, optionally, lifecycle */
export async function updateLead(id, body) {
  return unwrap(await apiClient.patch(`/opportunities/${id}`, body));
}

/** Moves to the next stage the unit runs; stage gates apply server-side. */
/** body: optional - { conditionsReviewed } when sending a job on from approvals. */
export async function advanceOpportunity(id, body = undefined) {
  return unwrap(await apiClient.post(`/opportunities/${id}/advance`, body));
}

/**
 * Estimation sends its saved quote on to proposal: the stage-2 advance with a
 * note to sales. body: { quoteVersionId?, note? } → the opportunity, moved on.
 */
export async function handOverToProposal(id, body = {}) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/handover`, body));
}

/** Only records still at stage 1 can be removed. */
export async function deleteLead(id) {
  await apiClient.delete(`/opportunities/${id}`);
}

/** Manually added job-history entries for an opportunity, newest first. */
export async function listOpportunityHistory(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}/history`));
}

/** body: { note } */
export async function addOpportunityHistory(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/history`, body));
}

/** Client meeting / site visit log for a lead, newest first. */
export async function listOpportunityMeetings(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}/meetings`));
}

/** body: { attendees, outcome, nextStep } */
export async function addOpportunityMeeting(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/meetings`, body));
}

/** Site photos and sketches attached to a lead. */
export async function listOpportunityAttachments(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}/attachments`));
}

/** category: "photo" | "sketch" | "bill" | "client_document" */
export async function uploadOpportunityAttachment(id, category, file) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("category", category);
  return unwrap(
    await apiClient.post(`/opportunities/${id}/attachments`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      // A scanned PDF can be 10 MB; on a slow connection that takes longer than the usual 30 seconds.
      timeout: 120000,
    }),
  );
}

// ---- Lead Module assignment endpoints ---------------------------------
// One dedicated endpoint per role-assignment action, rather than folding
// these fields into the generic PATCH — each is a discrete "assign X" event
// prestige-be can validate, audit and (later) notify on independently.

/** body: { salespersonId: number|null, reason? } — reason required when leaving it unassigned. */
export async function assignSalesperson(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/assign-salesperson`, body));
}

/** body: { estimatorId } */
export async function assignEstimator(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/assign-estimator`, body));
}

/** body: { operationalCoordinatorId } */
export async function assignCoordinator(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/assign-coordinator`, body));
}

/**
 * The Business Owner moves a job to someone else (leads.reassign).
 * body: { role: "salesperson" | "estimator" | "coordinator", userId, reason } — the reason is kept in the job's history.
 */
export async function reassignPerson(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/reassign`, body));
}

/** → { current, people: { salesperson|estimator|coordinator: { user, assignedAt } }, locked, history: [{ role, kind, from, to, by, reason, at }] } */
export async function fetchAssignments(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}/assignments`));
}

/** Tells prestige-be to notify whoever holds the Business Owner role about this lead. */
export async function notifyBusinessOwner(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/notify-owner`));
}

// ---- Estimation stage (2) workflow ------------------------------------
// One dedicated endpoint per gate, same reasoning as the assignment
// endpoints above — each is a discrete, auditable step prestige-be can
// validate and notify on independently, rather than a generic PATCH.
//
// Guarded by estimation.update, not leads.* — an Estimator should be able
// to work this stage without also being able to edit the lead pack (stage
// 1), which is what leads.update controls. The one exception is
// assign-coordinator above: it's shared with the Lead module's own
// coordinator picker, so it should accept either leads.update or
// estimation.update.

/** body: { received: boolean, checklistKeys?: string[], reason?: string } — reason required when received is false. */
export async function submitEstimationRequirements(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/requirements`, body));
}

/** body: { needed: boolean } */
export async function submitEstimationClientInfo(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/client-info`, body));
}

/**
 * body: { checklistValues: Record<string, string>, preSiteInspectionRequired: boolean,
 *         siteVisitAssigneeId?: number|null, siteVisitCompleted?: boolean }
 */
export async function submitEstimatorChecklist(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/checklist`, body));
}

/**
 * Estimation collecting an optional lead input the client had to supply.
 * body: { input } — a partial estimationInput, merged server-side. Guarded by
 * estimation.update: it is the estimator's work, not the lead pack.
 */
export async function collectEstimationInputs(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/collected-inputs`, body));
}

/**
 * The estimation-side gate: the estimator has reviewed what sales supplied and
 * confirms BOQ preparation can start. Returning it to sales instead goes
 * through submitEstimationRequirements({ received: false, reason }).
 */
export async function acceptEstimationInputs(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/accept-inputs`));
}

/**
 * Tells the assigned estimator the lead pack changed under them.
 * body: { summary? } — sent after a save that edits a lead already handed over.
 */
export async function notifyEstimator(id, body = {}) {
  return unwrap(await apiClient.post(`/opportunities/${id}/notify-estimator`, body));
}

/** The estimator clearing the "lead details changed" notice on their screen. */
export async function acknowledgeLeadChange(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/estimation/acknowledge-lead-change`));
}

/** Tells prestige-be to notify whoever holds the Sales Manager role about this lead. */
export async function notifySalesManager(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/notify-sales-manager`));
}

/** Tells prestige-be to notify whoever holds the Operations Coordinator role about this lead. */
export async function notifyOperationsCoordinator(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/notify-operations-coordinator`));
}

// ---- Quote (Create Quote / Quote Builder) ------------------------------
// A nested sub-resource, same pattern as history/meetings/attachments —
// fetched and stored separately from the opportunity, not embedded.
// Guarded by estimation.update, same reasoning as the estimation workflow
// endpoints above.

/** Returns the quote for this opportunity, or null if one hasn't been created yet. */
export async function getOpportunityQuote(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}/quote`));
}

/** Creates the quote — server assigns quoteNumber and prefills customer/estimator/date. */
export async function createOpportunityQuote(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote`));
}

/** body: { project?, projectType?, projectTypeOther?, quoteDate?, taxTreatment?, gstRatePct? } */
export async function updateOpportunityQuote(id, body) {
  return unwrap(await apiClient.patch(`/opportunities/${id}/quote`, body));
}

/** body: { itemKey, itemName, brand, unit, quantity, unitPrice, discountPct } */
export async function addQuoteItem(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/items`, body));
}

export async function updateQuoteItem(id, itemId, body) {
  return unwrap(await apiClient.patch(`/opportunities/${id}/quote/items/${itemId}`, body));
}

export async function deleteQuoteItem(id, itemId) {
  await apiClient.delete(`/opportunities/${id}/quote/items/${itemId}`);
}

/** body: { costType, calcType: "fixed"|"percentage", value, description } */
export async function addQuoteCost(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/costs`, body));
}

export async function updateQuoteCost(id, costId, body) {
  return unwrap(await apiClient.patch(`/opportunities/${id}/quote/costs/${costId}`, body));
}

export async function deleteQuoteCost(id, costId) {
  await apiClient.delete(`/opportunities/${id}/quote/costs/${costId}`);
}

// ---- Quote versions ------------------------------------------------------
// A generated version is a frozen snapshot of the quote (see
// helpers/invoice.js#invoiceSnapshot). The PDF is rebuilt from that snapshot
// on view/download, so nothing needs storing but the snapshot itself.
//
// The quote is a draft until it is generated, then locked (status
// "generated", the write endpoints answer 409); a new quote makes it a
// pre-filled draft again.

/** Generated quote versions for this opportunity, newest first. */
export async function listQuoteVersions(id) {
  return unwrap(await apiClient.get(`/opportunities/${id}/quote/versions`));
}

/**
 * Generates the quote. body: { quoteNumber, version, grandTotal, snapshot } —
 * the server owns the version number (ours is a hint, so two people
 * generating at once can't collide) and fills in createdAt and
 * createdByName. Returns the version with the now-locked quote as `quote`.
 * A draft unchanged from the newest version is locked back onto it.
 */
export async function createQuoteVersion(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/versions`, body));
}

/**
 * Saves a quote PDF already on the job (uploaded as an attachment) as the next
 * version, to be sent as it is. body: { documentId, grandTotal (incl. GST),
 * quoteNumber? } → the version. The draft quote is not touched.
 */
export async function createUploadedQuoteVersion(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/versions/upload`, body));
}

/** A document's file as a Blob (staff, signed in). */
export function fetchDocumentBlob(id, docId) {
  return sharedBlob(`${id}:${docId}`, async () => {
    const res = await apiClient.get(`/opportunities/${id}/documents/${docId}/file`, { responseType: "blob", timeout: 60000 });
    return res.data;
  });
}

/** Starts a new quote from the generated one: a draft again, pre-filled from it. */
export async function startQuoteDraft(id) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/draft`));
}

// ---- AI-assisted quote ---------------------------------------------------
// The server asks a language model for the quote's lines (items and brands
// from the catalog, quantities, costs) and prices them from the catalog.
// Nothing is saved until the estimator applies what they kept.

/**
 * body: { instructions?, bill? } → { project, projectType, summary, items,
 * costs, assumptions, checks, dropped, model, energy? }. With `bill` (a
 * reading from readAiBill) the quote is sized from the bill and `energy`
 * carries the sizing and the quoted system's savings. Slow (a model is
 * thinking): allow it well past the usual timeout.
 */
export async function suggestAiQuote(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/ai/suggest`, body, { timeout: 120000 }));
}

/**
 * A quote from an electricity bill, step one: the server has the AI read a
 * bill already on the job (uploaded as an attachment, category "bill").
 * body: { documentId } → { document: { id, filename, mime }, reading, model }.
 * Nothing is saved — the reading is checked on screen, then sent back as
 * suggestAiQuote's `bill`.
 */
export async function readAiBill(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/ai/bill`, body, { timeout: 120000 }));
}

/**
 * An external quote, step one: the server reads a PDF already on the job
 * (uploaded as an attachment, category "external_quote") into rows — no AI,
 * the PDF's own text. body: { documentId } → { document, method, meta: {
 * supplier, quoteNumber, quoteDate }, lines: [{ index, description, code,
 * quantity, unit, unitPrice, discountPct, amount, check, suggestion }],
 * totals: { subtotal, gst, total, rowsTotal }, pricesIncludeGst, warnings }.
 * Nothing is saved.
 */
export async function readExternalQuote(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/external/read`, body, { timeout: 60000 }));
}

/**
 * Step two, once the user has matched every row to a product and approved:
 * body: { mode: "replace" | "add", documentId?, supplier?, quoteNumber?,
 * items: [{ itemKey, brand, quantity, unitPrice, discountPct? }] } → the quote.
 */
export async function applyExternalQuote(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/external/apply`, body));
}

/** body: { mode: "replace" | "add", items, costs?, project?, projectType?, billDocumentId? } → the quote. */
export async function applyAiQuote(id, body) {
  return unwrap(await apiClient.post(`/opportunities/${id}/quote/ai/apply`, body));
}
