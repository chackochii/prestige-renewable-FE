// The customer feedback form at the Close stage: the same questions on the
// client's page and when the office fills it in for them (prestige-renewable-BE
// feedbackService checks the answers).

import { isEmail } from "@/utils/validators";

export const EMPTY_FEEDBACK = {
  rating: 0,
  workmanship: 0,
  communication: 0,
  recommend: "",
  comments: "",
  issues: "",
  allowTestimonial: false,
  willRefer: "", // "yes" | "no" | "" - whether the client will share the details of people they could refer
  referrals: [], // [{ name, phone, email, note }], up to MAX_REFERRALS
  referralConsent: false, // the client says those people are happy to be contacted
};

export const MAX_REFERRALS = 3;
export const EMPTY_REFERRAL = { name: "", phone: "", email: "", note: "" };

export const STAR_QUESTIONS = [
  { key: "rating", label: "Overall, how happy are you?", required: true },
  { key: "workmanship", label: "Quality of the installation" },
  { key: "communication", label: "How well we kept you informed" },
];

export const RECOMMEND_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "No" },
];

/** What is wrong with one referred person, or "": a name and a phone number or an email that looks right. */
export const referralProblem = (person) => {
  if (!person.name?.trim()) return "Add their name.";
  const phone = person.phone?.trim();
  const email = person.email?.trim();
  if (!phone && !email) return "Add a phone number or an email.";
  if (phone && !/^[+\d][\d\s().-]{6,28}$/.test(phone)) return "Check the phone number.";
  if (email && !isEmail(email)) return "Check the email address.";
  return "";
};

/** Referrals are optional; once the client says yes, each person needs their details and the client's word they are happy to be contacted. */
export const referralsComplete = (value) =>
  value.willRefer !== "yes" || ((value.referrals ?? []).length > 0 && value.referrals.every((p) => !referralProblem(p)) && Boolean(value.referralConsent));

export const feedbackComplete = (value) => value.rating > 0 && Boolean(value.recommend) && referralsComplete(value);

/**
 * The answers as they are sent. Referral details are only sent when the client said yes: someone who typed a
 * friend's name, then chose "No thanks", has not agreed to share it.
 */
export const feedbackAnswers = (value) => (value.willRefer === "yes" ? value : { ...value, referrals: [], referralConsent: false });
