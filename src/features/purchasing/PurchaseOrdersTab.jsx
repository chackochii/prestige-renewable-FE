// Procurement → Purchase orders: raised from To order (or New quote request).
// Each starts as a quote request: send it to the supplier for their prices,
// record their quote when it comes back (prices, quantities, their quote file),
// approve it (not your own), then send it as the purchase order at those
// prices. Then the supplier's confirmation and delivery date, and goods received
// line by line - a part delivery is fine. Serial numbers of serialised products
// are optional as they arrive.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, Mail, Plus } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import Pagination from "@/components/Pagination";
import Tabs from "@/components/Tabs";
import { PERMISSIONS } from "@/constants/permissions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { downloadPurchaseOrderPdf, purchaseOrderFileName } from "@/helpers/purchaseOrderPdf";
import { PAGE_SIZE } from "@/helpers/pagination";
import { openMailApp } from "@/helpers/proposals";
import { purchaseOrderEmail, purchaseOrderLink, quoteRequestEmail } from "@/helpers/purchaseOrderEmail";
import { useAuth } from "@/hooks/useAuth";
import { useUrlParam } from "@/hooks/useUrlParam";
import { getErrorMessage } from "@/services/api/client";
import { deletePurchaseOrder, listPurchaseOrders, purchaseOrderAction } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";
import { parseSerials, poStatus, qty } from "@/features/inventory/inventoryOptions";
import EditOrderModal from "./EditOrderModal";
import NewOrderModal from "./NewOrderModal";
import PurchaseOrderPdfModal from "./PurchaseOrderPdfModal";
import ReraiseModal from "./ReraiseModal";
import RecordQuoteModal, { QuoteFileButton } from "./RecordQuoteModal";

// What an order covers: the first few lines, then "+N more", instead of one long run-on sentence.
const SHOWN = 3;
function Covers({ po }) {
  const items = [...po.lines.map((l) => `${qty(l.quantity)} ${l.unit} ${l.label}`), ...(po.extras ?? []).map((x) => `${qty(x.quantity)} × ${x.description}`)];
  return (
    <div style={{ display: "grid", gap: 2 }}>
      {items.slice(0, SHOWN).map((t, i) => (
        <div key={i}>{t}</div>
      ))}
      {items.length > SHOWN ? (
        <div className="row-meta" title={items.slice(SHOWN).join("\n")}>
          +{items.length - SHOWN} more
        </div>
      ) : null}
    </div>
  );
}

const CHASE_AFTER_DAYS = 3;
// Whole days since the order went to the supplier, when it still has no answer.
const waitingDays = (po) => (po.status === "sent" && !po.supplierResponse && po.sentAt ? Math.floor((Date.now() - new Date(po.sentAt).getTime()) / 86400000) : 0);
// Whole days since the quote was asked for, while it has not come back.
const quoteWaitingDays = (po) => (po.status === "quote_requested" && po.quoteRequestedAt ? Math.floor((Date.now() - new Date(po.quoteRequestedAt).getTime()) / 86400000) : 0);
const OPEN = ["draft", "quote_requested", "quote_received", "sent", "confirmed", "scheduled"];

const TABS = [
  { key: "open", label: "Open" },
  { key: "quotes", label: "Quotes" },
  { key: "awaiting_approval", label: "Awaiting approval" },
  { key: "rejected", label: "Rejected" },
  { key: "delivered", label: "Received" },
  { key: "", label: "All" },
];

function ReceiveModal({ po, onClose, onDone }) {
  const open = po.lines.filter((l) => l.remaining > 0);
  const [rows, setRows] = useState(() => Object.fromEntries(open.map((l) => [l.lineId, { quantity: l.remaining, serials: "" }])));
  const [receivedBy, setReceivedBy] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const lines = open
        .filter((l) => Number(rows[l.lineId]?.quantity) > 0)
        .map((l) => ({ lineId: l.lineId, quantity: Number(rows[l.lineId].quantity), ...(l.trackSerials ? { serials: parseSerials(rows[l.lineId].serials) } : {}) }));
      onDone(await purchaseOrderAction(po.id, "receive", { lines, receivedBy: receivedBy || undefined }));
    } catch (err) {
      setError(getErrorMessage(err, "Could not record the delivery."));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title={`Receive ${po.number}`}
      body={po.deliverTo?.kind === "site" ? "Delivered to the job's site: it is issued to the job as it is received." : "Goods go into the warehouse and are held for the jobs they were ordered for."}
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Record delivery"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="table-wrap">
        <table className="table stack">
          <thead>
            <tr>
              <th>Product</th>
              <th>Still to come</th>
              <th>Arrived now</th>
            </tr>
          </thead>
          <tbody>
            {open.map((l) => (
              <tr key={l.lineId}>
                <td data-label="Product">{l.label}</td>
                <td data-label="Still to come">{qty(l.remaining)} {l.unit}</td>
                <td data-label="Arrived now">
                  <NumberInput value={rows[l.lineId]?.quantity} min={0} max={l.remaining} step={1} onChange={(v) => setRows({ ...rows, [l.lineId]: { ...rows[l.lineId], quantity: v } })} />
                  {l.trackSerials ? (
                    <Field label="Serial numbers" hint="optional — one per line for the units you have">
                      <textarea rows={2} value={rows[l.lineId]?.serials} onChange={(e) => setRows({ ...rows, [l.lineId]: { ...rows[l.lineId], serials: e.target.value } })} />
                    </Field>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Field label="Signed for by" className="span-2">
        <input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} />
      </Field>
    </Modal>
  );
}

export default function PurchaseOrdersTab({ unitId, basics, onChanged }) {
  const { user, hasPermission, isSuperAdmin } = useAuth();
  const [tab, setTab] = useUrlParam("po", "open");
  const [state, setState] = useState({ items: [], counts: {}, total: 0, loading: true, error: "" });
  // The page belongs to one list: another tab or unit starts at its first page.
  const listKey = `${unitId}:${tab}`;
  const [paged, setPaged] = useState({ key: listKey, page: 1 });
  const page = paged.key === listKey ? paged.page : 1;
  const latest = useRef(0); // a slower, older request must not overwrite a newer one
  const [receiving, setReceiving] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [reraising, setReraising] = useState(null);
  const [pdf, setPdf] = useState(null); // { po, sent }
  const [prepared, setPrepared] = useState(null); // the supplier email just opened: { po, email, fileName, kind }
  const [quoting, setQuoting] = useState(null); // the order whose supplier quote is being typed in
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const canApprove = hasPermission(PERMISSIONS.INVENTORY_APPROVE);
  const canWrite = hasPermission(PERMISSIONS.INVENTORY_UPDATE);

  const load = useCallback(async () => {
    if (!unitId) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    const asked = ++latest.current;
    try {
      const r = await listPurchaseOrders({ businessUnitId: unitId, ...(tab ? { status: tab } : {}), page, pageSize: PAGE_SIZE });
      if (asked !== latest.current) return;
      setState({ items: r.items, counts: r.counts || {}, total: r.total, loading: false, error: "" });
    } catch (err) {
      if (asked !== latest.current) return;
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the purchase orders.") }));
    }
  }, [unitId, tab, page]);
  useEffect(() => {
    load();
  }, [load]);

  // The email to the supplier in the sender's mail app - the quote request, or the purchase order with its link; the PDF downloads alongside.
  const prepareEmail = (po, reminder = false) => {
    const kind = po.status === "quote_requested" ? "quote" : "order";
    const email = kind === "quote" ? quoteRequestEmail({ po, sender: user, reminder }) : purchaseOrderEmail({ po, link: purchaseOrderLink(po.linkToken), sender: user, reminder });
    openMailApp(email.mailUrl);
    downloadPurchaseOrderPdf(po);
    setPrepared({ po, email, fileName: purchaseOrderFileName(po), kind });
  };

  const act = async (po, action, body, { reminder = false } = {}) => {
    setBusy(po.id);
    setError("");
    try {
      const updated = await purchaseOrderAction(po.id, action, body);
      // Approved: it leaves Awaiting approval - show it under Quotes, where it is sent from.
      if (action === "approve" && tab === "awaiting_approval") setTab("quotes");
      // Sent: it is an open order now.
      if (action === "send" && ["quotes", "awaiting_approval"].includes(tab)) setTab("open");
      // Sending (or emailing again) opens the supplier email and downloads the PDF to attach.
      if ((action === "send" || action === "link") && updated?.linkToken) prepareEmail(updated, reminder);
      // Asking for the quote (or asking again) opens the quote request email and downloads its PDF.
      if (action === "request-quote" && updated) prepareEmail(updated, reminder);
      await load();
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, "That did not work."));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (po) => {
    setBusy(po.id);
    setError("");
    try {
      await deletePurchaseOrder(po.id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, "Could not remove the order."));
    } finally {
      setBusy(null);
    }
  };
  const { items, counts, loading } = state;
  const tabs = TABS.map((t) => ({ ...t, count: t.key === "" ? undefined : t.key === "open" ? OPEN.reduce((s, k) => s + (counts[k] || 0), 0) : counts[t.key] ?? 0 }));

  return (
    <>
      <Tabs items={tabs} value={TABS.some((t) => t.key === tab) ? tab : "open"} onChange={(k) => setTab(k || "all")} />
      {canWrite ? (
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={14} /> New quote request
          </button>
        </div>
      ) : null}
      {error || state.error ? <Alert tone="danger">{error || state.error}</Alert> : null}
      {prepared ? (
        <Alert tone="success" style={{ marginBottom: 12 }}>
          <strong>
            {prepared.po.number}{" "}
            {prepared.kind === "quote" ? "- quote requested." : prepared.po.status === "sent" ? "is marked as sent." : "- email ready."}
          </strong>{" "}
          {prepared.email.to
            ? prepared.kind === "quote"
              ? `An email to ${prepared.po.supplier.name} (${prepared.email.to}) has opened in your email app, with the items and quantities, asking for their prices. When their quote comes back, press Record supplier quote.`
              : `An email to ${prepared.po.supplier.name} (${prepared.email.to}) has opened in your email app, with the order's items${prepared.po.priced ? " at their quoted prices" : ""} and a link where they accept or reject it.`
            : `An email has opened in your email app, but ${prepared.po.supplier.name} has no email address saved - add one in the To field.`}{" "}
          Attach <strong>{prepared.fileName}</strong> (it was just downloaded).
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <a className="btn btn-sm btn-ghost" href={prepared.email.gmailUrl} target="_blank" rel="noreferrer">
              <Mail size={14} /> Open in Gmail
            </a>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => openMailApp(prepared.email.mailUrl)}>
              Open email app again
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadPurchaseOrderPdf(prepared.po)}>
              Download PDF again
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPrepared(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      ) : null}
      <div className="card card-pad">
        {loading && !items.length ? (
          <LoadingState label="Loading orders…" />
        ) : !items.length ? (
          <EmptyState icon={<FileText size={28} strokeWidth={1.5} />} title="No purchase orders here" body="Start one with New quote request, or from the To order tab for what the jobs need." />
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Supplier</th>
                  <th>Covers</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((po) => {
                  const s = poStatus(po);
                  const own = po.source === "inventory" && Number(po.createdBy?.id) === Number(user?.id) && !isSuperAdmin;
                  const inv = po.source === "inventory";
                  return (
                    <tr key={po.id}>
                      <td data-label="Order">
                        <div className="row-title">{po.number}</div>
                        <div className="row-meta">
                          {formatDate(po.createdAt)}
                          {po.eta ? ` · ETA ${formatDate(po.eta)}` : ""}
                          {po.deliverTo ? ` · to ${po.deliverTo.kind === "site" ? `site ${po.deliverTo.job.number}` : po.deliverTo.warehouse.name}` : ""}
                        </div>
                      </td>
                      <td data-label="Supplier">{po.supplier?.name}</td>
                      <td data-label="Covers">
                        {inv ? <Covers po={po} /> : `${po.boqKeys.length} BOQ line${po.boqKeys.length === 1 ? "" : "s"}`}
                        <div className="row-meta">
                          {po.jobs.map((j, i) => (
                            <span key={j.id}>
                              {i ? ", " : "Jobs: "}
                              <Link to={`/opportunities/${j.id}`}>{j.number}</Link>
                            </span>
                          ))}
                          {!po.jobs.length ? "Restock only" : ""}
                        </div>
                      </td>
                      <td data-label="Total">
                        {inv && ["draft", "quote_requested"].includes(po.status) ? (
                          <span className="row-meta">Waiting for prices</span>
                        ) : (
                          <>
                            {formatCurrency(po.total, { withCents: true })}
                            <div className="row-meta">ex GST{po.priced ? ` · ${formatCurrency(po.totalIncGst, { withCents: true })} inc GST` : ""}</div>
                          </>
                        )}
                      </td>
                      <td data-label="Status">
                        <Badge tone={s.tone}>{s.label}</Badge>
                        {po.reviewFlag ? <Badge tone="warning">Review</Badge> : null}
                        {po.supplierResponse ? (
                          <div className="row-meta" style={{ whiteSpace: "normal", marginTop: 4 }}>
                            {po.supplierResponse.decision === "accepted" ? "Accepted" : "Rejected"} by {po.supplierResponse.name} · {formatDate(po.supplierResponse.at)}
                            {po.supplierResponse.note ? ` — “${po.supplierResponse.note}”` : ""}
                          </div>
                        ) : po.status === "quote_requested" ? (
                          <div className="row-meta">
                            {quoteWaitingDays(po) >= CHASE_AFTER_DAYS ? <Badge tone="warning">No quote · {quoteWaitingDays(po)} days</Badge> : `Asked ${formatDate(po.quoteRequestedAt)}`}
                          </div>
                        ) : po.status === "quote_received" ? (
                          <div className="row-meta" style={{ whiteSpace: "normal" }}>
                            Quote{po.supplierQuoteRef ? ` ${po.supplierQuoteRef}` : ""} entered{po.quotedBy ? ` by ${po.quotedBy.name}` : ""} · {formatDate(po.quotedAt)}
                            {po.supplierQuote ? "" : " · no quote file"}
                          </div>
                        ) : po.status === "sent" ? (
                          <div className="row-meta">
                            {waitingDays(po) >= CHASE_AFTER_DAYS ? <Badge tone="warning">No answer · {waitingDays(po)} days</Badge> : "Waiting for the supplier"}
                          </div>
                        ) : null}
                      </td>
                      <td data-label="" style={{ textAlign: "right" }}>
                        {inv ? (
                          <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPdf({ po, sent: false })}>
                              View PDF
                            </button>
                            <QuoteFileButton po={po} />
                            {/* 1. The quote request: send it, or enter a quote you already have. */}
                            {po.status === "draft" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "request-quote")} title="Open an email asking the supplier for their prices">
                                <Mail size={14} /> Send quote request
                              </button>
                            ) : null}
                            {po.status === "quote_requested" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => act(po, "request-quote", undefined, { reminder: quoteWaitingDays(po) >= CHASE_AFTER_DAYS })} title="Open the quote request email again">
                                <Mail size={14} /> {quoteWaitingDays(po) >= CHASE_AFTER_DAYS ? "Send reminder" : "Email again"}
                              </button>
                            ) : null}
                            {/* 2. Their quote: prices, quantities, the file. */}
                            {["draft", "quote_requested"].includes(po.status) && canWrite ? (
                              <button type="button" className={`btn btn-sm ${po.status === "quote_requested" ? "btn-primary" : "btn-ghost"}`} disabled={busy === po.id} onClick={() => setQuoting(po)}>
                                Record supplier quote
                              </button>
                            ) : null}
                            {po.status === "quote_received" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => setQuoting(po)} title="Change the prices, quantities or quote file - it needs approval again">
                                Edit quote
                              </button>
                            ) : null}
                            {/* 3. Approval, then 4. the purchase order at those prices. */}
                            {po.status === "quote_received" && !po.approved && canApprove ? (
                              own ? <span className="row-meta">Someone else must approve</span> : <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "approve")}>Approve</button>
                            ) : null}
                            {po.status === "quote_received" && po.approved && canWrite ? (
                              <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "send")} title="Open the purchase order email, with the quoted prices">
                                <Mail size={14} /> Send purchase order
                              </button>
                            ) : null}
                            {po.status === "draft" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => setEditing(po)}>Edit</button>
                            ) : null}
                            {["draft", "quote_requested", "quote_received"].includes(po.status) && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => remove(po)} title="What it held for the jobs goes back to To order">Delete</button>
                            ) : null}
                            {po.status === "sent" && canWrite && waitingDays(po) >= CHASE_AFTER_DAYS ? (
                              <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "link", undefined, { reminder: true })} title="Open a reminder email to the supplier">
                                <Mail size={14} /> Send reminder
                              </button>
                            ) : null}
                            {po.status === "rejected" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-primary" onClick={() => setReraising(po)} title="Offer the same items to another supplier">Re-raise with another supplier</button>
                            ) : null}
                            {po.status === "rejected" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "reopen")} title="Back to its quote, to change and send again">Reopen</button>
                            ) : null}
                            {["sent", "confirmed", "scheduled"].includes(po.status) && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => act(po, "link")} title="Open the email to the supplier again">
                                <Mail size={14} /> Email supplier
                              </button>
                            ) : null}
                            {po.status === "sent" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => act(po, "status", { status: "confirmed" })}>Supplier confirmed</button>
                            ) : null}
                            {["sent", "confirmed", "scheduled"].includes(po.status) && canWrite ? (
                              <button type="button" className="btn btn-sm btn-primary" onClick={() => setReceiving(po)}>Receive</button>
                            ) : null}
                          </span>
                        ) : (
                          <span className="row-meta">Raised on a job — manage it there</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={state.total} pageSize={PAGE_SIZE} onPageChange={(next) => setPaged({ key: listKey, page: next })} noun="purchase orders" loading={state.loading} />
      </div>
      {receiving ? (
        <ReceiveModal
          po={receiving}
          onClose={() => setReceiving(null)}
          onDone={() => {
            setReceiving(null);
            load();
            onChanged?.();
          }}
        />
      ) : null}
      {editing ? (
        <EditOrderModal
          po={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load();
            onChanged?.();
          }}
        />
      ) : null}
      {reraising ? (
        <ReraiseModal
          po={reraising}
          suppliers={basics.suppliers}
          onClose={() => setReraising(null)}
          onDone={() => {
            setReraising(null);
            setTab("quotes");
            load();
            onChanged?.();
          }}
        />
      ) : null}
      {pdf ? <PurchaseOrderPdfModal po={pdf.po} sent={pdf.sent} onClose={() => setPdf(null)} /> : null}
      {quoting ? (
        <RecordQuoteModal
          po={quoting}
          onClose={() => {
            setQuoting(null);
            load(); // a quote file uploaded before cancelling is still on the order
          }}
          onDone={() => {
            setQuoting(null);
            setTab("awaiting_approval");
            load();
            onChanged?.();
          }}
        />
      ) : null}
      {creating ? (
        <NewOrderModal
          unitId={unitId}
          basics={basics}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            setTab("quotes");
            load();
            onChanged?.();
          }}
        />
      ) : null}
    </>
  );
}
