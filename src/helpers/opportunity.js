// Small derived values for opportunity records.

/** The customer's name: the business, else the person - the lead number only when no name is recorded. */
export function oppTitle(opp) {
  const person = [opp?.customerFirstName, opp?.customerLastName].filter(Boolean).join(" ").trim();
  return opp?.customerLegalName || opp?.customerTradingName || person || opp?.number || "Untitled";
}

/**
 * The numbers a record is known by: a signed job reads "Job SYD-PRJ-26-0002 · SYD-26-0003" (its
 * job number, opened when the customer accepted the proposal, then the lead number it started
 * with); a lead just has the lead number. Empty when there is nothing to add to the title.
 */
export function oppNumbers(opp) {
  return oppNumberParts(opp).join(" · ");
}

/** The same numbers as separate pieces, so a narrow card can keep each one on a single line. */
export function oppNumberParts(opp) {
  const lead = opp?.number && opp.number !== oppTitle(opp) ? opp.number : "";
  return [opp?.jobNumber ? `Job ${opp.jobNumber}` : "", lead].filter(Boolean);
}

/** Contracted value when accepted, otherwise the salesperson's early sizing. */
export function oppValue(opp) {
  const accepted = Number(opp?.acceptedValue) || 0;
  const estimated = Number(opp?.estimatedValue) || 0;
  return accepted || estimated;
}

