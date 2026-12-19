// Inventory → To order: the stock requests procurement has raised (what no
// warehouse could cover for a job) and what is under its reorder level,
// grouped by supplier. Pick a supplier's lines, adjust the quantities, and
// raise one purchase order — each line is allocated to the requests it
// answers, so the order can cover several jobs at once; the goods are held
// for each job as they arrive.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { createPurchaseOrder, getToOrder } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";
import { qty } from "./inventoryOptions";

/** Allocates `quantity` to the requests, oldest first. */
const allocate = (line, quantity) => {
  let left = Number(quantity) || 0;
  const out = [];
  for (const request of line.requests) {
    if (left <= 0) break;
    const take = Math.min(request.toOrder, left);
    if (take > 0) out.push({ requestId: request.requestId, quantity: take });
    left -= take;
  }
  return out;
};

function OrderModal({ group, unitId, basics, onClose, onDone }) {
  const [supplierId, setSupplierId] = useState(group.supplier?.id ? String(group.supplier.id) : "");
  const [quantities, setQuantities] = useState(() => Object.fromEntries(group.lines.map((l) => [l.productId, l.suggestedQty])));
  const [warehouseId, setWarehouseId] = useState(String((basics.warehouses.find((w) => w.isDefault && w.isActive) ?? basics.warehouses.find((w) => w.isActive))?.id ?? ""));
  const [eta, setEta] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const chosen = group.lines.filter((l) => Number(quantities[l.productId]) > 0);
  const total = chosen.reduce((s, l) => s + Number(quantities[l.productId]) * (l.unitCost || 0), 0);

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
          lines: chosen.map((l) => ({ productId: l.productId, quantity: Number(quantities[l.productId]), unitCost: l.unitCost ?? undefined, allocations: allocate(l, quantities[l.productId]) })),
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
      title={`Purchase order${group.supplier ? ` — ${group.supplier.name}` : ""}`}
      body="It goes for approval first; someone other than you approves it before it can be sent."
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving || !supplierId || !warehouseId || !chosen.length} onClick={save}>
            {saving ? "Raising…" : `Raise order · ${formatCurrency(total)}`}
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
        <Field label="Deliver to">
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            {basics.warehouses.filter((w) => w.isActive).map((w) => (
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
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="table stack">
          <thead>
            <tr>
              <th>Product</th>
              <th>Requested</th>
              <th>Quantity</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {group.lines.map((l) => (
              <tr key={l.productId}>
                <td data-label="Product">
                  {l.product.label}
                  <div className="row-meta">
                    {l.requests.map((r) => `${r.number} ×${qty(r.toOrder)}`).join(", ")}
                    {l.restock ? `${l.requests.length ? " · " : ""}restock ${qty(l.restock)}` : ""}
                  </div>
                </td>
                <td data-label="Requested">{qty(l.jobNeed)} {l.product.unit}</td>
                <td data-label="Quantity">
                  <NumberInput value={quantities[l.productId]} min={0} step={1} onChange={(v) => setQuantities({ ...quantities, [l.productId]: v })} />
                </td>
                <td data-label="Cost">{l.unitCost === null ? <Badge tone="warning">No price</Badge> : formatCurrency(l.unitCost * (Number(quantities[l.productId]) || 0), { withCents: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

export default function ToOrderTab({ unitId, basics, onChanged, onOrdered }) {
  const { hasPermission } = useAuth();
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const [group, setGroup] = useState(null);
  const [notice, setNotice] = useState("");
  const canOrder = hasPermission(PERMISSIONS.INVENTORY_CREATE);

  const load = useCallback(async () => {
    if (!unitId) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      setState({ data: await getToOrder({ businessUnitId: unitId }), loading: false, error: "" });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not work out what to order.") }));
    }
  }, [unitId]);
  useEffect(() => {
    load();
  }, [load]);

  const { data, loading, error } = state;

  return (
    <>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {loading && !data ? <LoadingState label="Working out what to order…" /> : null}
      {data && !data.suppliers.length ? (
        <div className="card card-pad">
          <EmptyState icon={<ShoppingCart size={28} strokeWidth={1.5} />} title="Nothing to order" body="No job has asked for stock the warehouses cannot cover, and nothing is under its reorder level. Requests from procurement land here." />
        </div>
      ) : null}
      {data?.suppliers.map((g) => (
        <div className="card card-pad" key={g.supplier?.id ?? "none"} style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>
              {g.supplier?.name ?? "No supplier price yet"} <span className="row-meta">{g.lines.length} product{g.lines.length === 1 ? "" : "s"} · about {formatCurrency(g.estimatedCost)}</span>
            </h3>
            {canOrder ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setGroup(g)}>
                Raise purchase order
              </button>
            ) : null}
          </div>
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Requested by jobs</th>
                  <th>Free stock</th>
                  <th>Suggest ordering</th>
                </tr>
              </thead>
              <tbody>
                {g.lines.map((l) => (
                  <tr key={l.productId}>
                    <td data-label="Product">{l.product.label}</td>
                    <td data-label="Requested by jobs">
                      {qty(l.jobNeed)} {l.product.unit}
                      <div className="row-meta">
                        {l.requests.map((r) => (
                          <span key={r.requestId} style={{ marginRight: 10 }}>
                            <Link to={`/opportunities/${r.id}`}>{r.number}</Link> ×{qty(r.toOrder)}
                            {r.requestedBy ? ` (${r.requestedBy})` : ""}
                          </span>
                        ))}
                        {l.restock ? `restock ${qty(l.restock)}` : ""}
                      </div>
                    </td>
                    <td data-label="Free stock">{qty(l.freeStock)}</td>
                    <td data-label="Suggest ordering">{qty(l.suggestedQty)} {l.product.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {group ? (
        <OrderModal
          group={group}
          unitId={unitId}
          basics={basics}
          onClose={() => setGroup(null)}
          onDone={(po) => {
            setGroup(null);
            setNotice(`${po.number} raised — it is waiting for approval.`);
            load();
            onChanged?.();
            onOrdered?.();
          }}
        />
      ) : null}
    </>
  );
}
