// What a job is billed against: the accepted price WITH GST. `acceptedValue` on a
// job is the same price without GST (the pipeline and commission count it that
// way), but invoices are raised in GST-inclusive amounts, so billing screens
// work from this figure. Mirrors the server (modules/finance/contract.js).

const DEFAULT_GST_RATE_PCT = 10;

/** The GST rate of the quote the customer accepted: 0 for a no-GST quote; 10% when the job does not say. */
export function gstRateOf(job) {
  const rate = job?.acceptedGstRatePct;
  return rate === null || rate === undefined || rate === "" || !Number.isFinite(Number(rate)) ? DEFAULT_GST_RATE_PCT : Number(rate);
}

export function contractIncGstOf(job) {
  const inc = Number(job?.acceptedValueIncGst) || 0;
  if (inc > 0) return Math.round(inc * 100) / 100;
  return Math.round((Number(job?.acceptedValue) || 0) * (1 + gstRateOf(job) / 100) * 100) / 100;
}
