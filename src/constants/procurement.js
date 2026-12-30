// Procurement & delivery (stage 6): the stage and the vocabulary of its
// materials list — mirrored by prestige-be procurementService.js, where the
// rules are enforced. Procurement secures a job's materials: reserve stock
// from the warehouses nearest the site, request what none can cover from
// Inventory (which orders it), and the job moves on once every product line
// is covered.

export const PROCUREMENT_STAGE = {
  id: 6,
  key: "procurement",
  label: "Product Allocation",
  next: { id: 7, key: "site_works", short: "Construction", label: "Construction & commissioning" },
};

/** Where a product line stands. */
export const LINE_STATES = {
  covered: { label: "Secured", tone: "success" },
  requested: { label: "Requested from Inventory", tone: "info" },
  open: { label: "To secure", tone: "danger" },
};

export const PO_STATUSES = {
  draft: { label: "Draft", tone: "neutral" },
  quote_requested: { label: "Quote requested", tone: "info" },
  quote_received: { label: "Quote received", tone: "warning" },
  sent: { label: "Sent", tone: "info" },
  confirmed: { label: "Confirmed", tone: "info" },
  scheduled: { label: "Delivery booked", tone: "gold" },
  delivered: { label: "Received", tone: "success" },
};
