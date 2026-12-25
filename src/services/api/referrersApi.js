// Referrer directory (id, organisation, contact, status) for attribution.

import { apiClient, unwrap, unwrapList } from "./client";

/** params: { status?: "active" | "inactive" | "all" } */
export async function listReferrers(params = {}) {
  return unwrap(await apiClient.get("/referrers", { params }));
}

/**
 * The people clients named on their feedback form, newest first, a page at a time, each with the client who named them.
 * params: { businessUnitId, search?, page?, pageSize? } → { items, total, clients, page, pageSize }
 * (total and clients count everything matching the search, not just this page)
 */
export async function listClientReferrals(params) {
  return unwrapList(await apiClient.get("/referrers/client-referrals", { params }));
}

/**
 * A page of the referrer network, with what each referrer has brought the unit.
 * params: { businessUnitId, status?, page?, pageSize? }
 *   → { items: [{ id, organisation, contactName, email, phone, status, introduced: { leads, byTier: [{ tier, leads, acceptedValue }] } }], total, page, pageSize }
 */
export async function listReferrerNetwork(params) {
  return unwrapList(await apiClient.get("/referrers/network", { params }));
}
