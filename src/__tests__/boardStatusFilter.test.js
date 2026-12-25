// The boards' Status filter offers only statuses a record in that board's
// stages can carry: New on the Lead Board's Leads stage, Blocked and Re-quote at
// Estimation, none of them on the Jobs Board. Variation is never offered
// (nothing sets it). Lead Board = stages 1-3, Jobs Board = 5 on.
import { describe, expect, it } from "vitest";
import { JOB_STATUS_OPTIONS, statusFitsStages } from "@/helpers/jobStatus";

const offered = (min, max) => JOB_STATUS_OPTIONS.filter((o) => statusFitsStages(o, min, max)).map((o) => o.key);

describe("board status filter", () => {
  it("offers the lead statuses on the Lead Board", () => {
    expect(offered(null, 3)).toEqual(["closed", "new", "blocked", "requote", "none"]);
  });

  it("offers no lead-only status on the Jobs Board", () => {
    expect(offered(5, null)).toEqual(["closed", "none"]);
  });

  it("narrows to the stage picked", () => {
    expect(offered(1, 1)).toEqual(["closed", "new", "none"]);
    expect(offered(2, 2)).toEqual(["closed", "blocked", "requote", "none"]);
    expect(offered(3, 3)).toEqual(["closed", "none"]);
  });

  it("never offers Variation", () => {
    expect(offered(null, null)).not.toContain("variation");
    expect(statusFitsStages(JOB_STATUS_OPTIONS.find((o) => o.key === "variation"), 5, null)).toBe(false);
  });

  it("takes stage numbers given as text (a ?stage= from the URL)", () => {
    expect(JOB_STATUS_OPTIONS.filter((o) => statusFitsStages(o, "2", "2")).map((o) => o.key)).toContain("blocked");
  });
});
