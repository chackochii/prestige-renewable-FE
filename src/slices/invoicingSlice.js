// Invoicing: the unit's customer payments (each carrying any receipt its
// customer has sent in) and the accepted jobs they are billed on.
//
// Nothing here holds the unit's whole history. Each tab of the page keeps only
// the page it is showing (a page of jobs with their invoices, a page of
// invoices with their jobs, a page of receipts waiting, or one job with all its
// invoices), and the stat cards come from one summary the API works out over
// every invoice (see paymentQuery.js in prestige-be).

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { addReceipt, createPayment, getInvoicePlan, getPaymentSummary, listPayments, reviewReceipt, saveInvoicePlan, updatePayment } from "@/services/api/invoicingApi";
import { listOpportunities } from "@/services/api/leadsApi";
import { PAGE_SIZE } from "@/helpers/pagination";
import { logout } from "./authSlice";

// A job can be invoiced once the customer has accepted the proposal, which moves it to Approvals.
export const ACCEPTED_STAGE = 5;

/** Every page of a list that is small by nature (the invoices of one page of jobs, of one job). */
async function everyPage(fetcher, params) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await fetcher({ ...params, page, pageSize: 200 });
    items.push(...res.items);
    if (!res.items.length || items.length >= res.total) return items;
  }
}

const jobsOf = (params) => listOpportunities({ minStage: ACCEPTED_STAGE, billable: 1, ...params });
const idList = (rows) => [...new Set(rows.map((row) => row.id))].join(",");

const thunk = (type, work, { summary = false } = {}) =>
  createAsyncThunk(type, async (arg, { rejectWithValue, dispatch }) => {
    try {
      const result = await work(arg);
      // Money moved, so the stat cards are out of date.
      if (summary && result?.businessUnit?.id) dispatch(fetchSummary(result.businessUnit.id));
      return result;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  });

/** The stat cards and the tab counts: figures over every invoice, and how many jobs can be invoiced. */
export const fetchSummary = thunk("invoicing/summary", async (businessUnitId) => {
  const [summary, jobs] = await Promise.all([getPaymentSummary({ businessUnitId }), jobsOf({ businessUnitId, pageSize: 1 })]);
  return { ...summary, jobs: jobs.total };
});

/**
 * One view of the page: { view, unitId, page, search, status, jobId, silent }.
 *   jobs      a page of accepted jobs, with every invoice of those jobs (for their billing progress)
 *   invoices  a page of invoices, newest first, with the jobs they belong to (for the PDF and email)
 *   receipts  a page of invoices whose receipt waits for a check
 *   job       one job and all its invoices (the schedule)
 * `silent` looks again without a loading state (customers answer from their own devices).
 */
export const fetchInvoicingView = thunk("invoicing/view", async ({ view, unitId, page = 1, search, status, jobId }) => {
  const paging = { page, pageSize: PAGE_SIZE };
  const term = search ? { search } : {};
  if (view === "jobs") {
    const res = await jobsOf({ businessUnitId: unitId, ...term, ...paging });
    const payments = res.items.length ? await everyPage(listPayments, { businessUnitId: unitId, opportunityIds: idList(res.items) }) : [];
    return { jobs: res.items, payments, total: res.total };
  }
  if (view === "invoices" || view === "receipts") {
    const res = await listPayments({
      businessUnitId: unitId,
      sort: "newest",
      ...term,
      ...(view === "receipts" ? { receipts: "waiting" } : status ? { status } : {}),
      ...paging,
    });
    const jobs = view === "invoices" && res.items.length ? (await jobsOf({ businessUnitId: unitId, ids: idList(res.items.map((p) => p.job))})).items : [];
    return { payments: res.items, jobs, total: res.total };
  }
  const [found, payments] = await Promise.all([
    jobsOf({ businessUnitId: unitId, ids: String(jobId), pageSize: 1 }),
    everyPage(listPayments, { businessUnitId: unitId, opportunityId: jobId }),
  ]);
  return { job: found.items[0] ?? null, payments, total: payments.length };
});

export const checkReceipt = thunk("invoicing/check", ({ id, body }) => reviewReceipt(id, body), { summary: true });
export const raiseInvoice = thunk("invoicing/raise", createPayment, { summary: true });
export const changeInvoice = thunk("invoicing/change", ({ id, body }) => updatePayment(id, body), { summary: true });
export const recordPayment = thunk("invoicing/receipt", ({ id, body }) => addReceipt(id, body), { summary: true });
// A job's invoice plan lives on the server, which keeps the stages still to be invoiced balanced to 100%.
export const fetchPlan = thunk("invoicing/plan", (opportunityId) => getInvoicePlan(opportunityId));
export const savePlan = thunk("invoicing/savePlan", ({ opportunityId, body }) => saveInvoicePlan(opportunityId, body));

const emptyView = { status: "idle", error: null, requestId: null, key: null, total: 0, payments: [], jobs: [], job: null };
const freshViews = () => ({ jobs: { ...emptyView }, invoices: { ...emptyView }, receipts: { ...emptyView }, job: { ...emptyView } });

/** A changed invoice replaces its copy in every view that holds it; a new one joins the job being looked at. */
const upsert = (state, payment) => {
  for (const [name, view] of Object.entries(state.views)) {
    const at = view.payments.findIndex((p) => p.id === payment.id);
    if (at !== -1) view.payments[at] = payment;
    else if (name === "job" && view.job?.id === payment.job?.id) view.payments.push(payment);
  }
};

// One person's invoices must not stay in memory for the next person to sign in on this tab.
const freshState = () => ({ unitId: null, summary: null, views: freshViews(), plans: {} });

const invoicingSlice = createSlice({
  name: "invoicing",
  initialState: freshState(),
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchSummary.fulfilled, (state, { payload, meta }) => {
        // Another unit's figures must not land on this one's cards.
        if (state.unitId === null || state.unitId === meta.arg) Object.assign(state, { unitId: meta.arg, summary: payload });
      })
      .addCase(fetchInvoicingView.pending, (state, { meta }) => {
        const { view, unitId, silent } = meta.arg;
        // Another unit's rows must not show while this one loads.
        if (state.unitId !== unitId) Object.assign(state, { unitId, summary: null, views: freshViews(), plans: {} });
        const v = state.views[view];
        Object.assign(v, { requestId: meta.requestId, error: null });
        if (!silent) v.status = "loading";
      })
      .addCase(fetchInvoicingView.fulfilled, (state, { payload, meta }) => {
        const v = state.views[meta.arg.view];
        if (v.requestId !== meta.requestId) return;
        const { view, unitId, page, search, status, jobId } = meta.arg;
        Object.assign(v, emptyView, payload, { status: "succeeded", requestId: meta.requestId, key: JSON.stringify({ view, unitId, page, search, status, jobId }) });
      })
      .addCase(fetchInvoicingView.rejected, (state, { payload, meta }) => {
        const v = state.views[meta.arg.view];
        if (v.requestId !== meta.requestId || meta.arg.silent) return;
        Object.assign(v, { status: "failed", error: payload });
      })
      .addCase(checkReceipt.fulfilled, (state, { payload }) => upsert(state, payload))
      .addCase(raiseInvoice.fulfilled, (state, { payload }) => upsert(state, payload))
      .addCase(changeInvoice.fulfilled, (state, { payload }) => upsert(state, payload))
      .addCase(recordPayment.fulfilled, (state, { payload }) => upsert(state, payload))
      .addCase(fetchPlan.fulfilled, (state, { payload }) => {
        state.plans[payload.opportunityId] = payload;
      })
      .addCase(savePlan.fulfilled, (state, { payload }) => {
        state.plans[payload.opportunityId] = payload;
      })
      .addCase(logout, () => freshState());
  },
});

export default invoicingSlice.reducer;
