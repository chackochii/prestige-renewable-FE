// Inventory → Jobs: the jobs being supplied (procurement & construction) and
// how much of each job's BOQ is issued, held, on order or still short. Open a
// job to hold stock for it, let it go, or issue what is held (naming serial
// numbers for serialised products).
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { HardHat } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import Pagination from "@/components/Pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { getJobStock, issueJobStock, listStockJobs, releaseJobStock } from "@/services/api/inventoryApi";
import { JOB_LINE_STATUS, parseSerials, qty } from "./inventoryOptions";

function JobModal({ jobId, onClose, onChanged }) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [serials, setSerials] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const canWrite = hasPermission(PERMISSIONS.INVENTORY_UPDATE);
  const load = useCallback(async () => {
    try {
      setData(await getJobStock(jobId));
      setError("");
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the job."));
    }
  }, [jobId]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      setData(await fn());
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, "That did not work."));
    } finally {
      setBusy("");
    }
  };
  const issue = () =>
    run("issue", () =>
      issueJobStock(jobId, {
        lines: data.holds.filter((h) => h.open > 0).map((h) => ({ reservationId: h.id, serials: serials[h.id] ? parseSerials(serials[h.id]) : undefined })),
      }),
    );
  const tracked = (h) => data.lines.find((l) => l.productId === h.productId)?.product.trackSerials;

  return (
    <Modal
      title={data ? `${data.job.number} — stock` : "Job stock"}
      className="document"
      confirmClose={false}
      onClose={onClose}
      actions={
        data && canWrite ? (
          <>
            <button type="button" className="btn btn-ghost" disabled={Boolean(busy) || !data.holds.length} onClick={() => run("release", () => releaseJobStock(jobId))}>
              Release holds
            </button>
            <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !data.holds.some((h) => h.open > 0)} onClick={issue}>
              {busy === "issue" ? "Issuing…" : "Issue held stock"}
            </button>
          </>
        ) : null
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!data && !error ? <LoadingState label="Loading…" /> : null}
      {data ? (
        <>
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Needed</th>
                  <th>Issued</th>
                  <th>Held</th>
                  <th>Requested / on order</th>
                  <th>Still to secure</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.key}>
                    <td data-label="Product">{l.product.label}</td>
                    <td data-label="Needed">{qty(l.needed)} {l.product.unit}</td>
                    <td data-label="Issued">{qty(l.issued)}</td>
                    <td data-label="Held">{qty(l.reserved)}</td>
                    <td data-label="Requested / on order">{qty(l.requested + l.onOrder)}</td>
                    <td data-label="To order">{qty(l.toOrder)}</td>
                    <td data-label="">
                      <Badge tone={JOB_LINE_STATUS[l.status].tone}>{JOB_LINE_STATUS[l.status].label}</Badge>
                    </td>
                  </tr>
                ))}
                {!data.lines.length ? (
                  <tr>
                    <td colSpan={7}>
                      <span className="row-meta">No BOQ line is a stocked product yet.</span>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {data.holds.length ? (
            <div style={{ marginTop: 12 }}>
              <strong>Reserved for this job</strong>
              <div className="table-wrap">
                <table className="table stack">
                  <tbody>
                    {data.holds.map((h) => (
                      <tr key={h.id}>
                        <td data-label="Product">{data.lines.find((l) => l.productId === h.productId)?.product.label ?? `Product ${h.productId}`}</td>
                        <td data-label="Quantity">{qty(h.open)}</td>
                        <td data-label="Warehouse">{h.warehouse}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
          {data.holds.some((h) => tracked(h) && h.open > 0) ? (
            <div style={{ marginTop: 12 }}>
              <strong>Serial numbers to issue</strong>
              {data.holds.filter((h) => tracked(h) && h.open > 0).map((h) => (
                <div key={h.id} style={{ marginTop: 6 }}>
                  <div className="row-meta">{data.lines.find((l) => l.productId === h.productId)?.product.label} — {qty(h.open)} from {h.warehouse}</div>
                  <textarea rows={2} style={{ width: "100%" }} value={serials[h.id] || ""} onChange={(e) => setSerials({ ...serials, [h.id]: e.target.value })} placeholder="One serial number per unit" />
                </div>
              ))}
            </div>
          ) : null}
          {data.serials.length ? (
            <p className="row-meta" style={{ marginTop: 12 }}>Issued serial numbers: {data.serials.map((s) => `${s.serial} (${s.product})`).join(" · ")}</p>
          ) : null}
        </>
      ) : null}
    </Modal>
  );
}

export default function JobsTab({ unitId, onChanged }) {
  const [state, setState] = useState({ items: [], total: 0, loading: true, error: "" });
  const [openId, setOpenId] = useState(null);
  // The page belongs to one unit's list: another unit starts at its first page.
  const [paged, setPaged] = useState({ unitId, page: 1 });
  const page = paged.unitId === unitId ? paged.page : 1;
  const asked = useRef(0);
  const load = useCallback(async () => {
    if (!unitId) return;
    const mine = ++asked.current; // a slower, older answer must not replace a newer one
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await listStockJobs({ businessUnitId: unitId, page, pageSize: PAGE_SIZE });
      if (mine === asked.current) setState({ items: r.items, total: r.total, loading: false, error: "" });
    } catch (err) {
      if (mine === asked.current) setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the jobs.") }));
    }
  }, [unitId, page]);
  useEffect(() => {
    load();
  }, [load]);
  const { items, loading, error } = state;
  return (
    <>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card card-pad">
        {loading && !items.length ? (
          <LoadingState label="Loading jobs…" />
        ) : !items.length ? (
          <EmptyState icon={<HardHat size={28} strokeWidth={1.5} />} title="No jobs being supplied" body="Jobs in product allocation or construction appear here with what their BOQ needs from stock." />
        ) : (
          <div className="table-wrap">
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Stage</th>
                  <th>Issued / needed</th>
                  <th>Held</th>
                  <th>Requested / on order</th>
                  <th>Still to secure</th>
                </tr>
              </thead>
              <tbody>
                {items.map((j) => (
                  <tr key={j.id} onClick={() => setOpenId(j.id)}>
                    <td data-label="Job">
                      <div className="row-title">
                        <Link to={`/opportunities/${j.id}`} onClick={(e) => e.stopPropagation()}>
                          {j.number}
                        </Link>
                      </div>
                      <div className="row-meta">{[j.customer, j.suburb].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td data-label="Stage">{j.stage === 6 ? "Product Allocation" : "Construction"}</td>
                    <td data-label="Issued / needed">{qty(j.issued)} / {qty(j.needed)}</td>
                    <td data-label="Held">{qty(j.reserved)}</td>
                    <td data-label="Requested / on order">{qty(j.onOrder + (j.requested || 0))}</td>
                    <td data-label="Still to order">{j.toOrder > 0 ? <Badge tone="danger">{qty(j.toOrder)} · {j.shortLines} line{j.shortLines === 1 ? "" : "s"}</Badge> : j.lines ? <Badge tone="success">Covered</Badge> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={state.total} pageSize={PAGE_SIZE} onPageChange={(next) => setPaged({ unitId, page: next })} noun="jobs" loading={loading} />
      </div>
      {openId ? <JobModal jobId={openId} onClose={() => setOpenId(null)} onChanged={() => { load(); onChanged?.(); }} /> : null}
    </>
  );
}
