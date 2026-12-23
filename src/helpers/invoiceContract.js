// What a job is billed against: the accepted price WITH GST. `acceptedValue` on a
// job is the same price without GST (the pipeline and commission count it that
// way), but invoices are raised in GST-inclusive amounts, so billing screens
// work from this figure. Mirrors the server (modules/finance/contract.js).

const GST_FACTOR = 1.1;

export function contractIncGstOf(job) {
  const inc = Number(job?.acceptedValueIncGst) || 0;
  if (inc > 0) return Math.round(inc * 100) / 100;
  return Math.round((Number(job?.acceptedValue) || 0) * GST_FACTOR * 100) / 100;
}
