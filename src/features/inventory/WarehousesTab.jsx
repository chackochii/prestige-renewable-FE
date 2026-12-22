// Inventory → Warehouses: the unit's stock locations (warehouses, vans, site stores).
import { useState } from "react";
import { Plus, Warehouse as WarehouseIcon } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch } from "@/store";
import { warehousesChanged } from "@/slices/inventorySlice";
import { getErrorMessage } from "@/services/api/client";
import { createWarehouse, listWarehouses, updateWarehouse } from "@/services/api/inventoryApi";
import { WAREHOUSE_KINDS, qty, warehouseKind } from "./inventoryOptions";

export default function WarehousesTab({ unitId, basics, onChanged }) {
  const dispatch = useAppDispatch();
  const { hasPermission } = useAuth();
  const [editing, setEditing] = useState(null); // "new" | warehouse
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canCreate = hasPermission(PERMISSIONS.INVENTORY_CREATE);
  const canEdit = hasPermission(PERMISSIONS.INVENTORY_UPDATE);

  const open = (w) => {
    setEditing(w);
    setError("");
    setForm(w === "new" ? { name: "", code: "", kind: "warehouse", address: "", suburb: "", postcode: "", state: "", isDefault: false } : { name: w.name, code: w.code, kind: w.kind, address: w.address || "", suburb: w.suburb || "", postcode: w.postcode || "", state: w.state || "", isDefault: w.isDefault });
  };
  const refresh = async () => {
    dispatch(warehousesChanged(await listWarehouses({ businessUnitId: unitId, includeInactive: 1 })));
    onChanged?.();
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      if (editing === "new") await createWarehouse({ businessUnitId: unitId, ...form });
      else await updateWarehouse(editing.id, form);
      setEditing(null);
      await refresh();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the warehouse."));
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (w) => {
    setError("");
    try {
      await updateWarehouse(w.id, { isActive: !w.isActive });
      await refresh();
    } catch (err) {
      setError(getErrorMessage(err, "Could not change the warehouse."));
    }
  };

  return (
    <>
      {error && !editing ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        {canCreate ? (
          <button type="button" className="btn btn-primary" onClick={() => open("new")}>
            <Plus size={16} /> New warehouse
          </button>
        ) : null}
      </div>
      <div className="card card-pad">
        {!basics.warehouses.length ? (
          <EmptyState icon={<WarehouseIcon size={28} strokeWidth={1.5} />} title="No warehouses" body="Add where you keep stock: a warehouse, an installer's van, a site store." />
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Location</th>
                  <th>Kind</th>
                  <th>Holds</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {basics.warehouses.map((w) => (
                  <tr key={w.id}>
                    <td data-label="Location">
                      <div className="row-title">
                        {w.name} {w.isDefault ? <Badge tone="gold">Default</Badge> : null} {!w.isActive ? <Badge tone="neutral">Switched off</Badge> : null}
                      </div>
                      <div className="row-meta">{[w.code, w.address].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td data-label="Kind">
                      {warehouseKind(w.kind)}
                      <div className="row-meta">{[w.suburb, w.state, w.postcode].filter(Boolean).join(" ") || <Badge tone="warning">No postcode</Badge>}</div>
                    </td>
                    <td data-label="Holds">{qty(w.products)} products · {qty(w.units)} units</td>
                    <td data-label="" style={{ textAlign: "right" }}>
                      {canEdit ? (
                        <span style={{ display: "inline-flex", gap: 8 }}>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => open(w)}>
                            Edit
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => toggle(w)}>
                            {w.isActive ? "Switch off" : "Switch on"}
                          </button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {editing ? (
        <Modal
          title={editing === "new" ? "New warehouse" : `Edit ${editing.name}`}
          onClose={() => setEditing(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" disabled={busy || !String(form.name || "").trim()} onClick={save}>
                {busy ? "Saving…" : "Save"}
              </button>
            </>
          }
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="form-grid">
            <Field label="Name" required className="span-2">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Penrith warehouse, Van 2" />
            </Field>
            <Field label="Code" hint="blank = automatic">
              <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </Field>
            <Field label="Kind">
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {WAREHOUSE_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Address" className="span-2">
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label="Suburb">
              <input value={form.suburb} onChange={(e) => setForm({ ...form, suburb: e.target.value })} />
            </Field>
            <Field label="State">
              <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
                <option value="">—</option>
                {["NSW", "ACT", "VIC", "QLD", "SA", "WA", "TAS", "NT"].map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Postcode" hint="product allocation offers the warehouses nearest a job first">
              <input value={form.postcode} maxLength={4} inputMode="numeric" onChange={(e) => setForm({ ...form, postcode: e.target.value.replace(/\D/g, "") })} />
            </Field>
            <Field className="span-2">
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={Boolean(form.isDefault)} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
                <span>Default location — where stock lands when no other is named</span>
              </label>
            </Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
