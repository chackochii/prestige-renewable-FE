// Procurement → Purchase orders → New purchase order: pick a supplier, add the
// products and quantities, add any additional items (freight, consumables - not
// stocked products), and raise the order for approval. It needs no job —
// use it for restocking; orders for jobs come from the To order tab.
import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { getErrorMessage } from "@/services/api/client";
import { createPurchaseOrder, listProducts } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";

const labelOf = (p) => [p.name, [p.brand, p.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
const blank = () => ({ productId: "", quantity: 1, unitCost: "" });
const blankExtra = () => ({ description: "", quantity: 1, unitCost: "" });

export default function NewOrderModal({ unitId, basics, onClose, onDone }) {
  const activeWarehouses = basics.warehouses.filter((w) => w.isActive);
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState(String((activeWarehouses.find((w) => w.isDefault) ?? activeWarehouses[0])?.id ?? ""));
  const [eta, setEta] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([blank()]);
  const [extras, setExtras] = useState([]);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    listProducts({ businessUnitId: unitId, pageSize: 200 })
      .then((r) => live && setProducts(r.items.filter((p) => p.stocked && p.isActive)))
      .catch((err) => live && setError(getErrorMessage(err, "Could not load the products.")));
    return () => {
      live = false;
    };
  }, [unitId]);

  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  // The supplier's agreed price for a product, when this person may see costs.
  const priceFor = (productId) => byId.get(String(productId))?.suppliers?.find((s) => String(s.supplierId) === supplierId)?.unitCost ?? null;
  const costOf = (l) => (l.unitCost !== "" ? Number(l.unitCost) : priceFor(l.productId));
  const set = (i, patch) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const filled = lines.filter((l) => l.productId && Number(l.quantity) > 0);
  const setExtra = (i, patch) => setExtras((xs) => xs.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const filledExtras = extras.filter((x) => x.description.trim() && Number(x.quantity) > 0);
  const total = filled.reduce((s, l) => s + Number(l.quantity) * (costOf(l) || 0), 0) + filledExtras.reduce((s, x) => s + Number(x.quantity) * (Number(x.unitCost) || 0), 0);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      onDone(
        await createPurchaseOrder({
          businessUnitId: unitId,
          supplierId: Number(supplierId),
          warehouseId: Number(warehouseId),
          eta: eta || undefined,
          notes: notes || undefined,
          extras: filledExtras.map((x) => ({ description: x.description.trim(), quantity: Number(x.quantity), unitCost: Number(x.unitCost) || 0 })),
          lines: filled.map((l) => ({ productId: Number(l.productId), quantity: Number(l.quantity), ...(l.unitCost !== "" ? { unitCost: Number(l.unitCost) } : {}) })),
        }),
      );
    } catch (err) {
      setError(getErrorMessage(err, "Could not raise the order."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="New purchase order"
      body="It goes for approval first; someone other than you approves it before it can be sent."
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving || !supplierId || !warehouseId || !filled.length} onClick={save}>
            {saving ? "Raising…" : `Raise order${total ? ` · ${formatCurrency(total)}` : ""}`}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label="Supplier" required>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Pick the supplier</option>
            {basics.suppliers.filter((s) => s.isActive !== false).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Deliver to" required>
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            {activeWarehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Expected delivery">
          <input type="date" value={eta} onChange={(e) => setEta(e.target.value)} />
        </Field>
        <Field label="Notes">
          <input value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Quantity</th>
              <th>Unit cost</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const product = byId.get(String(l.productId));
              const known = priceFor(l.productId);
              return (
                <tr key={i}>
                  <td>
                    <select value={l.productId} onChange={(e) => set(i, { productId: e.target.value, unitCost: "" })}>
                      <option value="">Pick a product</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {labelOf(p)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <NumberInput value={l.quantity} min={0} step={product?.trackSerials ? 1 : undefined} onChange={(v) => set(i, { quantity: v })} />
                    {product ? <span className="row-meta">{product.stockUnit}</span> : null}
                  </td>
                  <td>
                    <NumberInput value={l.unitCost} min={0} step={1} onChange={(v) => set(i, { unitCost: v })} />
                    <span className="row-meta">{l.unitCost === "" && known !== null ? `supplier price ${formatCurrency(known, { withCents: true })}` : "ex GST"}</span>
                  </td>
                  <td>
                    {lines.length > 1 ? (
                      <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((_, n) => n !== i))}>
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setLines((ls) => [...ls, blank()])}>
        <Plus size={14} /> Add a product
      </button>

      <div className="row-meta" style={{ margin: "16px 0 6px" }}>
        Additional items - freight, consumables or anything that is not a stocked product. They go on the order and its total, and are not received into stock.
      </div>
      {extras.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Quantity</th>
                <th>Unit cost (ex GST)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {extras.map((x, i) => (
                <tr key={i}>
                  <td>
                    <input value={x.description} maxLength={200} placeholder="e.g. Freight" onChange={(e) => setExtra(i, { description: e.target.value })} />
                  </td>
                  <td>
                    <NumberInput value={x.quantity} min={0} onChange={(v) => setExtra(i, { quantity: v })} />
                  </td>
                  <td>
                    <NumberInput value={x.unitCost} min={0} step={1} onChange={(v) => setExtra(i, { unitCost: v })} />
                  </td>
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
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setExtras((xs) => [...xs, blankExtra()])}>
        <Plus size={14} /> Add an additional item
      </button>
    </Modal>
  );
}
