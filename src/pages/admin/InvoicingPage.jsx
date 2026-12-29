// Invoicing: the jobs whose proposal the customer has accepted, billed in
// stages; every invoice raised and what has been paid on it; and the receipts
// customers have sent in, waiting to be checked. A job opens its schedule here
// (?job=). Payments come from prestige-be (/customer-payments, invoicingSlice).
//
// Every tab reads one page at a time: the API filters, searches, counts and
// pages the jobs and invoices, and works out the stat cards over all of them.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CircleDollarSign, FileCheck2, ReceiptText, Search, TriangleAlert, Wallet } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import StatCard from "@/components/StatCard";
import Tabs from "@/components/Tabs";
import { PERMISSIONS } from "@/constants/permissions";
import EmailInvoiceModal from "@/features/invoicing/EmailInvoiceModal";
import InvoiceButtons from "@/features/invoicing/InvoiceButtons";
import JobSchedule from "@/features/invoicing/JobSchedule";
import ReceiptModal from "@/features/invoicing/ReceiptModal";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { STATUS_META, baseAmountOf, money, round2 } from "@/helpers/invoicing";
import { oppTitle } from "@/helpers/opportunity";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePageParam } from "@/hooks/usePageParam";
import { changeInvoice, fetchInvoicingView, fetchSummary } from "@/slices/invoicingSlice";
import { useAppDispatch, useAppSelector } from "@/store";
import { contractIncGstOf } from "@/helpers/invoiceContract";

const NO_TOTALS = { owedEx: 0, gst: 0, owedInc: 0, received: 0, balance: 0, overdue: 0, overdueCount: 0 };

/** Where a job's billing stands, for its row. */
function progressOf(job, payments) {
  const live = payments.filter((p) => p.job.id === job.id && p.status !== "cancelled");
  const contract = contractIncGstOf(job);
  const billed = round2(live.reduce((sum, p) => sum + baseAmountOf(p), 0));
  const percent = contract ? Math.round((billed / contract) * 100) : 0;
  const received = round2(live.reduce((sum, p) => sum + p.received, 0));
  const balance = round2(live.reduce((sum, p) => sum + p.balance, 0));
  if (!live.length) return { percent, received, label: "Ready to invoice", tone: "gold" };
  if (live.some((p) => p.status === "overdue")) return { percent, received, label: "Overdue", tone: "danger" };
  if (balance > 0) return { percent, received, label: "Awaiting payment", tone: "info" };
  if (percent >= 100) return { percent, received, label: "Paid in full", tone: "success" };
  return { percent, received, label: "Next stage to raise", tone: "warning" };
}

export default function InvoicingPage() {
  const dispatch = useAppDispatch();
  const { unit, unitId } = useBusinessUnit();
  const { user, hasPermission } = useAuth();
  const { summary, views } = useAppSelector((state) => state.invoicing);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [dialog, setDialog] = useState(null); // { type: "email" | "receipt" | "cancel", paymentId }
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canCreate = hasPermission(PERMISSIONS.INVOICING_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.INVOICING_UPDATE);

  const tab = params.get("tab") || "jobs";
  const jobId = params.get("job");
  // What is on screen: one job's schedule, or one tab's list.
  const view = jobId ? "job" : tab === "jobs" || tab === "invoices" ? tab : "receipts";
  const term = useDebouncedValue(search.trim(), 300);
  const status = view === "invoices" && filter ? filter : undefined;
  const [page, setPage] = usePageParam(`${view}|${term}|${status ?? ""}`);

  // The request for this view, in the same key order the slice stores it by.
  const request = useMemo(
    () => (unitId ? { view, unitId: Number(unitId), page: view === "job" ? 1 : page, search: view === "jobs" || view === "invoices" ? term || undefined : undefined, status, jobId: jobId ? Number(jobId) : undefined } : null),
    [unitId, view, page, term, status, jobId],
  );
  const requestKey = JSON.stringify(request);
  const held = views[view];
  const loading = held.status === "loading";
  // The rows held answer this very request (not an earlier page, search or unit).
  const current = held.key === requestKey;

  useEffect(() => {
    if (request) dispatch(fetchInvoicingView(request));
    // requestKey stands for `request`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, dispatch]);
  useEffect(() => {
    if (unitId) dispatch(fetchSummary(Number(unitId)));
  }, [dispatch, unitId]);

  // Customers answer from their own devices: look again on coming back to the page, and twice a minute while it is open.
  const refresh = useCallback(() => {
    if (!unitId || document.hidden) return;
    dispatch(fetchSummary(Number(unitId)));
    if (request) dispatch(fetchInvoicingView({ ...request, silent: true }));
    // requestKey stands for `request`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, unitId, requestKey]);
  useEffect(() => {
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [refresh]);

  const job = views.job.job;
  const allJobs = [views.job.job, ...views.invoices.jobs, ...views.jobs.jobs].filter(Boolean);
  const jobOf = (payment) => allJobs.find((j) => j.id === payment.job.id);
  const findPayment = (id) => Object.values(views).flatMap((v) => v.payments).find((p) => p.id === id);

  const goTo = (next) => {
    setParams(next);
    setError("");
    setNotice("");
  };
  const openDialog = (type, payment) => {
    setError("");
    setDialog({ type, paymentId: payment.id });
  };
  const dialogPayment = dialog ? findPayment(dialog.paymentId) : null;
  const closeDialog = () => setDialog(null);

  const cancelInvoice = async () => {
    try {
      await dispatch(changeInvoice({ id: dialogPayment.id, body: { status: "cancelled" } })).unwrap();
      setNotice(`${dialogPayment.invoiceNumber || "The invoice"} cancelled.`);
      refresh();
    } catch (err) {
      setError(typeof err === "string" ? err : err.message);
    }
    closeDialog();
  };

  const totals = summary?.totals ?? NO_TOTALS;
  const receipts = views.receipts.payments.filter((p) => p.submission?.status === "waiting" && p.status !== "cancelled");
  const jobRows = views.jobs.jobs;
  const invoiceRows = views.invoices.payments;

  const toolbar = (extra) => (
    <div className="table-toolbar">
      <div className="search-wrap" style={{ position: "relative", width: "calc(300px * var(--text-scale))", maxWidth: "100%" }}>
        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
        <input
          className="search"
          style={{ paddingLeft: 30, maxWidth: "none" }}
          placeholder="Search job, customer, invoice"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {extra}
    </div>
  );

  let content;
  if (jobId && !current) content = <LoadingState label="Loading invoicing…" />;
  else if (jobId && !job)
    content = (
      <Card title="Job not found" icon={<ReceiptText size={16} />}>
        <EmptyState
          icon={<ReceiptText size={26} strokeWidth={1.5} />}
          title="This job cannot be invoiced"
          body="It is not accepted yet, it was lost, or it has no accepted value."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => goTo({})}>
              Back to invoicing
            </button>
          }
        />
      </Card>
    );
  else if (job)
    content = (
      <JobSchedule
        key={job.id}
        job={job}
        unit={unit}
        payments={views.job.payments}
        canCreate={canCreate}
        canUpdate={canUpdate}
        onAction={openDialog}
        onBack={() => goTo({})}
        onError={setError}
        onNotice={setNotice}
      />
    );
  else
    content = (
      <>
        <div className="stats">
          <StatCard label="Invoiced" value={money(totals.owedInc)} icon={<ReceiptText size={14} />} hint="Including GST" />
          <StatCard label="Received" value={money(totals.received)} icon={<Wallet size={14} />} hint="Payments approved" />
          <StatCard label="Outstanding" value={money(totals.balance)} icon={<CircleDollarSign size={14} />} hint="Still owed by customers" />
          <StatCard label="Overdue" value={money(totals.overdue)} icon={<TriangleAlert size={14} />} hint={`${totals.overdueCount} invoice${totals.overdueCount === 1 ? "" : "s"} past due`} />
          <StatCard label="Receipts to check" value={summary?.receiptsWaiting ?? 0} icon={<FileCheck2 size={14} />} hint="Sent in by customers" onClick={() => goTo({ tab: "receipts" })} />
        </div>

        <Tabs
          value={tab}
          onChange={(key) => goTo({ tab: key })}
          items={[
            { key: "jobs", label: "Accepted jobs", count: summary?.jobs ?? 0 },
            { key: "invoices", label: "Invoices", count: summary?.invoices ?? 0 },
            { key: "receipts", label: "Receipts to check", count: summary?.receiptsWaiting ?? 0 },
          ]}
        />

        {tab === "jobs" ? (
          <Card title="Accepted jobs" icon={<ReceiptText size={16} />}>
            {toolbar()}
            {!current && !jobRows.length ? (
              <LoadingState label="Loading jobs…" />
            ) : !jobRows.length ? (
              <EmptyState
                icon={<ReceiptText size={26} strokeWidth={1.5} />}
                title={term ? "Nothing matches" : "No accepted jobs yet"}
                body={term ? "Try another search." : "A job appears here once the customer accepts its proposal."}
              />
            ) : (
              <>
                <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
                  <table className="table clickable stack">
                    <thead>
                      <tr>
                        <th>Job</th>
                        <th>Customer</th>
                        <th>Accepted value (inc GST)</th>
                        <th>Invoiced</th>
                        <th>Received</th>
                        <th>Billing</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobRows.map((j) => {
                        const p = progressOf(j, views.jobs.payments);
                        return (
                          <tr key={j.id} tabIndex={0} onClick={() => goTo({ job: String(j.id) })} onKeyDown={(e) => e.key === "Enter" && goTo({ job: String(j.id) })}>
                            <td>{j.number}</td>
                            <td data-label="Customer">{oppTitle(j)}</td>
                            <td data-label="Accepted value (inc GST)">{money(contractIncGstOf(j))}</td>
                            <td data-label="Invoiced">{p.percent}%</td>
                            <td data-label="Received">{money(p.received)}</td>
                            <td data-label="Billing">
                              <Badge tone={p.tone}>{p.label}</Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} total={views.jobs.total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="jobs" loading={loading} />
              </>
            )}
          </Card>
        ) : tab === "invoices" ? (
          <Card title="Invoices" icon={<Wallet size={16} />}>
            {toolbar(
              <div className="field" style={{ margin: 0 }}>
                <select
                  aria-label="Status"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {Object.entries(STATUS_META)
                    .filter(([key]) => key !== "planned")
                    .map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                </select>
              </div>,
            )}
            {!current && !invoiceRows.length ? (
              <LoadingState label="Loading invoices…" />
            ) : !invoiceRows.length ? (
              <EmptyState icon={<Wallet size={26} strokeWidth={1.5} />} title={term || filter ? "Nothing matches" : "No invoices yet"} body={term || filter ? "Try another search or status." : "Open an accepted job and raise its first stage."} />
            ) : (
              <>
                <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
                  <table className="table stack">
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Customer</th>
                        <th>Amount</th>
                        <th>Balance</th>
                        <th>Due</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {invoiceRows.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => goTo({ job: String(p.job.id) })} disabled={!jobOf(p)}>
                              {p.invoiceNumber || `${p.job.number}-${p.id}`}
                            </button>
                            <div className="row-meta">{p.description}</div>
                          </td>
                          <td data-label="Customer">
                            {p.job.customer}
                            <div className="row-meta">{p.job.number}</div>
                          </td>
                          <td data-label="Amount">{money(p.amountInc)}</td>
                          <td data-label="Balance">{money(p.balance)}</td>
                          <td data-label="Due">{p.dueAt ? formatDate(p.dueAt) : "-"}</td>
                          <td data-label="Status">
                            <Badge tone={STATUS_META[p.status].tone}>{STATUS_META[p.status].label}</Badge>
                            {p.submission?.status === "waiting" ? <div className="row-meta">Receipt to check</div> : p.acceptance ? <div className="row-meta">Accepted by customer</div> : null}
                          </td>
                          <td>
                            <InvoiceButtons payment={p} job={jobOf(p)} unit={unit} canUpdate={canUpdate} onAction={openDialog} onError={setError} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} total={views.invoices.total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="invoices" loading={loading} />
              </>
            )}
          </Card>
        ) : (
          <Card title="Receipts to check" icon={<FileCheck2 size={16} />}>
            {!current && !receipts.length ? (
              <LoadingState label="Loading receipts…" />
            ) : !receipts.length ? (
              <EmptyState icon={<FileCheck2 size={26} strokeWidth={1.5} />} title="No receipts waiting" body="A receipt sent through the customer's invoice form appears here for you to check and approve." />
            ) : (
              receipts.map((payment) => (
                <div key={payment.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
                  <div>
                    <div className="row-title">
                      {payment.invoiceNumber || payment.description} · {payment.job.customer}
                    </div>
                    <div className="row-meta">
                      Says they paid {money(payment.submission.amount)} on {formatDate(payment.submission.paidAt)} · {payment.submission.fileName}
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" disabled={!canUpdate} onClick={() => openDialog("receipt", payment)}>
                    <FileCheck2 size={14} /> Check receipt
                  </button>
                </div>
              ))
            )}
            {receipts.length || views.receipts.total ? <Pagination page={page} total={views.receipts.total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="receipts" loading={loading} /> : null}
          </Card>
        )}
      </>
    );

  return (
    <>
      <PageHeader title="Invoicing" description="Bill accepted jobs in stages, send the invoices and confirm what customers have paid." />
      {held.error ? <Alert tone="danger">{held.error}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {content}

      {dialogPayment && dialog.type === "email" ? (
        <EmailInvoiceModal payment={dialogPayment} job={jobOf(dialogPayment)} unit={unit} senderName={user?.name} onClose={closeDialog} />
      ) : null}
      {dialogPayment && dialog.type === "receipt" ? (
        <ReceiptModal
          payment={dialogPayment}
          onClose={closeDialog}
          onDone={(message) => {
            closeDialog();
            setNotice(message);
            refresh();
          }}
        />
      ) : null}
      {dialogPayment && dialog.type === "cancel" ? (
        <Modal
          title="Cancel this invoice?"
          body={`${dialogPayment.invoiceNumber || dialogPayment.description} for ${money(dialogPayment.amountInc)}. The stage can be raised again afterwards.`}
          onClose={closeDialog}
          confirmClose={false}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={closeDialog}>
                Keep it
              </button>
              <button type="button" className="btn btn-danger" onClick={cancelInvoice}>
                Cancel invoice
              </button>
            </>
          }
        />
      ) : null}
    </>
  );
}
