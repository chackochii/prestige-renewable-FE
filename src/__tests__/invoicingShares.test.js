import { describe, expect, it } from "vitest";
import { rebalance, shareEqually, shareProblem } from "@/helpers/invoicing";

// A job's schedule as the screen holds it: the plan's stages as rows, `payment` set once a stage is invoiced.
const plan = [
  { key: "deposit", label: "Deposit", percent: 20 },
  { key: "delivery", label: "Delivery", percent: 40 },
  { key: "final", label: "Final", percent: 40 },
];
const rowsOf = (stages, raised = {}) => stages.map((m) => (raised[m.key] ? { ...m, percent: raised[m.key], payment: { id: 1 } } : { ...m, payment: null }));
const shares = (next) => next.map((m) => `${m.key}:${m.percent}`).join(" ");

describe("billing the first stage up front", () => {
  it("70% first: the other 30% is cut equally between the two stages left", () => {
    expect(shares(rebalance(plan, rowsOf(plan), "deposit", 70))).toBe("deposit:70 delivery:15 final:15");
    expect(shareProblem(rowsOf(plan), "deposit", 70)).toBe("");
  });

  it("100% first: the later stages drop to 0% and that is allowed", () => {
    expect(shares(rebalance(plan, rowsOf(plan), "deposit", 100))).toBe("deposit:100 delivery:0 final:0");
    expect(shareProblem(rowsOf(plan), "deposit", 100)).toBe("");
  });

  it("cents that do not divide go to the last stage", () => {
    expect([...shareEqually(plan, 10).values()]).toEqual([3.33, 3.33, 3.34]);
  });
});

describe("editing other stages", () => {
  it("a stage in the middle keeps its share, the stage after it takes the rest", () => {
    const seventy = rebalance(plan, rowsOf(plan), "deposit", 70);
    expect(shares(rebalance(seventy, rowsOf(seventy), "delivery", 20))).toBe("deposit:70 delivery:20 final:10");
  });

  it("typing the last stage makes the one before it take the difference", () => {
    const seventy = rebalance(plan, rowsOf(plan), "deposit", 70);
    expect(shares(rebalance(seventy, rowsOf(seventy), "final", 5))).toBe("deposit:70 delivery:25 final:5");
  });

  it("refuses a share bigger than what is left, saying how much is left", () => {
    const seventy = rebalance(plan, rowsOf(plan), "deposit", 70);
    expect(shareProblem(rowsOf(seventy), "delivery", 40)).toMatch(/Only 30% is left/);
  });

  it("the only stage still to raise has to take what is left", () => {
    const rows = rowsOf(plan, { deposit: 70, delivery: 15 });
    expect(shareProblem(rows, "final", 10)).toMatch(/has to take what is left: 15%/);
    expect(shareProblem(rows, "final", 15)).toBe("");
  });

  it("a stage already invoiced is never changed", () => {
    const rows = rowsOf(plan, { deposit: 70 });
    const next = rebalance(plan, rows, "delivery", 10);
    expect(shares(next)).toBe("deposit:20 delivery:10 final:20");
  });

  it("rejects an empty or out of range share", () => {
    expect(shareProblem(rowsOf(plan), "deposit", "")).toMatch(/Enter a share/);
    expect(shareProblem(rowsOf(plan), "deposit", 101)).toMatch(/between 0% and 100%/);
  });
});
