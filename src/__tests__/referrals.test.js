import { describe, expect, it } from "vitest";
import {
  EMPTY_LINK_FORM,
  REFERRAL_STATUS_OPTIONS,
  leadFormFromReferral,
  linkFormPayload,
  linkPersonProblem,
  referralLinkFor,
  referralStatusLabel,
  referredByLine,
  validateLinkForm,
} from "@/constants/referrals";
import { MANUAL_LEAD_SOURCES } from "@/features/leads/leadSourceOptions";

const fromForm = {
  id: "fb-12-0",
  kind: "feedback",
  name: "Liam van der Berg",
  phone: "0411 000 111",
  email: null,
  note: "Wants a battery too",
  client: { name: "Mei Ryan", number: "SYD-J-26-0012" },
};
const fromLink = {
  id: "link-5",
  kind: "link",
  name: "Zoe",
  phone: null,
  email: "zoe@example.test",
  note: null,
  referrer: { name: "Sam Hart", phone: "0400 111 222" },
};
const goodForm = () => ({
  ...EMPTY_LINK_FORM,
  referrerName: "Sam Hart",
  referrerPhone: "0400 111 222",
  people: [{ name: "Zoe Hart", phone: "0433 555 666", email: "", note: "" }],
  consent: true,
});

describe("referral statuses", () => {
  it("are the four the office works with, in order", () => {
    expect(REFERRAL_STATUS_OPTIONS.map((o) => o.value)).toEqual(["new", "contacted", "lead", "not_interested"]);
    expect(referralStatusLabel("lead")).toBe("Became a lead");
    expect(referralStatusLabel("anything else")).toBe("New");
  });
});

describe("the shared referral link", () => {
  it("is /refer with the unit's code", () => {
    expect(referralLinkFor({ code: "SYD" }, "https://app.example.test")).toBe("https://app.example.test/refer?unit=SYD");
    expect(referralLinkFor(null, "https://app.example.test")).toBe("https://app.example.test/refer");
  });
});

describe("who referred the person", () => {
  it("names the client for a feedback form, the sender for the link", () => {
    expect(referredByLine(fromForm)).toBe("Mei Ryan, SYD-J-26-0012");
    expect(referredByLine(fromLink)).toBe("Sam Hart, 0400 111 222");
  });
});

describe("New Lead filled in from a referral", () => {
  it("splits the name, keeps the contact details and uses the Client referral source", () => {
    const form = leadFormFromReferral(fromForm);
    expect(form).toMatchObject({
      leadType: "residential",
      customerFirstName: "Liam",
      customerLastName: "van der Berg",
      customerPhone: "0411 000 111",
      customerEmail: "",
      leadSource: "client_referral",
      customerComments: "From the referral: Wants a battery too",
    });
    expect(form.leadSourceDetails).toBe("Referred by Mei Ryan, SYD-J-26-0012 (through a feedback form)");
  });

  it("works for a one-word name and a link referral with no note", () => {
    const form = leadFormFromReferral(fromLink);
    expect(form.customerFirstName).toBe("Zoe");
    expect(form.customerLastName).toBe("");
    expect(form.customerEmail).toBe("zoe@example.test");
    expect(form.customerComments).toBe("");
    expect(form.leadSourceDetails).toBe("Referred by Sam Hart, 0400 111 222 (through the referral link)");
  });

  it("is a source the lead form offers", () => {
    expect(MANUAL_LEAD_SOURCES.some((s) => s.key === "client_referral")).toBe(true);
  });
});

describe("the link's form", () => {
  it("passes a good form", () => {
    expect(validateLinkForm(goodForm())).toEqual({});
  });

  it("needs the referrer's name and phone, a good email if given, and the consent tick", () => {
    const errors = validateLinkForm({ ...goodForm(), referrerName: "", referrerPhone: "123", referrerEmail: "nope", consent: false });
    expect(Object.keys(errors).sort()).toEqual(["consent", "referrerEmail", "referrerName", "referrerPhone"]);
  });

  it("checks each person and names the field by position", () => {
    const errors = validateLinkForm({ ...goodForm(), people: [{ name: "Zoe Hart", phone: "", email: "zoe@example.test", note: "" }, { name: "Al", phone: "", email: "", note: "" }] });
    expect(errors).toEqual({ "people.1": "Add their phone number or email." });
    expect(linkPersonProblem({ name: "", phone: "0433 555 666" })).toBe("Enter their name.");
    expect(linkPersonProblem({ name: "<b>x</b>", phone: "0433 555 666" })).toMatch(/only contain letters/);
  });

  it("sends trimmed text and the unit from the link", () => {
    const body = linkFormPayload({ ...goodForm(), referrerName: "  Sam Hart ", referrerIsCustomer: "yes" }, "SYD");
    expect(body.referrerName).toBe("Sam Hart");
    expect(body.referrerIsCustomer).toBe("yes");
    expect(body.businessUnit).toBe("SYD");
    expect(body.consent).toBe(true);
    expect(linkFormPayload(goodForm(), "").businessUnit).toBeUndefined();
  });
});
