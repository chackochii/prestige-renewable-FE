// The bills or receipts for a task's extra materials: PDFs or photos, uploaded to
// the job's documents and listed on the task.

import { useRef, useState } from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import StoredFileLink from "@/components/StoredFileLink";
import { compressImage } from "@/helpers/compressImage";
import { uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";

const MAX_BYTES = 10 * 1024 * 1024; // the server's limit
const MAX_BILLS = 20;
const okType = (f) => f.type === "application/pdf" || /^image\//.test(f.type) || /\.(pdf|jpe?g|png|webp|heic)$/i.test(f.name);
const size = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);

export default function TaskBills({ opp, t, setT, canEdit }) {
  const dispatch = useAppDispatch();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState([]);
  const bills = t.bills || [];

  const add = async (picked) => {
    const notes = [];
    const added = [];
    setBusy(true);
    for (const pick of [...picked]) {
      const file = await compressImage(pick); // a photo of a bill is made a smaller file; a PDF is left as it is
      if (!okType(file)) notes.push(`${file.name} is not a PDF or photo.`);
      else if (file.size > MAX_BYTES) notes.push(`${file.name} is over 10 MB.`);
      else if ([...bills, ...added].some((b) => b.name === file.name && b.size === file.size)) notes.push(`${file.name} is already uploaded.`);
      else if (bills.length + added.length >= MAX_BILLS) notes.push(`${file.name}: only ${MAX_BILLS} bills fit here.`);
      else {
        try {
          const saved = await dispatch(uploadOpportunityAttachment({ id: opp.id, category: "extra_bill", file })).unwrap();
          added.push({ id: saved.id, name: file.name, size: file.size });
        } catch (err) {
          notes.push(`${file.name}: ${typeof err === "string" ? err : err?.message || "could not be uploaded."}`);
        }
      }
    }
    if (added.length) setT({ bills: [...bills, ...added] });
    setProblems(notes);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="row-meta">Bills: {bills.length}</div>
        {canEdit ? (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Upload size={14} /> {busy ? "Uploading…" : "Upload bills"}
          </button>
        ) : null}
      </div>
      <input ref={inputRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      {problems.length ? (
        <Alert tone="warning" style={{ marginTop: 8 }}>
          {problems.map((p) => (
            <div key={p}>{p}</div>
          ))}
        </Alert>
      ) : null}
      {bills.length ? (
        <div className="list-stack" style={{ marginTop: 8 }}>
          {bills.map((b) => (
            <div key={b.id} className="list-row">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <FileText size={16} /> <StoredFileLink oppId={opp.id} file={b} files={bills} className="row-title" /> <span className="row-meta">{size(b.size)}</span>
                {b.source === "crew" ? <span className="row-meta" title={`Uploaded by the crew${b.by ? ` (${b.by})` : ""}`}>· from the crew</span> : null}
              </span>
              {canEdit ? (
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${b.name}`} onClick={() => setT({ bills: bills.filter((x) => x.id !== b.id) })}>
                  <Trash2 size={14} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="row-meta" style={{ marginTop: 6 }}>No bills uploaded yet.</p>
      )}
    </div>
  );
}
