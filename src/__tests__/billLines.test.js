import { describe, expect, it } from "vitest";
import { readExtras, writeExtras } from "@/helpers/invoicing";
import { BILL_PREFIX, billLineName, billTitle, withBillLines } from "@/helpers/billLines";

describe("how a bill reads on an invoice", () => {
  it("drops the file extension and tidies the name", () => {
    expect(billTitle("Bunnings_receipt.pdf")).toBe("Bunnings receipt");
    expect(billTitle("  cable   run .JPG ")).toBe("cable run");
    expect(billTitle("IMG_2041.heic")).toBe("IMG 2041");
  });

  it("keeps a dot that is not an extension", () => {
    expect(billTitle("invoice 12.5 cable")).toBe("invoice 12.5 cable");
  });

  it("never comes out empty", () => {
    expect(billTitle("")).toBe("bill");
    expect(billTitle(undefined)).toBe("bill");
    expect(billTitle(".pdf")).toBe("bill");
  });

  it("starts with Extra materials and fits an extras line", () => {
    expect(billLineName("Bunnings.pdf")).toBe(`${BILL_PREFIX}Bunnings`);
    expect(billLineName(`${"x".repeat(400)}.pdf`).length).toBeLessThanOrEqual(200);
  });
});

describe("one fixed line per bill", () => {
  it("gives each bill its line and keeps everything else on it", () => {
    const [a] = withBillLines([{ id: 7, name: "Screws.pdf", size: 10, source: "crew" }]);
    expect(a).toEqual({ id: 7, name: "Screws.pdf", size: 10, source: "crew", line: "Extra materials: Screws" });
  });

  it("numbers bills that share a name, so ticking one does not tick the other", () => {
    const lines = withBillLines([
      { id: 1, name: "Receipt.pdf" },
      { id: 2, name: "Receipt.jpg" },
      { id: 3, name: "Receipt.png" },
    ]).map((b) => b.line);
    expect(lines).toEqual(["Extra materials: Receipt", "Extra materials: Receipt (2)", "Extra materials: Receipt (3)"]);
  });

  it("steps round a line a variation already uses", () => {
    const [bill] = withBillLines([{ id: 1, name: "Cable.pdf" }], ["Extra materials: Cable"]);
    expect(bill.line).toBe("Extra materials: Cable (2)");
  });

  it("numbers a very long name without passing the limit", () => {
    const long = `${"y".repeat(300)}.pdf`;
    const lines = withBillLines([{ id: 1, name: long }, { id: 2, name: long }]).map((b) => b.line);
    expect(lines[0]).not.toBe(lines[1]);
    expect(lines.every((l) => l.length <= 200)).toBe(true);
    expect(lines[1].endsWith(" (2)")).toBe(true);
  });

  it("gives the same lines every time for the same bills", () => {
    const bills = [{ id: 1, name: "A.pdf" }, { id: 2, name: "A.pdf" }];
    expect(withBillLines(bills).map((b) => b.line)).toEqual(withBillLines(bills).map((b) => b.line));
  });

  it("copes with no bills", () => {
    expect(withBillLines(undefined)).toEqual([]);
    expect(withBillLines([])).toEqual([]);
  });
});

describe("a charged bill survives being saved on the invoice", () => {
  it("comes back from the invoice notes as the same line and price", () => {
    const [bill] = withBillLines([{ id: 1, name: "Bunnings_receipt.pdf" }]);
    const notes = writeExtras([{ description: bill.line, amount: 86.5 }]);
    expect(notes).toBe("+ 86.50 | Extra materials: Bunnings receipt");
    expect(readExtras(notes)).toEqual([{ description: bill.line, amount: 86.5 }]);
  });

  it("copes with a bar in the bill's name", () => {
    const [bill] = withBillLines([{ id: 1, name: "a | b.pdf" }]);
    const [back] = readExtras(writeExtras([{ description: bill.line, amount: 10 }]));
    expect(back.description).toBe(bill.line);
  });
});
