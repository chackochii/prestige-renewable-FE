// Labels and small helpers for the Inventory screens. Keys mirror
// prestige-be/modules/inventory (stock movements, warehouses, orders).

export const MOVEMENT_KINDS = {
  opening: { label: "Opening stock", tone: "info" },
  receipt: { label: "Received", tone: "success" },
  issue: { label: "Issued to job", tone: "gold" },
  return: { label: "Returned from job", tone: "info" },
  transfer_out: { label: "Transfer out", tone: "neutral" },
  transfer_in: { label: "Transfer in", tone: "neutral" },
  adjustment: { label: "Stock count", tone: "warning" },
  write_off: { label: "Write-off", tone: "danger" },
};
export const movementKind = (key) => MOVEMENT_KINDS[key] ?? { label: key, tone: "neutral" };

export const WRITE_OFF_REASONS = [
  { key: "damaged", label: "Damaged" },
  { key: "faulty", label: "Faulty" },
  { key: "lost", label: "Lost / stolen" },
  { key: "expired", label: "Expired" },
  { key: "returned_to_supplier", label: "Returned to supplier" },
  { key: "other", label: "Other" },
];
export const ADJUSTMENT_REASONS = [
  { key: "stock_count", label: "Stock count" },
  { key: "found", label: "Found" },
  { key: "lost", label: "Lost" },
  { key: "correction", label: "Correction" },
  { key: "other", label: "Other" },
];
export const reasonLabel = (key) => [...WRITE_OFF_REASONS, ...ADJUSTMENT_REASONS].find((r) => r.key === key)?.label ?? key ?? "";

export const WAREHOUSE_KINDS = [
  { key: "warehouse", label: "Warehouse" },
  { key: "vehicle", label: "Van / vehicle" },
  { key: "site_store", label: "Site store" },
];
export const warehouseKind = (key) => WAREHOUSE_KINDS.find((k) => k.key === key)?.label ?? key;

export const PO_STATUSES = {
  draft: { label: "Draft", tone: "neutral" },
  quote_requested: { label: "Quote requested", tone: "info" },
  quote_received: { label: "Quote received", tone: "warning" },
  sent: { label: "Sent", tone: "info" },
  confirmed: { label: "Confirmed", tone: "info" },
  scheduled: { label: "Delivery booked", tone: "gold" },
  delivered: { label: "Received", tone: "success" },
  rejected: { label: "Rejected by supplier", tone: "danger" },
};
export const poStatus = (po) => {
  // An order raised in Procurement starts as a quote request; approval comes once the supplier's prices are in.
  if (po.status === "draft") return po.source === "inventory" ? { label: "Quote request · not sent", tone: "neutral" } : { label: "Draft", tone: "neutral" };
  if (po.status === "quote_received") return po.approved ? { label: "Approved — to send", tone: "gold" } : { label: "Quote received · awaiting approval", tone: "warning" };
  if (po.status !== "delivered" && po.receivedPct > 0) return { label: `Part received (${po.receivedPct}%)`, tone: "warning" };
  if (po.status === "confirmed" && po.supplierResponse?.decision === "accepted") return { label: "Accepted by supplier", tone: "success" };
  return PO_STATUSES[po.status] ?? { label: po.status, tone: "neutral" };
};

export const JOB_LINE_STATUS = {
  issued: { label: "Issued", tone: "success" },
  reserved: { label: "Reserved", tone: "success" },
  requested: { label: "Requested", tone: "info" },
  on_order: { label: "On order", tone: "info" },
  partly: { label: "Part covered", tone: "warning" },
  to_order: { label: "To order", tone: "danger" },
  none: { label: "—", tone: "neutral" },
};

/** 2, 2.5, 13.333 → "2", "2.5", "13.333". */
export const qty = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "0";
  return String(Math.round(v * 1000) / 1000);
};

/** Serials typed one per line (or comma separated) → a clean list. */
export const parseSerials = (text) => [...new Set(String(text || "").split(/[\n,]+/).map((s) => s.trim()).filter(Boolean))];
