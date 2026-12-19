// One product: stock per warehouse, the jobs holding it, serial numbers in
// stock, recent movements, and the stock actions the person may take.

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Modal from "@/components/Modal";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import LoadingState from "@/components/LoadingState";
import SectionHead from "@/components/SectionHead";
import { PERMISSIONS } from "@/constants/permissions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { getProduct } from "@/services/api/inventoryApi";
import { formatCurrency } from "@/utils/formatCurrency";
import ProductFormModal from "./ProductFormModal";
import StockMovementModal from "./StockMovementModal";
import { movementKind, qty, reasonLabel } from "./inventoryOptions";

export default function ProductDetailModal({ productId, unitId, warehouses, categories, suppliers, onClose, onChanged }) {
  const { hasPermission } = useAuth();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState(null); // movement kind | "edit"
  const canMove = hasPermission(PERMISSIONS.INVENTORY_UPDATE);

  const load = useCallback(async () => {
    try {
      setProduct(await getProduct(productId, { businessUnitId: unitId }));
      setError("");
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the product."));
    }
  }, [productId, unitId]);

  useEffect(() => {
    load();
  }, [load]);

  const done = () => {
    setAction(null);
    load();
    onChanged?.();
  };
  const unit = product?.stockUnit || product?.unit;

  return (
    <>
      <Modal
        title={product?.label || "Product"}
        className="document"
        confirmClose={false}
        onClose={onClose}
        actions={
          product && product.stocked && canMove ? (
            <>
              {hasPermission(PERMISSIONS.INVENTORY_UPDATE) ? (
                <button type="button" className="btn btn-ghost" onClick={() => setAction("edit")} style={{ marginRight: "auto" }}>
                  Edit product
                </button>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => setAction("write-off")}>
                Write off
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setAction("adjust")}>
                Stock count
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setAction("transfer")}>
                Transfer
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setAction("issue")}>
                Issue to job
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setAction("receive")}>
                Receive
              </button>
            </>
          ) : product && canMove ? (
            <button type="button" className="btn btn-ghost" onClick={() => setAction("edit")}>
              Edit product
            </button>
          ) : null
        }
      >
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {!product && !error ? <LoadingState label="Loading product…" /> : null}
        {product ? (
          <>
            <div className="meta-row" style={{ marginBottom: 16 }}>
              {product.category ? <Badge tone="neutral">{product.category.name}</Badge> : null}
              {product.sku ? <span>SKU {product.sku}</span> : null}
              {product.trackSerials ? <Badge tone="info">Serial numbers</Badge> : null}
              {Number(product.unitsPerStockItem) !== 1 ? <span>{qty(product.unitsPerStockItem)} {product.unit} per item</span> : null}
              {product.salesPrice !== null ? <span>Sells at {formatCurrency(product.salesPrice, { withCents: true })} / {product.unit}</span> : <Badge tone="warning">No price</Badge>}
              {product.cost !== undefined && product.cost !== null ? <span>Costs {formatCurrency(product.cost, { withCents: true })}</span> : null}
              {!product.isActive ? <Badge tone="neutral">Inactive</Badge> : null}
            </div>

            {product.stocked ? (
              <>
                <SectionHead title="Stock" />
                <div className="table-wrap" style={{ marginBottom: 16 }}>
                  <table className="table stack">
                    <thead>
                      <tr>
                        <th>Warehouse</th>
                        <th>On hand</th>
                        <th>Reserved</th>
                        <th>Free</th>
                        <th>Reorder at</th>
                      </tr>
                    </thead>
                    <tbody>
                      {product.warehouses.map((w) => (
                        <tr key={w.warehouseId}>
                          <td data-label="Warehouse">
                            {w.name}
                            {w.binLocation ? <div className="row-meta">Bin {w.binLocation}</div> : null}
                          </td>
                          <td data-label="On hand">{qty(w.onHand)} {unit}</td>
                          <td data-label="Reserved">{qty(w.reserved)}</td>
                          <td data-label="Free">
                            {w.reorderLevel !== null && w.available <= w.reorderLevel ? <Badge tone="warning">{qty(w.available)}</Badge> : qty(w.available)}
                          </td>
                          <td data-label="Reorder at">{w.reorderLevel === null ? "—" : qty(w.reorderLevel)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {product.holds.length ? (
                  <>
                    <SectionHead title="Reserved for jobs" />
                    <div className="meta-row" style={{ marginBottom: 16 }}>
                      {product.holds.map((h) => (
                        <span key={h.id}>
                          <Link to={`/opportunities/${h.job?.id}`} onClick={onClose}>
                            {h.job?.number}
                          </Link>{" "}
                          {qty(h.open)} {unit}
                        </span>
                      ))}
                    </div>
                  </>
                ) : null}

                {product.trackSerials ? (
                  <>
                    <SectionHead title={`Serial numbers in stock (${product.serials.length})`} />
                    <p className="row-meta" style={{ marginBottom: 16, wordBreak: "break-word" }}>
                      {product.serials.length ? product.serials.map((s) => s.serial).join(" · ") : "None in stock."}
                    </p>
                  </>
                ) : null}

                <SectionHead title="Recent movements" />
                {product.movements.length ? (
                  <div className="table-wrap">
                    <table className="table stack">
                      <tbody>
                        {product.movements.map((m) => (
                          <tr key={m.id}>
                            <td data-label="When">{formatDate(m.createdAt, { withTime: true })}</td>
                            <td data-label="What">
                              <Badge tone={movementKind(m.kind).tone}>{movementKind(m.kind).label}</Badge>
                              {m.status !== "posted" ? <Badge tone={m.status === "pending" ? "warning" : "neutral"}>{m.status}</Badge> : null}
                              {m.reason ? <span className="row-meta"> {reasonLabel(m.reason)}</span> : null}
                            </td>
                            <td data-label="Quantity">{m.quantity > 0 ? `+${qty(m.quantity)}` : qty(m.quantity)}</td>
                            <td data-label="Where">
                              {m.warehouse}
                              {m.job ? ` · ${m.job.number}` : ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="row-meta">No stock movements yet.</p>
                )}
              </>
            ) : (
              <Alert tone="info">A service is quoted but not stocked — it has no stock, warehouses or orders.</Alert>
            )}
          </>
        ) : null}
      </Modal>

      {action === "edit" && product ? (
        <ProductFormModal product={product} unitId={unitId} warehouses={warehouses} categories={categories} suppliers={suppliers} onClose={() => setAction(null)} onSaved={done} />
      ) : null}
      {action && action !== "edit" && product ? (
        <StockMovementModal kind={action} product={product} unitId={unitId} warehouses={warehouses} onClose={() => setAction(null)} onDone={done} />
      ) : null}
    </>
  );
}
