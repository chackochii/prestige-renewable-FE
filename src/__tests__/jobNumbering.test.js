import { describe, expect, it } from "vitest";
import { invoiceNumberFor } from "@/helpers/invoicing";
import { oppNumberParts, oppNumbers } from "@/helpers/opportunity";

describe("invoice numbers follow the job number", () => {
  const job = { number: "SYD-J-26-0040" };

  it("starts at -1 and counts on", () => {
    expect(invoiceNumberFor(job, [])).toBe("SYD-J-26-0040-1");
    expect(invoiceNumberFor(job, [{ invoiceNumber: "SYD-J-26-0040-1" }])).toBe("SYD-J-26-0040-2");
  });

  it("skips a number already carried, whatever its case", () => {
    // two invoices so far, so -3 comes next, but -3 was typed by hand on one of them
    expect(invoiceNumberFor(job, [{ invoiceNumber: "SYD-J-26-0040-1" }, { invoiceNumber: "syd-j-26-0040-3" }])).toBe("SYD-J-26-0040-4");
  });

  it("never uses the lead number", () => {
    expect(invoiceNumberFor(job, [])).not.toContain("0041");
    expect(invoiceNumberFor(job, [])).not.toMatch(/^INV-/);
  });
});

describe("a record shows one number", () => {
  it("a job shows its job number only, not the lead number it started with", () => {
    const opp = { number: "SYD-J-26-0040", leadNumber: "SYD-26-0041", jobNumber: "SYD-J-26-0040", customerLegalName: "Acme" };
    expect(oppNumberParts(opp)).toEqual(["SYD-J-26-0040"]);
    expect(oppNumbers(opp)).toBe("SYD-J-26-0040");
  });

  it("a lead shows its lead number", () => {
    expect(oppNumbers({ number: "SYD-26-0041", leadNumber: "SYD-26-0041", customerLegalName: "Acme" })).toBe("SYD-26-0041");
  });

  it("shows nothing when the number is already the title", () => {
    expect(oppNumbers({ number: "SYD-26-0041" })).toBe("");
  });
});
