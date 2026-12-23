// Labour & Service: the priced list of labour and other services (installation,
// design, an electrician's time). The quote's item picker offers exactly this list,
// so no service is added from the quote any more. Items are quoted, never stocked.

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Wrench } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import { PERMISSIONS } from "@/constants/permissions";
import LabourItemModal from "@/features/labour/LabourItemModal";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlParam, useUrlSearch } from "@/hooks/useUrlParam";
import { listLabourCategories, listLabourItems, removeLabourItem, updateLabourItem } from "@/services/api/labourApi";
import { getErrorMessage } from "@/services/api/client";
import { formatCurrency } from "@/utils/formatCurrency";

export default function LabourPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.LABOUR_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.LABOUR_UPDATE);
  const canDelete = hasPermission(PERMISSIONS.LABOUR_DELETE);
  const [categoryId, setCategoryId] = useUrlParam("category");
  const [removed, setRemoved] = useUrlParam("removed"); // "1" = show the items taken off the list
  const { search, setSearch, term } = useUrlSearch();
  const [page, setPage] = usePageParam(`${categoryId}|${removed}|${term}`);
  const [categories, setCategories] = useState([]);
  const [state, setState] = useState({ items: [], total: 0, loading: true, error: "" });
  const [editing, setEditing] = useState(null); // an item, or { new: true }
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");

  const [categoriesError, setCategoriesError] = useState("");
  const loadCategories = useCallback(() => {
    setCategoriesError("");
    return listLabourCategories()
      .then(setCategories)
      .catch((err) => setCategoriesError(getErrorMessage(err, "Could not load the categories.")));
  }, []);
  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // Each search, filter or page change asks again; only the newest answer is shown, so a slow older one cannot overwrite it.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const result = await listLabourItems({
        ...(categoryId ? { categoryId } : {}),
        ...(term ? { search: term } : {}),
        ...(removed === "1" ? { includeInactive: 1 } : {}),
        page,
        pageSize: PAGE_SIZE,
      });
      if (mine !== latest.current) return;
      setState({ items: result.items, total: result.total, loading: false, error: "" });
    } catch (err) {
      if (mine !== latest.current) return;
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the list.") }));
    }
  }, [categoryId, term, removed, page]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (item, call) => {
    setBusyId(item.id);
    setActionError("");
    try {
      await call();
      load();
    } catch (err) {
      setActionError(getErrorMessage(err, "Could not change the item."));
    } finally {
      setBusyId(null);
    }
  };

  const { items, total, loading, error } = state;
  const rows = removed === "1" ? items : items.filter((i) => i.isActive);
  const filtered = Boolean(term || categoryId || removed);

  return (
    <>
      <PageHeader
        title="Labour & Service"
        description="The priced list of labour and other services. The quote's item picker offers this list, so add an item here once and quote it on any job."
        actions={
          canCreate ? (
            <button type="button" className="btn btn-primary" disabled={!categories.length} title={!categories.length ? "The categories have not loaded" : undefined} onClick={() => setEditing({ new: true })}>
              <Plus size={16} /> Add item
            </button>
          ) : null
        }
      />
            <div className="toolbar">
        <input className="search" placeholder="Search name, variant or notes" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search the list" />
        <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
          <option value="">Every category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="select" value={removed} onChange={(e) => setRemoved(e.target.value)} aria-label="Status">
          <option value="">On the list</option>
          <option value="1">Including removed</option>
        </select>
      </div>

      {categoriesError ? (
        <Alert tone="danger">
          {categoriesError}{" "}
          <button type="button" className="btn btn-sm btn-ghost" onClick={loadCategories}>
            Try again
          </button>
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}

      <div className="card card-pad">
        {loading && !rows.length ? (
          <LoadingState label="Loading the list…" />
        ) : !rows.length ? (
          <EmptyState
            icon={<Wrench size={28} strokeWidth={1.5} />}
            title={filtered ? "Nothing matches" : "The list is empty"}
            body={filtered ? "Nothing matches that search or filter." : "Add the labour and services you quote - each with its unit and price."}
          />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table stack">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Unit</th>
                  <th>Sells at (ex GST)</th>
                  {canUpdate || canDelete ? <th aria-label="Actions" /> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Item">
                      <div className="row-title">{item.name}</div>
                      <div className="row-meta">{[item.brand, !item.isActive ? "removed from the list" : null].filter(Boolean).join(" · ") || " "}</div>
                    </td>
                    <td data-label="Category">{item.category?.name ?? "—"}</td>
                    <td data-label="Unit">{item.unit}</td>
                    <td data-label="Sells at">
                      {item.salesPrice === null ? <Badge tone="warning">No price</Badge> : formatCurrency(item.salesPrice, { withCents: true })}
                      {item.salesPriceIncGst ? <div className="row-meta">{formatCurrency(item.salesPriceIncGst, { withCents: true })} inc GST</div> : null}
                    </td>
                    {canUpdate || canDelete ? (
                      <td data-label="" className="row-actions-cell">
                        {canUpdate ? (
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busyId === item.id} onClick={() => setEditing(item)} aria-label={`Edit ${item.name}`}>
                            Edit
                          </button>
                        ) : null}
                        {item.isActive && canDelete ? (
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busyId === item.id} onClick={() => act(item, () => removeLabourItem(item.id))} aria-label={`Remove ${item.name}`}>
                            Remove
                          </button>
                        ) : null}
                        {!item.isActive && canUpdate ? (
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busyId === item.id} onClick={() => act(item, () => updateLabourItem(item.id, { isActive: true }))} aria-label={`Put ${item.name} back`}>
                            Put back
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} onPageChange={setPage} noun="items" loading={loading} />
      </div>

      {editing ? (
        <LabourItemModal
          item={editing.new ? null : editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
    </>
  );
}
