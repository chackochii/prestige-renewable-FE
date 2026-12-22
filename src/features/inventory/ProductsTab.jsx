// Inventory → Products: every product with this unit's stock. Search, filter
// by category, warehouse or low stock; click one for its warehouses, serials and history.

import { useCallback, useEffect, useState } from "react";
import { Boxes, Plus, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import Pagination from "@/components/Pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlParam, useUrlSearch } from "@/hooks/useUrlParam";
import { getErrorMessage } from "@/services/api/client";
import { deleteProduct, listProducts } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";
import ProductDetailModal from "./ProductDetailModal";
import ProductFormModal from "./ProductFormModal";
import { qty } from "./inventoryOptions";

export default function ProductsTab({ unitId, basics, onChanged }) {
  const { hasPermission } = useAuth();
  const [categoryId, setCategoryId] = useUrlParam("category");
  const [warehouseId, setWarehouseId] = useUrlParam("warehouse");
  const [stockFilter, setStockFilter] = useUrlParam("stock");
  const { search, setSearch, term } = useUrlSearch();
  const [page, setPage] = usePageParam(`${categoryId}|${warehouseId}|${stockFilter}|${term}`);
  const [state, setState] = useState({ items: [], total: 0, loading: true, error: "" });
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState(null); // the product the user asked to delete
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const canDelete = hasPermission(PERMISSIONS.INVENTORY_DELETE);

  const load = useCallback(async () => {
    if (!unitId) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const result = await listProducts({
        businessUnitId: unitId,
        ...(categoryId ? { categoryId } : {}),
        ...(warehouseId ? { warehouseId } : {}),
        ...(term ? { search: term } : {}),
        ...(stockFilter === "low" ? { lowStock: 1 } : {}),
        includeInactive: stockFilter === "inactive" ? 1 : undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setState({ items: result.items, total: result.total, loading: false, error: "" });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the products.") }));
    }
  }, [unitId, categoryId, warehouseId, term, stockFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const changed = () => {
    load();
    onChanged?.();
  };
  const { items, total, loading, error } = state;
  const rows = stockFilter === "inactive" ? items.filter((p) => !p.isActive) : items;
  const filtered = Boolean(term || categoryId || warehouseId || stockFilter);
  const warehouse = basics.warehouses.find((w) => String(w.id) === String(warehouseId));

  return (
    <>
      <div className="toolbar">
        <input className="search" placeholder="Search name, brand, model or SKU" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
        <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
          <option value="">Every category</option>
          {basics.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="select" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} aria-label="Warehouse">
          <option value="">Every warehouse</option>
          {basics.warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <select className="select" value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} aria-label="Stock">
          <option value="">All stock levels</option>
          <option value="low">Low or out of stock</option>
          <option value="inactive">Inactive products</option>
        </select>
        {hasPermission(PERMISSIONS.INVENTORY_CREATE) ? (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={16} /> New product
          </button>
        ) : null}
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {warehouse ? (
        <p className="row-meta" style={{ marginBottom: 8 }}>
          Showing the products held in {warehouse.name}; on hand, reserved and free are for this warehouse only.
        </p>
      ) : null}

      <div className="card card-pad">
        {loading && !rows.length ? (
          <LoadingState label="Loading products…" />
        ) : !rows.length ? (
          <EmptyState
            icon={<Boxes size={28} strokeWidth={1.5} />}
            title={filtered ? "No products match" : "No products yet"}
            body={filtered ? "Nothing matches that search or filter." : "Create the products you buy and sell — solar panels, inverters, batteries — and say how many you hold."}
          />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>On hand</th>
                  <th>Reserved</th>
                  <th>Free</th>
                  <th>Sells at</th>
                  <th>Stock value</th>
                  {canDelete ? <th aria-label="Delete" /> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} onClick={() => setOpenId(p.id)}>
                    <td data-label="Product">
                      <div className="row-title">{[p.name, p.brand, p.model].filter(Boolean).join(" · ")}</div>
                      <div className="row-meta">
                        {[p.sku ? `SKU ${p.sku}` : null, p.trackSerials ? "serial numbers" : null, !p.isActive ? "inactive" : null].filter(Boolean).join(" · ") || " "}
                      </div>
                    </td>
                    <td data-label="Category">{p.category?.name ?? "—"}</td>
                    {p.stocked ? (
                      <>
                        <td data-label="On hand">
                          {qty(p.stock.onHand)} <span className="row-meta">{p.stockUnit}</span>
                        </td>
                        <td data-label="Reserved">{qty(p.stock.reserved)}</td>
                        <td data-label="Free">
                          {p.stock.out ? <Badge tone="danger">Out</Badge> : p.stock.low ? <Badge tone="warning">Low · {qty(p.stock.available)}</Badge> : qty(p.stock.available)}
                        </td>
                      </>
                    ) : (
                      <td data-label="Stock" colSpan={3}>
                        <span className="row-meta">Service — not stocked</span>
                      </td>
                    )}
                    <td data-label="Sells at">{p.salesPrice === null ? <Badge tone="warning">No price</Badge> : formatCurrency(p.salesPrice, { withCents: true })}</td>
                    <td data-label="Stock value">{p.stocked && p.stock?.value !== undefined ? formatCurrency(p.stock.value) : "—"}</td>
                    {canDelete ? (
                      <td data-label="" style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          aria-label={`Delete ${p.name}`}
                          title="Delete product"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRemoveError("");
                            setRemoving(p);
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
        <Pagination page={page} total={total} onPageChange={setPage} noun="products" loading={loading} />
      </div>

      {removing ? (
        Number(removing.stock?.onHand) > 0 ? (
          <Modal
            confirmClose={false}
            title="This product can't be deleted"
            body={`"${removing.name}" still has ${qty(removing.stock.onHand)} ${removing.stockUnit} in stock. A product can only be deleted once its quantity is 0 — write the stock off, issue it to a job or return it to the supplier first.`}
            onClose={() => setRemoving(null)}
            actions={
              <button type="button" className="btn btn-primary" onClick={() => setRemoving(null)}>
                OK
              </button>
            }
          />
        ) : (
          <Modal
            confirmClose={false}
            title="Delete this product?"
            body={`"${removing.name}" will be removed from Inventory${removing.stocked ? "" : " and the quote price list"}. A product that has stock history is switched off instead, so its records are kept.`}
            onClose={() => setRemoving(null)}
            actions={
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)} disabled={removeBusy}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={removeBusy}
                  onClick={async () => {
                    setRemoveBusy(true);
                    setRemoveError("");
                    try {
                      await deleteProduct(removing.id);
                      setRemoving(null);
                      changed();
                    } catch (err) {
                      setRemoveError(getErrorMessage(err, "Could not delete the product."));
                    } finally {
                      setRemoveBusy(false);
                    }
                  }}
                >
                  {removeBusy ? "Deleting…" : "Delete"}
                </button>
              </>
            }
          >
            {removeError ? <Alert tone="danger">{removeError}</Alert> : null}
          </Modal>
        )
      ) : null}
      {creating ? (
        <ProductFormModal
          unitId={unitId}
          warehouses={basics.warehouses}
          categories={basics.categories}
          suppliers={basics.suppliers}
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false);
            changed();
            setOpenId(saved.id);
          }}
        />
      ) : null}
      {openId ? (
        <ProductDetailModal
          productId={openId}
          unitId={unitId}
          warehouses={basics.warehouses}
          categories={basics.categories}
          suppliers={basics.suppliers}
          onClose={() => setOpenId(null)}
          onChanged={changed}
        />
      ) : null}
    </>
  );
}
