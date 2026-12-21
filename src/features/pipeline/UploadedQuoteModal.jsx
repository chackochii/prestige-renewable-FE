// Upload a finished quote PDF to send to the customer as it is.
//
// Opened from "Send to proposal". The PDF is filed on the job's documents,
// then saved as the next version of the job's quote with the total the
// estimator types in (the PDF's text is not read here - use the Quote tab's
// "Upload Quote" to turn a PDF's rows into a quote that can be edited). The
// version then appears in "What goes to the customer" beside the manual quote
// and any Solar + BESS proposal; the draft quote is not touched.

import { useRef, useState } from "react";
import { FileUp, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { saveUploadedQuoteVersion, uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";

const errText = (err, fallback) => (typeof err === "string" ? err : err?.message || fallback);
const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

export default function UploadedQuoteModal({ opp, defaultQuoteNumber = "", onSaved, onClose }) {
  const dispatch = useAppDispatch();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [total, setTotal] = useState("");
  const [quoteNumber, setQuoteNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const choose = (picked) => {
    if (!picked) return;
    if (!isPdf(picked)) {
      setError("Upload the quote as a PDF.");
      return;
    }
    setError("");
    setFile(picked);
  };

  const ready = Boolean(file) && Number(total) > 0 && !busy;

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const uploaded = await dispatch(uploadOpportunityAttachment({ id: opp.id, category: "external_quote", file })).unwrap();
      const version = await dispatch(
        saveUploadedQuoteVersion({ id: opp.id, body: { documentId: uploaded.id, grandTotal: Number(total), quoteNumber: quoteNumber.trim() || undefined } }),
      ).unwrap();
      onSaved(version);
    } catch (err) {
      setError(errText(err, "Could not save the uploaded quote."));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <FileUp size={18} /> Upload a quote to send
        </span>
      }
      confirmClose={false}
      onClose={busy ? () => {} : onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!ready}>
            {busy ? "Saving…" : "Save as a quote version"}
          </button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" style={{ marginBottom: 12 }}>
          {error}
        </Alert>
      ) : null}
      <p className="lede" style={{ marginBottom: 12 }}>
        The PDF is saved on this job and sent to the customer exactly as it is. Tell us its total so the job is priced - then choose it in “What goes to the customer”.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          choose(picked);
        }}
      />
      <button type="button" className="btn btn-ghost" onClick={() => inputRef.current?.click()} disabled={busy} style={{ marginBottom: 14 }}>
        <Upload size={14} /> {file ? "Choose a different PDF" : "Choose the PDF"}
      </button>
      {file ? <div className="row-meta" style={{ marginBottom: 14 }}>{file.name}</div> : null}
      <div className="form-grid">
        <Field label="Total including GST" required htmlFor="uq-total">
          <NumberInput id="uq-total" value={total} min={0} step="0.01" disabled={busy} onChange={setTotal} />
        </Field>
        <Field label="Quote number" hint="optional" htmlFor="uq-number">
          <input id="uq-number" type="text" maxLength={40} value={quoteNumber} placeholder={defaultQuoteNumber} disabled={busy} onChange={(e) => setQuoteNumber(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
