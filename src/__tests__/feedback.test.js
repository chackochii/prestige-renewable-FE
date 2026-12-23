import { describe, expect, it } from "vitest";
import { EMPTY_FEEDBACK, feedbackAnswers, feedbackComplete, referralProblem, referralsComplete } from "@/constants/feedback";

const person = { name: "Sam Lee", phone: "0412 345 678", email: "", note: "" };

describe("referralProblem", () => {
  it("accepts a name with a phone number or an email", () => {
    expect(referralProblem(person)).toBe("");
    expect(referralProblem({ name: "Sam", phone: "", email: "sam@example.com" })).toBe("");
  });
  it("needs a name and some way to reach them", () => {
    expect(referralProblem({ name: " ", phone: "0412345678" })).toMatch(/name/i);
    expect(referralProblem({ name: "Sam", phone: "", email: "" })).toMatch(/phone|email/i);
  });
  it("rejects a phone number or email that cannot be right", () => {
    expect(referralProblem({ name: "Sam", phone: "abc" })).toMatch(/phone/i);
    expect(referralProblem({ name: "Sam", email: "nope" })).toMatch(/email/i);
  });
});

describe("feedbackComplete", () => {
  const base = { ...EMPTY_FEEDBACK, rating: 5, recommend: "yes" };
  it("needs a rating and a recommendation", () => {
    expect(feedbackComplete({ ...base, rating: 0 })).toBe(false);
    expect(feedbackComplete({ ...base, recommend: "" })).toBe(false);
    expect(feedbackComplete(base)).toBe(true);
  });
  it("referrals are optional until the client says they will refer", () => {
    expect(referralsComplete({ ...base, willRefer: "no" })).toBe(true);
    expect(referralsComplete({ ...base, willRefer: "yes", referrals: [] })).toBe(false);
  });
  it("a yes needs every person valid and the client's consent", () => {
    const yes = { ...base, willRefer: "yes", referrals: [person], referralConsent: false };
    expect(referralsComplete(yes)).toBe(false);
    expect(referralsComplete({ ...yes, referralConsent: true })).toBe(true);
    expect(referralsComplete({ ...yes, referralConsent: true, referrals: [person, { name: "", phone: "" }] })).toBe(false);
  });
});

describe("feedbackAnswers", () => {
  const filled = { ...EMPTY_FEEDBACK, rating: 5, recommend: "yes", referrals: [person], referralConsent: true };
  it("keeps referrals when the client said yes", () => {
    expect(feedbackAnswers({ ...filled, willRefer: "yes" }).referrals).toEqual([person]);
  });
  it("drops what was typed when the client then said no", () => {
    const sent = feedbackAnswers({ ...filled, willRefer: "no" });
    expect(sent.referrals).toEqual([]);
    expect(sent.referralConsent).toBe(false);
  });
  it("sends no referrals when the question was left alone", () => {
    expect(feedbackAnswers({ ...filled, willRefer: "" }).referrals).toEqual([]);
  });
});
