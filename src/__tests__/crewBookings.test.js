import { describe, expect, it } from "vitest";
import { freeHalves, partsOf, takenHalves } from "@/helpers/crewBookings";

describe("time a job holds on a crew's day", () => {
  it("a full-day booking holds both halves", () => {
    expect(partsOf("full")).toEqual(["first", "second"]);
    expect([...takenHalves([{ part: "full" }])].sort()).toEqual(["first", "second"]);
  });

  it("a morning booking holds only the morning", () => {
    expect([...takenHalves([{ part: "first" }])]).toEqual(["first"]);
  });

  it("two jobs sharing a day hold a half each", () => {
    expect(takenHalves([{ part: "first" }, { part: "second" }]).size).toBe(2);
  });

  it("no jobs hold nothing", () => {
    expect(takenHalves([]).size).toBe(0);
    expect(takenHalves(undefined).size).toBe(0);
  });
});

describe("what is still free once jobs are booked", () => {
  it("a day free all day with nothing booked is free morning and afternoon", () => {
    expect(freeHalves("full", [])).toEqual(["first", "second"]);
  });

  it("a morning booking leaves the afternoon free, so a second job can take it", () => {
    expect(freeHalves("full", [{ part: "first" }])).toEqual(["second"]);
  });

  it("a full-day booking leaves nothing for another job", () => {
    expect(freeHalves("full", [{ part: "full" }])).toEqual([]);
  });

  it("a half-day mark that is booked leaves nothing", () => {
    expect(freeHalves("second", [{ part: "second" }])).toEqual([]);
    expect(freeHalves("second", [{ part: "first" }])).toEqual(["second"]);
  });

  it("leave, not available and unmarked days are never free, booked or not", () => {
    expect(freeHalves("leave", [])).toEqual([]);
    expect(freeHalves("unavailable", [])).toEqual([]);
    expect(freeHalves("none", [])).toEqual([]);
  });
});
