// Invoicing. What a customer owes and has paid is the API's /customer-payments
// (amounts include GST). The customer's own invoice form - accept, then upload
// the payment receipt - is under /public/invoice/:token, no sign-in.

import { apiClient, unwrap, unwrapList } from "./client";

/**
 * One page of the invoices, with the figures over every match.
 * params: { businessUnitId, opportunityId?, opportunityIds? ("1,2,3"), status?, outstanding?, receipts? ("waiting"),
 *           search?, sort? ("newest" | "due"), page?, pageSize? } → { items, total, page, pageSize, totals }
 */
export async function listPayments(params) {
  return unwrapList(await apiClient.get("/customer-payments", { params }));
}

/** The stat cards, over every invoice of the unit: { totals, invoices, receiptsWaiting }. */
export async function getPaymentSummary(params) {
  return unwrap(await apiClient.get("/customer-payments/summary", { params }));
}

export async function createPayment(body) {
  return unwrap(await apiClient.post("/customer-payments", body));
}

export async function updatePayment(id, body) {
  return unwrap(await apiClient.patch(`/customer-payments/${id}`, body));
}

/** A job's invoice plan, balanced against its invoices: { opportunityId, contract, saved, stages: [{ key, label, percent }], raisedPercent, remainingPercent }. */
export async function getInvoicePlan(opportunityId) {
  return unwrap(await apiClient.get(`/customer-payments/plan/${opportunityId}`));
}

/** { stages, changedKey? } → the plan, balanced and saved. changedKey: the stage whose share was just typed. */
export async function saveInvoicePlan(opportunityId, body) {
  return unwrap(await apiClient.put(`/customer-payments/plan/${opportunityId}`, body));
}

export async function addReceipt(id, body) {
  return unwrap(await apiClient.post(`/customer-payments/${id}/receipts`, body));
}

export async function removeReceipt(id, receiptId) {
  return unwrap(await apiClient.delete(`/customer-payments/${id}/receipts/${receiptId}`));
}

/** { paymentDetails? } → { token, url } for the customer's form. */
export async function createInvoiceLink(id, body = {}) {
  return unwrap(await apiClient.post(`/customer-payments/${id}/link`, body));
}

/** The office's check of a receipt: { decision: "approve" | "reject", … } → the payment. */
export async function reviewReceipt(id, body) {
  return unwrap(await apiClient.post(`/customer-payments/${id}/submission`, body));
}

// ---- The customer's invoice form ------------------------------------------

const publicPath = (token) => `/public/invoice/${encodeURIComponent(token)}`;

export async function getPublicInvoice(token) {
  return unwrap(await apiClient.get(publicPath(token)));
}

export async function acceptPublicInvoice(token, name) {
  return unwrap(await apiClient.post(`${publicPath(token)}/accept`, { name }));
}

/** receipt: { file, amount, paidAt, method, reference } */
export async function submitPublicReceipt(token, { file, ...fields }) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value ?? ""));
  form.append("file", file);
  return unwrap(await apiClient.post(`${publicPath(token)}/receipt`, form, { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 }));
}
