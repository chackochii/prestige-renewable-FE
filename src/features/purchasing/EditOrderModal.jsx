// Procurement → Purchase orders → Edit a draft: set the unit cost and quantity of
// each line and the additional items. Saving sends the order back for approval.
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { getErrorMessage } from "@/services/api/client";
import { updatePurchaseOrder } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";

export default function EditOrderModal({ po, onClose, onDone }) {
  const [lines, setLines] = useState(() => po.lines.map((l) => ({ ...l, unitCost: l.unitCost ?? 0 })));
  const [extras, setExtras] = useState(() => (po.extras ?? []).map((x) => ({ ...x })));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const setLine = (i, patch) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const setExtra = (i, patch) => setExtras((xs) => xs.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const total =
    lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0) +
    extras.reduce((s, x) => s + (Number(x.quantity) || 0) * (Number(x.unitCost) || 0), 0);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await updatePurchaseOrder(po.id, {
        lines: lines.map((l) => ({
          productId: l.productId,
          quantity: Number(l.quantity),
          unitCost: Number(l.unitCost) || 0,
          allocations: (l.allocations ?? []).map((a) => ({ requestId: a.requestId, quantity: a.quantity })),
        })),
        extras: extras.filter((x) => x.description.trim() && Number(x.quantity) > 0).map((x) => ({ description: x.description.trim(), quantity: Number(x.quantity), unitCost: Number(x.unitCost) || 0 })),
      });
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the order."));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Edit ${po.number}`}
      body="Saving puts the order back to awaiting approval."
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving || !lines.length} onClick={save}>
            {saving ? "Saving…" : `Save · ${formatCurrency(total, { withCents: true })} ex GST`}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Quantity</th>
              <th>Unit cost (ex GST)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.lineId ?? i}>
                <td>{l.label}</td>
                <td>
                  <NumberInput value={l.quantity} min={0} onChange={(v) => setLine(i, { quantity: v })} />
                  <div className="row-meta">{l.unit}</div>
                </td>
                <td>
                  <NumberInput value={l.unitCost} min={0} step={1} onChange={(v) => setLine(i, { unitCost: v })} />
                </td>
                <td>
                  <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove line" disabled={lines.length < 2} onClick={() => setLines((ls) => ls.filter((_, n) => n !== i))}>
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row-meta" style={{ margin: "16px 0 6px" }}>Additional items - freight or anything not stocked.</div>
      {extras.length ? (
        <div className="table-wrap">
          <table className="table">
            <tbody>
              {extras.map((x, i) => (
                <tr key={i}>
                  <td><input value={x.description} maxLength={200} placeholder="e.g. Freight" onChange={(e) => setExtra(i, { description: e.target.value })} /></td>
                  <td><NumberInput value={x.quantity} min={0} onChange={(v) => setExtra(i, { quantity: v })} /></td>
                  <td><NumberInput value={x.unitCost} min={0} step={1} onChange={(v) => setExtra(i, { unitCost: v })} /></td>
                  <td>
                    <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove item" onClick={() => setExtras((xs) => xs.filter((_, n) => n !== i))}>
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
        <Plus size={14} /> Add an additional item
      </button>
    </Modal>
  );
}
