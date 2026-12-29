// Public (no sign-in) endpoints behind the shared referral link (/refer).
// apiClient only attaches a bearer token when one exists, so these work signed out.

import { apiClient, unwrap } from "./client";

/**
 * Whose logo the referral page shows, and whether the link works. `unitCode` is the `?unit=` on
 * the link, if any. A link whose unit has its Referrals page switched off answers 404.
 * → { businessUnit, brand }
 */
export async function getReferralLinkInfo(unitCode) {
  const query = unitCode ? `?unit=${encodeURIComponent(unitCode)}` : "";
  return unwrap(await apiClient.get(`/public/referrals/link${query}`));
}

/**
 * body: { referrerName, referrerPhone, referrerEmail?, referrerIsCustomer? ("yes" | "no"),
 *         people: [{ name, phone?, email?, note? }], consent: true, businessUnit?, website? }
 * → { received }
 */
export async function submitReferralLink(body) {
  return unwrap(await apiClient.post("/public/referrals", body));
}
