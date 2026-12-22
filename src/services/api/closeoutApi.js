// The Close stage: the last checklist on a job, then finishing it.
// Reading needs warranty.read; ticking and finishing need warranty.update.

import { apiClient, unwrap } from "./client";

/** → { opportunityId, stage, lifecycle, closedAt, ready, items: [{ key, label, kind: "auto"|"manual", done, detail, fix?, tab?, at? }] } */
export async function getCloseout(opportunityId) {
  return unwrap(await apiClient.get(`/opportunities/${opportunityId}/closeout`));
}

/** Tick or untick one of the "manual" items. */
export async function setCloseoutItem(opportunityId, key, done) {
  return unwrap(await apiClient.put(`/opportunities/${opportunityId}/closeout`, { key, done }));
}

/** Refused (409) while any item is open. */
export async function finishJob(opportunityId) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/finish`));
}

/** { via: "email" | "whatsapp", to } → { linkToken }: records who the feedback form went to. */
export async function sendFeedbackForm(opportunityId, body) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/closeout/feedback/send`, body));
}

/** → { linkToken } of the form already sent. */
export async function getFeedbackLink(opportunityId) {
  return unwrap(await apiClient.post(`/opportunities/${opportunityId}/closeout/feedback/link`));
}

/** The answers taken over the phone, or { declined: true, comments } → the checklist as it now stands. */
export async function recordFeedback(opportunityId, body) {
  return unwrap(await apiClient.put(`/opportunities/${opportunityId}/closeout/feedback`, body));
}

/** The client's page (no sign-in). → { number, firstName, site, open, business } */
export async function getPublicFeedback(token) {
  return unwrap(await apiClient.get(`/public/feedback/${encodeURIComponent(token)}`));
}

export async function submitPublicFeedback(token, answers) {
  return unwrap(await apiClient.post(`/public/feedback/${encodeURIComponent(token)}`, answers));
}
