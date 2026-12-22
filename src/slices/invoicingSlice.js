// Invoicing: the unit's customer payments (each carrying any receipt its
// customer has sent in) and the accepted jobs they are billed on.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { addReceipt, createPayment, getInvoicePlan, listPayments, reviewReceipt, saveInvoicePlan, updatePayment } from "@/services/api/invoicingApi";
import { listOpportunities } from "@/services/api/leadsApi";

// A job can be invoiced once the customer has accepted the proposal, which moves it to Approvals.
const ACCEPTED_STAGE = 5;

async function everyPage(fetcher, params) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await fetcher({ ...params, page, pageSize: 200 });
    items.push(...res.items);
    if (!res.items.length || items.length >= res.total) return items;
  }
}

const thunk = (type, work) =>
  createAsyncThunk(type, async (arg, { rejectWithValue }) => {
    try {
      return await work(arg);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  });

export const fetchInvoicing = thunk("invoicing/fetch", async (businessUnitId) => {
  const [payments, jobs] = await Promise.all([
    everyPage(listPayments, { businessUnitId }),
    everyPage(listOpportunities, { businessUnitId, minStage: ACCEPTED_STAGE }),
  ]);
  return { payments, jobs: jobs.filter((job) => job.lifecycle !== "Lost" && Number(job.acceptedValue) > 0) };
});

// Customers accept and send receipts from their own devices; this looks again without a loading screen.
export const refreshPayments = thunk("invoicing/refresh", (businessUnitId) => everyPage(listPayments, { businessUnitId }));
export const checkReceipt = thunk("invoicing/check", ({ id, body }) => reviewReceipt(id, body));
export const raiseInvoice = thunk("invoicing/raise", createPayment);
export const changeInvoice = thunk("invoicing/change", ({ id, body }) => updatePayment(id, body));
export const recordPayment = thunk("invoicing/receipt", ({ id, body }) => addReceipt(id, body));
// A job's invoice plan lives on the server, which keeps the stages still to be invoiced balanced to 100%.
export const fetchPlan = thunk("invoicing/plan", (opportunityId) => getInvoicePlan(opportunityId));
export const savePlan = thunk("invoicing/savePlan", ({ opportunityId, body }) => saveInvoicePlan(opportunityId, body));

const upsert = (state, payment) => {
  const i = state.payments.findIndex((p) => p.id === payment.id);
  if (i === -1) state.payments.push(payment);
  else state.payments[i] = payment;
};

const invoicingSlice = createSlice({
  name: "invoicing",
  initialState: { unitId: null, payments: [], jobs: [], plans: {}, status: "idle", error: null, requestId: null },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchInvoicing.pending, (state, { meta }) => {
        // Another unit's rows must not show while this one loads.
        if (state.unitId !== meta.arg) Object.assign(state, { payments: [], jobs: [], plans: {} });
        Object.assign(state, { unitId: meta.arg, status: "loading", error: null, requestId: meta.requestId });
      })
      .addCase(fetchInvoicing.fulfilled, (state, { payload, meta }) => {
        if (state.requestId === meta.requestId) Object.assign(state, payload, { status: "succeeded" });
      })
      .addCase(fetchInvoicing.rejected, (state, { payload, meta }) => {
        if (state.requestId === meta.requestId) Object.assign(state, { status: "failed", error: payload });
      })
      .addCase(refreshPayments.fulfilled, (state, { payload, meta }) => {
        if (state.unitId === meta.arg) state.payments = payload;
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
      });
  },
});

export default invoicingSlice.reducer;
