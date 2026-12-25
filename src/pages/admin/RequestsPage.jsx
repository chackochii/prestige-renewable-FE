// Requests & assignments: what other teams have asked of you, and what you
// are waiting on from them.
//
// "Assigned to me" is the My Assigned Requests list — the only place a
// salesperson or coordinator needs to go. Opening one shows the request and
// its response form, never the requesting department's module.

import { useCallback, useEffect, useMemo, useState } from "react";
import { HandHelping, Inbox, Send } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import StatCard from "@/components/StatCard";
import Tabs from "@/components/Tabs";
import RequestDetail from "@/features/collaboration/RequestDetail";
import RequestStatusBadge from "@/features/collaboration/RequestStatusBadge";
import {
  DEPARTMENTS,
  contextualAction,
  departmentLabel,
  priorityMeta,
  REQUEST_KINDS,
  requestCode,
} from "@/constants/collaboration";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useAuth } from "@/hooks/useAuth";
import { usePageParam } from "@/hooks/usePageParam";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchAssignedRequests, fetchRaisedRequests, fetchRequestCounts } from "@/slices/collaborationSlice";

const TABS = [
  { key: "assigned", label: "Assigned to me", icon: <Inbox size={14} /> },
  { key: "raised", label: "Raised by me", icon: <Send size={14} /> },
];

export default function RequestsPage() {
  const dispatch = useAppDispatch();
  const { user } = useAuth();
  const { unit, unitId } = useBusinessUnit();
  const { assigned, assignedTotal, assignedStatus, assignedError, raised, raisedTotal, raisedStatus, raisedError, counts } = useAppSelector(
    (s) => s.collaboration,
  );
  const [tab, setTab] = useState("assigned");
  const [department, setDepartment] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [open, setOpen] = useState(null);
  const [page, setPage] = usePageParam(`${tab}|${department}|${showClosed}`);

  // The API filters, orders (what is overdue first, then the most important) and pages the requests;
  // only the page on screen is held. The stat cards are counted by the API across every page.
  const query = useMemo(
    () => ({ businessUnitId: unitId, ...(showClosed ? {} : { open: 1 }), ...(department ? { department } : {}), sort: "attention", page, pageSize: PAGE_SIZE }),
    [unitId, showClosed, department, page],
  );
  const queryKey = JSON.stringify(query);
  const load = useCallback(() => {
    if (!unitId) return;
    dispatch((tab === "assigned" ? fetchAssignedRequests : fetchRaisedRequests)(JSON.parse(queryKey)));
    dispatch(fetchRequestCounts(unitId));
  }, [dispatch, unitId, tab, queryKey]);
  useEffect(() => {
    load();
  }, [load]);

  const rows = tab === "assigned" ? assigned : raised;
  const total = tab === "assigned" ? assignedTotal : raisedTotal;
  const status = tab === "assigned" ? assignedStatus : raisedStatus;
  const error = tab === "assigned" ? assignedError : raisedError;

  const openCount = counts.assigned?.open ?? 0;
  const overdueCount = counts.assigned?.overdue ?? 0;
  const waitingCount = counts.raised?.open ?? 0;

  return (
    <>
      <PageHeader
        title="Requests & assignments"
        description={`Work other teams have asked of you in ${unit?.name}, and what you are waiting on from them.`}
      />

      <div className="stats">
        <StatCard label="Assigned to me" value={openCount} icon={<Inbox size={14} />} hint="Still open" />
        <StatCard label="Overdue" value={overdueCount} icon={<HandHelping size={14} />} hint="Past the due date" />
        <StatCard label="Waiting on others" value={waitingCount} icon={<Send size={14} />} hint="Raised by you" />
      </div>

      <Tabs
        items={TABS.map((t) => ({
          ...t,
          count: t.key === "assigned" ? openCount : waitingCount,
        }))}
        value={tab}
        onChange={setTab}
      />

      <div className="toolbar">
        <select
          className="select"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          aria-label="Department filter"
        >
          <option value="">All departments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d.key} value={d.key}>
              {d.label}
            </option>
          ))}
        </select>
        <label className="check" style={{ margin: 0 }}>
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          Include closed
        </label>
      </div>

      {error ? (
        <Alert tone="warning">
          Requests could not be loaded ({error}). The collaboration endpoints are not available yet.
        </Alert>
      ) : null}

      <div className="card card-pad">
        {status === "loading" && !rows.length ? (
          <LoadingState label="Loading requests…" />
        ) : !rows.length ? (
          <EmptyState
            icon={<Inbox size={26} strokeWidth={1.5} />}
            title={tab === "assigned" ? "Nothing assigned to you" : "You are not waiting on anyone"}
            body={
              tab === "assigned"
                ? "When another team needs information or an activity from you, it lands here."
                : "Raise a request from a job's stage when you need something from another team."
            }
          />
        ) : (
          <div className={`table-wrap${status === "loading" ? " is-refreshing" : ""}`}>
            <table className="table stack">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Project</th>
                  <th>{tab === "assigned" ? "Raised by" : "Assigned to"}</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((request) => {
                  const action = contextualAction(request, user);
                  return (
                    <tr key={request.id}>
                      <td data-label="Request">
                        <div className="row-title">{request.title}</div>
                        <div className="row-meta">
                          {requestCode(request)} · {REQUEST_KINDS[request.kind]?.label || request.kind} ·{" "}
                          {departmentLabel(request.department)}
                        </div>
                        {request.latestUpdate?.note ? (
                          <div className="row-meta">Latest: {request.latestUpdate.note}</div>
                        ) : null}
                      </td>
                      <td data-label="Project">
                        <div className="row-title">{request.opportunityNumber || "-"}</div>
                        <div className="row-meta">{request.opportunityName}</div>
                      </td>
                      <td data-label={tab === "assigned" ? "Raised by" : "Assigned to"}>
                        {(tab === "assigned" ? request.createdByName : request.assigneeName) ||
                          departmentLabel(request.department)}
                      </td>
                      <td data-label="Due">
                        {request.dueAt ? formatDate(request.dueAt, { timeZone: unit?.timezone }) : "-"}
                      </td>
                      <td data-label="Status">
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <RequestStatusBadge request={request} />
                          <Badge tone={priorityMeta(request.priority).tone}>
                            {priorityMeta(request.priority).label}
                          </Badge>
                        </div>
                      </td>
                      <td data-label="Action">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(request)}>
                          {action?.label || "View"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {rows.length || total ? <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="requests" loading={status === "loading"} /> : null}

      {open ? (
        <RequestDetail
          request={open}
          timeZone={unit?.timezone}
          onClose={() => {
            setOpen(null);
            load(); // what was done may have closed it
          }}
        />
      ) : null}
    </>
  );
}
