// A document shared with a client, at /client-documents/:token - the link in the
// message the office sent. No sign-in: the token names this one file.

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Download, FileCheck2 } from "lucide-react";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import { unitLogo } from "@/helpers/brand";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { getErrorMessage } from "@/services/api/client";
import { fetchPublicClientDocumentFile, getPublicClientDocument } from "@/services/api/constructionApi";

export default function ClientDocumentPage() {
  const { token } = useParams();
  const [state, setState] = useState({ view: null, error: "" });
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState("");

  useEffect(() => {
    let alive = true;
    getPublicClientDocument(token)
      .then((view) => alive && setState({ view, error: "" }))
      .catch((err) => alive && setState({ view: null, error: getErrorMessage(err, "This document could not be opened.") }));
    return () => {
      alive = false;
    };
  }, [token]);

  const download = async () => {
    setBusy(true);
    setFileError("");
    try {
      const url = URL.createObjectURL(await fetchPublicClientDocumentFile(token));
      const link = document.createElement("a");
      link.href = url;
      link.download = state.view.document.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setFileError(getErrorMessage(err, "The file could not be downloaded. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const { view, error } = state;
  const logo = view ? unitLogo(view.business) : null;
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px" }}>
      {error ? <Alert tone="warning">{error}</Alert> : null}
      {!view && !error ? <LoadingState label="Opening your document…" /> : null}
      {view ? (
        <div className="card card-pad">
          {logo ? <img src={logo} alt={view.business.name || ""} style={{ maxWidth: 200, maxHeight: 56, marginBottom: 16 }} /> : <strong>{view.business.name}</strong>}
          <h1 style={{ margin: "8px 0" }}>Your document</h1>
          <p className="sub">
            {view.business.legalName || view.business.name} has shared this with you for job {view.number}
            {view.site ? ` at ${view.site}` : ""}.
          </p>
          <div className="list-row" style={{ marginTop: 16 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <FileCheck2 size={20} />
              <span>
                <span className="row-title">{view.document.title}</span>
                <span className="row-meta" style={{ display: "block" }}>
                  {view.document.name} · shared {formatDate(view.sharedAt)}
                </span>
              </span>
            </span>
          </div>
          {fileError ? <Alert tone="danger">{fileError}</Alert> : null}
          <button type="button" className="btn btn-primary" style={{ marginTop: 16 }} disabled={busy} onClick={download}>
            <Download size={16} /> {busy ? "Downloading…" : "Download"}
          </button>
        </div>
      ) : null}
    </main>
  );
}
