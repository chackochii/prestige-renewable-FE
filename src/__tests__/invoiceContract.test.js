import { describe, expect, it } from "vitest";
import { contractIncGstOf } from "@/helpers/invoiceContract";

// Invoices are raised in GST-inclusive amounts, so billing works from the price with GST.
describe("contractIncGstOf", () => {
  it("uses the stored inclusive price", () => {
    expect(contractIncGstOf({ acceptedValue: "14961.70", acceptedValueIncGst: "16457.87" })).toBe(16457.87);
  });
  it("adds 10% to the ex-GST price when the inclusive one is missing", () => {
    expect(contractIncGstOf({ acceptedValue: 10000 })).toBe(11000);
  });
  it("is 0 when nothing was accepted", () => {
    expect(contractIncGstOf({})).toBe(0);
    expect(contractIncGstOf(null)).toBe(0);
  });
});
