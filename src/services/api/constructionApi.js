// A job's construction record and its scheduling (Construction → Crew & dates).
// Reading needs construction.read; saving, offering dates to the customer and
// recording their answer, and locking or releasing the crew needs construction.update.

import { apiClient, unwrap } from "./client";

/** → { opportunityId, record, version, updatedAt }; record.crew is the crews booked on the calendar for this job, a row per crew per day */
export async function getConstruction(opportunityId) {
  return unwrap(await apiClient.get(`/construction/jobs/${opportunityId}`));
}

/** body: { set?: { electricalContractor?, civilContractor?, variations? }, tasks?: { [taskKey]: {…} } } */
export async function saveConstruction(opportunityId, body) {
  return unwrap(await apiClient.patch(`/construction/jobs/${opportunityId}`, body));
}

/**
 * Books the crew on the dates the office wants (the days are held on the crew calendar) and offers them to the customer.
 * body: { electricalContractor?, civilContractor?, bookings: [{ crewId, date, part: "full" | "first" | "second" }] }
 */
export async function offerCustomerDates(opportunityId, body) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/dates/offer`, body));
}

/** The customer's answer, given by phone and written down by the office. body: { offerId, answer: "accept" | "reject", name, reason? } */
export async function answerCustomerDates(opportunityId, body) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/dates/answer`, body));
}

/** { via: "email" | "whatsapp", to } - records who the accept/reject link is going to; returns the record and linkToken. */
export async function shareCustomerDates(opportunityId, body) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/slots/share`, body));
}

export async function getCustomerDatesLink(opportunityId) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/slots/link`));
}

// The customer's own page (no sign-in).
export async function getPublicCustomerDates(token) {
  return unwrap(await apiClient.get(`/public/customer-dates/${encodeURIComponent(token)}`));
}

/** The customer accepts the dates or rejects them. body: { offerId, answer: "accept" | "reject", name, reason? (needed to reject) } */
export async function submitPublicCustomerDates(token, body) {
  return unwrap(await apiClient.post(`/public/customer-dates/${encodeURIComponent(token)}`, body));
}

/** Locks the crew and dates in once the customer has accepted them. */
export async function lockCrewSchedule(opportunityId) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/schedule/lock`));
}

export async function releaseCrewSchedule(opportunityId) {
  return unwrap(await apiClient.delete(`/construction/jobs/${opportunityId}/schedule`));
}

// ── Pre-start pack: the coordinator sends it to the crew on WhatsApp ──

/** body: { crewId?, crewName, phone } → the record (as getConstruction) plus linkToken, for the crew's link. Every part must be approved first. */
export async function sendPreStartPack(opportunityId, body) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/prestart/send`, body));
}

/** The link of a pack already sent (to open WhatsApp again): the record plus linkToken. */
export async function getPreStartLink(opportunityId) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/prestart/link`));
}

// ── Documents shared with the client (Warranty & handover) ──

/** body: { via: "email" | "whatsapp", to } → the record plus linkToken, for the client's download link. The CCEW must be uploaded first. */
export async function shareCcewWithClient(opportunityId, body) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/share/ccew/send`, body));
}

/** The link already shared (to copy it again): the record plus linkToken. */
export async function getCcewLink(opportunityId) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/share/ccew/link`));
}

/** The client's page (no sign-in). → { number, customer, site, document: { title, name }, sharedAt, business } */
export async function getPublicClientDocument(token) {
  return unwrap(await apiClient.get(`/public/client-documents/${encodeURIComponent(token)}`));
}

/** The shared file, as a Blob. */
export async function fetchPublicClientDocumentFile(token) {
  const res = await apiClient.get(`/public/client-documents/${encodeURIComponent(token)}/file`, { responseType: "blob", timeout: 60000 });
  return res.data;
}

// ── The crew's own page (no sign-in: the token in the link is the authority) ──

/** → { number, state: "open" | "submitted", customer, site, system, installWindow, parts: { job_details, boq_signoff, tools, swms }, approvals: { [part]: { by, at } }, business } */
export async function getPublicPreStart(token) {
  return unwrap(await apiClient.get(`/public/crew-pre-start/${encodeURIComponent(token)}`));
}

/** The signed SWMS the office uploaded, as a Blob. */
export async function fetchPublicPreStartSwms(token) {
  const res = await apiClient.get(`/public/crew-pre-start/${encodeURIComponent(token)}/swms`, { responseType: "blob", timeout: 60000 });
  return res.data;
}

/** body: { part: "job_details" | "boq_signoff" | "tools" | "swms", name } → the same view, with the part approved */
export async function approvePreStartPart(token, body) {
  return unwrap(await apiClient.post(`/public/crew-pre-start/${encodeURIComponent(token)}/approve`, body));
}

// ── Crew forms (Install & commission, Extra materials, Warranty & handover): sent to the crew by WhatsApp or email ──

/** tab: "onsite" | "extras" | "warranty". body: { via: "whatsapp" | "email", crewId?, crewName, phone?, email? } → the record plus linkToken. The number or address used is recorded on the job. */
export async function sendCrewForm(opportunityId, tab, body) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/crew-forms/${tab}/send`, body));
}

/** The link of a form already sent: the record plus linkToken. */
export async function getCrewFormLink(opportunityId, tab) {
  return unwrap(await apiClient.post(`/construction/jobs/${opportunityId}/crew-forms/${tab}/link`));
}

/** The crew's page (no sign-in). → { number, title, state: "open" | "submitted", site, sections: [{ key, label, description, locked, dates?, items?, photoRule?, photos, billRule?, bills, none?, extras?, serials?, noSerials?, handover?, problems }], … } */
export async function getPublicCrewForm(token) {
  return unwrap(await apiClient.get(`/public/crew-form/${encodeURIComponent(token)}`));
}

/** sections: { [key]: that section's fields: dates/notes/checked, none/extras, serials/noSerials, or the handover fields } → { saved, problems: { [key]: string[] } } */
export async function saveCrewFormSections(token, sections) {
  return unwrap(await apiClient.patch(`/public/crew-form/${encodeURIComponent(token)}`, { sections }));
}

/** One photo into a section → { file, files } (the section's photos now). */
export async function uploadCrewFormPhoto(token, section, file) {
  const body = new FormData();
  body.append("section", section);
  body.append("file", file);
  return unwrap(await apiClient.post(`/public/crew-form/${encodeURIComponent(token)}/photos`, body, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 }));
}

/** → { files } the section's photos now (only ones the crew uploaded can be removed). */
export async function deleteCrewFormPhoto(token, photoId) {
  return unwrap(await apiClient.delete(`/public/crew-form/${encodeURIComponent(token)}/photos/${photoId}`));
}

/** One bill (PDF or photo) for the extra materials → { file, files }. */
export async function uploadCrewFormBill(token, section, file) {
  const body = new FormData();
  body.append("section", section);
  body.append("file", file);
  return unwrap(await apiClient.post(`/public/crew-form/${encodeURIComponent(token)}/bills`, body, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 }));
}

/** → { files } the section's bills now. */
export async function deleteCrewFormBill(token, billId) {
  return unwrap(await apiClient.delete(`/public/crew-form/${encodeURIComponent(token)}/bills/${billId}`));
}

export async function fetchCrewFormPhoto(token, photoId) {
  const res = await apiClient.get(`/public/crew-form/${encodeURIComponent(token)}/photos/${photoId}`, { responseType: "blob", timeout: 60000 });
  return res.data;
}

/** { name } → the form, submitted. */
export async function submitCrewForm(token, body) {
  return unwrap(await apiClient.post(`/public/crew-form/${encodeURIComponent(token)}/submit`, body));
}
