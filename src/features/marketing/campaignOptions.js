// Campaign statuses, platforms and the figures the Marketing screens show.
// Keys mirror prestige-be/modules/campaign/model/campaign.js.

export const CAMPAIGN_STATUSES = [
  { key: "draft", label: "Draft", tone: "neutral" },
  { key: "submitted", label: "Awaiting approval", tone: "warning" },
  { key: "approved", label: "Approved", tone: "success" },
  { key: "rejected", label: "Rejected", tone: "danger" },
  { key: "closed", label: "Closed", tone: "info" },
];

const STATUS_BY_KEY = Object.fromEntries(CAMPAIGN_STATUSES.map((s) => [s.key, s]));
export const campaignStatus = (key) => STATUS_BY_KEY[key] ?? { key, label: key, tone: "neutral" };

/** The list's tabs: everything, then each status. */
export const STATUS_TABS = [{ key: "all", label: "All" }, ...CAMPAIGN_STATUSES.map(({ key, label }) => ({ key, label }))];

export const CAMPAIGN_PLATFORMS = [
  { key: "manual", label: "Not linked (spend typed in)" },
  { key: "google_ads", label: "Google Ads" },
  { key: "meta_ads", label: "Meta Ads" },
];

/** Channels offered on the brief; anything else can be typed. */
export const CHANNEL_SUGGESTIONS = [
  "Google Search",
  "Performance Max",
  "Facebook / Instagram",
  "Letterbox drop",
  "Radio",
  "Print",
  "Expo / event",
  "Email",
  "Referral program",
];

/** Brief fields an approved campaign still takes (see campaignService.EDITABLE). */
export const EDITABLE_WHEN = {
  draft: "all",
  rejected: "all",
  submitted: [],
  approved: ["actualSpend", "endDate", "platform", "externalCampaignId"],
  closed: ["actualSpend"],
};

/** 0.2 → "20%"; null → "–". */
export function formatRatio(value, digits = 0) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "–";
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

/** ROI as a multiple of spend: 1.5 → "+150%". */
export function formatRoi(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "–";
  const pct = Math.round(Number(value) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export const roiTone = (value) =>
  value === null || value === undefined ? undefined : Number(value) >= 0 ? "success" : "danger";
