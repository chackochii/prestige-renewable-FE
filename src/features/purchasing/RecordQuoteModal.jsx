// Procurement → Purchase orders → Record supplier quote. The supplier's quote
// has come back (by email): upload it if you have the file (optional), type in
// each product's unit price ex GST, change a quantity or take off a product
// they can't supply, and add freight. Saving sends the order for approval;
// once approved it goes to the supplier as the purchase order, at these prices.
import { useState } from "react";
import { Eye, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { viewKind } from "@/helpers/imageFile";
import { useImageViewer } from "@/hooks/useImageViewer";
import { getErrorMessage } from "@/services/api/client";
import { fetchPurchaseOrderQuoteBlob, purchaseOrderAction, removePurchaseOrderQuote, uploadPurchaseOrderQuote } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";
import { qty } from "@/features/inventory/inventoryOptions";
import { jobsNeed, lineEffect, quotePayload, quoteProblem, quoteTotals } from "./quoteMath";

const money = (n) => formatCurrency(n, { withCents: true });
const QUOTE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.gif,.doc,.docx,.xls,.xlsx,.csv,.eml,.msg";
const MAX_BYTES = 10 * 1024 * 1024;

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

/** A button that opens the order's quote file (viewer for a PDF or photo, else a download). */
export function QuoteFileButton({ po }) {
  const { show, viewer } = useImageViewer();
  const [busy, setBusy] = useState(false);
  const file = po.supplierQuote;
  if (!file) return null;
  const open = async () => {
    const kind = viewKind({ mime: file.mime, name: file.name });
    if (kind) return show([{ name: file.name, kind, load: () => fetchPurchaseOrderQuoteBlob(po.id) }]);
    setBusy(true);
    try {
      saveBlob(await fetchPurchaseOrderQuoteBlob(po.id), file.name);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={open} title={`Open ${file.name}`}>
        <Eye size={14} /> Supplier&apos;s quote
      </button>
      {viewer}
    </>
  );
}

/** The supplier's quote file on the order: view or download it, replace it, take it off. */
function QuoteFile({ po, onChange }) {
  const { show, viewer } = useImageViewer();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const file = po.supplierQuote;

  const upload = async (picked) => {
    if (!picked) return;
    if (picked.size > MAX_BYTES) return setError(`${picked.name} is over 10 MB.`);
    setBusy("upload");
    setError("");
    try {
      onChange(await uploadPurchaseOrderQuote(po.id, picked));
    } catch (err) {
      setError(getErrorMessage(err, "The quote could not be uploaded."));
    } finally {
      setBusy("");
    }
  };
  const open = async () => {
    const kind = viewKind({ mime: file.mime, name: file.name });
    if (kind) return show([{ name: file.name, kind, load: () => fetchPurchaseOrderQuoteBlob(po.id) }]);
    setBusy("open");
    try {
      saveBlob(await fetchPurchaseOrderQuoteBlob(po.id), file.name);
    } catch (err) {
      setError(getErrorMessage(err, "The quote could not be opened."));
    } finally {
      setBusy("");
    }
  };
  const remove = async () => {
    setBusy("remove");
    setError("");
    try {
      onChange(await removePurchaseOrderQuote(po.id));
    } catch (err) {
      setError(getErrorMessage(err, "The quote could not be removed."));
    } finally {
      setBusy("");
    }
  };

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="row-meta" style={{ marginBottom: 6 }}>
        The supplier&apos;s quote file (optional) - a PDF, photo, Office file or saved email, up to 10 MB.
      </div>
      {file ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="row-title">{file.name}</span>
          <span className="row-meta">{file.uploadedBy ? `uploaded by ${file.uploadedBy}` : ""}</span>
          <button type="button" className="btn btn-sm btn-ghost" disabled={Boolean(busy)} onClick={open}>
            <Eye size={14} /> View
          </button>
          <label className="btn btn-sm btn-ghost" style={{ cursor: busy ? "default" : "pointer" }}>
            <Upload size={14} /> {busy === "upload" ? "Uploading…" : "Replace"}
            <input type="file" hidden accept={QUOTE_ACCEPT} disabled={Boolean(busy)} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
          <button type="button" className="btn btn-sm btn-ghost" disabled={Boolean(busy)} onClick={remove}>
            <Trash2 size={14} /> Remove
          </button>
        </div>
      ) : (
        <label className="btn btn-sm btn-ghost" style={{ cursor: busy ? "default" : "pointer" }}>
          <Upload size={14} /> {busy === "upload" ? "Uploading…" : "Upload the supplier's quote"}
          <input type="file" hidden accept={QUOTE_ACCEPT} disabled={Boolean(busy)} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      )}
      {error ? <Alert tone="danger" style={{ marginTop: 8 }}>{error}</Alert> : null}
      {viewer}
    </div>
  );
}

export default function RecordQuoteModal({ po: initial, onClose, onDone }) {
  const [po, setPo] = useState(initial);
  // An order already priced from a quote keeps its prices to edit; otherwise each price is typed from the quote.
  const [rows, setRows] = useState(() =>
    initial.lines.map((l) => ({ ...l, askedQty: l.quantity, quantity: l.quantity, unitCost: initial.priced ? l.unitCost : "", lastPrice: initial.priced ? null : Number(l.unitCost) > 0 ? Number(l.unitCost) : null, removed: false })),
  );
  const [extras, setExtras] = useState(() => (initial.extras ?? []).map((x) => ({ ...x, unitCost: initial.priced ? x.unitCost : x.unitCost || "" })));
  const [ref, setRef] = useState(initial.supplierQuoteRef || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const site = po.deliverTo?.kind === "site";

  const setRow = (i, patch) => setRows((rs) => rs.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const setExtra = (i, patch) => setExtras((xs) => xs.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const totals = quoteTotals(rows, extras);
  // A row's quantity is what is typed; the line as asked for (askedQty) is what the change is measured against.
  const effectOf = (r) => lineEffect({ ...r, quantity: r.askedQty }, r.quantity, r.removed);
  const siteExtra = site && rows.some((r) => !r.removed && effectOf(r).extraStock > 0);
  const problem = quoteProblem(rows) || (siteExtra ? "This order goes to a job's site, so a quantity can't go above what the job needs." : "");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      onDone(await purchaseOrderAction(po.id, "quote", quotePayload(rows, extras, ref)));
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the quote."));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Record ${po.supplier?.name ?? "the supplier"}'s quote — ${po.number}`}
      body="Type in the prices from their quote (ex GST). You can change a quantity or take off a product they can't supply. Saving sends the order for approval; once approved, it goes to them as the purchase order at these prices."
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving || Boolean(problem)} onClick={save} title={problem || undefined}>
            {saving ? "Saving…" : `Save quote · ${money(totals.total)} inc GST`}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <QuoteFile
        po={po}
        onChange={(updated) => {
          setPo(updated);
        }}
      />
      <Field label="Supplier's quote number (optional)">
        <input value={ref} maxLength={60} placeholder="e.g. Q-10452" onChange={(e) => setRef(e.target.value)} style={{ maxWidth: 260 }} />
      </Field>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Quantity</th>
              <th>Unit price (ex GST)</th>
              <th style={{ textAlign: "right" }}>Total (ex GST)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const need = jobsNeed(r);
              const effect = effectOf(r);
              return (
                <tr key={r.lineId} style={r.removed ? { opacity: 0.55 } : undefined}>
                  <td>
                    <div className="row-title" style={r.removed ? { textDecoration: "line-through" } : undefined}>{r.label}</div>
                    <div className="row-meta">
                      {r.sku ? `${r.sku} · ` : ""}asked for {qty(r.askedQty)} {r.unit}
                      {need > 0 ? ` · jobs need ${qty(need)}` : " · for stock"}
                    </div>
                    {r.removed ? (
                      <div className="row-meta">Taken off{effect.backToOrder > 0 ? ` - ${qty(effect.backToOrder)} ${r.unit} back to To order` : ""}</div>
                    ) : effect.backToOrder > 0 ? (
                      <div className="row-meta">{qty(effect.backToOrder)} {r.unit} back to To order</div>
                    ) : effect.extraStock > 0 ? (
                      <div className="row-meta">{site ? "A site delivery can't carry extra" : `${qty(effect.extraStock)} ${r.unit} extra for stock`}</div>
                    ) : null}
                  </td>
                  <td>
                    <NumberInput value={r.quantity} min={0} disabled={r.removed} aria-label={`Quantity of ${r.label}`} onChange={(v) => setRow(i, { quantity: v })} />
                    <div className="row-meta">{r.unit}</div>
                  </td>
                  <td>
                    <NumberInput value={r.unitCost} min={0} step={0.01} disabled={r.removed} placeholder="Price" aria-label={`Unit price of ${r.label}`} onChange={(v) => setRow(i, { unitCost: v })} />
                    {r.lastPrice !== null && !r.removed ? <div className="row-meta">last price {money(r.lastPrice)}</div> : null}
                  </td>
                  <td style={{ textAlign: "right" }}>{r.removed ? "—" : money((Number(r.quantity) || 0) * (Number(r.unitCost) || 0))}</td>
                  <td>
                    {r.removed ? (
                      <button type="button" className="btn btn-sm btn-ghost" aria-label={`Put ${r.label} back`} title="Put it back" onClick={() => setRow(i, { removed: false })}>
                        <RotateCcw size={14} />
                      </button>
                    ) : (
                      <button type="button" className="btn btn-sm btn-ghost" aria-label={`Take ${r.label} off`} title="The supplier can't supply it" onClick={() => setRow(i, { removed: true })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row-meta" style={{ margin: "16px 0 6px" }}>Freight and other charges on the quote (not stocked).</div>
      {extras.length ? (
        <div className="table-wrap">
          <table className="table">
            <tbody>
              {extras.map((x, i) => (
                <tr key={i}>
                  <td>
                    <input value={x.description} maxLength={200} placeholder="e.g. Freight" aria-label="What the charge is" onChange={(e) => setExtra(i, { description: e.target.value })} />
                  </td>
                  <td>
                    <NumberInput value={x.quantity} min={0} aria-label="Quantity" onChange={(v) => setExtra(i, { quantity: v })} />
                  </td>
                  <td>
                    <NumberInput value={x.unitCost} min={0} step={0.01} placeholder="Price" aria-label="Price (ex GST)" onChange={(v) => setExtra(i, { unitCost: v })} />
                  </td>
                  <td>
                    <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove charge" onClick={() => setExtras((xs) => xs.filter((_, n) => n !== i))}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setExtras((xs) => [...xs, { description: "", quantity: 1, unitCost: "" }])}>
        <Plus size={14} /> Add freight or another charge
      </button>
      <div style={{ display: "grid", justifyContent: "end", gap: 4, marginTop: 14, textAlign: "right" }}>
        <div className="row-meta">Subtotal (ex GST) {money(totals.subtotal)}</div>
        <div className="row-meta">GST {money(totals.gst)}</div>
        <div className="row-title">Total (inc GST) {money(totals.total)}</div>
      </div>
      {problem ? <p className="row-meta" style={{ marginTop: 8 }}>{problem}</p> : null}
    </Modal>
  );
}
