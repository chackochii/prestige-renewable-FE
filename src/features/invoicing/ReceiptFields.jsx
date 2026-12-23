// A payment receipt: the file and what was paid. The customer fills it in on
// their invoice form; the office fills or corrects it when recording a payment.

import { useEffect, useState } from "react";
import { ExternalLink, Eye } from "lucide-react";
import Alert from "@/components/Alert";
import { viewKind } from "@/helpers/imageFile";
import { useImageViewer } from "@/hooks/useImageViewer";
import Field from "@/components/Field";
import NumberInput from "@/components/NumberInput";
import { PAYMENT_METHODS, dateFromToday, receiptProblems } from "@/helpers/invoicing";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

/** `maxAmount`: what is still owing. `attempted`: the person has pressed send, so a missing file is pointed out too. */
export default function ReceiptFields({ value, onChange, fileRequired = false, showFile = true, disabled = false, maxAmount = null, attempted = false }) {
  const [problem, setProblem] = useState("");
  const problems = receiptProblems(value, { maxAmount, fileRequired: showFile && fileRequired });
  const set = (patch) => onChange({ ...value, ...patch });

  const pick = (file) => {
    if (!file) return set({ file: null });
    if (!TYPES.includes(file.type)) return setProblem("Attach a PDF or a photo (JPG, PNG or WEBP).");
    if (file.size > MAX_BYTES) return setProblem("That file is over 10 MB.");
    setProblem("");
    return set({ file });
  };

  return (
    <div className="form-grid">
      {showFile ? (
        <Field className="span-2" label="Payment receipt" required={fileRequired} hint="PDF or photo, up to 10 MB" htmlFor="rc-file" error={attempted ? problems.file : ""}>
          <input id="rc-file" type="file" accept={TYPES.join(",")} disabled={disabled} onChange={(e) => pick(e.target.files?.[0])} />
          {value.file ? <div className="row-meta">Attached: {value.file.name}</div> : null}
        </Field>
      ) : null}
      {problem ? (
        <div className="span-2">
          <Alert tone="danger">{problem}</Alert>
        </div>
      ) : null}
      <Field label="Amount paid ($)" required htmlFor="rc-amount" error={problems.amount}>
        <NumberInput id="rc-amount" value={value.amount} onChange={(amount) => set({ amount })} min={0} max={maxAmount ?? undefined} step="0.01" disabled={disabled} />
      </Field>
      <Field label="Date paid" required htmlFor="rc-date" error={problems.paidAt}>
        <input id="rc-date" type="date" value={value.paidAt} max={dateFromToday(0)} disabled={disabled} onChange={(e) => set({ paidAt: e.target.value })} />
      </Field>
      <Field label="Paid by" htmlFor="rc-method">
        <select id="rc-method" value={value.method} disabled={disabled} onChange={(e) => set({ method: e.target.value })}>
          {PAYMENT_METHODS.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Bank reference" hint="optional" htmlFor="rc-ref">
        <input id="rc-ref" value={value.reference} maxLength={120} disabled={disabled} onChange={(e) => set({ reference: e.target.value })} />
      </Field>
    </div>
  );
}

/** The attached receipt, to look at: a picture or a PDF in the file viewer, anything else as a link. */
export function ReceiptPreview({ file, name }) {
  const [url, setUrl] = useState("");
  const { show, viewer } = useImageViewer();
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  if (!url) return null;
  const kind = viewKind({ type: file.type, name });
  return (
    <div style={{ margin: "10px 0" }}>
      {kind === "image" ? (
        <button type="button" onClick={() => show([{ name, src: url, kind }])} title={`View ${name}`} aria-label={`View ${name}`} style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in", display: "block" }}>
          <img src={url} alt={name} style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 8, display: "block", marginBottom: 6 }} />
        </button>
      ) : null}
      {viewer}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {kind === "pdf" ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => show([{ name, src: url, kind }])} title={`View ${name}`} aria-label={`View ${name}`}>
            <Eye size={14} /> View the receipt
          </button>
        ) : kind !== "image" ? (
          <a className="btn btn-ghost btn-sm" href={url} target="_blank" rel="noreferrer" title={`Open ${name}`} aria-label={`Open ${name}`}>
            <ExternalLink size={14} /> Open the receipt
          </a>
        ) : null}
        <span className="row-meta">{name}</span>
      </div>
    </div>
  );
}
