// Procurement & delivery (stage 6). See prestige-be procurementService.js.
//
// A job as the screens read it:
//   { id, number, stage, customer, site, salesperson, coordinator, enteredAt, slaDueAt,
//     boq: [line], warehouses: [{ id, name, suburb, postcode, state, rank, nearness }] (nearest the site first),
//     requests: [{ id, boqKey, product, quantity, orderedQty, receivedQty, status }],
//     purchaseOrders: [{ id, number, supplier, status, productLines }],
//     summary: { lines, covered, requested, toSecure, ready }, greenDeal: { created, jobId? } }
// A product line:
//   { key, item, brand, unit, siteQty, stocked, product, needed, issued, reserved, requested, onOrder,
//     toSecure, state: covered | requested | open, holds: [{ id, warehouse, open }],
//     availability: [{ warehouseId, available }] (one per ranked warehouse), requests }
// Every write returns the whole job.

import { apiClient, unwrap, unwrapList } from "./client";

/** params: { businessUnitId, search?, page, pageSize } → { items, total, counts: { all, inStage, needStock, openRequests, greenDeal } } */
export async function getProcurementBoard(params = {}) {
  return unwrapList(await apiClient.get("/opportunities/procurement", { params }));
}

export async function getProcurementJob(opportunityId) {
  return unwrap(await apiClient.get(`/opportunities/${opportunityId}/procurement`));
}

/** body: { lines?: [{ key, siteQty?, productId? }], add?: [{ item, brand?, unit?, siteQty, productId? }], remove?: [key] } */
export async function saveBoq(opportunityId, body) {
  return unwrap(await apiClient.put(`/opportunities/${opportunityId}/procurement/boq`, body));
}

/** body: { boqKey, allocations: [{ warehouseId, quantity }] } — one warehouse or several */
export async function reserveLine(opportunityId, body) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/procurement/reserve`, body));
}

/** Takes every line's stock from the nearest warehouses that have it → the job (with `batch: { done, failed }`). */
export async function secureAll(opportunityId) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/procurement/secure-all`, {}));
}

/** Asks Inventory for what no warehouse can cover, on every line → the job (with `batch`). */
export async function requestAll(opportunityId) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/procurement/request-all`, {}));
}

/** body: { boqKey?, reservationId? } */
export async function releaseLine(opportunityId, body = {}) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/procurement/release`, body));
}

/** body: { boqKey, quantity, note? } — what no warehouse can cover, asked of Inventory */
export async function requestStock(opportunityId, body) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/procurement/requests`, body));
}

export async function withdrawRequest(opportunityId, requestId) {
  return unwrap(await apiClient.delete(`/opportunities/${opportunityId}/procurement/requests/${requestId}`));
}

/** body: { jobId } — blank clears it */
export async function setGreenDeal(opportunityId, body) {
  return unwrap(await apiClient.put(`/opportunities/${opportunityId}/procurement/green-deal`, body));
}
