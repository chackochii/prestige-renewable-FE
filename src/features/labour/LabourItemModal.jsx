// New labour service, or changes to one: a name, a category, the unit it is sold by,
// a variant (shown as the brand on the quote) and one sales price ex GST. It is not
// stocked, so there is nothing about warehouses here.

import { useState } from "react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { getErrorMessage } from "@/services/api/client";
import { createLabourItem, updateLabourItem } from "@/services/api/labourApi";

const UNITS = ["unit", "m", "hour", "day", "job", "set", "kit", "box", "roll", "panel"];
const str = (v) => (v === null || v === undefined ? "" : String(v));

export default function LabourItemModal({ item = null, categories, onClose, onSaved }) {
  const editing = Boolean(item);
  const [form, setForm] = useState(() => ({
    name: str(item?.name),
    // a new item starts in the only category when there is just one to choose from
    categoryId: item ? str(item.category?.id) : categories.length === 1 ? String(categories[0].id) : "",
    brand: str(item?.brand),
    unit: item?.unit ?? "hour",
    salesPrice: item?.salesPrice ?? "",
    description: str(item?.description),
  }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    const found = {};
    if (!form.name.trim()) found.name = "Name the item.";
    if (!form.categoryId) found.categoryId = "Pick a category.";
    if (!(Number(form.salesPrice) > 0)) found.salesPrice = "Enter a price above 0.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = {
      name: form.name.trim(),
      categoryId: Number(form.categoryId),
      brand: form.brand.trim() || null,
      unit: form.unit,
      salesPrice: Number(form.salesPrice),
      description: form.description.trim() || null,
    };
    setSaving(true);
    setError("");
    try {
      const saved = editing ? await updateLabourItem(item.id, body) : await createLabourItem(body);
      onSaved?.(saved);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the item."));
      if (err.errors) setErrors(Object.fromEntries(err.errors.filter((e) => e.field).map((e) => [e.field === "salesPrice" ? "salesPrice" : e.field, e.message])));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? `Edit ${item.name}` : "New labour or service"}
      body="It is quoted, never stocked: the quote's item picker lists it by this name and price."
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add to the list"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label="Category" required error={errors.categoryId}>
          <select value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">Pick a category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name" required error={errors.name} className="span-2">
          <input value={form.name} maxLength={200} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Installation labour" />
        </Field>
        <Field label="Variant" hint="e.g. Licensed electrician">
          <input value={form.brand} maxLength={120} onChange={(e) => set("brand", e.target.value)} />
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
        <Field label="Sales price (ex GST)" required error={errors.salesPrice}>
          <NumberInput value={form.salesPrice} min={0} step={1} onChange={(v) => set("salesPrice", v)} />
        </Field>
        <Field label="Notes" className="span-2">
          <textarea rows={2} value={form.description} maxLength={5000} onChange={(e) => set("description", e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
