// Recording money against an invoice. With a receipt the customer sent through
// their form this is the check: look at it, then approve (the payment is
// recorded) or reject it with a reason. Without one, the office records the
// payment itself and may attach the receipt it was sent.

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import ReceiptFields, { ReceiptPreview } from "@/features/invoicing/ReceiptFields";
import { dateFromToday, money, receiptProblems } from "@/helpers/invoicing";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { fetchDocumentBlob, uploadOpportunityAttachment } from "@/services/api/leadsApi";
import { checkReceipt, recordPayment } from "@/slices/invoicingSlice";
import { useAppDispatch } from "@/store";

export default function ReceiptModal({ payment, onClose, onDone }) {
  const dispatch = useAppDispatch();
  // Taken when the dialog opens: a refresh behind it must not change what is being checked.
  const [sent] = useState(() => (payment.submission?.status === "waiting" ? payment.submission : null));
  const [value, setValue] = useState(() => ({
    file: null,
    amount: sent?.amount ?? payment.balance,
    paidAt: sent?.paidAt || dateFromToday(),
    method: sent?.method || "bank_transfer",
    reference: sent?.reference || "",
  }));
  const [proof, setProof] = useState(null); // the file the customer sent
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const oppId = payment.job.id;
  const documentId = sent?.documentId;
  useEffect(() => {
    if (!documentId) return undefined;
    let live = true;
    fetchDocumentBlob(oppId, documentId)
      .then((blob) => live && setProof(blob))
      .catch((err) => live && setError(`The receipt file could not be opened: ${err.message}`));
    return () => {
      live = false;
    };
  }, [oppId, documentId]);

  const amount = Number(value.amount) || 0;
  const tooMuch = amount > payment.balance + 0.005;
  const problems = receiptProblems(value, { maxAmount: payment.balance });
  const invalid = Boolean(problems.amount || problems.paidAt);
  const label = payment.invoiceNumber || payment.description;

  const details = () => ({ amount, receivedAt: value.paidAt || undefined, method: value.method, reference: value.reference.trim() || undefined });

  const approve = async () => {
    if (invalid) return setError(problems.amount || problems.paidAt);
    setBusy(true);
    setError("");
    try {
      await dispatch(
        sent
          ? checkReceipt({ id: payment.id, body: { decision: "approve", ...details() } })
          : recordPayment({ id: payment.id, body: { ...details(), note: value.file ? `Receipt checked: ${value.file.name}`.slice(0, 500) : undefined } }),
      ).unwrap();
    } catch (err) {
      setError(err);
      return setBusy(false);
    }
    // The payment is recorded. What follows must not look like it failed.
    let note = `${money(amount)} recorded against ${label}.`;
    if (value.file) {
      try {
        await uploadOpportunityAttachment(oppId, "payment_receipt", value.file);
        note += " The receipt is saved in the job's documents.";
      } catch (err) {
        note += ` The receipt file was not saved to the job: ${err.message}`;
      }
    }
    return onDone(note);
  };

  const reject = async () => {
    if (!reason.trim()) return setError("Say why, so the customer knows what to send instead.");
    setBusy(true);
    try {
      await dispatch(checkReceipt({ id: payment.id, body: { decision: "reject", reason: reason.trim() } })).unwrap();
      return onDone("Receipt rejected. The customer's form now asks for another - let them know.");
    } catch (err) {
      setError(err);
      return setBusy(false);
    }
  };

  return (
    <Modal
      className="wide"
      title={sent ? "Check the receipt" : "Record a payment"}
      body={`${label} · ${payment.job.customer} · ${money(payment.balance)} outstanding`}
      onClose={onClose}
      confirmClose={false}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Close
          </button>
          {sent ? (
            <button type="button" className="btn btn-danger" disabled={busy || (rejecting && !reason.trim())} onClick={() => (rejecting ? reject() : setRejecting(true))}>
              <XCircle size={14} /> {rejecting ? "Confirm reject" : "Reject"}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={busy || invalid} onClick={approve}>
            <CheckCircle2 size={14} /> {busy ? "Saving…" : sent ? "Approve - the client has paid" : "Record payment"}
          </button>
        </>
      }
    >
      {sent ? (
        <>
          <p className="row-meta">
            {payment.acceptance ? `Invoice accepted by ${payment.acceptance.name} on ${formatDate(payment.acceptance.at)}. ` : ""}
            Receipt sent {formatDate(sent.at, { withTime: true })}. Check the money is in your account before approving.
          </p>
          {proof ? <ReceiptPreview file={proof} name={sent.fileName} /> : <p className="row-meta">Opening {sent.fileName}…</p>}
        </>
      ) : null}
      <ReceiptFields value={value} onChange={setValue} showFile={!sent} disabled={busy} maxAmount={payment.balance} />
      {!tooMuch && amount > 0 && amount < payment.balance ? <Alert tone="info">{money(payment.balance - amount)} will still be owing after this.</Alert> : null}
      {rejecting ? (
        <Field label="Why is it rejected?" required htmlFor="rc-reason">
          <textarea id="rc-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Modal>
  );
}
