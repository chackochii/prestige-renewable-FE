// Small derived values for opportunity records.

/** The customer's name: the business, else the person - the lead number only when no name is recorded. */
export function oppTitle(opp) {
  const person = [opp?.customerFirstName, opp?.customerLastName].filter(Boolean).join(" ").trim();
  return opp?.customerLegalName || opp?.customerTradingName || person || opp?.number || "Untitled";
}

/**
 * The one number a record is known by: the lead number (SYD-26-0003) while it is a lead, and from
 * the moment the customer accepts the proposal - approvals to close - the job number (SYD-J-26-0002)
 * only. The server swaps `number` itself; the lead number it started with stays on the record as
 * `leadNumber` and is shown on the job's own page, nowhere else. Empty when the title already is it.
 */
export function oppNumbers(opp) {
  return oppNumberParts(opp).join(" · ");
}

/** The same numbers as separate pieces, so a narrow card can keep each one on a single line. */
export function oppNumberParts(opp) {
  return opp?.number && opp.number !== oppTitle(opp) ? [opp.number] : [];
}

/** Contracted value when accepted, otherwise the salesperson's early sizing. */
export function oppValue(opp) {
  const accepted = Number(opp?.acceptedValue) || 0;
  const estimated = Number(opp?.estimatedValue) || 0;
  return accepted || estimated;
}

