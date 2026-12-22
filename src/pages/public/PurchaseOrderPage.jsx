// The supplier's purchase order at /purchase-order/:token - the link in the
// email we sent them. No sign-in: the short token names this one order and
// opens only its read-only copy, drawn as the same PDF that is attached, and
// the form where the supplier accepts or rejects it (once).

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Download, ExternalLink, FileText, ThumbsDown, ThumbsUp } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import { unitLogo } from "@/helpers/brand";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { downloadPurchaseOrderPdf, purchaseOrderPdfUrl } from "@/helpers/purchaseOrderPdf";
import { getErrorMessage } from "@/services/api/client";
import { getPublicPurchaseOrder, respondToPurchaseOrder } from "@/services/api/inventoryApi";

function AnswerForm({ token, onAnswered }) {
  const [name, setName] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null); // "accept" | "reject" while sending
  const [error, setError] = useState("");

  // The two buttons at the foot of the form each send their own answer.
  const answer = async (decision) => {
    if (!name.trim()) return setError("Please enter your name.");
    if (decision === "reject" && !note.trim()) return setError("Please say why you are rejecting the order.");
    setBusy(decision);
    setError("");
    try {
      onAnswered(
        await respondToPurchaseOrder(token, {
          decision,
          name: name.trim(),
          note: note.trim() || undefined,
          deliveryDate: decision === "accept" && deliveryDate ? deliveryDate : undefined,
        }),
      );
    } catch (err) {
      setError(getErrorMessage(err, "Your answer could not be sent. Please try again."));
      setBusy(null);
    }
  };

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <h2 style={{ marginTop: 0 }}>Your answer</h2>
      <p className="lede" style={{ marginBottom: 12 }}>
        Please accept or reject this order. You can answer once.
      </p>
      <div className="form-grid">
        <Field label="Your name" required htmlFor="po-name">
          <input id="po-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </Field>
        <Field label="Delivery date" hint="optional, when accepting" htmlFor="po-date">
          <input id="po-date" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
        </Field>
        <Field className="span-2" label="Note" hint="optional - required if you reject" htmlFor="po-note">
          <textarea id="po-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {error ? (
        <Alert tone="danger" style={{ marginTop: 12 }}>
          {error}
        </Alert>
      ) : null}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => answer("accept")}>
          <ThumbsUp size={14} /> {busy === "accept" ? "Sending…" : "Accept the order"}
        </button>
        <button type="button" className="btn btn-danger" disabled={Boolean(busy)} onClick={() => answer("reject")}>
          <ThumbsDown size={14} /> {busy === "reject" ? "Sending…" : "Reject the order"}
        </button>
      </div>
    </form>
  );
}

function Outcome({ order }) {
  const { state, response, business } = order;
  const from = business?.name || "us";
  if (state === "accepted")
    return (
      <Alert tone="success">
        <CheckCircle2 size={16} style={{ verticalAlign: "-3px" }} /> <strong>Accepted{response?.name ? ` by ${response.name}` : ""}</strong>
        {response?.at ? ` on ${formatDate(response.at, { withTime: true })}` : ""}. Thank you - {from} has been told.
        {order.eta ? ` Delivery: ${formatDate(order.eta)}.` : ""}
        {response?.note ? <div style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>“{response.note}”</div> : null}
      </Alert>
    );
  if (state === "rejected")
    return (
      <Alert tone="warning">
        <strong>Rejected{response?.name ? ` by ${response.name}` : ""}</strong>
        {response?.at ? ` on ${formatDate(response.at, { withTime: true })}` : ""}. {from} has been told.
        {response?.note ? <div style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>“{response.note}”</div> : null}
      </Alert>
    );
  if (state === "closed") return <Alert tone="info">This order is no longer waiting for an answer. If you need to change something, please contact {from}.</Alert>;
  return null;
}

export default function PurchaseOrderPage() {
  const { token } = useParams();
  const [order, setOrder] = useState(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let created = "";
    getPublicPurchaseOrder(token)
      .then(async (data) => {
        if (cancelled) return;
        setOrder(data);
        created = await purchaseOrderPdfUrl(data);
        if (cancelled) URL.revokeObjectURL(created);
        else setUrl(created);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err, "This purchase order could not be loaded.")));
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [token]);

  useEffect(() => {
    document.title = order ? `Purchase order ${order.number} - ${order.business?.name ?? ""}` : "Purchase order";
  }, [order]);

  return (
    <div className="proposal-public">
      <header className="proposal-public-head">
        <div className="proposal-public-inner">
          <img {...unitLogo(order?.business)} className="unit-logo" style={{ height: 48 }} />
        </div>
      </header>

      <main className="proposal-public-inner proposal-public-main">
        {error ? (
          <Alert tone="danger">{error}</Alert>
        ) : !order ? (
          <LoadingState label="Loading the purchase order…" />
        ) : (
          <>
            <section className="proposal-public-card">
              <div className="proposal-public-title">
                <FileText size={20} />
                <div>
                  <h1>
                    Purchase order {order.number} from {order.business?.name || "us"}
                  </h1>
                  <div className="row-meta">
                    For {order.supplier?.name} · sent {formatDate(order.sentAt || order.createdAt)}
                    {order.eta ? ` · required by ${formatDate(order.eta)}` : ""}
                  </div>
                </div>
              </div>
              <Outcome order={order} />
              <div className="proposal-public-pdf-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadPurchaseOrderPdf(order)}>
                  <Download size={14} /> Download PDF
                </button>
                {url ? (
                  <a className="btn btn-ghost btn-sm" href={url} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> Open in a new tab
                  </a>
                ) : null}
              </div>
              {!url ? <LoadingState label="Preparing the PDF…" /> : <iframe className="invoice-frame proposal-public-frame" src={url} title={`Purchase order ${order.number}`} />}
            </section>

            {order.state === "open" ? (
              <section className="proposal-public-card">
                <AnswerForm token={token} onAnswered={setOrder} />
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
