// New product, or changes to one. Opening stock and reorder levels are per
// warehouse of the current unit; prices and suppliers need equipment.update.
// A serialised product (inverters, batteries, EV chargers) records one serial
// number per unit as it arrives and leaves. "Quote units per stock item" turns
// a quote in kWh into whole batteries (13.5 for a 13.5 kWh unit).

import { useState } from "react";
import Modal from "@/components/Modal";
import Field from "@/components/Field";
import Alert from "@/components/Alert";
import NumberInput from "@/components/NumberInput";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { createProduct, setSupplierPrice, updateProduct } from "@/services/api/inventoryApi";
import { isUnstockedKind } from "@/features/labour/kinds";
import { parseSerials } from "./inventoryOptions";

const str = (v) => (v === null || v === undefined ? "" : String(v));
const UNITS = ["unit", "panel", "kWh", "m", "roll", "box", "set", "kit", "hour", "job"];

export default function ProductFormModal({ product = null, unitId, warehouses = [], categories = [], suppliers = [], onClose, onSaved }) {
  const editing = Boolean(product);
  const { hasPermission } = useAuth();
  const canPrice = hasPermission(PERMISSIONS.EQUIPMENT_UPDATE);
  const active = warehouses.filter((w) => w.isActive);
  const [form, setForm] = useState(() => ({
    name: str(product?.name),
    categoryId: str(product?.category?.id),
    brand: str(product?.brand),
    model: str(product?.model),
    sku: str(product?.sku),
    unit: product?.unit || "unit",
    description: str(product?.description),
    trackSerials: Boolean(product?.trackSerials),
    unitsPerStockItem: product ? Number(product.unitsPerStockItem) || 1 : 1,
    salesPriceOverride: product?.salesPriceOverride ?? "",
    marginPct: product?.marginIsDefault ? "" : product?.marginPct ?? "",
    supplierId: str(product?.preferredSupplier?.id),
    unitCost: "",
    stock: Object.fromEntries(
      active.map((w) => {
        const level = product?.warehouses?.find((x) => x.warehouseId === w.id);
        return [w.id, { quantity: "", reorderLevel: level?.reorderLevel ?? "", binLocation: level?.binLocation ?? "", serials: "" }];
      }),
    ),
  }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setStock = (id, key, value) => setForm((f) => ({ ...f, stock: { ...f.stock, [id]: { ...f.stock[id], [key]: value } } }));
  const category = categories.find((c) => String(c.id) === form.categoryId);
  const isService = isUnstockedKind(category?.kind);

  const save = async () => {
    const found = {};
    if (!form.name.trim()) found.name = "Name the product.";
    if (!form.categoryId) found.categoryId = "Pick a category.";
    if (!(Number(form.unitsPerStockItem) > 0)) found.unitsPerStockItem = "Above 0.";
    if (!isService && !editing && form.trackSerials)
      for (const w of active) {
        const q = Number(form.stock[w.id]?.quantity) || 0;
        if (q && parseSerials(form.stock[w.id]?.serials).length > q) found[`serials-${w.id}`] = `At most ${q} serial number${q === 1 ? "" : "s"}.`;
      }
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = {
      businessUnitId: unitId,
      name: form.name.trim(),
      categoryId: Number(form.categoryId),
      brand: form.brand.trim() || null,
      model: form.model.trim() || null,
      sku: form.sku.trim() || null,
      unit: form.unit,
      description: form.description.trim() || null,
      trackSerials: !isService && form.trackSerials,
      unitsPerStockItem: Number(form.unitsPerStockItem) || 1,
      ...(isService ? {} : { stockSettings: active.map((w) => ({ warehouseId: w.id, reorderLevel: form.stock[w.id]?.reorderLevel === "" ? null : form.stock[w.id]?.reorderLevel, binLocation: form.stock[w.id]?.binLocation })) }),
    };
    if (canPrice) {
      body.salesPriceOverride = form.salesPriceOverride === "" ? null : form.salesPriceOverride;
      body.marginPct = form.marginPct === "" ? null : form.marginPct;
      if (form.supplierId) {
        body.preferredSupplierId = Number(form.supplierId);
        if (!editing && form.unitCost !== "") body.suppliers = [{ supplierId: Number(form.supplierId), unitCost: form.unitCost }];
      }
    }
    if (!editing && !isService)
      body.openingStock = active
        .filter((w) => Number(form.stock[w.id]?.quantity) > 0)
        .map((w) => ({ warehouseId: w.id, quantity: Number(form.stock[w.id].quantity), unitCost: form.unitCost === "" ? undefined : form.unitCost, serials: form.trackSerials ? parseSerials(form.stock[w.id].serials) : undefined }));

    setSaving(true);
    setError("");
    try {
      const saved = editing ? await updateProduct(product.id, body) : await createProduct(body);
      // On an existing product, the price from the chosen supplier is its own call.
      if (editing && canPrice && form.supplierId && form.unitCost !== "") await setSupplierPrice(product.id, { supplierId: Number(form.supplierId), unitCost: form.unitCost });
      onSaved?.(saved);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the product."));
      if (err.errors) setErrors(Object.fromEntries(err.errors.filter((e) => e.field).map((e) => [e.field, e.message])));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? `Edit ${product.label || product.name}` : "New product"}
      body={editing ? "Stock itself changes through receipts, issues, counts and write-offs — not here." : "Add the product and, if you hold it already, how many are in each warehouse."}
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Create product"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label="Product name" required error={errors.name} className="span-2">
          <input value={form.name} maxLength={200} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Solar panel 440W" />
        </Field>
        <Field label="Category" required error={errors.categoryId}>
          <select value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">Pick a category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.kind === "service" ? " (service — not stocked)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Unit" hint="what it is sold by">
          <select value={form.unit} onChange={(e) => set("unit", e.target.value)}>
            {[...new Set([...UNITS, form.unit])].map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Brand">
          <input value={form.brand} maxLength={120} onChange={(e) => set("brand", e.target.value)} placeholder="e.g. Jinko" />
        </Field>
        <Field label="Model">
          <input value={form.model} maxLength={120} onChange={(e) => set("model", e.target.value)} placeholder="e.g. Tiger Neo 440W" />
        </Field>
        <Field label="SKU" error={errors.sku}>
          <input value={form.sku} maxLength={60} onChange={(e) => set("sku", e.target.value)} />
        </Field>
        {!isService ? (
          <Field label="Quote units per stock item" hint="e.g. 13.5 for a 13.5 kWh battery priced per kWh" error={errors.unitsPerStockItem}>
            <NumberInput value={form.unitsPerStockItem} min={0} step={0.5} onChange={(v) => set("unitsPerStockItem", v)} />
          </Field>
        ) : null}
        {!isService ? (
          <Field label="Serial numbers" className="span-2">
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={form.trackSerials} onChange={(e) => set("trackSerials", e.target.checked)} />
              <span>Record serial numbers for the units (inverters, batteries, EV chargers — warranty and rebate paperwork)</span>
            </label>
          </Field>
        ) : null}
        {canPrice ? (
          <>
            <Field label="Supplier" hint="who you buy it from">
              <select value={form.supplierId} onChange={(e) => set("supplierId", e.target.value)}>
                <option value="">None yet</option>
                {suppliers.filter((s) => s.isActive !== false).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Purchase price (ex GST)" hint={editing ? "from the supplier above; blank leaves the saved price" : undefined}>
              <NumberInput value={form.unitCost} min={0} step={1} onChange={(v) => set("unitCost", v)} />
            </Field>
            <Field label="Sales price (ex GST)" hint="leave blank to use cost + margin">
              <NumberInput value={form.salesPriceOverride} min={0} step={1} onChange={(v) => set("salesPriceOverride", v)} />
            </Field>
            <Field label="Margin %" hint="blank = the default margin">
              <NumberInput value={form.marginPct} min={0} step={1} onChange={(v) => set("marginPct", v)} />
            </Field>
          </>
        ) : null}
      </div>

      {!isService && active.length ? (
        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table className="table stack">
            <thead>
              <tr>
                <th>Warehouse</th>
                {!editing ? <th>Opening stock</th> : null}
                <th>Reorder level</th>
                <th>Bin / shelf</th>
                {!editing && form.trackSerials ? <th>Serial numbers (optional, one per line)</th> : null}
              </tr>
            </thead>
            <tbody>
              {active.map((w) => (
                <tr key={w.id}>
                  <td data-label="Warehouse">{w.name}</td>
                  {!editing ? (
                    <td data-label="Opening stock">
                      <NumberInput value={form.stock[w.id]?.quantity} min={0} step={1} onChange={(v) => setStock(w.id, "quantity", v)} />
                    </td>
                  ) : null}
                  <td data-label="Reorder level">
                    <NumberInput value={form.stock[w.id]?.reorderLevel} min={0} step={1} placeholder="none" onChange={(v) => setStock(w.id, "reorderLevel", v)} />
                  </td>
                  <td data-label="Bin / shelf">
                    <input value={form.stock[w.id]?.binLocation ?? ""} maxLength={60} onChange={(e) => setStock(w.id, "binLocation", e.target.value)} placeholder="e.g. A3" />
                  </td>
                  {!editing && form.trackSerials ? (
                    <td data-label="Serial numbers">
                      <Field error={errors[`serials-${w.id}`]}>
                        <textarea rows={2} value={form.stock[w.id]?.serials} onChange={(e) => setStock(w.id, "serials", e.target.value)} />
                      </Field>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Modal>
  );
}
