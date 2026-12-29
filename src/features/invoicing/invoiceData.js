// Everything an invoice shows, put together from the payment, its job and the
// business unit - for the PDF and the email.

import { COMPANY } from "@/constants/proposalTerms";
import { baseAmountOf, readExtras } from "@/helpers/invoicing";
import { oppTitle } from "@/helpers/opportunity";

// Each invoice keeps the bank details it was sent with; the last ones typed are
// remembered in this browser, per unit, to fill in the next.
const detailsKey = (unitId) => `invoice-payment-details:${unitId}`;
export const readPaymentDetails = (unitId) => {
  try {
    return localStorage.getItem(detailsKey(unitId)) || "";
  } catch {
    return "";
  }
};
export const savePaymentDetails = (unitId, value) => {
  try {
    localStorage.setItem(detailsKey(unitId), value);
  } catch {
    // Private windows may refuse; the details still go on this email.
  }
};

const siteAddress = (job) => [job?.siteLine1, [job?.siteSuburb, job?.siteState, job?.sitePostcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");

export function invoiceData({ payment, job, unit }) {
  return {
    paymentId: payment.id,
    number: payment.invoiceNumber || `${payment.job.number}-${payment.id}`,
    date: payment.createdAt,
    dueAt: payment.dueAt,
    jobNumber: payment.job.number,
    description: payment.description,
    lines: [{ description: payment.description, amount: baseAmountOf(payment) }, ...readExtras(payment.notes)],
    amountInc: payment.amountInc,
    gstAmount: payment.gstAmount,
    gstRatePct: payment.gstRatePct,
    received: payment.received,
    balance: payment.balance,
    status: payment.status,
    customer: {
      name: job ? oppTitle(job) : payment.job.customer,
      firstName: job?.customerFirstName || "",
      email: job?.customerEmail || payment.job.email || "",
      phone: job?.customerPhone || payment.job.phone || "",
      address: siteAddress(job),
    },
    business: {
      name: unit?.name || COMPANY.name,
      brand: unit?.brand,
      code: unit?.code,
      legalName: unit?.legalName || COMPANY.legalName,
      abn: unit?.abn || COMPANY.abn,
      address: unit?.address || COMPANY.address,
    },
    paymentDetails: payment.paymentDetails || readPaymentDetails(payment.businessUnit.id),
  };
}
