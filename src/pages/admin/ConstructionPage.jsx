// Construction: jobs in site works, with their installation window and contractors.

import { Link, useNavigate } from "react-router-dom";
import { HardHat } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Alert from "@/components/Alert";
import OppCell from "@/components/OppCell";
import Pagination from "@/components/Pagination";
import { PAGE_SIZE } from "@/helpers/pagination";
import { formatDate, slaStatus } from "@/helpers/dateTimeHelpers";
import { useOpportunities } from "@/hooks/useOpportunities";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { usePageParam } from "@/hooks/usePageParam";

export default function ConstructionPage() {
  const navigate = useNavigate();
  const { unit } = useBusinessUnit();
  const [page, setPage] = usePageParam(String(unit?.id ?? ""));
  // On site (7) first, then the jobs arriving from Product Allocation (6).
  const { items: jobs, total, status, error, ready, loading } = useOpportunities({ lifecycle: "Active", minStage: 6, maxStage: 7, sort: "stage" }, { page, pageSize: PAGE_SIZE });
  const substages = Array.isArray(unit?.siteWorkSubstages) ? unit.siteWorkSubstages : [];

  return (
    <>
      <PageHeader
        title="Construction"
        actions={
          <Link className="btn btn-ghost" to="/crew-availability">
            Crew availability
          </Link>
        }
        description={`Jobs on site and arriving from product allocation for ${unit?.name}. ${substages.length ? `This unit runs ${substages.length} sub-stages: ${substages.map((s) => s.label).join(", ")}.` : ""}`}
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card card-pad">
        {status === "loading" && !ready ? (
          <LoadingState label="Loading site works…" />
        ) : jobs.length === 0 ? (
          <EmptyState icon={<HardHat size={28} strokeWidth={1.5} />} title="Nothing on site" body="Jobs appear here once they reach product allocation or the site-works stage." />
        ) : (
          <div className="table-wrap">
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Stage</th>
                  <th>Install window</th>
                  <th>Electrical</th>
                  <th>Civil</th>
                  <th>SLA</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((o) => {
                  const sla = slaStatus(o.slaDueAt);
                  return (
                    <tr key={o.id} onClick={() => navigate(`/opportunities/${o.id}?stage=7`)}>
                      <td data-label="Job">
                        <OppCell opp={o} />
                      </td>
                      <td data-label="Stage">
                        <Badge tone={Number(o.stage) === 7 ? "info" : "neutral"}>{Number(o.stage) === 7 ? "On site" : "Arriving"}</Badge>
                      </td>
                      <td data-label="Install window">
                        {o.installWindowStart || o.installWindowEnd
                          ? `${formatDate(o.installWindowStart)} → ${formatDate(o.installWindowEnd)}`
                          : "Not booked"}
                      </td>
                      <td data-label="Electrical">{o.electricalContractor || "-"}</td>
                      <td data-label="Civil">{o.civilContractor || "-"}</td>
                      <td data-label="SLA">
                        <Badge tone={sla.tone}>{sla.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="jobs" loading={loading} />
      </div>
    </>
  );
}
