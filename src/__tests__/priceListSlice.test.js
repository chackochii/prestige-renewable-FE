import { describe, expect, it } from "vitest";
import reducer, { fetchPriceList } from "@/slices/priceListSlice";
import { logout } from "@/slices/authSlice";

const run = (...actions) => actions.reduce((state, action) => reducer(state, action), undefined);
const items = (name) => [{ key: `product:${name}`, name }];

describe("price list", () => {
  it("shows a unit's list when its request answers", () => {
    const state = run(fetchPriceList.pending("r1", 1), fetchPriceList.fulfilled(items("A"), "r1", 1));
    expect(state.items).toEqual(items("A"));
    expect(state.status).toBe("succeeded");
  });

  it("drops a slow answer from the unit the user has left", () => {
    // Unit 1's request is slow; the user switches to unit 2, whose answer comes first, then unit 1's lands.
    const state = run(
      fetchPriceList.pending("r1", 1),
      fetchPriceList.pending("r2", 2),
      fetchPriceList.fulfilled(items("B"), "r2", 2),
      fetchPriceList.fulfilled(items("A"), "r1", 1),
    );
    expect(state.unitId).toBe(2);
    expect(state.items).toEqual(items("B"));
  });

  it("drops a slow failure from the unit the user has left", () => {
    const state = run(
      fetchPriceList.pending("r1", 1),
      fetchPriceList.pending("r2", 2),
      fetchPriceList.fulfilled(items("B"), "r2", 2),
      fetchPriceList.rejected(null, "r1", 1, "boom"),
    );
    expect(state.status).toBe("succeeded");
    expect(state.items).toEqual(items("B"));
  });

  it("does not bring a list back after signing out", () => {
    const state = run(fetchPriceList.pending("r1", 1), logout(), fetchPriceList.fulfilled(items("A"), "r1", 1));
    expect(state.items).toEqual([]);
    expect(state.status).toBe("idle");
  });
});
