// Referrals: the follow-up statuses on the Referrals page, the shared referral
// link (/refer), and how a referred person fills in the New Lead form.
// The server (prestige-renewable-BE modules/referrer/referralLink.js) is the
// authority on the link's form; the checks here only save a round trip.

import { isEmail } from "@/utils/validators";
import { publicOrigin } from "@/features/leads/enquiryLink";

export const REFERRAL_STATUS_OPTIONS = [
  { value: "new", label: "New", tone: "info" },
  { value: "contacted", label: "Contacted", tone: "warning" },
  { value: "lead", label: "Became a lead", tone: "success" },
  { value: "not_interested", label: "Not interested", tone: "neutral" },
];

export const referralStatusLabel = (value) => REFERRAL_STATUS_OPTIONS.find((o) => o.value === value)?.label ?? "New";

export const REFER_PATH = "/refer";

/** The shared referral link for a unit: /refer, with the unit's code so the referral lands in it. */
export const referralLinkFor = (unit, origin = publicOrigin()) => `${origin}${REFER_PATH}${unit?.code ? `?unit=${encodeURIComponent(unit.code)}` : ""}`;

/** Who referred the person, in a few words: the client (feedback form) or the person who used the link. */
export const referredByLine = (referral) => {
  if (referral?.kind === "link") {
    const r = referral.referrer ?? {};
    return [r.name, r.phone].filter(Boolean).join(", ");
  }
  const c = referral?.client ?? {};
  return [c.name, c.number].filter(Boolean).join(", ");
};

/**
 * The New Lead form's fields for a referred person: their name split into first and last, their
 * contact details, the Client referral source naming who referred them, and the referrer's note
 * as the first comment. Residential to start with; staff change it for a business.
 */
export function leadFormFromReferral(referral) {
  const parts = String(referral?.name ?? "").trim().split(/\s+/).filter(Boolean);
  const by = referredByLine(referral);
  const from = referral?.kind === "link" ? "the referral link" : "a feedback form";
  return {
    leadType: "residential",
    customerFirstName: parts[0] ?? "",
    customerLastName: parts.slice(1).join(" "),
    customerPhone: referral?.phone ?? "",
    customerEmail: referral?.email ?? "",
    leadSource: "client_referral",
    leadSourceDetails: `Referred by ${by || "a client"} (through ${from})`.slice(0, 500),
    customerComments: referral?.note ? `From the referral: ${referral.note}` : "",
  };
}

// ---- The shared link's form (/refer) ---------------------------------------------------

export const MAX_LINK_PEOPLE = 3;
export const EMPTY_LINK_PERSON = { name: "", phone: "", email: "", note: "" };
export const EMPTY_LINK_FORM = {
  referrerName: "",
  referrerPhone: "",
  referrerEmail: "",
  referrerIsCustomer: "", // "yes" | "no" | "" (not said)
  people: [{ ...EMPTY_LINK_PERSON }],
  consent: false,
  website: "", // honeypot: hidden from people, filled by bots
};

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s'.-]*$/u;
const PHONE_RE = /^\+?[\d\s().-]+$/;
const digits = (value) => (String(value).match(/\d/g) || []).length;

const phoneProblem = (phone) => {
  if (phone.length > 30) return "That phone number is too long.";
  if (!PHONE_RE.test(phone)) return "A phone number can only contain digits, spaces and + ( ) - characters.";
  if (digits(phone) < 8 || digits(phone) > 15) return "Enter a valid phone number (8 to 15 digits).";
  return "";
};
const nameProblem = (name, whose, max) => {
  if (!name) return `Enter ${whose} name.`;
  if (name.length < 2) return `Enter ${whose} full name.`;
  if (name.length > max) return `That name is too long (${max} characters max).`;
  if (!NAME_RE.test(name)) return "A name can only contain letters, spaces, apostrophes and hyphens.";
  return "";
};

/** What is wrong with one person on the link's form, or "". */
export function linkPersonProblem(person) {
  const name = String(person?.name ?? "").trim();
  const phone = String(person?.phone ?? "").trim();
  const email = String(person?.email ?? "").trim();
  return (
    nameProblem(name, "their", 120) ||
    (!phone && !email ? "Add their phone number or email." : "") ||
    (phone ? phoneProblem(phone) : "") ||
    (email && !isEmail(email) ? "Enter a valid email address." : "") ||
    (String(person?.note ?? "").trim().length > 300 ? "The note is too long (300 characters max)." : "")
  );
}

/** The link's form, checked: { field: message }, with a person's problem on "people.<position>". */
export function validateLinkForm(form) {
  const errors = {};
  const name = form.referrerName.trim();
  const nameIssue = nameProblem(name, "your", 100);
  if (nameIssue) errors.referrerName = nameIssue;
  const phone = form.referrerPhone.trim();
  if (!phone) errors.referrerPhone = "Enter your phone number.";
  else if (phoneProblem(phone)) errors.referrerPhone = phoneProblem(phone);
  const email = form.referrerEmail.trim();
  if (email && !isEmail(email)) errors.referrerEmail = "Enter a valid email address.";
  if (!form.people.length) errors.people = "Add at least one person you would like to refer.";
  form.people.forEach((p, i) => {
    const problem = linkPersonProblem(p);
    if (problem) errors[`people.${i}`] = problem;
  });
  if (!form.consent) errors.consent = "Please confirm the people you named are happy for us to contact them.";
  return errors;
}

/** The form as it is sent: text trimmed, empty people left out. */
export const linkFormPayload = (form, unitCode) => ({
  referrerName: form.referrerName.trim(),
  referrerPhone: form.referrerPhone.trim(),
  referrerEmail: form.referrerEmail.trim(),
  referrerIsCustomer: form.referrerIsCustomer,
  people: form.people.map((p) => ({ name: p.name.trim(), phone: p.phone.trim(), email: p.email.trim(), note: p.note.trim() })),
  consent: form.consent === true,
  website: form.website,
  ...(unitCode ? { businessUnit: unitCode } : {}),
});
