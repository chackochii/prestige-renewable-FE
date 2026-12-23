// A link to a file kept on a job, listed as { id, name } (a construction bill, the
// CCEW, a signed SWMS ...). A picture or a PDF opens in the file viewer, with
// Previous / Next through the viewable files in `files` (the list it sits in); any
// other file (a Word document, an iPhone HEIC photo) is saved to the computer.
// The file is fetched through the API with the person's sign-in.
//
//   <StoredFileLink oppId={opp.id} file={bill} files={bills} className="row-title" />
//   <StoredFileLink oppId={opp.id} file={ccew}>Open the CCEW</StoredFileLink>

import { useState } from "react";
import { viewKind } from "@/helpers/imageFile";
import { viewerImageOf } from "@/helpers/viewerImages";
import { useImageViewer } from "@/hooks/useImageViewer";
import { fetchDocumentBlob } from "@/services/api/leadsApi";

const nameOf = (f) => f.filename || f.name || "File";
const viewable = (f) => viewKind({ mime: f.mime || f.contentType, type: f.type, filename: f.filename, name: f.name }) !== null;

/** Saves a blob under a name, as a click on a download link would. */
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export default function StoredFileLink({ oppId, file, files, className = "", children, ...rest }) {
  const { show, viewer } = useImageViewer();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = nameOf(file);
  const canView = viewable(file);

  const open = async () => {
    setError("");
    if (canView) {
      const list = (files?.length ? files : [file]).filter(viewable);
      const at = Math.max(list.findIndex((f) => f.id === file.id), 0);
      show(list.map((f) => viewerImageOf({ ...f, filename: nameOf(f) }, oppId)), at);
      return;
    }
    setBusy(true);
    try {
      saveBlob(await fetchDocumentBlob(oppId, file.id), name);
    } catch (err) {
      setError(`${name} could not be opened: ${err.message || "try again"}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={`link-btn ${className}`.trim()} onClick={open} disabled={busy} title={canView ? `View ${name}` : `Download ${name}`} {...rest}>
        {children ?? name}
      </button>
      {error ? <span className="field-error" style={{ display: "block" }}>{error}</span> : null}
      {viewer}
    </>
  );
}
