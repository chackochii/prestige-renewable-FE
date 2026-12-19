// Inventory → Purchase orders: raised from To order. Approve (not your own),
// send, record the supplier's confirmation and delivery date, and receive
// goods line by line — a part delivery is fine. Serial numbers of serialised
// products are optional as they arrive.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, Plus } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import Tabs from "@/components/Tabs";
import { PERMISSIONS } from "@/constants/permissions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAuth } from "@/hooks/useAuth";
import { useUrlParam } from "@/hooks/useUrlParam";
import { getErrorMessage } from "@/services/api/client";
import { deletePurchaseOrder, listPurchaseOrders, purchaseOrderAction } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";
import { parseSerials, poStatus, qty } from "./inventoryOptions";
import NewOrderModal from "./NewOrderModal";
import PurchaseOrderPdfModal from "./PurchaseOrderPdfModal";

const TABS = [
  { key: "open", label: "Open" },
  { key: "awaiting_approval", label: "Awaiting approval" },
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
  const [state, setState] = useState({ items: [], counts: {}, loading: true, error: "" });
  const [receiving, setReceiving] = useState(null);
  const [creating, setCreating] = useState(false);
  const [pdf, setPdf] = useState(null); // { po, sent }
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const canApprove = hasPermission(PERMISSIONS.INVENTORY_APPROVE);
  const canWrite = hasPermission(PERMISSIONS.INVENTORY_UPDATE);

  const load = useCallback(async () => {
    if (!unitId) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await listPurchaseOrders({ businessUnitId: unitId, ...(tab ? { status: tab } : {}) });
      setState({ items: r.items, counts: r.counts || {}, loading: false, error: "" });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the purchase orders.") }));
    }
  }, [unitId, tab]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (po, action, body) => {
    setBusy(po.id);
    setError("");
    try {
      const updated = await purchaseOrderAction(po.id, action, body);
      // Sending produces the supplier's copy: show it straight away.
      if (action === "send" && updated) setPdf({ po: updated, sent: true });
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
  const tabs = TABS.map((t) => ({ ...t, count: t.key === "" ? undefined : t.key === "open" ? ["draft", "sent", "confirmed", "scheduled"].reduce((s, k) => s + (counts[k] || 0), 0) : counts[t.key] ?? 0 }));

  return (
    <>
      <Tabs items={tabs} value={TABS.some((t) => t.key === tab) ? tab : "open"} onChange={(k) => setTab(k || "all")} />
      {canWrite ? (
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={14} /> New purchase order
          </button>
        </div>
      ) : null}
      {error || state.error ? <Alert tone="danger">{error || state.error}</Alert> : null}
      <div className="card card-pad">
        {loading && !items.length ? (
          <LoadingState label="Loading orders…" />
        ) : !items.length ? (
          <EmptyState icon={<FileText size={28} strokeWidth={1.5} />} title="No purchase orders here" body="Raise one with New purchase order, or from the To order tab for what the jobs need." />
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
                        {inv ? po.lines.map((l) => `${qty(l.quantity)} ${l.unit} ${l.label}`).join("; ") : `${po.boqKeys.length} BOQ line${po.boqKeys.length === 1 ? "" : "s"}`}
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
                      <td data-label="Total">{formatCurrency(po.total, { withCents: true })}</td>
                      <td data-label="Status">
                        <Badge tone={s.tone}>{s.label}</Badge>
                        {po.reviewFlag ? <Badge tone="warning">Review</Badge> : null}
                      </td>
                      <td data-label="" style={{ textAlign: "right" }}>
                        {inv ? (
                          <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPdf({ po, sent: false })}>
                              View PDF
                            </button>
                            {po.status === "draft" && !po.approved && canApprove ? (
                              own ? <span className="row-meta">Someone else must approve</span> : <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "approve")}>Approve</button>
                            ) : null}
                            {po.status === "draft" && po.approved && canWrite ? (
                              <button type="button" className="btn btn-sm btn-primary" disabled={busy === po.id} onClick={() => act(po, "send")}>Send to supplier</button>
                            ) : null}
                            {po.status === "draft" && canWrite ? (
                              <button type="button" className="btn btn-sm btn-ghost" disabled={busy === po.id} onClick={() => remove(po)}>Delete</button>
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
      {pdf ? <PurchaseOrderPdfModal po={pdf.po} sent={pdf.sent} onClose={() => setPdf(null)} /> : null}
      {creating ? (
        <NewOrderModal
          unitId={unitId}
          basics={basics}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            setTab("awaiting_approval");
            load();
            onChanged?.();
          }}
        />
      ) : null}
    </>
  );
}
