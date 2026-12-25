// Marketing: campaigns (made by the Google Ads sync — none are created by
// hand), their approval and performance, and the Google Ads connection their
// spend is read from. Guarded server-side by
// marketing.* (Google sign-in: marketing.update or admin.update).

import { apiClient, unwrap, unwrapList } from "./client";

/**
 * params: { businessUnitId, status?, platform?, search?, page?, pageSize? }
 *   → { items: one page, total, page, pageSize, counts, unapproved, totals }
 * (counts and totals cover every campaign matching the search and platform; total, the status tab)
 */
export async function listCampaigns(params) {
  return unwrapList(await apiClient.get("/marketing/campaigns", { params }));
}

/** params: { businessUnitId } → the approved campaigns, for a lead's "Campaign" picker */
export async function listCampaignOptions(params) {
  return unwrap(await apiClient.get("/marketing/campaigns/options", { params }));
}

/** → campaign with performance, daily (last 90 days) and leads */
export async function getCampaign(id) {
  return unwrap(await apiClient.get(`/marketing/campaigns/${id}`));
}

export async function updateCampaign(id, body) {
  return unwrap(await apiClient.patch(`/marketing/campaigns/${id}`, body));
}

export async function deleteCampaign(id) {
  await apiClient.delete(`/marketing/campaigns/${id}`);
}

/** action: submit | approve | close | reopen | reject (body: { reason }) */
export async function campaignAction(id, action, body = {}) {
  return unwrap(await apiClient.post(`/marketing/campaigns/${id}/${action}`, body));
}

// ---- Google Ads --------------------------------------------------------------

/** params: { businessUnitId } → { setup: { oauthConfigured, developerTokenSet, … }, connections: [connection with googleAds] } */
export async function getGoogleAdsStatus(params) {
  return unwrap(await apiClient.get("/google-ads/status", { params }));
}

/** body: { businessUnitId, connectionId?, returnPath? } → { url } — send the browser there */
export async function startGoogleAdsSignIn(body) {
  return unwrap(await apiClient.post("/google-ads/authorize", body));
}

/** body: { code, state } from the URL Google sent the browser back to → { connection, accountError } */
export async function completeGoogleAdsSignIn(body) {
  return unwrap(await apiClient.post("/google-ads/complete", body));
}

/** → [{ customerId, name, currencyCode, manager, loginCustomerId, selectable }] */
export async function listGoogleAdsAccounts(connectionId) {
  return unwrap(await apiClient.get(`/google-ads/connections/${connectionId}/accounts`));
}

/** body: { customerId, loginCustomerId? } → { connection, accountError } */
export async function chooseGoogleAdsAccount(connectionId, body) {
  return unwrap(await apiClient.put(`/google-ads/connections/${connectionId}/account`, body));
}

export async function signOutGoogleAds(connectionId) {
  return unwrap(await apiClient.delete(`/google-ads/connections/${connectionId}/authorization`));
}

/** body: { businessUnitId, days? } → { connections: [{ id, name, campaigns, leads, error }] } */
export async function syncGoogleAds(body) {
  return unwrap(await apiClient.post("/marketing/google-ads/sync", body, { timeout: 120000 }));
}
