// Inventory → Movements: every change to stock, newest first, with the
// write-offs waiting for approval on top (approve or reject them here —
// never your own request).

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { History } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import Pagination from "@/components/Pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlParam } from "@/hooks/useUrlParam";
import { getErrorMessage } from "@/services/api/client";
import { decideWriteOff, listMovements } from "@/services/api/inventoryApi";
import { MOVEMENT_KINDS, movementKind, qty, reasonLabel } from "./inventoryOptions";

export default function MovementsTab({ unitId, basics, onChanged }) {
  const { user, hasPermission, isSuperAdmin } = useAuth();
  const [kind, setKind] = useUrlParam("kind");
  const [warehouseId, setWarehouseId] = useUrlParam("warehouse");
  const [page, setPage] = usePageParam(`${kind}|${warehouseId}`);
  const [state, setState] = useState({ items: [], total: 0, loading: true, error: "" });
  const [pending, setPending] = useState([]);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");
  const canApprove = hasPermission(PERMISSIONS.INVENTORY_APPROVE);

  const load = useCallback(async () => {
    if (!unitId) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const [result, waiting] = await Promise.all([
        listMovements({ businessUnitId: unitId, ...(kind ? { kind } : {}), ...(warehouseId ? { warehouseId } : {}), page, pageSize: PAGE_SIZE }),
        listMovements({ businessUnitId: unitId, kind: "write_off", status: "pending", pageSize: 50 }),
      ]);
      setState({ items: result.items, total: result.total, loading: false, error: "" });
      setPending(waiting.items);
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the movements.") }));
    }
  }, [unitId, kind, warehouseId, page]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (movement, outcome, why) => {
    setBusy(movement.id);
    setActionError("");
    try {
      await decideWriteOff(movement.id, { outcome, reason: why });
      setRejecting(null);
      setReason("");
      load();
      onChanged?.();
    } catch (err) {
      setActionError(getErrorMessage(err, "Could not record the decision."));
    } finally {
      setBusy(null);
    }
  };
  const own = (m) => Number(m.createdBy?.id) === Number(user?.id) && !isSuperAdmin;
  const { items, total, loading, error } = state;

  return (
    <>
      {pending.length ? (
        <div className="card card-pad" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Write-offs waiting for approval ({pending.length})</h3>
          {actionError ? <Alert tone="danger">{actionError}</Alert> : null}
          <div className="table-wrap">
            <table className="table stack">
              <tbody>
                {pending.map((m) => (
                  <tr key={m.id}>
                    <td data-label="Product">
                      <div className="row-title">{m.product?.label}</div>
                      <div className="row-meta">
                        {qty(-m.quantity)} {m.product?.unit} · {m.warehouse?.name} · {reasonLabel(m.reason)}
                      </div>
                      {m.serials.length ? <div className="row-meta">Serials: {m.serials.join(", ")}</div> : null}
                      {m.note ? <div className="row-meta">{m.note}</div> : null}
                    </td>
                    <td data-label="Asked by">
                      {m.createdBy?.name ?? "—"}
                      <div className="row-meta">{formatDate(m.createdAt, { withTime: true })}</div>
                    </td>
                    <td data-label="" style={{ textAlign: "right" }}>
                      {canApprove && !own(m) ? (
                        <span style={{ display: "inline-flex", gap: 8 }}>
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busy === m.id} onClick={() => setRejecting(m)}>
                            Reject
                          </button>
                          <button type="button" className="btn btn-sm btn-primary" disabled={busy === m.id} onClick={() => decide(m, "approved")}>
                            Approve
                          </button>
                        </span>
                      ) : (
                        <span className="row-meta">{own(m) ? "Waiting for someone else" : "Waiting for approval"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <select className="select" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
          <option value="">Every kind of movement</option>
          {Object.entries(MOVEMENT_KINDS).map(([key, k]) => (
            <option key={key} value={key}>
              {k.label}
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
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="card card-pad">
        {loading && !items.length ? (
          <LoadingState label="Loading movements…" />
        ) : !items.length ? (
          <EmptyState icon={<History size={28} strokeWidth={1.5} />} title="No movements yet" body="Receiving, issuing, transferring, counting and writing off stock all show up here, with who did it." />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table stack">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Product</th>
                  <th>Movement</th>
                  <th>Qty</th>
                  <th>Where</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m) => (
                  <tr key={m.id}>
                    <td data-label="When">{formatDate(m.createdAt, { withTime: true })}</td>
                    <td data-label="Product">
                      {m.product?.label}
                      {m.serials.length ? <div className="row-meta">{m.serials.length > 3 ? `${m.serials.slice(0, 3).join(", ")} +${m.serials.length - 3}` : m.serials.join(", ")}</div> : null}
                    </td>
                    <td data-label="Movement">
                      <Badge tone={movementKind(m.kind).tone}>{movementKind(m.kind).label}</Badge>
                      {m.status !== "posted" ? <Badge tone={m.status === "pending" ? "warning" : "neutral"}>{m.status}</Badge> : null}
                      {m.reason ? <div className="row-meta">{reasonLabel(m.reason)}</div> : null}
                      {m.rejectionReason ? <div className="row-meta">Rejected: {m.rejectionReason}</div> : null}
                    </td>
                    <td data-label="Qty">{m.quantity > 0 ? `+${qty(m.quantity)}` : qty(m.quantity)}</td>
                    <td data-label="Where">
                      {m.warehouse?.name}
                      {m.job ? (
                        <div className="row-meta">
                          <Link to={`/opportunities/${m.job.id}`}>{m.job.number}</Link>
                        </div>
                      ) : null}
                      {m.purchaseOrder ? <div className="row-meta">{m.purchaseOrder.number}</div> : null}
                    </td>
                    <td data-label="By">{m.createdBy?.name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} onPageChange={setPage} noun="movements" loading={loading} />
      </div>

      {rejecting ? (
        <Modal
          title="Reject this write-off?"
          confirmClose={false}
          onClose={() => setRejecting(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRejecting(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" disabled={!reason.trim() || busy === rejecting.id} onClick={() => decide(rejecting, "rejected", reason)}>
                Reject write-off
              </button>
            </>
          }
        >
          <Field label="Why?" required hint="the person who asked sees this">
            <textarea rows={3} value={reason} autoFocus onChange={(e) => setReason(e.target.value)} />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
