import { describe, expect, it } from "vitest";
import { documentKind, lineEffect, quotePayload, quoteProblem, quoteTotals, withGst } from "@/features/purchasing/quoteMath";
import { purchaseOrderEmail, quoteRequestEmail } from "@/helpers/purchaseOrderEmail";
import { poStatus } from "@/features/inventory/inventoryOptions";

const line = { lineId: 1, productId: 10, label: "Panel 440W", unit: "each", quantity: 20, unitCost: 0, allocations: [{ requestId: 1, quantity: 12 }, { requestId: 2, quantity: 8 }] };
const po = {
  id: 5,
  number: "PO-27-0007",
  source: "inventory",
  status: "quote_requested",
  supplier: { name: "Sun Supply", email: "orders@sun.example" },
  deliverTo: { kind: "warehouse", warehouse: { name: "Main", address: "1 Test St" } },
  lines: [{ ...line, sku: "P440" }],
  extras: [{ description: "Freight", quantity: 1, unitCost: 0 }],
  createdAt: "2027-01-02T00:00:00Z",
  quoteRequestedAt: "2027-01-03T00:00:00Z",
};

describe("supplier quote maths", () => {
  it("adds 10% GST on the ex-GST total", () => {
    expect(withGst(1000)).toEqual({ subtotal: 1000, gst: 100, total: 1100 });
    expect(quoteTotals([{ quantity: 2, unitCost: 10.5 }, { quantity: 5, unitCost: 3, removed: true }], [{ quantity: 1, unitCost: 20 }])).toEqual({ subtotal: 41, gst: 4.1, total: 45.1 });
  });

  it("says what a quantity change does to the jobs", () => {
    expect(lineEffect(line, 15)).toEqual({ backToOrder: 5, extraStock: 0 });
    expect(lineEffect(line, 25)).toEqual({ backToOrder: 0, extraStock: 5 });
    expect(lineEffect(line, 20)).toEqual({ backToOrder: 0, extraStock: 0 });
    expect(lineEffect(line, 20, true)).toEqual({ backToOrder: 20, extraStock: 0 });
  });

  it("remembers what the jobs asked for after a line was cut back", () => {
    const cut = { quantity: 8, allocations: [{ requestId: 1, quantity: 8 }], askedAllocations: [{ requestId: 1, quantity: 10 }] };
    expect(lineEffect(cut, 10)).toEqual({ backToOrder: 0, extraStock: 0 });
    expect(lineEffect(cut, 8)).toEqual({ backToOrder: 2, extraStock: 0 });
    expect(lineEffect(cut, 12)).toEqual({ backToOrder: 0, extraStock: 2 });
  });

  it("needs a price and a quantity on every product kept", () => {
    expect(quoteProblem([{ ...line, unitCost: "" }])).toMatch(/unit price/);
    expect(quoteProblem([{ ...line, quantity: 0, unitCost: 5 }])).toMatch(/quantity above 0/);
    expect(quoteProblem([{ ...line, unitCost: 5, removed: true }])).toMatch(/at least one product/);
    expect(quoteProblem([{ ...line, unitCost: 189.5 }])).toBe("");
    expect(quotePayload([{ ...line, unitCost: "189.5" }, { ...line, lineId: 2, removed: true }], [{ description: " Freight ", quantity: 1, unitCost: "80" }, { description: "", quantity: 1 }], " Q-1 ")).toEqual({
      lines: [{ lineId: 1, quantity: 20, unitCost: 189.5 }],
      extras: [{ description: "Freight", quantity: 1, unitCost: 80 }],
      supplierQuoteRef: "Q-1",
    });
  });

  it("is a request for quote until the supplier's prices are in", () => {
    expect(documentKind({ source: "inventory", status: "draft" })).toBe("quote_request");
    expect(documentKind({ source: "inventory", status: "quote_requested" })).toBe("quote_request");
    expect(documentKind({ source: "inventory", status: "quote_received" })).toBe("order");
    expect(documentKind({ number: "PO-1" })).toBe("order"); // the supplier's page
    expect(poStatus({ source: "inventory", status: "draft" }).label).toBe("Quote request · not sent");
    expect(poStatus({ source: "inventory", status: "quote_requested" }).label).toBe("Quote requested");
    expect(poStatus({ source: "inventory", status: "quote_received", approved: false }).label).toMatch(/awaiting approval/);
    expect(poStatus({ source: "inventory", status: "quote_received", approved: true }).label).toBe("Approved — to send");
  });
});

describe("supplier emails", () => {
  it("asks for prices without showing any", () => {
    const email = quoteRequestEmail({ po, sender: { name: "Sam" } });
    expect(email.subject).toMatch(/^Request for quote PO-27-0007/);
    expect(email.to).toBe("orders@sun.example");
    expect(email.body).toMatch(/unit price of each item, excluding GST/);
    expect(email.body).toMatch(/1\. Panel 440W \(P440\) - 20 each\n/);
    expect(email.body).not.toMatch(/\$/);
    expect(email.body).toMatch(/This is not an order yet/);
    expect(quoteRequestEmail({ po, sender: {}, reminder: true }).subject).toMatch(/^Reminder: request for quote/);
  });

  it("sends the order at the quoted prices with GST", () => {
    const priced = { ...po, status: "sent", priced: true, supplierQuoteRef: "Q-77", total: 3870, lines: [{ ...po.lines[0], unitCost: 189.5 }], extras: [{ description: "Freight", quantity: 1, unitCost: 80 }] };
    const email = purchaseOrderEmail({ po: priced, link: "https://x/po/1", sender: { name: "Sam" } });
    expect(email.subject).toMatch(/^Purchase order PO-27-0007/);
    expect(email.body).toMatch(/Thank you for your quote Q-77/);
    expect(email.body).toMatch(/Panel 440W \(P440\) - 20 each x \$189\.50 = \$3,790\.00/);
    expect(email.body).toMatch(/Subtotal \(ex GST\): \$3,870\.00\nGST: \$387\.00\nTotal \(inc GST\): \$4,257\.00/);
    expect(email.body).toMatch(/https:\/\/x\/po\/1/);
    // An older order never priced from a quote: no prices.
    expect(purchaseOrderEmail({ po: { ...priced, priced: false }, link: "l", sender: {} }).body).not.toMatch(/\$/);
  });
});
