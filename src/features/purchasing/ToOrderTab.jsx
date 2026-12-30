// Procurement → To order: what has to be bought, as one list.
//
// The lines come from the stock requests Product Allocation has raised (what no
// warehouse could cover for a job) and from stock under its reorder level.
// Tick the ones to order now, change a quantity, and pick each line's supplier
// (the product's usual supplier is chosen to start with) - the solar panels can
// go to one supplier and the batteries to another. "Add a product" puts any
// other product on the list. "Ask for quotes" then makes one quote request per
// supplier from the ticked lines (it becomes that supplier's purchase order once
// their prices are in), each allocated to the requests it answers so the goods
// are held for the jobs as they arrive.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, ShoppingCart, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import SearchSelect from "@/components/SearchSelect";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { createPurchaseOrder, getToOrder, listProducts } from "@/services/api/inventoryApi";
import NewProductDialog from "@/features/inventory/NewProductDialog";
import { qty } from "@/features/inventory/inventoryOptions";

/** Allocates `quantity` to the requests, oldest first. */
const allocate = (row, quantity) => {
  let left = Number(quantity) || 0;
  const out = [];
  for (const request of row.requests) {
    if (left <= 0) break;
    const take = Math.min(request.toOrder, left);
    if (take > 0) out.push({ requestId: request.requestId, quantity: take });
    left -= take;
  }
  return out;
};

const productLabel = (p) => [p.name, [p.brand, p.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");

/** The supplier's price for the row, or null when none is known. */
const priceOf = (row) => row.prices.find((p) => String(p.supplierId) === row.supplierId)?.unitCost ?? null;

/** The list's rows from what the server says is to be ordered. */
const rowsFrom = (data) =>
  (data?.suppliers ?? []).flatMap((g) =>
    g.lines.map((l) => ({
      key: `p${l.productId}`,
      productId: l.productId,
      label: l.product.label,
      unit: l.product.unit,
      jobNeed: l.jobNeed,
      requests: l.requests,
      restock: l.restock,
      freeStock: l.freeStock,
      prices: l.prices ?? (g.supplier?.id && l.unitCost !== null ? [{ supplierId: g.supplier.id, unitCost: l.unitCost }] : []),
      supplierId: g.supplier?.id ? String(g.supplier.id) : "",
      quantity: l.suggestedQty,
      selected: false,
      added: false,
    })),
  );

function RaiseModal({ rows, unitId, basics, onClose, onRaised }) {
  const suppliers = basics.suppliers.filter((s) => s.isActive !== false);
  const nameOf = (id) => suppliers.find((s) => String(s.id) === String(id))?.name ?? "Supplier";
  // One order per supplier; what is left is what has not been raised yet.
  const [pending, setPending] = useState(() => {
    const by = new Map();
    for (const r of rows) by.set(r.supplierId, [...(by.get(r.supplierId) ?? []), r]);
    return [...by.entries()].map(([supplierId, lines]) => ({ supplierId, lines, extras: [] }));
  });
  const [warehouseId, setWarehouseId] = useState(String((basics.warehouses.find((w) => w.isDefault && w.isActive) ?? basics.warehouses.find((w) => w.isActive))?.id ?? ""));
  const [eta, setEta] = useState("");
  const [notes, setNotes] = useState("");
  const [raised, setRaised] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const setExtras = (supplierId, fn) => setPending((ps) => ps.map((p) => (p.supplierId === supplierId ? { ...p, extras: fn(p.extras) } : p)));

  const save = async () => {
    setSaving(true);
    setError("");
    const done = [];
    let left = pending;
    for (const g of pending) {
      try {
        const po = await createPurchaseOrder({
          businessUnitId: unitId,
          supplierId: Number(g.supplierId),
          warehouseId: Number(warehouseId),
          eta: eta || undefined,
          notes: notes || undefined,
          extras: g.extras.filter((x) => x.description.trim() && Number(x.quantity) > 0).map((x) => ({ description: x.description.trim(), quantity: Number(x.quantity), unitCost: Number(x.unitCost) || 0 })),
          lines: g.lines.map((l) => ({ productId: l.productId, quantity: Number(l.quantity), ...(priceOf(l) !== null ? { unitCost: priceOf(l) } : {}), allocations: allocate(l, l.quantity) })),
        });
        done.push(po);
        left = left.filter((p) => p !== g);
      } catch (err) {
        setError(`${nameOf(g.supplierId)}: ${getErrorMessage(err, "Could not raise the order.")}${done.length ? ` (${done.map((p) => p.number).join(", ")} already raised.)` : ""}`);
        break;
      }
    }
    setPending(left);
    setRaised((r) => [...r, ...done]);
    setSaving(false);
    if (!left.length) onRaised([...raised, ...done]);
    else if (done.length) onRaised([...raised, ...done], { keepOpen: true });
  };

  return (
    <Modal
      title={`Make ${pending.length} quote request${pending.length === 1 ? "" : "s"}`}
      body="One per supplier. Send each to its supplier for their prices from Purchase orders → Quotes; once their quote is entered and approved, it goes out as the purchase order."
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving || !warehouseId || !pending.length} onClick={save}>
            {saving ? "Saving…" : `Make ${pending.length} quote request${pending.length === 1 ? "" : "s"}`}
          </button>
        </>
      }
    >
      {raised.length ? <Alert tone="success">{raised.map((p) => p.number).join(", ")} saved as quote requests.</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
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
        <Field className="span-2" label="Notes" hint="on every order">
          <input value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {pending.map((g) => (
        <div key={g.supplierId} className="card card-pad" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0 }}>{nameOf(g.supplierId)}</h3>
          </div>
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Quantity</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {g.lines.map((l) => (
                  <tr key={l.key}>
                    <td data-label="Product">
                      {l.label}
                      <div className="row-meta">
                        {l.requests.map((r) => `${r.number} ×${qty(r.toOrder)}`).join(", ")}
                        {l.restock ? `${l.requests.length ? " · " : ""}restock ${qty(l.restock)}` : ""}
                        {l.added && !l.requests.length ? "added by you" : ""}
                      </div>
                    </td>
                    <td data-label="Quantity">
                      {qty(l.quantity)} {l.unit}
                    </td>
                  </tr>
                ))}
                {g.extras.map((x, i) => (
                  <tr key={`x${i}`}>
                    <td data-label="Additional item">
                      <input value={x.description} maxLength={200} placeholder="Additional item, e.g. Freight" onChange={(e) => setExtras(g.supplierId, (xs) => xs.map((y, n) => (n === i ? { ...y, description: e.target.value } : y)))} />
                    </td>
                    <td data-label="Quantity">
                      <NumberInput value={x.quantity} min={0} onChange={(v) => setExtras(g.supplierId, (xs) => xs.map((y, n) => (n === i ? { ...y, quantity: v } : y)))} />
                    </td>
                    <td data-label="">
                      <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove item" onClick={() => setExtras(g.supplierId, (xs) => xs.filter((_, n) => n !== i))}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setExtras(g.supplierId, (xs) => [...xs, { description: "", quantity: 1, unitCost: "" }])}>
            <Plus size={14} /> Add an additional item
          </button>
        </div>
      ))}
    </Modal>
  );
}

export default function ToOrderTab({ unitId, basics, onChanged, onOrdered }) {
  const { hasPermission } = useAuth();
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const [rows, setRows] = useState([]);
  const [raising, setRaising] = useState(false);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false); // the "New product" form is open
  const [foundIds, setFoundIds] = useState([]); // the products matching the current search
  const [catalog, setCatalog] = useState(null); // products, loaded the first time "Add a product" is used
  const [notice, setNotice] = useState("");
  const canOrder = hasPermission(PERMISSIONS.INVENTORY_CREATE);
  const suppliers = basics.suppliers.filter((s) => s.isActive !== false);

  const load = useCallback(async () => {
    if (!unitId) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const data = await getToOrder({ businessUnitId: unitId });
      setState({ data, loading: false, error: "" });
      setRows((current) => {
        // Keep what was typed on lines still there, and the products added by hand.
        const fresh = rowsFrom(data).map((r) => {
          const old = current.find((c) => c.key === r.key);
          return old ? { ...r, selected: old.selected, quantity: old.quantity, supplierId: old.supplierId } : r;
        });
        return [...fresh, ...current.filter((c) => c.added && !fresh.some((f) => f.key === c.key))];
      });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not work out what to order.") }));
    }
  }, [unitId]);
  useEffect(() => {
    load();
  }, [load]);

  const patch = (key, change) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const chosen = rows.filter((r) => r.selected);
  const allSelected = rows.length > 0 && chosen.length === rows.length;
  const problems = chosen.filter((r) => !r.supplierId || !(Number(r.quantity) > 0));

  // Products are searched on the server as the user types (the catalogue can be far bigger than one page).
  const searchProducts = useCallback(
    async (term) => {
      try {
        const r = await listProducts({ businessUnitId: unitId, pageSize: 50, ...(term ? { search: term } : {}) });
        const found = r.items.filter((p) => p.stocked && p.isActive);
        setCatalog((c) => {
          const known = new Map((c ?? []).map((p) => [p.id, p]));
          found.forEach((p) => known.set(p.id, p));
          return [...known.values()];
        });
        setFoundIds(found.map((p) => p.id));
      } catch (err) {
        setState((s) => ({ ...s, error: getErrorMessage(err, "Could not load the products.") }));
      }
    },
    [unitId],
  );
  const searchTimer = useRef(null);
  const onSearch = (term) => {
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => searchProducts(term), 250);
  };
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const openAdd = () => {
    setAdding(true);
    searchProducts("");
  };
  const addCatalogProduct = (p) => {
    const prices = (p.suppliers ?? []).map((s) => ({ supplierId: s.supplierId, unitCost: s.unitCost }));
    const preferred = p.suppliers?.find((s) => s.isPreferred) ?? p.suppliers?.[0];
    setRows((rs) =>
      rs.some((r) => r.key === `p${p.id}`)
        ? rs.map((r) => (r.key === `p${p.id}` ? { ...r, selected: true } : r)) // already listed: just tick it
        : [
            ...rs,
            { key: `p${p.id}`, productId: p.id, label: productLabel(p), unit: p.stockUnit, jobNeed: 0, requests: [], restock: 0, freeStock: p.stock?.available ?? 0, prices, supplierId: preferred ? String(preferred.supplierId) : "", quantity: 1, selected: true, added: true },
          ],
    );
    setAdding(false);
  };
  const addProduct = (id) => {
    const p = catalog?.find((c) => String(c.id) === String(id));
    if (p) addCatalogProduct(p);
  };
  // A product that was not in the catalogue yet: created in the inventory, then put on the list.
  const onCreated = (saved) => {
    setCreating(false);
    if (!saved.stocked) {
      setState((s) => ({ ...s, error: `${saved.name} is a service, so it is not stocked or bought in. Add it as an additional item on the order instead.` }));
      return;
    }
    setCatalog((c) => [...(c ?? []).filter((x) => x.id !== saved.id), saved]);
    addCatalogProduct(saved);
    setNotice(`${saved.name} was added to the inventory and to this list.`);
  };
  const options = (catalog ?? []).filter((p) => foundIds.includes(p.id)).map((p) => ({ value: String(p.id), label: productLabel(p) }));

  const { data, loading, error } = state;

  return (
    <>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {loading && !data ? <LoadingState label="Working out what to order…" /> : null}

      {canOrder ? (
        <div className="toolbar" style={{ alignItems: "center", flexWrap: "wrap" }}>
          {adding ? (
            <div style={{ minWidth: 280, flex: "1 1 280px" }}>
              <SearchSelect value="" options={options} autoFocus onSearch={onSearch} placeholder={catalog ? "Type a name, brand or model…" : "Loading products…"} onChange={addProduct} />
            </div>
          ) : (
            <button type="button" className="btn btn-ghost" onClick={openAdd}>
              <Plus size={14} /> Add a product
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setCreating(true)}>
            <Plus size={14} /> New product
          </button>
          <span className="row-meta">
            {chosen.length ? `${chosen.length} selected` : "Tick the lines to order now."}
          </span>
          <button type="button" className="btn btn-primary" disabled={!chosen.length || problems.length > 0} onClick={() => setRaising(true)} title={problems.length ? "Pick a supplier and a quantity for every ticked line" : undefined}>
            <ShoppingCart size={14} /> Ask for quotes{chosen.length ? ` (${chosen.length})` : ""}
          </button>
        </div>
      ) : null}

      {data && !rows.length ? (
        <div className="card card-pad">
          <EmptyState icon={<ShoppingCart size={28} strokeWidth={1.5} />} title="Nothing to order" body="No job has asked for stock the warehouses cannot cover, and nothing is under its reorder level. Requests from Product Allocation land here - or use Add a product." />
        </div>
      ) : null}

      {rows.length ? (
        <div className="card card-pad">
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th style={{ width: 28 }}>
                    <input type="checkbox" checked={allSelected} onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, selected: e.target.checked })))} aria-label="Select every line" disabled={!canOrder} />
                  </th>
                  <th>Product</th>
                  <th>Requested by jobs</th>
                  <th>Free stock</th>
                  <th style={{ width: 110 }}>Order</th>
                  <th style={{ minWidth: 200 }}>Supplier</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  return (
                    <tr key={r.key} style={r.selected ? undefined : { opacity: 0.85 }}>
                      <td data-label="">
                        <input type="checkbox" checked={r.selected} disabled={!canOrder} onChange={(e) => patch(r.key, { selected: e.target.checked })} aria-label={`Order ${r.label}`} />
                      </td>
                      <td data-label="Product">
                        {r.label} {r.added ? <Badge tone="info">Added</Badge> : null}
                      </td>
                      <td data-label="Requested by jobs">
                        {r.jobNeed || r.restock ? `${qty(r.jobNeed)} ${r.unit}` : "—"}
                        <div className="row-meta">
                          {r.requests.map((q) => (
                            <span key={q.requestId} style={{ marginRight: 10 }}>
                              <Link to={`/opportunities/${q.id}`}>{q.number}</Link> ×{qty(q.toOrder)}
                              {q.requestedBy ? ` (${q.requestedBy})` : ""}
                            </span>
                          ))}
                          {r.restock ? `restock ${qty(r.restock)}` : ""}
                        </div>
                      </td>
                      <td data-label="Free stock">{qty(r.freeStock)}</td>
                      <td data-label="Order">
                        <NumberInput value={r.quantity} min={0} step={1} disabled={!canOrder} onChange={(v) => patch(r.key, { quantity: v })} />
                        <span className="row-meta">{r.unit}</span>
                      </td>
                      <td data-label="Supplier">
                        <select value={r.supplierId} disabled={!canOrder} onChange={(e) => patch(r.key, { supplierId: e.target.value })} aria-label={`Supplier for ${r.label}`}>
                          <option value="">Pick the supplier</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td data-label="">
                        {r.added ? (
                          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${r.label}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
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
        </div>
      ) : null}

      {creating ? <NewProductDialog unitId={unitId} onClose={() => setCreating(false)} onSaved={onCreated} /> : null}

      {raising ? (
        <RaiseModal
          rows={chosen}
          unitId={unitId}
          basics={basics}
          onClose={() => setRaising(false)}
          onRaised={(orders, { keepOpen = false } = {}) => {
            if (!keepOpen) setRaising(false);
            setNotice(`${orders.map((p) => p.number).join(", ")} saved as quote requests — send them to the suppliers from Purchase orders → Quotes.`);
            setRows((rs) => rs.filter((r) => !(r.selected && orders.length && !keepOpen)));
            load();
            onChanged?.();
            if (!keepOpen) onOrdered?.();
          }}
        />
      ) : null}
    </>
  );
}
