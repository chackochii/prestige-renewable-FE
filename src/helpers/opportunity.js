// Small derived values for opportunity records.

/** The customer's name: the business, else the person - the lead number only when no name is recorded. */
export function oppTitle(opp) {
  const person = [opp?.customerFirstName, opp?.customerLastName].filter(Boolean).join(" ").trim();
  return opp?.customerLegalName || opp?.customerTradingName || person || opp?.number || "Untitled";
}

/** Contracted value when accepted, otherwise the salesperson's early sizing. */
export function oppValue(opp) {
  const accepted = Number(opp?.acceptedValue) || 0;
  const estimated = Number(opp?.estimatedValue) || 0;
  return accepted || estimated;
}

