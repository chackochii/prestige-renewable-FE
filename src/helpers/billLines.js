// A bill uploaded under Construction's extra materials, as the line it would be on the final invoice.
// The invoice tells its lines apart by their wording, so each bill gets one fixed, unique line of text:
// the same bill always comes back to the same line, and a ticked bill can be told from a typed-in one.

const MAX_LINE = 200; // what an extras line may hold (the same limit as the "Other extra charges" box)
export const BILL_PREFIX = "Extra materials: ";

const tidy = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

/** A file name as it reads to the customer: no ".pdf" / ".jpg", underscores as spaces. */
export const billTitle = (name) => tidy(tidy(name).replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/_+/g, " ")) || "bill";

/** The invoice line for a bill with this file name. */
export const billLineName = (name) => `${BILL_PREFIX}${billTitle(name)}`.slice(0, MAX_LINE).trim();

/**
 * Each bill with the line it is charged as (`line`). Two bills with the same name are numbered, and so is a bill whose
 * line is the same as one in `taken` (the variations' lines), so that ticking one never ticks another.
 */
export function withBillLines(bills, taken = []) {
  const used = new Set(taken);
  return (bills ?? []).map((bill) => {
    const base = billLineName(bill.name);
    let line = base;
    for (let n = 2; used.has(line); n += 1) {
      const tail = ` (${n})`;
      line = `${base.slice(0, MAX_LINE - tail.length).trim()}${tail}`;
    }
    used.add(line);
    return { ...bill, line };
  });
}
