// A rejected order, offered to another supplier: the same lines go back to a draft
// on the supplier chosen here, priced from that supplier's list. It then needs
// approving again before it is sent.
import { useState } from "react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import { getErrorMessage } from "@/services/api/client";
import { purchaseOrderAction, updatePurchaseOrder } from "@/services/api/inventoryApi";

export default function ReraiseModal({ po, suppliers, onClose, onDone }) {
  const [supplierId, setSupplierId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const options = suppliers.filter((s) => s.isActive !== false && s.id !== po.supplier?.id);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      // A fresh quote request for the new supplier: the old supplier's prices and quote file go.
      await purchaseOrderAction(po.id, "reopen", { fresh: true });
      try {
        await updatePurchaseOrder(po.id, {
          supplierId,
          // No unitCost: the new supplier quotes their own prices.
          lines: po.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, allocations: (l.allocations ?? []).map((a) => ({ requestId: a.requestId, quantity: a.quantity })) })),
        });
      } catch (err) {
        // It is a draft again with the old supplier; say so rather than leave it half done.
        setError(`${getErrorMessage(err, "Could not move the order.")} The order is back as a quote request - change its supplier by editing it.`);
        setSaving(false);
        return;
      }
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Could not re-raise the order."));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Re-raise ${po.number}`}
      body={`${po.supplier?.name} rejected this order. Pick another supplier for the same items; it becomes a new quote request to send them.`}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={saving || !supplierId} onClick={save}>{saving ? "Moving…" : "Re-raise as a quote request"}</button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Field label="New supplier" required>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">Pick the supplier</option>
          {options.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </Field>
    </Modal>
  );
}
