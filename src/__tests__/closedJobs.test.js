// A finished job stays on the Jobs Board for tracking: the board opens on
// "Active + closed", the card says Closed, and the Closed status is only
// offered where a finished job can be on screen.
import { describe, expect, it } from "vitest";
import { ACTIVE_AND_CLOSED, CLOSED_LIFECYCLES } from "@/constants/stages";
import { JOB_STATUS_OPTIONS, jobStatus } from "@/helpers/jobStatus";

describe("closed jobs on the Jobs Board", () => {
  it("opens on active and closed jobs, not lost ones", () => {
    const wanted = ACTIVE_AND_CLOSED.split(",");
    expect(wanted).toEqual(["Active", "Closed"]);
    expect(wanted).not.toContain("Lost");
    wanted.forEach((value) => expect(CLOSED_LIFECYCLES.concat("Active")).toContain(value));
  });

  it("badges a closed job as Closed, whatever else is on it", () => {
    expect(jobStatus({ stage: 9, lifecycle: "Closed" })).toMatchObject({ key: "closed", label: "Closed" });
    expect(jobStatus({ stage: 9, lifecycle: "Closed", variationPending: true })?.key).toBe("closed");
  });

  it("leaves a running job's badge as it was", () => {
    expect(jobStatus({ stage: 9, lifecycle: "Active" })).toBeNull();
    expect(jobStatus({ stage: 9, lifecycle: "Active", variationPending: true })?.key).toBe("variation");
    expect(jobStatus({ stage: 1, lifecycle: "Active" })?.key).toBe("new");
  });

  it("offers Closed in the status filter", () => {
    expect(JOB_STATUS_OPTIONS.map((o) => o.key)).toContain("closed");
  });
});
