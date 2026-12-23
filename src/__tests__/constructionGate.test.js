import { describe, expect, it } from "vitest";
import { advanceState } from "@/helpers/stageTransition";

// A job in construction (stage 7), and its product allocation record as the page reads it.
const opp = { id: 31, stage: 7, lifecycle: "Active" };
const record = (extra = {}) => ({ greenDeal: { created: false }, openConstructionTasks: [], ...extra });

describe("leaving construction for Close", () => {
  it("opens once every construction task is done, with no Green Deal job id recorded", () => {
    const gate = advanceState(opp, { procurementJob: record() });
    expect(gate.canAdvance).toBe(true);
    expect(gate.missing).toEqual([]);
  });

  it("does not ask for the Green Deal id at all", () => {
    const gate = advanceState(opp, { procurementJob: record({ openConstructionTasks: ["Handover to the client"] }) });
    expect(gate.canAdvance).toBe(false);
    expect(gate.missing.join(" ")).not.toMatch(/green deal/i);
  });

  it("still waits for the construction tasks", () => {
    const gate = advanceState(opp, { procurementJob: record({ openConstructionTasks: ["Handover to the client"] }) });
    expect(gate.canAdvance).toBe(false);
    expect(gate.missing[0]).toMatch(/Handover to the client/);
  });

  it("uses the construction screen's own live list of open tasks when it has one", () => {
    const gate = advanceState(opp, { procurementJob: record({ openConstructionTasks: ["Old task"] }), openConstructionTasks: [] });
    expect(gate.canAdvance).toBe(true);
  });

  it("with the Green Deal id recorded it behaves the same", () => {
    const gate = advanceState(opp, { procurementJob: record({ greenDeal: { created: true, jobId: "GD-1" } }) });
    expect(gate.canAdvance).toBe(true);
  });
});
