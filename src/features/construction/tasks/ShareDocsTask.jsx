// Documents the client has to be given, sent from the Warranty & handover tab:
//   1. Share CCEW with client - upload the certificate, then send the client a
//      secure download link from your own Gmail, email app or WhatsApp.
// The link is made by the server (which records who it went to); the message is
// only sent when you press send in the app that opens.

import { useRef, useState } from "react";
import { FileCheck2, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import StoredFileLink from "@/components/StoredFileLink";
import Badge from "@/components/Badge";
import SendToClient from "@/components/SendToClient";
import { COMPANY } from "@/constants/proposalTerms";
import { uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";

const MAX_BYTES = 10 * 1024 * 1024; // the server's limit
const linkFor = (token) => `${window.location.origin}/client-documents/${encodeURIComponent(token)}`;

export default function ShareDocsTask({ opp, unit, t, setT, canEdit, job }) {
  const dispatch = useAppDispatch();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const share = t.ccewShare;
  const file = t.ccew;
  const current = Boolean(file && share && share.fileId === Number(file.id)); // what was sent is what is on the job

  // A different file has not been sent to anyone, so the task is open again.
  const setFile = (ccew) => setT({ ccew, done: false, doneAt: undefined });

  const upload = async (picked) => {
    if (!picked) return;
    setError("");
    if (picked.size > MAX_BYTES) {
      setError(`${picked.name} is over 10 MB. Compress the PDF, or share a photo of it instead.`);
      return;
    }
    setBusy(true);
    try {
      const saved = await dispatch(uploadOpportunityAttachment({ id: opp.id, category: "ccew", file: picked })).unwrap();
      setFile({ id: saved.id, name: picked.name });
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "The file could not be uploaded.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const business = unit?.name || COMPANY.name;
  const subject = `Your Certificate of Compliance (CCEW) - ${opp.number}`;
  const messageFor = (link) =>
    [
      `Hi ${opp.customerFirstName || "there"},`,
      "",
      `Here is the Certificate of Compliance for Electrical Work (CCEW) for your installation (${opp.number}). Please download it and keep it with your records:`,
      link,
      "",
      "Kind regards,",
      business,
    ].join("\n");

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong>1. Share CCEW with client</strong>
        {current ? <Badge tone="success">Shared</Badge> : share ? <Badge tone="warning">Send it again</Badge> : <Badge tone="neutral">Not shared</Badge>}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div style={{ marginTop: 10 }}>
        <div className="row-meta" style={{ marginBottom: 6 }}>CCEW (PDF or photo, up to 10 MB)</div>
        {file ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <FileCheck2 size={16} /> <StoredFileLink oppId={opp.id} file={file} className="row-title" />
            {canEdit ? (
              <>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>Replace</button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setFile(undefined)}>Remove</button>
              </>
            ) : null}
          </div>
        ) : canEdit ? (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Upload size={14} /> {busy ? "Uploading…" : "Upload the CCEW"}
          </button>
        ) : (
          <p className="row-meta">No CCEW uploaded.</p>
        )}
        <input ref={inputRef} type="file" accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.heic,.heif,.tif,.tiff,.doc,.docx" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>

      <SendToClient
        defaultEmail={(share?.via === "email" ? share.to : opp.customerEmail) ?? ""}
        defaultPhone={(share?.via === "whatsapp" ? share.to : opp.customerPhone) ?? ""}
        sends={share?.sends}
        subject={subject}
        messageFor={messageFor}
        onSend={async (body) => linkFor((await job.shareCcew(body)).linkToken)}
        onCopyLink={current ? async () => linkFor((await job.ccewLink()).linkToken) : undefined}
        canEdit={canEdit}
        ready={!busy && Boolean(file)}
      />
      {!file ? <p className="row-meta" style={{ marginTop: 6 }}>Upload the CCEW to share it.</p> : null}
    </div>
  );
}
