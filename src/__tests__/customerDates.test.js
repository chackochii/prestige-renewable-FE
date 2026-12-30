import { describe, expect, it } from "vitest";
import { currentOffer, earlierOffers, isStanding, offerBadge, offerBlocker, offerRange, workingDays } from "@/helpers/customerDates";

const offer = (id, status, extra = {}) => ({ id, status, days: [{ date: "2027-02-01", part: "full" }, { date: "2027-02-03", part: "first" }], ...extra });

describe("offers on the customer dates task", () => {
  it("currentOffer is the newest; earlierOffers the rest, newest first", () => {
    const task = { offers: [offer("a", "rejected"), offer("b", "withdrawn"), offer("c", "offered")] };
    expect(currentOffer(task).id).toBe("c");
    expect(earlierOffers(task).map((o) => o.id)).toEqual(["b", "a"]);
    expect(currentOffer({})).toBeNull();
    expect(earlierOffers({})).toEqual([]);
  });

  it("a standing offer is waiting or accepted", () => {
    expect(isStanding(offer("a", "offered"))).toBe(true);
    expect(isStanding(offer("a", "accepted"))).toBe(true);
    expect(isStanding(offer("a", "rejected"))).toBe(false);
    expect(isStanding(offer("a", "withdrawn"))).toBe(false);
    expect(isStanding(null)).toBe(false);
  });

  it("the step can only be completed once the customer accepted", () => {
    expect(offerBlocker({})).toMatch(/Offer dates/);
    expect(offerBlocker({ offers: [offer("a", "withdrawn")] })).toMatch(/Offer dates/);
    expect(offerBlocker({ offers: [offer("a", "offered")] })).toMatch(/Waiting for the customer/);
    expect(offerBlocker({ offers: [offer("a", "rejected")] })).toMatch(/rejected/);
    expect(offerBlocker({ offers: [offer("a", "accepted")] })).toBe("");
  });

  it("badge and range", () => {
    expect(offerBadge(null, false).label).toBe("Not offered");
    expect(offerBadge(offer("a", "offered"), false)).toEqual({ label: "Waiting for the customer", tone: "warning" });
    expect(offerBadge(offer("a", "rejected"), false).tone).toBe("danger");
    expect(offerBadge(offer("a", "accepted"), true).label).toBe("Locked in");
    expect(offerRange(offer("a", "offered"))).toEqual(["2027-02-01", "2027-02-03"]);
    expect(offerRange(null)).toEqual(["", ""]);
  });
});

describe("workingDays", () => {
  it("skips weekends and starts on the given day when it is a working day", () => {
    // 2027-01-01 is a Friday
    expect(workingDays("2027-01-01", 4)).toEqual(["2027-01-01", "2027-01-04", "2027-01-05", "2027-01-06"]);
  });
  it("starts on the Monday when given a Saturday", () => {
    expect(workingDays("2027-01-02", 2)).toEqual(["2027-01-04", "2027-01-05"]);
  });
});
