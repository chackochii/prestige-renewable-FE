import { describe, expect, it } from "vitest";
import {
  PEOPLE,
  candidateGroups,
  historyLine,
  holderId,
  joinLabels,
  personFor,
  reassignProblems,
  rolesToMove,
  suggestedIds,
} from "@/helpers/assignmentPeople";

const users = [
  { id: 1, name: "Sam", roles: ["SREP"] },
  { id: 2, name: "Ana", roles: ["DEST"] },
  { id: 3, name: "Raj", roles: ["DEST", "SREP"], title: "Senior estimator" },
  { id: 4, name: "Ops", roles: ["OPC"] },
  { id: 5, name: "Boss", roles: ["BO"] },
];
const opp = { salespersonId: 1, estimatorId: 2, operationalCoordinatorId: 4 };

describe("assignment people", () => {
  it("covers the salesperson, the estimator and the operations coordinator", () => {
    expect(PEOPLE.map((p) => p.role)).toEqual(["salesperson", "estimator", "coordinator"]);
    expect(personFor("coordinator").field).toBe("operationalCoordinatorId");
    expect(personFor("nonsense").role).toBe("salesperson");
    expect(holderId(opp, "estimator")).toBe(2);
    expect(holderId({}, "estimator")).toBeNull();
  });

  it("names the chosen places in plain words", () => {
    expect(joinLabels([])).toBe("");
    expect(joinLabels(["estimator"])).toBe("Estimator");
    expect(joinLabels(["salesperson", "estimator"])).toBe("Salesperson and Estimator");
    expect(joinLabels(["salesperson", "estimator", "coordinator"])).toBe("Salesperson, Estimator and Operations coordinator");
  });

  it("suggests people who normally do the chosen kind of work, first", () => {
    expect([...suggestedIds(users, ["estimator"])].sort()).toEqual([2, 3]);
    expect([...suggestedIds(users, ["estimator", "coordinator"])].sort()).toEqual([2, 3, 4]);
    const groups = candidateGroups(users, ["estimator"]);
    expect(groups.suggested.map((u) => u.name)).toEqual(["Ana", "Raj"]);
    expect(groups.others.map((u) => u.name)).toEqual(["Boss", "Ops", "Sam"]);
  });

  it("narrows the list by name or title as the owner types", () => {
    expect(candidateGroups(users, ["estimator"], "ra").suggested.map((u) => u.name)).toEqual(["Raj"]);
    expect(candidateGroups(users, ["estimator"], "SENIOR").suggested.map((u) => u.name)).toEqual(["Raj"]);
    const none = candidateGroups(users, ["estimator"], "zzz");
    expect(none.suggested).toEqual([]);
    expect(none.others).toEqual([]);
  });

  it("leaves a place alone when the new person already holds it", () => {
    expect(rolesToMove(opp, ["salesperson", "estimator"], 1)).toEqual(["estimator"]);
    expect(rolesToMove(opp, ["salesperson"], 1)).toEqual([]);
    expect(rolesToMove(opp, ["salesperson", "estimator", "coordinator"], "3")).toEqual(["salesperson", "estimator", "coordinator"]);
  });

  it("needs places, a person and a reason before it can be sent", () => {
    expect(reassignProblems({ roles: [], userId: "", reason: "" })).toEqual({
      roles: "Choose who to replace.",
      userId: "Pick the new person.",
      reason: "Say why — it is kept in the job's history.",
    });
    expect(reassignProblems({ roles: ["estimator"], userId: "3", reason: "  " }, opp).reason).toBeTruthy();
    expect(reassignProblems({ roles: ["estimator"], userId: "3", reason: "on leave" }, opp)).toEqual({});
    expect(reassignProblems({ roles: ["estimator"], userId: "3", reason: "x".repeat(2001) }, opp).reason).toMatch(/2000/);
    expect(reassignProblems({ roles: ["salesperson"], userId: "1", reason: "on leave" }, opp).userId).toMatch(/already hold/);
  });

  it("reads each history entry in plain words", () => {
    const ana = { name: "Ana" };
    const raj = { name: "Raj" };
    expect(historyLine({ role: "estimator", kind: "reassigned", from: ana, to: raj })).toBe("Estimator moved from Ana to Raj");
    expect(historyLine({ role: "coordinator", kind: "assigned", to: raj })).toBe("Operations coordinator set to Raj");
    expect(historyLine({ kind: "unassigned", from: ana })).toBe("Salesperson taken off Ana");
  });
});
