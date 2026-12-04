// Quotes: by default only the quotes not yet accepted - jobs at the Lead and
// Estimation stages. A search looks through every quote, whatever its stage.
// A row opens the quote itself (LeadQuotePage), not the job's current stage.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Plus, Receipt, Search } from "lucide-react";
import NewQuoteModal from "@/features/pipeline/NewQuoteModal";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Pagination from "@/components/Pagination";
import Alert from "@/components/Alert";
import OppCell from "@/components/OppCell";
import { lifecycleMeta, stageById } from "@/constants/stages";
import { formatCurrency } from "@/utils/formatCurrency";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useOpportunities } from "@/hooks/useOpportunities";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlSearch } from "@/hooks/useUrlParam";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useNotifications } from "@/hooks/useNotifications";
import { downloadJobQuote } from "@/helpers/quoteDownload";

/** The default view stops at Estimation: after it the quote has been accepted / handed over. */
const LAST_OPEN_STAGE = 2;

export default function QuotesPage() {
  const navigate = useNavigate();
  const { unit } = useBusinessUnit();
  const { notify } = useNotifications();
  const { search, setSearch, term } = useUrlSearch();
  const [page, setPage] = usePageParam(term);
  const [downloading, setDownloading] = useState(null);
  // "New quote": pick a lead with an electricity bill uploaded and open its quote.
  const [picking, setPicking] = useState(false);
  const canQuote = useAuth().hasPermission(PERMISSIONS.ESTIMATION_UPDATE);
  const { items: rows, error, ready, loading, total, totals } = useOpportunities(
    { hasQuote: 1, totals: 1, ...(term ? { search: term } : { maxStage: LAST_OPEN_STAGE }) },
    { page, pageSize: PAGE_SIZE },
  );

  const download = async (event, opp) => {
    event.stopPropagation();
    setDownloading(opp.id);
    try {
      if (!(await downloadJobQuote(opp.id, unit))) notify("This job has no saved quote to download yet.", "warning");
    } catch {
      notify("The quote could not be downloaded.", "danger");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Quotes"
        actions={
          canQuote ? (
            <button type="button" className="btn btn-primary" onClick={() => setPicking(true)} title="Quote a lead from its uploaded electricity bill">
              <Plus size={16} /> New quote
            </button>
          ) : null
        }
      />
      {picking ? <NewQuoteModal onClose={() => setPicking(false)} /> : null}
      <div className="stats">
        <StatCard
          icon={<Receipt size={17} />}
          label={term ? "Matching quotes (ex GST)" : "Open quotes (ex GST)"}
          value={formatCurrency(totals?.value ?? 0)}
          hint={`${totals?.count ?? 0} live quote${totals?.count === 1 ? "" : "s"}`}
          style={{ "--i": 0 }}
        />
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card card-pad">
        <div className="table-toolbar">
          <div className="search-wrap" style={{ position: "relative", width: "calc(300px * var(--text-scale))", maxWidth: "100%" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
            <input className="search" style={{ paddingLeft: 30, maxWidth: "none" }} placeholder="Search all quotes" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {loading && !rows.length ? (
          <LoadingState label="Loading quotes…" />
        ) : ready && rows.length === 0 ? (
          term ? (
            <EmptyState title="No quotes match" body="Try another search." />
          ) : (
            <EmptyState title="No open quotes" body="Quotes at the Lead and Estimation stages show here. Search to find any other quote." />
          )
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Stage</th>
                  <th>Value (ex GST)</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Quote</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => {
                  const life = lifecycleMeta(o.lifecycle);
                  return (
                    <tr key={o.id} onClick={() => navigate(`/quotes/lead/${o.id}`)}>
                      <td data-label="Job">
                        <OppCell opp={o} />
                      </td>
                      <td data-label="Stage">{stageById(o.stage).label}</td>
                      <td data-label="Value (ex GST)">{formatCurrency(Number(o.acceptedValue) || o.estimatedValue)}</td>
                      <td data-label="Status">
                        <Badge tone={life.tone}>{life.label}</Badge>
                      </td>
                      <td data-label="Updated">{formatDate(o.updatedAt)}</td>
                      <td data-label="Quote">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={(event) => download(event, o)} disabled={downloading === o.id} title="Download the quote PDF">
                          <Download size={14} /> {downloading === o.id ? "Preparing…" : "PDF"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} onPageChange={setPage} noun="quotes" loading={loading} />
      </div>
    </>
  );
}
