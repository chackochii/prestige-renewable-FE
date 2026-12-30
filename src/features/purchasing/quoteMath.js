// The sums behind a supplier's quote on a purchase order: GST, totals, what a
// quantity change does to the jobs, and which document an order is at its
// stage. The server checks the same (prestige-be inventory/quoteRules.js).

export const GST_RATE_PCT = 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const q3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

/** An ex-GST amount → { subtotal, gst, total } (total includes GST). */
export const withGst = (exGst) => {
  const subtotal = round2(exGst);
  const gst = round2(subtotal * (GST_RATE_PCT / 100));
  return { subtotal, gst, total: round2(subtotal + gst) };
};

/** Rows on screen ({ quantity, unitCost, removed? }) and additional items → { subtotal, gst, total }. */
export const quoteTotals = (rows = [], extras = []) =>
  withGst(
    rows.filter((r) => !r.removed).reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.unitCost) || 0), 0) +
      extras.reduce((s, x) => s + (Number(x.quantity) || 0) * (Number(x.unitCost) || 0), 0),
  );

/** What the jobs asked for on a line when the quote was requested (a line cut back on an earlier quote remembers it). */
export const jobsNeed = (line) => {
  const asked = Array.isArray(line.askedAllocations) && line.askedAllocations.length ? line.askedAllocations : line.allocations ?? [];
  return q3(asked.reduce((s, a) => s + (Number(a.quantity) || 0), 0));
};

/**
 * A line's quantity changed (or the line taken off) → what it does:
 * { backToOrder } of what the jobs asked for, or { extraStock } beyond what was ordered.
 */
export function lineEffect(line, quantity, removed = false) {
  const need = jobsNeed(line);
  if (removed) return { backToOrder: need, extraStock: 0 };
  const q = Number(quantity) || 0;
  return { backToOrder: q3(Math.max(0, need - q)), extraStock: q3(Math.max(0, q - Math.max(need, Number(line.quantity) || 0))) };
}

/** What a typed quote still needs before it can be saved, or "". */
export function quoteProblem(rows = []) {
  const kept = rows.filter((r) => !r.removed);
  if (!kept.length) return "Keep at least one product on the order.";
  for (const r of kept) {
    if (!(Number(r.quantity) > 0)) return `${r.label}: enter a quantity above 0, or take it off.`;
    if (r.trackSerials && !Number.isInteger(Number(r.quantity))) return `${r.label} is ordered in whole units.`;
    if (!(Number(r.unitCost) > 0)) return `${r.label}: enter the supplier's unit price.`;
  }
  return "";
}

/** The body for recording the quote. */
export const quotePayload = (rows, extras, supplierQuoteRef) => ({
  lines: rows.filter((r) => !r.removed).map((r) => ({ lineId: r.lineId, quantity: Number(r.quantity), unitCost: Number(r.unitCost) })),
  extras: extras.filter((x) => String(x.description || "").trim() && Number(x.quantity) > 0).map((x) => ({ description: x.description.trim(), quantity: Number(x.quantity), unitCost: Number(x.unitCost) || 0 })),
  supplierQuoteRef: String(supplierQuoteRef || "").trim(),
});

/** Which document an order is now: the quote request (asking for prices) until the supplier's quote is in, then the purchase order. */
export const documentKind = (po) => (po.source === "inventory" && ["draft", "quote_requested"].includes(po.status) ? "quote_request" : "order");
