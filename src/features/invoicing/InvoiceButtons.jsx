// What can be done with a raised invoice. The page owns the dialogs; this asks
// for one with onAction(type, payment).

import { Ban, CircleDollarSign, Download, ExternalLink, FileCheck2, Mail } from "lucide-react";
import { invoiceData } from "@/features/invoicing/invoiceData";
import { navigateTab, openPendingTab } from "@/helpers/proposals";
import { downloadTaxInvoicePdf } from "@/helpers/taxInvoicePdf";
import { createInvoiceLink } from "@/services/api/invoicingApi";

export default function InvoiceButtons({ payment, job, unit, canUpdate, onAction, onError }) {
  if (payment.status === "cancelled") return null;
  const owing = payment.balance > 0;
  const toCheck = payment.submission?.status === "waiting";

  const pdf = () => downloadTaxInvoicePdf(invoiceData({ payment, job, unit })).catch(() => onError("The PDF could not be made. Please try again."));

  const customerForm = async () => {
    const tab = openPendingTab(); // from the click, before waiting on the server
    try {
      const { token } = await createInvoiceLink(payment.id);
      // This app's own address, so the form opens here even when customers are sent the public one.
      if (!navigateTab(tab, `${window.location.origin}/customer-invoice/${token}`)) onError("Your browser blocked the new tab. Allow pop-ups and try again.");
    } catch (err) {
      tab?.close();
      onError(err.message);
    }
  };

  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
      <button type="button" className="btn btn-ghost btn-sm" title="Download PDF" aria-label="Download PDF" onClick={pdf}>
        <Download size={14} />
      </button>
      {canUpdate ? (
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAction("email", payment)}>
            <Mail size={14} /> Email
          </button>
          <button type="button" className="btn btn-ghost btn-sm" title="See the form the customer gets" onClick={customerForm}>
            <ExternalLink size={14} /> Customer form
          </button>
        </>
      ) : null}
      {canUpdate && toCheck ? (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onAction("receipt", payment)}>
          <FileCheck2 size={14} /> Check receipt
        </button>
      ) : canUpdate && owing ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAction("receipt", payment)}>
          <CircleDollarSign size={14} /> Record payment
        </button>
      ) : null}
      {canUpdate && !toCheck && !(payment.received > 0) ? (
        <button type="button" className="btn btn-ghost btn-sm" title="Cancel invoice" aria-label="Cancel invoice" onClick={() => onAction("cancel", payment)}>
          <Ban size={14} />
        </button>
      ) : null}
    </div>
  );
}
