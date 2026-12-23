// Procurement & delivery (stage 6): the jobs in this stage and how much of each
// job's materials is secured — reserved from a warehouse, requested from
// Inventory, or still to do. Jobs come from prestige-be (procurementSlice), 12
// to a page, the job that reached procurement most recently first. Picking one
// opens it on its own page, where the materials are worked.

import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Leaf, PackageSearch, Search, ShoppingCart, Truck } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import StatCard from "@/components/StatCard";
import { PROCUREMENT_STAGE } from "@/constants/procurement";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlSearch } from "@/hooks/useUrlParam";
import { PAGE_SIZE } from "@/helpers/pagination";
import { formatDate, slaStatus } from "@/helpers/dateTimeHelpers";
import { fetchProcurementBoard } from "@/slices/procurementSlice";
import { useAppDispatch, useAppSelector } from "@/store";

/** Where a job's materials stand, for the board's badge. */
const progressOf = (job) => {
  const s = job.summary;
  if (!s.lines) return { label: "No product lines", tone: "neutral" };
  if (s.ready) return { label: "Materials secured", tone: "success" };
  if (s.toSecure === 0) return { label: `${s.covered}/${s.lines} secured · rest requested`, tone: "info" };
  return { label: `${s.covered}/${s.lines} secured · ${s.toSecure} to secure`, tone: s.covered ? "warning" : "danger" };
};

export default function ProcurementPage() {
  const dispatch = useAppDispatch();
  const { unitId } = useBusinessUnit();
  const { board: rows, boardTotal, boardCounts, boardStatus, boardError } = useAppSelector((state) => state.procurement);
  // The search and the page live in the URL, so Back returns to the board as it was.
  const { search, setSearch, term } = useUrlSearch();
  const navigate = useNavigate();
  const [page, setPage] = usePageParam(term);
  const boardKey = JSON.stringify(unitId ? { businessUnitId: unitId, search: term || undefined, page, pageSize: PAGE_SIZE } : null);
  const loading = boardStatus === "loading";

  useEffect(() => {
    const params = JSON.parse(boardKey);
    if (params) dispatch(fetchProcurementBoard(params));
  }, [dispatch, boardKey]);

  // Counted by the API across the whole board, not just the page on screen.
  const counts = boardCounts ?? { inStage: 0, needStock: 0, openRequests: 0, greenDeal: 0 };

  // A job opens on its own page, at the procurement stage — the whole record,
  // with procurement worked there rather than under this list.
  const openJob = (job) => navigate(`/opportunities/${job.id}?stage=${PROCUREMENT_STAGE.id}`);

  return (
    <>
      <PageHeader
        title={PROCUREMENT_STAGE.label}
        description="Secure each job's materials: reserve stock from the warehouse nearest the site (or split across several), and request what is missing from Inventory, which orders it."
      />

      <div className="stats">
        <StatCard label="Jobs in product allocation" value={counts.inStage} icon={<PackageSearch size={14} />} hint="At the stage now" />
        <StatCard label="Materials to secure" value={counts.needStock} icon={<ShoppingCart size={14} />} hint="Jobs not fully covered yet" />
        <StatCard label="Open stock requests" value={counts.openRequests} icon={<Truck size={14} />} hint="Waiting on Inventory" />
        <StatCard label="Green Deal jobs" value={counts.greenDeal} icon={<Leaf size={14} />} hint={`Ready for ${PROCUREMENT_STAGE.next.label.toLowerCase()}`} />
      </div>

      <Card
        title="Jobs in product allocation"
        className="alloc-list"
        icon={<PackageSearch size={16} />}
        sub="Pick a job to reserve its materials."
      >
        <div className="table-toolbar">
          <div className="search-wrap" style={{ position: "relative", width: "calc(300px * var(--text-scale))", maxWidth: "100%" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
            <input className="search" style={{ paddingLeft: 30, maxWidth: "none" }} placeholder="Search job, customer, suburb" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {boardError ? <Alert tone="danger">{boardError}</Alert> : null}
        {loading && !rows.length ? (
          <LoadingState label="Loading product allocation…" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<PackageSearch size={26} strokeWidth={1.5} />}
            title={term ? "Nothing matches" : "No jobs in product allocation"}
            body={term ? "Try another search." : "Jobs arrive here when every approval is in; the materials list comes across from the accepted quote."}
          />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Entered</th>
                  <th>SLA</th>
                  <th>Materials</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((job) => {
                  const status = progressOf(job);
                  const atThisStage = Number(job.stage) === PROCUREMENT_STAGE.id;
                  const sla = atThisStage ? slaStatus(job.slaDueAt) : null;
                  return (
                    <tr key={job.id} onClick={() => openJob(job)}>
                      <td>
                        <div className="row-title">{job.number}</div>
                        <div className="row-meta">{job.customer}</div>
                      </td>
                      <td data-label="Entered">{job.enteredAt ? formatDate(job.enteredAt) : "-"}</td>
                      <td data-label="SLA">
                        {sla ? (
                          <Badge tone={sla.tone} title={job.slaDueAt ? `Due ${formatDate(job.slaDueAt)}` : undefined}>
                            {sla.label}
                          </Badge>
                        ) : (
                          <span className="row-meta">Moved on</span>
                        )}
                      </td>
                      <td data-label="Materials">
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={boardTotal} onPageChange={setPage} noun="jobs" loading={loading} />
      </Card>

    </>
  );
}
