// Shows a purchase order's PDF (the list of items for the supplier), with a
// download button. Opened by "View PDF" and straight after "Send to supplier".

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import { downloadPurchaseOrderPdf, purchaseOrderPdfUrl } from "@/helpers/purchaseOrderPdf";

export default function PurchaseOrderPdfModal({ po, sent = false, onClose }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let created = "";
    purchaseOrderPdfUrl(po)
      .then((u) => {
        created = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setUrl(u);
      })
      .catch(() => !cancelled && setError("Could not build the PDF."));
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [po]);

  return (
    <Modal
      confirmClose={false}
      className="document"
      title={`${po.number} — ${po.supplier?.name ?? "supplier"}`}
      body={sent ? "Sent to the supplier. Download the PDF to email it, or keep it for your records." : undefined}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => downloadPurchaseOrderPdf(po)} disabled={!url}>
            <Download size={14} /> Download
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!url && !error ? <LoadingState label="Building the PDF…" /> : null}
      {url ? <iframe className="invoice-frame" src={url} title={`Purchase order ${po.number}`} /> : null}
    </Modal>
  );
}
