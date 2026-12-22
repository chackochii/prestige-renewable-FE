// The customer's invoice at /customer-invoice/:token - the link in the email
// that carried it. They accept it, then upload their payment receipt for the
// office to check. No sign-in: the token names this one invoice.

import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Clock, Download, FileText, Send } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import { COMPANY } from "@/constants/proposalTerms";
import ReceiptFields from "@/features/invoicing/ReceiptFields";
import { unitLogo } from "@/helpers/brand";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { dateFromToday, money, nameProblem, receiptProblems } from "@/helpers/invoicing";
import { downloadTaxInvoicePdf } from "@/helpers/taxInvoicePdf";
import { getErrorMessage } from "@/services/api/client";
import { acceptPublicInvoice, getPublicInvoice, submitPublicReceipt } from "@/services/api/invoicingApi";

const HEADING = { margin: "0 0 14px", fontSize: "calc(18px * var(--text-scale))", fontWeight: 700 };

function AcceptForm({ token, onDone }) {
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const nameError = nameProblem(name);

  const accept = async (e) => {
    e.preventDefault();
    setAttempted(true);
    if (nameError) return setError(""); // the problem is shown beside the name box
    if (!agreed) return setError("Tick the box to say you have checked the invoice and accept it.");
    setError("");
    setBusy(true);
    try {
      return onDone(await acceptPublicInvoice(token, name.trim()));
    } catch (err) {
      setError(getErrorMessage(err));
      return setBusy(false);
    }
  };

  return (
    <form onSubmit={accept}>
      <h2 style={HEADING}>1. Accept the invoice</h2>
      <Field label="Your name" required htmlFor="ci-name" error={attempted ? nameError : ""}>
        <input id="ci-name" value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} />
      </Field>
      <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "12px 0" }}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I have checked this invoice and accept it.</span>
      </label>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <CheckCircle2 size={14} /> {busy ? "Saving…" : "Accept invoice"}
      </button>
    </form>
  );
}

function UploadForm({ token, balance, onDone }) {
  const [value, setValue] = useState(() => ({ file: null, amount: balance, paidAt: dateFromToday(), method: "bank_transfer", reference: "" }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);

  const send = async (e) => {
    e.preventDefault();
    setAttempted(true);
    const problems = receiptProblems(value, { maxAmount: balance, fileRequired: true });
    setError("");
    if (problems.file || problems.amount || problems.paidAt) return undefined; // each is shown beside its box
    setBusy(true);
    try {
      return onDone(await submitPublicReceipt(token, { ...value, amount: Number(value.amount), reference: value.reference.trim() }));
    } catch (err) {
      setError(getErrorMessage(err));
      return setBusy(false);
    }
  };

  return (
    <form onSubmit={send}>
      <h2 style={HEADING}>2. Upload your payment receipt</h2>
      <ReceiptFields value={value} onChange={setValue} fileRequired disabled={busy} maxAmount={balance} attempted={attempted} />
      {error ? (
        <Alert tone="danger" style={{ marginTop: 12 }}>
          {error}
        </Alert>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: 14 }}>
        <Send size={14} /> {busy ? "Sending…" : "Send receipt"}
      </button>
    </form>
  );
}

// The unit's own details where it has them, the company's otherwise.
const withCompany = (invoice) => ({
  ...invoice,
  business: { ...invoice.business, legalName: invoice.business.legalName || COMPANY.legalName, abn: COMPANY.abn, address: COMPANY.address },
});

export default function CustomerInvoicePage() {
  const { token } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");

  const show = useCallback((data) => setInvoice(withCompany(data)), []);
  const load = useCallback(() => {
    getPublicInvoice(token)
      .then(show)
      .catch((err) => setError(getErrorMessage(err, "This invoice could not be loaded.")));
  }, [token, show]);

  useEffect(() => {
    load();
    // The office may have approved or rejected the receipt since.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  useEffect(() => {
    document.title = invoice ? `Invoice ${invoice.number} - ${invoice.business.name}` : "Invoice";
  }, [invoice]);

  const { submission, acceptance } = invoice ?? {};
  const cancelled = invoice?.status === "cancelled";
  const paid = invoice && !cancelled && invoice.balance <= 0;

  return (
    <div className="proposal-public">
      <header className="proposal-public-head">
        <div className="proposal-public-inner">{invoice ? <img {...unitLogo(invoice.business)} className="unit-logo" style={{ height: 48 }} /> : null}</div>
      </header>

      <main className="proposal-public-inner proposal-public-main">
        {error ? (
          <Alert tone="danger">{error}</Alert>
        ) : !invoice ? (
          <LoadingState label="Loading your invoice…" />
        ) : (
          <>
            <section className="proposal-public-card">
              <div className="proposal-public-title">
                <FileText size={20} />
                <div>
                  <h1>
                    Invoice {invoice.number} from {invoice.business.name}
                  </h1>
                  <div className="row-meta">
                    For {invoice.customer.name} · job {invoice.jobNumber}
                    {invoice.dueAt ? ` · due ${formatDate(invoice.dueAt)}` : ""}
                  </div>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {invoice.lines.map((line, i) => (
                      <tr key={i}>
                        <td>{line.description}</td>
                        <td style={{ textAlign: "right" }}>{money(line.amount)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td>
                        <strong>Total{invoice.gstAmount > 0 ? ` (includes ${money(invoice.gstAmount)} GST)` : ""}</strong>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <strong>{money(invoice.amountInc)}</strong>
                      </td>
                    </tr>
                    {invoice.received > 0 ? (
                      <tr>
                        <td>Still owing</td>
                        <td style={{ textAlign: "right" }}>{money(invoice.balance)}</td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>

              {invoice.paymentDetails ? (
                <p style={{ whiteSpace: "pre-wrap" }}>
                  <strong>How to pay</strong>
                  {"\n"}
                  {invoice.paymentDetails}
                  {"\n"}Reference: {invoice.number}
                </p>
              ) : null}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadTaxInvoicePdf(invoice).catch(() => setError("The PDF could not be made."))}>
                <Download size={14} /> Download PDF
              </button>
            </section>

            {cancelled ? (
              <Alert tone="warning">This invoice has been cancelled. Please do not pay it.</Alert>
            ) : paid ? (
              <Alert tone="success">
                <CheckCircle2 size={16} style={{ verticalAlign: "-3px" }} /> <strong>Payment confirmed.</strong> Nothing more is owing on this invoice. Thank you.
              </Alert>
            ) : submission?.status === "waiting" ? (
              <Alert tone="info">
                <Clock size={16} style={{ verticalAlign: "-3px" }} /> Receipt for {money(submission.amount)} sent {formatDate(submission.at, { withTime: true })}. We are checking it.
              </Alert>
            ) : (
              <>
                {submission?.status === "rejected" ? <Alert tone="warning">We could not accept your last receipt: {submission.reason}. Please send another.</Alert> : null}
                <section className="proposal-public-card">
                  {acceptance ? (
                    <>
                      <p className="row-meta">
                        Accepted by {acceptance.name} on {formatDate(acceptance.at, { withTime: true })}.
                      </p>
                      <UploadForm key={invoice.balance} token={token} balance={invoice.balance} onDone={show} />
                    </>
                  ) : (
                    <AcceptForm token={token} onDone={show} />
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
