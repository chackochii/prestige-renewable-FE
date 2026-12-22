// One stock movement for a product: receive, issue to a job, return from a
// job, transfer between warehouses, a stock count, or a write-off request
// (which waits for approval). A serialised product names its units: typed
// when they arrive, ticked from what the warehouse holds when they leave.

import { useEffect, useMemo, useState } from "react";
import Modal from "@/components/Modal";
import Field from "@/components/Field";
import Alert from "@/components/Alert";
import NumberInput from "@/components/NumberInput";
import { getErrorMessage } from "@/services/api/client";
import { listStockJobNames, recordMovement } from "@/services/api/inventoryApi";
import { ADJUSTMENT_REASONS, WRITE_OFF_REASONS, parseSerials, qty } from "./inventoryOptions";

const TITLES = {
  receive: "Receive stock",
  issue: "Issue to a job",
  return: "Return from a job",
  transfer: "Transfer between warehouses",
  adjust: "Stock count",
  "write-off": "Write off stock",
};

export default function StockMovementModal({ kind, product, unitId, warehouses = [], onClose, onDone }) {
  const active = warehouses.filter((w) => w.isActive);
  const levelOf = (id) => product.warehouses?.find((w) => w.warehouseId === Number(id)) ?? { onHand: 0, available: 0, reserved: 0 };
  const firstWithStock = active.find((w) => levelOf(w.id).available > 0) ?? active[0];
  const [form, setForm] = useState({
    warehouseId: String((kind === "receive" || kind === "return" ? active.find((w) => w.isDefault) ?? active[0] : firstWithStock)?.id ?? ""),
    toWarehouseId: "",
    opportunityId: "",
    quantity: "",
    countedQty: "",
    unitCost: "",
    reason: kind === "write-off" ? "damaged" : "stock_count",
    serialText: "",
    picked: [],
    note: "",
  });
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const tracked = Boolean(product.trackSerials);
  const unit = product.stockUnit || product.unit;
  const leaving = ["issue", "transfer", "write-off"].includes(kind);
  const inWarehouse = useMemo(() => (product.serials || []).filter((s) => s.warehouseId === Number(form.warehouseId)), [product.serials, form.warehouseId]);
  const level = levelOf(form.warehouseId);

  useEffect(() => {
    if (kind !== "issue" && kind !== "return") return undefined;
    let alive = true;
    listStockJobNames({ businessUnitId: unitId })
      .then((list) => alive && setJobs(list || []))
      .catch(() => alive && setJobs([]));
    return () => {
      alive = false;
    };
  }, [kind, unitId]);

  const togglePick = (serial) => setForm((f) => ({ ...f, picked: f.picked.includes(serial) ? f.picked.filter((s) => s !== serial) : [...f.picked, serial] }));

  const save = async () => {
    const serials = tracked ? (leaving ? form.picked : parseSerials(form.serialText)) : undefined;
    const quantity = tracked && kind !== "adjust" ? Number(form.quantity) || serials.length : Number(form.quantity);
    const body = { productId: product.id, note: form.note.trim() || undefined };
    if (kind === "transfer") Object.assign(body, { fromWarehouseId: Number(form.warehouseId), toWarehouseId: Number(form.toWarehouseId), quantity, serials });
    else if (kind === "adjust") Object.assign(body, { warehouseId: Number(form.warehouseId), countedQty: Number(form.countedQty), reason: form.reason, serials: tracked ? parseSerials(form.serialText) : undefined });
    else Object.assign(body, { warehouseId: Number(form.warehouseId), quantity, serials });
    if (kind === "receive" && form.unitCost !== "") body.unitCost = form.unitCost;
    if (kind === "issue" || kind === "return") body.opportunityId = Number(form.opportunityId);
    if (kind === "write-off") body.reason = form.reason;
    setSaving(true);
    setError("");
    try {
      onDone?.(await recordMovement(kind, body));
    } catch (err) {
      setError(getErrorMessage(err, "Could not record that."));
    } finally {
      setSaving(false);
    }
  };

  const ready =
    form.warehouseId &&
    (kind !== "transfer" || (form.toWarehouseId && form.toWarehouseId !== form.warehouseId)) &&
    (kind !== "issue" && kind !== "return" ? true : Boolean(form.opportunityId)) &&
    (kind === "adjust" ? form.countedQty !== "" : Number(form.quantity) > 0 || (tracked && (leaving ? form.picked.length > 0 : parseSerials(form.serialText).length > 0)));

  return (
    <Modal
      title={`${TITLES[kind]} — ${product.label || product.name}`}
      body={kind === "write-off" ? "The write-off waits for someone with inventory approval (not you) before the stock comes off." : undefined}
      className="wide"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className={`btn ${kind === "write-off" ? "btn-danger" : "btn-primary"}`} onClick={save} disabled={saving || !ready}>
            {saving ? "Saving…" : kind === "write-off" ? "Ask for approval" : TITLES[kind]}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label={kind === "transfer" ? "From" : "Warehouse"} hint={kind === "receive" || kind === "return" ? undefined : `${qty(level.available)} ${unit} free · ${qty(level.reserved)} reserved`}>
          <select value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value, picked: [] }))}>
            {active.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
        {kind === "transfer" ? (
          <Field label="To">
            <select value={form.toWarehouseId} onChange={(e) => set("toWarehouseId", e.target.value)}>
              <option value="">Pick a warehouse</option>
              {active.filter((w) => String(w.id) !== form.warehouseId).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {kind === "issue" || kind === "return" ? (
          <Field label="Job" hint={jobs.length ? undefined : "jobs in product allocation & construction"}>
            <select value={form.opportunityId} onChange={(e) => set("opportunityId", e.target.value)}>
              <option value="">Pick the job</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.number} — {j.customer || "customer"}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {kind === "adjust" ? (
          <>
            <Field label="Counted" hint={`on record: ${qty(level.onHand)} ${unit}`}>
              <NumberInput value={form.countedQty} min={0} step={1} onChange={(v) => set("countedQty", v)} />
            </Field>
            <Field label="Reason">
              <select value={form.reason} onChange={(e) => set("reason", e.target.value)}>
                {ADJUSTMENT_REASONS.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}
        {kind === "write-off" ? (
          <Field label="Reason" required>
            <select value={form.reason} onChange={(e) => set("reason", e.target.value)}>
              {WRITE_OFF_REASONS.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {kind !== "adjust" ? (
          <Field label={`Quantity (${unit})`}>
            <NumberInput value={form.quantity} min={0} step={1} onChange={(v) => set("quantity", v)} />
          </Field>
        ) : null}
        {kind === "receive" ? (
          <Field label="Unit cost (ex GST)" hint="optional">
            <NumberInput value={form.unitCost} min={0} step={1} onChange={(v) => set("unitCost", v)} />
          </Field>
        ) : null}
        {tracked && (kind === "receive" || kind === "return" || kind === "adjust") ? (
          <Field
            label="Serial numbers"
            hint={kind === "adjust" ? "optional — name the units found (count up) or missing (count down), one per line" : "optional — one per line for the units you have; the rest can be added later"}
            className="span-2"
          >
            <textarea rows={4} value={form.serialText} onChange={(e) => set("serialText", e.target.value)} />
          </Field>
        ) : null}
        {tracked && leaving ? (
          <Field label={`Serial numbers picked (${form.picked.length})`} hint={inWarehouse.length ? "optional — tick the units by serial number" : "no serial numbers recorded here — just enter the quantity"} className="span-2">
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", maxHeight: 180, overflow: "auto" }}>
              {inWarehouse.map((s) => (
                <label key={s.id} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  <input type="checkbox" checked={form.picked.includes(s.serial)} onChange={() => togglePick(s.serial)} />
                  <span>{s.serial}</span>
                </label>
              ))}
            </div>
          </Field>
        ) : null}
        <Field label="Note" className="span-2">
          <input value={form.note} maxLength={500} onChange={(e) => set("note", e.target.value)} placeholder="Delivery docket, who took it, what happened…" />
        </Field>
      </div>
    </Modal>
  );
}
