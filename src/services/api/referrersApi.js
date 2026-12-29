// Referrer directory (id, organisation, contact, status) for attribution.

import { apiClient, unwrap, unwrapList } from "./client";

/** params: { status?: "active" | "inactive" | "all" } */
export async function listReferrers(params = {}) {
  return unwrap(await apiClient.get("/referrers", { params }));
}

/**
 * Everyone referred to the unit, newest first, a page at a time: the people clients named on their
 * feedback form (each with the client who named them) and the people sent in through the shared
 * referral link (each with who sent them).
 * params: { businessUnitId, search?, status?, kind?: "feedback" | "link", page?, pageSize? }
 *   → { items: [{ id, kind, name, phone, email, note, receivedAt, client | referrer, status, statusAt, statusBy, lead }],
 *       total, clients, viaLink, page, pageSize } (the counts cover everything matching, not just this page)
 */
export async function listClientReferrals(params) {
  return unwrapList(await apiClient.get("/referrers/client-referrals", { params }));
}

/** One referred person by id ("fb-12-0" or "link-5"), as the list shows them, plus businessUnitId. */
export async function getClientReferral(ref) {
  return unwrap(await apiClient.get(`/referrers/client-referrals/${encodeURIComponent(ref)}`));
}

/** status: "new" | "contacted" | "lead" | "not_interested" → the person, updated. */
export async function setClientReferralStatus(ref, status) {
  return unwrap(await apiClient.patch(`/referrers/client-referrals/${encodeURIComponent(ref)}/status`, { status }));
}

/**
 * A page of the referrer network, with what each referrer has brought the unit.
 * params: { businessUnitId, status?, page?, pageSize? }
 *   → { items: [{ id, organisation, contactName, email, phone, status, introduced: { leads, byTier: [{ tier, leads, acceptedValue }] } }], total, page, pageSize }
 */
export async function listReferrerNetwork(params) {
  return unwrapList(await apiClient.get("/referrers/network", { params }));
}
