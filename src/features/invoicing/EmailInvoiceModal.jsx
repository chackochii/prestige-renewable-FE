// Emailing an invoice from the sender's own mail: the message opens filled in,
// with the link to the customer's form (accept the invoice, upload the payment
// receipt), and the PDF downloads to be attached. There is no server-side email.

import { useEffect, useState } from "react";
import { Copy, Download, Mail } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import { invoiceData, savePaymentDetails } from "@/features/invoicing/invoiceData";
import { copyText } from "@/helpers/clipboard";
import { emailProblem, invoiceEmailBody, invoiceEmailSubject } from "@/helpers/invoicing";
import { gmailComposeUrl, mailtoUrl, navigateTab, openMailApp, openPendingTab } from "@/helpers/proposals";
import { downloadTaxInvoicePdf } from "@/helpers/taxInvoicePdf";
import { createInvoiceLink } from "@/services/api/invoicingApi";

export default function EmailInvoiceModal({ payment, job, unit, senderName, onClose }) {
  const [base] = useState(() => invoiceData({ payment, job, unit }));
  const [to, setTo] = useState(base.customer.email);
  const [details, setDetails] = useState(base.paymentDetails);
  const [link, setLink] = useState("");
  const [edited, setEdited] = useState(null); // the message once typed into; until then it follows the fields
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    createInvoiceLink(payment.id)
      .then((made) => live && setLink(made.url))
      .catch((err) => live && setError(`The customer's link could not be made: ${err.message}`));
    return () => {
      live = false;
    };
  }, [payment.id]);

  const invoice = { ...base, paymentDetails: details.trim() };
  const body = edited ?? (link ? invoiceEmailBody({ invoice, link, senderName }) : "Making the customer's link…");
  const message = { to: to.trim(), subject: invoiceEmailSubject(invoice), body };
  const ready = Boolean(link);
  const toProblem = emailProblem(to);

  const changeDetails = (next) => {
    setDetails(next);
    savePaymentDetails(payment.businessUnit.id, next);
  };

  // The customer's form shows how to pay, so what is typed here is saved to the invoice before it goes out.
  const saveDetails = async () => {
    try {
      await createInvoiceLink(payment.id, { paymentDetails: invoice.paymentDetails });
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const download = () => downloadTaxInvoicePdf(invoice).catch(() => setError("The PDF could not be made. Please try again."));

  const openApp = async () => {
    setError("");
    if (!(await saveDetails())) return;
    await download();
    openMailApp(mailtoUrl(message));
  };

  const openGmail = async () => {
    setError("");
    const tab = openPendingTab(); // from the click, before waiting on the server
    if (!(await saveDetails())) return tab?.close();
    await download();
    if (!navigateTab(tab, gmailComposeUrl(message))) setError("Your browser blocked the new tab. Allow pop-ups, or use the email app button.");
    return undefined;
  };

  const copyLink = async () => {
    setError("");
    if (!(await saveDetails())) return;
    setCopied(await copyText(link));
  };

  return (
    <Modal
      className="wide"
      title="Email the invoice"
      body={`${invoice.number} · ${invoice.customer.name}`}
      onClose={onClose}
      confirmClose={false}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={download}>
            <Download size={14} /> Download PDF
          </button>
          <button type="button" className="btn btn-ghost" onClick={copyLink} disabled={!ready}>
            <Copy size={14} /> {copied ? "Link copied" : "Copy link"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={openGmail} disabled={!ready || Boolean(toProblem)}>
            <Mail size={14} /> Open Gmail
          </button>
          <button type="button" className="btn btn-primary" onClick={openApp} disabled={!ready || Boolean(toProblem)}>
            <Mail size={14} /> Open email app
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field className="span-2" label="To" required htmlFor="inv-to" error={toProblem}>
          <input id="inv-to" type="email" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field className="span-2" label="How to pay" hint="bank name, BSB and account - shown on the invoice and the customer's form" htmlFor="inv-pay">
          <textarea id="inv-pay" rows={3} maxLength={500} value={details} onChange={(e) => changeDetails(e.target.value)} />
        </Field>
        <Field className="span-2" label="Message" htmlFor="inv-body">
          <textarea id="inv-body" rows={10} value={body} readOnly={!ready} onChange={(e) => setEdited(e.target.value)} />
        </Field>
      </div>
      {!details.trim() ? <Alert tone="warning">No payment details yet - the customer will not know where to pay.</Alert> : null}
      {edited !== null && link && !edited.includes(link) ? <Alert tone="warning">The message no longer has the customer&apos;s link in it.</Alert> : null}
      {/\/\/(localhost|127\.)/.test(link) ? (
        <Alert tone="warning">This link points at this computer, so the customer cannot open it. It will work once the app is online.</Alert>
      ) : null}
      <p className="row-meta">The PDF downloads to your computer. Attach it to the email before you send it.</p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Modal>
  );
}
