// Proposals (stage 3): every job waiting on a customer's answer. Sales emails
// the customer a link to their proposal; the customer accepts (the job moves
// straight on to Approvals — there is no separate closure step), asks for
// changes (sales sends the job back to the estimator for a re-quote, then
// sends the revised version), or declines.
//
// Lists the active stage-3 jobs in the current business unit, the ones back
// with the estimator for a re-quote, plus proposals answered in the last 30
// days, so an acceptance does not vanish the moment the job moves on — 12 to a
// page with numbered pages below, the most recently active first. The search
// and the filter chips are applied by the API; the counts on the cards and
// chips cover the whole board, not just the page.
//
// The board refreshes itself every minute while it is on screen (and on coming
// back to the tab), so a customer's accept, decline or change request shows up
// without pressing anything. The refresh is quiet — no dimming — and the job
// picked below re-reads its proposals too, unless the person is in the middle
// of sending or recording something there.

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, CircleX, FilePen, Hourglass, MessageSquareText, Search, Send, Undo2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import StatCard from "@/components/StatCard";
import ProposalWorkflow from "@/features/proposals/ProposalWorkflow";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlParam, useUrlSearch } from "@/hooks/useUrlParam";
import { PAGE_SIZE } from "@/helpers/pagination";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { boardStatus } from "@/helpers/proposals";
import { getErrorMessage } from "@/services/api/client";
import { getProposalBoard } from "@/services/api/proposalsApi";
import { formatCurrency } from "@/utils/formatCurrency";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Not sent" },
  { key: "waiting", label: "With the customer" },
  { key: "changes", label: "Wants changes" },
  { key: "requote", label: "With the estimator" },
  { key: "accepted", label: "Accepted" },
  { key: "declined", label: "Declined" },
];

/** How often the board re-reads itself while it is on screen. */
const AUTO_REFRESH_MS = 60000;

const clockTime = (date) => date.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });

export default function ProposalsPage() {
  const { unitId } = useBusinessUnit();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission(PERMISSIONS.LEADS_UPDATE);
  const [board, setBoard] = useState(null); // { items, total, counts } — the page on screen
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // The search, the filter chip and the page live in the URL, so Back from a
  // job returns to the board as it was.
  const { search, setSearch, term } = useUrlSearch();
  const [requestedFilter, setFilter] = useUrlParam("filter", "all");
  const filter = FILTERS.some((option) => option.key === requestedFilter) ? requestedFilter : "all";
  const [selectedId, setSelectedId] = useState(null);
  const [page, setPage] = usePageParam(`${term}|${filter}`);
  // Only the newest request may land: an older answer arriving late (a fast
  // typist, a quick page change) is dropped.
  const latest = useRef(0);
  const inFlight = useRef(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  // Bumped by each automatic refresh, so the job picked below re-reads its own proposals.
  const [refreshTick, setRefreshTick] = useState(0);

  // quiet: an automatic refresh — the table is not dimmed while it runs.
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!unitId) return;
    const ticket = ++latest.current;
    inFlight.current = true;
    if (!quiet) setLoading(true);
    try {
      const result = await getProposalBoard({
        businessUnitId: unitId,
        search: term || undefined,
        bucket: filter === "all" ? undefined : filter,
        page,
        pageSize: PAGE_SIZE,
      });
      if (ticket !== latest.current) return;
      setBoard(result);
      setError("");
      setUpdatedAt(new Date());
    } catch (err) {
      if (ticket !== latest.current) return;
      setError(getErrorMessage(err, "Proposals could not be loaded."));
      setBoard((held) => held ?? { items: [], total: 0, counts: null });
    } finally {
      if (ticket === latest.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [unitId, term, filter, page]);

  useEffect(() => {
    load();
  }, [load]);

  // Skipped while a load is still running (a slow board, a page change): the next tick catches up.
  useAutoRefresh(
    useCallback(() => {
      if (inFlight.current) return;
      load({ quiet: true });
      setRefreshTick((n) => n + 1);
    }, [load]),
    { intervalMs: AUTO_REFRESH_MS, enabled: Boolean(unitId) },
  );

  const rows = board?.items ?? null;
  const counts = board?.counts ?? { all: 0, draft: 0, waiting: 0, changes: 0, requote: 0, accepted: 0, declined: 0 };
  const visible = rows ?? [];
  const selected = visible.find((row) => row.opportunity.id === selectedId) ?? visible[0] ?? null;

  return (
    <>
      <PageHeader
        title="Proposals"
        description="Send the customer their proposal from your own email app or Gmail - the email, link and PDF are prepared for you. From the link they can view the PDF and accept it (the job then moves straight on to Approvals), ask for changes (send the job to the estimator for a re-quote, then send the revised version), or decline."
      />

      <div className="stats">
        <StatCard label="Not sent yet" value={counts.draft} icon={<FilePen size={14} />} hint="Quote ready, proposal not out" />
        <StatCard label="With the customer" value={counts.waiting} icon={<Hourglass size={14} />} hint="Sent, waiting for an answer" />
        <StatCard label="Wants changes" value={counts.changes} icon={<MessageSquareText size={14} />} hint="Send to the estimator for a re-quote" />
        <StatCard label="With the estimator" value={counts.requote} icon={<Undo2 size={14} />} hint="Being re-quoted - comes back here" />
        <StatCard label="Accepted" value={counts.accepted} icon={<CircleCheck size={14} />} hint="Last 30 days - moved to Approvals" />
        <StatCard label="Declined" value={counts.declined} icon={<CircleX size={14} />} hint="Last 30 days" />
      </div>

      <Card
        title="Jobs at the proposal stage"
        icon={<Send size={16} />}
        sub="Pick a job to send its proposal or see the customer's answer."
        actions={
          <div className="search-wrap" style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
            <input className="search" style={{ paddingLeft: 30 }} placeholder="Search job, customer, suburb" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        }
      >
        <div className="chip-row" role="tablist" aria-label="Filter proposals" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {FILTERS.map((option) => (
            <button
              key={option.key}
              type="button"
              role="tab"
              aria-selected={filter === option.key}
              className={`btn btn-sm ${filter === option.key ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setFilter(option.key)}
            >
              {option.label}
              {` · ${counts[option.key] ?? 0}`}
            </button>
          ))}
        </div>

        {updatedAt ? (
          <p className="row-meta" style={{ margin: "0 0 10px" }} aria-live="polite">
            Updated {clockTime(updatedAt)} - refreshes every minute.
          </p>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {rows === null ? (
          <LoadingState label="Loading proposals…" />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Send size={26} strokeWidth={1.5} />}
            title={counts.all ? "Nothing in this filter" : term ? "Nothing matches" : "No jobs at the proposal stage"}
            body={counts.all ? "Pick another filter above." : term ? "Try another search." : "Jobs arrive here when estimation hands over a priced quote."}
          />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Quote</th>
                  <th>Proposal</th>
                  <th>Sent</th>
                  <th>Sales rep</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const { opportunity, latestQuoteVersion: quote, proposal } = row;
                  const status = boardStatus(row);
                  const isSelected = opportunity.id === selected?.opportunity.id;
                  return (
                    <tr key={opportunity.id} className={isSelected ? "selected" : undefined} aria-selected={isSelected} onClick={() => setSelectedId(opportunity.id)}>
                      <td>
                        <div className="row-title">{opportunity.number}</div>
                        <div className="row-meta">
                          {opportunity.customer}
                          {opportunity.siteSuburb ? ` · ${opportunity.siteSuburb}` : ""}
                        </div>
                      </td>
                      <td data-label="Quote">
                        {quote ? (
                          <>
                            <div className="row-title">{quote.grandTotal !== null ? formatCurrency(quote.grandTotal, { withCents: true }) : "-"}</div>
                            <div className="row-meta">
                              {quote.quoteNumber} v{quote.version}
                            </div>
                          </>
                        ) : (
                          <Badge tone="warning">No saved quote</Badge>
                        )}
                      </td>
                      <td data-label="Proposal">
                        <Badge tone={status.tone}>{status.label}</Badge>
                        {proposal ? <div className="row-meta">{proposal.number}</div> : null}
                      </td>
                      <td data-label="Sent">
                        {proposal?.sentAt ? (
                          <>
                            <div>{formatDate(proposal.sentAt)}</div>
                            <div className="row-meta">{proposal.viewedAt ? `Opened ${formatDate(proposal.viewedAt)}` : "Not opened"}</div>
                          </>
                        ) : (
                          <span className="row-meta">-</span>
                        )}
                      </td>
                      <td data-label="Sales rep">{opportunity.salesperson?.name ?? <span className="row-meta">Unassigned</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={board?.total ?? 0} onPageChange={setPage} noun="jobs" loading={loading} />
      </Card>

      {selected ? (
        <div style={{ marginTop: 20 }}>
          <ProposalWorkflow
            key={selected.opportunity.id}
            opportunity={selected.opportunity}
            canEdit={canEdit}
            onChanged={() => load()}
            refreshTick={refreshTick}
          />
        </div>
      ) : null}
    </>
  );
}
