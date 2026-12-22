// Procurement → Purchase orders → New purchase order: pick a supplier, add the
// products and quantities, add any additional items (freight, consumables - not
// stocked products), and raise the order for approval. It needs no job —
// use it for restocking; orders for jobs come from the To order tab.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import SearchSelect from "@/components/SearchSelect";
import NewProductDialog from "@/features/inventory/NewProductDialog";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { createPurchaseOrder, listProducts } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";

const labelOf = (p) => [p.name, [p.brand, p.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
const blank = () => ({ productId: "", quantity: 1, unitCost: "" });
const blankExtra = () => ({ description: "", quantity: 1, unitCost: "" });

export default function NewOrderModal({ unitId, basics, onClose, onDone }) {
  const { hasPermission } = useAuth();
  const canCreateProduct = hasPermission(PERMISSIONS.INVENTORY_CREATE);
  const activeWarehouses = basics.warehouses.filter((w) => w.isActive);
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState(String((activeWarehouses.find((w) => w.isDefault) ?? activeWarehouses[0])?.id ?? ""));
  const [eta, setEta] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([blank()]);
  const [extras, setExtras] = useState([]);
  const [products, setProducts] = useState([]); // every product seen so far, whichever search found it
  const [foundIds, setFoundIds] = useState([]); // the ones matching the current search
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Products are searched on the server as the user types: the catalogue is bigger than one page.
  const searchProducts = useCallback(
    async (term) => {
      try {
        const r = await listProducts({ businessUnitId: unitId, pageSize: 50, ...(term ? { search: term } : {}) });
        const found = r.items.filter((p) => p.stocked && p.isActive);
        setProducts((known) => [...new Map([...known, ...found].map((p) => [p.id, p])).values()]);
        setFoundIds(found.map((p) => p.id));
      } catch (err) {
        setError(getErrorMessage(err, "Could not load the products."));
      }
    },
    [unitId],
  );
  const searchTimer = useRef(null);
  const onSearch = (term) => {
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => searchProducts(term), 250);
  };
  useEffect(() => {
    searchProducts("");
    return () => clearTimeout(searchTimer.current);
  }, [searchProducts]);
  // What the picker offers: the search's matches, and what the lines already hold.
  const optionsFor = (productId) => products.filter((p) => foundIds.includes(p.id) || String(p.id) === String(productId)).map((p) => ({ value: String(p.id), label: labelOf(p) }));

  // A product that was not in the catalogue yet: created in the inventory, then put on the order.
  const onCreated = (saved) => {
    setCreating(false);
    if (!saved.stocked) {
      setError(`${saved.name} is a service, so it is not stocked or bought in. Add it as an additional item instead.`);
      return;
    }
    setProducts((known) => [...known.filter((p) => p.id !== saved.id), saved]);
    setLines((ls) => (ls.some((l) => !l.productId) ? ls.map((l, n) => (n === ls.findIndex((x) => !x.productId) ? { ...l, productId: String(saved.id), unitCost: "" } : l)) : [...ls, { ...blank(), productId: String(saved.id) }]));
  };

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
                    <SearchSelect
                      value={l.productId}
                      options={optionsFor(l.productId)}
                      onSearch={onSearch}
                      placeholder="Type a name, brand or model…"
                      onChange={(v) => set(i, { productId: v, unitCost: "" })}
                    />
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
      {canCreateProduct ? (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCreating(true)}>
          <Plus size={14} /> New product
        </button>
      ) : null}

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
      {creating ? <NewProductDialog unitId={unitId} onClose={() => setCreating(false)} onSaved={onCreated} /> : null}
    </Modal>
  );
}
