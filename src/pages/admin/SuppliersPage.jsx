// Administration → Suppliers. Add and edit the suppliers Inventory buys from:
// they appear straight away in Inventory's purchase orders and on each
// product's supplier prices. Changing them needs equipment.update.

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import AdminNav from "@/components/AdminNav";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePageParam } from "@/hooks/usePageParam";
import { usePagedList } from "@/hooks/usePagedList";
import { getErrorMessage } from "@/services/api/client";
import { createSupplier, deleteSupplier, listSuppliers, updateSupplier } from "@/services/api/inventoryApi";
import { isBlank, isEmail } from "@/utils/validators";

const empty = { name: "", contactName: "", email: "", phone: "", address: "", abn: "", website: "", notes: "", isActive: true };

function SupplierModal({ supplier, onClose, onSaved }) {
  const editing = Boolean(supplier);
  const [form, setForm] = useState(() => ({ ...empty, ...Object.fromEntries(Object.keys(empty).map((k) => [k, supplier?.[k] ?? empty[k]])) }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    const found = {};
    if (isBlank(form.name)) found.name = "Enter the supplier's name.";
    if (form.email && !isEmail(form.email)) found.email = "Enter a valid email address.";
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setError("");
    try {
      const body = { ...form, name: form.name.trim() };
      onSaved(editing ? await updateSupplier(supplier.id, body) : await createSupplier(body));
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the supplier."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? `Edit ${supplier.name}` : "New supplier"}
      body="Suppliers can be picked on any purchase order and given a price on any product."
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add supplier"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label="Name" required error={errors.name}>
          <input value={form.name} maxLength={200} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Contact person">
          <input value={form.contactName} maxLength={120} onChange={(e) => set("contactName", e.target.value)} />
        </Field>
        <Field label="Email" error={errors.email}>
          <input type="email" value={form.email} maxLength={254} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Phone">
          <input value={form.phone} maxLength={30} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="ABN">
          <input value={form.abn} maxLength={20} onChange={(e) => set("abn", e.target.value)} />
        </Field>
        <Field label="Website">
          <input value={form.website} maxLength={300} onChange={(e) => set("website", e.target.value)} />
        </Field>
        <Field label="Address" className="span-2">
          <input value={form.address} maxLength={500} onChange={(e) => set("address", e.target.value)} />
        </Field>
        <Field label="Notes" className="span-2">
          <textarea rows={3} value={form.notes} maxLength={5000} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        {editing ? (
          <label className="check">
            <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Active — can be picked on new orders
          </label>
        ) : null}
      </div>
    </Modal>
  );
}

export default function SuppliersPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.EQUIPMENT_UPDATE);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // a supplier, or {} for a new one
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");

  // The API searches and pages the suppliers: only the rows of this page are held.
  const term = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = usePageParam(term);
  const list = usePagedList(listSuppliers, { includeInactive: 1, ...(term ? { search: term } : {}), page, pageSize: PAGE_SIZE });
  const { items: rows, total, loading, error, reload: load } = list;

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="The suppliers Inventory orders from. Add one here and it is ready for purchase orders and product prices."
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
              <Plus size={14} /> New supplier
            </button>
          ) : null
        }
      />
      <AdminNav />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input className="search" type="search" placeholder="Search name, code or contact" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card card-pad">
        {loading && !rows.length ? (
          <LoadingState label="Loading suppliers…" />
        ) : !rows.length ? (
          <EmptyState title={term ? "No supplier matches" : "No suppliers yet"} body={term ? "Try another name." : "Add the first supplier to start raising purchase orders."} />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table stack">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th>Products priced</th>
                  <th>Status</th>
                  {canManage ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} onClick={canManage ? () => setEditing(s) : undefined}>
                    <td data-label="Supplier">
                      <div className="row-title">{s.name}</div>
                      <div className="row-meta">{s.code}</div>
                    </td>
                    <td data-label="Contact">
                      <div>{s.contactName || "—"}</div>
                      <div className="row-meta">{[s.email, s.phone].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td data-label="Products priced">{s.itemCount ?? "—"}</td>
                    <td data-label="Status">{s.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}</td>
                    {canManage ? (
                      <td data-label="" style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          aria-label={`Delete ${s.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRemoveError("");
                            setRemoving(s);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="suppliers" loading={loading} />
      </div>
      {editing ? (
        <SupplierModal
          supplier={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
      {removing ? (
        <Modal
          confirmClose={false}
          title={`Delete ${removing.name}?`}
          body="A supplier that already has product prices or orders on record can't be deleted — set it inactive instead."
          onClose={() => setRemoving(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setRemoveError("");
                  try {
                    await deleteSupplier(removing.id);
                    setRemoving(null);
                    load();
                  } catch (err) {
                    setRemoveError(getErrorMessage(err, "Could not delete the supplier."));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Deleting…" : "Delete"}
              </button>
            </>
          }
        >
          {removeError ? <Alert tone="danger">{removeError}</Alert> : null}
        </Modal>
      ) : null}
    </>
  );
}
