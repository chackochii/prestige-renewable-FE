import { beforeEach, describe, expect, it, vi } from "vitest";

// The slice talks to the API through these two modules; everything else is the real thing.
vi.mock("@/services/api/invoicingApi", () => ({
  addReceipt: vi.fn(),
  createPayment: vi.fn(),
  getInvoicePlan: vi.fn(),
  getPaymentSummary: vi.fn(),
  listPayments: vi.fn(),
  reviewReceipt: vi.fn(),
  saveInvoicePlan: vi.fn(),
  updatePayment: vi.fn(),
}));
vi.mock("@/services/api/leadsApi", () => ({ listOpportunities: vi.fn() }));

import { configureStore } from "@reduxjs/toolkit";
import reducer, { changeInvoice, fetchInvoicingView, fetchSummary } from "@/slices/invoicingSlice";
import { getPaymentSummary, listPayments, updatePayment } from "@/services/api/invoicingApi";
import { listOpportunities } from "@/services/api/leadsApi";

const store = () => configureStore({ reducer: { invoicing: reducer } });
const pay = (id, jobId = 1, extra = {}) => ({ id, job: { id: jobId }, businessUnit: { id: 7 }, status: "unpaid", ...extra });
const list = (items, total = items.length) => ({ items, total, page: 1, pageSize: 12 });

beforeEach(() => {
  vi.clearAllMocks();
  getPaymentSummary.mockResolvedValue({ totals: { owedInc: 100 }, invoices: 40, receiptsWaiting: 3 });
});

describe("invoicing: one page at a time", () => {
  it("jobs tab asks for one page of jobs, then only the invoices of those jobs", async () => {
    listOpportunities.mockResolvedValue(list([{ id: 5 }, { id: 6 }], 9000));
    listPayments.mockResolvedValue(list([pay(1, 5), pay(2, 6)]));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "jobs", unitId: 7, page: 3, search: "smith" }));

    expect(listOpportunities).toHaveBeenCalledTimes(1);
    expect(listOpportunities.mock.calls[0][0]).toMatchObject({ businessUnitId: 7, billable: 1, minStage: 5, search: "smith", page: 3, pageSize: 12 });
    // the invoices are those of the two jobs on the page, never the unit's whole history
    expect(listPayments.mock.calls[0][0]).toMatchObject({ businessUnitId: 7, opportunityIds: "5,6" });
    const view = s.getState().invoicing.views.jobs;
    expect(view.total).toBe(9000);
    expect(view.jobs).toHaveLength(2);
    expect(view.payments).toHaveLength(2);
  });

  it("invoices tab asks for one page, newest first, with the status filter, and the jobs those invoices belong to", async () => {
    listPayments.mockResolvedValue(list([pay(10, 5), pay(11, 5), pay(12, 8)], 500));
    listOpportunities.mockResolvedValue(list([{ id: 5 }, { id: 8 }]));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 2, status: "overdue", search: "INV" }));

    expect(listPayments).toHaveBeenCalledTimes(1);
    expect(listPayments.mock.calls[0][0]).toMatchObject({ businessUnitId: 7, sort: "newest", status: "overdue", search: "INV", page: 2, pageSize: 12 });
    expect(listOpportunities.mock.calls[0][0]).toMatchObject({ ids: "5,8" });
    expect(s.getState().invoicing.views.invoices.total).toBe(500);
  });

  it("receipts tab asks the API for the invoices whose receipt waits, and ignores the status filter", async () => {
    listPayments.mockResolvedValue(list([pay(3, 1, { submission: { status: "waiting" } })], 1));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "receipts", unitId: 7, page: 1, status: "paid" }));
    expect(listPayments.mock.calls[0][0]).toMatchObject({ receipts: "waiting", sort: "newest" });
    expect(listPayments.mock.calls[0][0].status).toBeUndefined();
    expect(listOpportunities).not.toHaveBeenCalled();
  });

  it("one job: the job and all its invoices (a long list is read page by page)", async () => {
    listOpportunities.mockResolvedValue(list([{ id: 5, number: "J-1" }]));
    listPayments
      .mockResolvedValueOnce({ items: Array.from({ length: 200 }, (_, i) => pay(i + 1, 5)), total: 230, page: 1, pageSize: 200 })
      .mockResolvedValueOnce({ items: Array.from({ length: 30 }, (_, i) => pay(i + 201, 5)), total: 230, page: 2, pageSize: 200 });
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "job", unitId: 7, jobId: 5 }));
    expect(listOpportunities.mock.calls[0][0]).toMatchObject({ ids: "5", pageSize: 1 });
    expect(listPayments).toHaveBeenCalledTimes(2);
    expect(s.getState().invoicing.views.job.job.number).toBe("J-1");
    expect(s.getState().invoicing.views.job.payments).toHaveLength(230);
  });

  it("an empty page asks for no invoices at all", async () => {
    listOpportunities.mockResolvedValue(list([], 0));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "jobs", unitId: 7, page: 1 }));
    expect(listPayments).not.toHaveBeenCalled();
  });
});

describe("invoicing: what the screen holds", () => {
  it("drops a slow answer for a page the person has left", async () => {
    let finishFirst;
    listPayments.mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)));
    listPayments.mockResolvedValueOnce(list([pay(2)], 30));
    listOpportunities.mockResolvedValue(list([{ id: 1 }]));
    const s = store();
    const first = s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 1 }));
    await s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 2 }));
    finishFirst(list([pay(1)], 30));
    await first;
    const view = s.getState().invoicing.views.invoices;
    expect(view.payments.map((p) => p.id)).toEqual([2]);
    expect(JSON.parse(view.key).page).toBe(2);
  });

  it("another unit's rows do not show while this one loads", async () => {
    listPayments.mockResolvedValue(list([pay(1)]));
    listOpportunities.mockResolvedValue(list([{ id: 1 }]));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 1 }));
    listPayments.mockImplementation(() => new Promise(() => {}));
    s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 8, page: 1 }));
    expect(s.getState().invoicing.unitId).toBe(8);
    expect(s.getState().invoicing.views.invoices.payments).toEqual([]);
  });

  it("a silent look again keeps the rows on screen and does not show a loading state", async () => {
    listPayments.mockResolvedValue(list([pay(1)]));
    listOpportunities.mockResolvedValue(list([{ id: 1 }]));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 1 }));
    listPayments.mockImplementation(() => new Promise(() => {}));
    s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 1, silent: true }));
    expect(s.getState().invoicing.views.invoices.status).toBe("succeeded");
  });

  it("a changed invoice replaces its copy, and the stat cards are asked for again", async () => {
    listPayments.mockResolvedValue(list([pay(1), pay(2)]));
    listOpportunities.mockResolvedValue(list([{ id: 1 }]));
    const s = store();
    await s.dispatch(fetchInvoicingView({ view: "invoices", unitId: 7, page: 1 }));
    updatePayment.mockResolvedValue(pay(2, 1, { status: "cancelled" }));
    await s.dispatch(changeInvoice({ id: 2, body: { status: "cancelled" } }));
    expect(s.getState().invoicing.views.invoices.payments.find((p) => p.id === 2).status).toBe("cancelled");
    expect(getPaymentSummary).toHaveBeenCalledWith({ businessUnitId: 7 });
  });

  it("the summary is the API's figures over every invoice, plus how many jobs can be invoiced", async () => {
    listOpportunities.mockResolvedValue(list([{ id: 1 }], 1234));
    const s = store();
    await s.dispatch(fetchSummary(7));
    expect(s.getState().invoicing.summary).toMatchObject({ invoices: 40, receiptsWaiting: 3, jobs: 1234 });
    expect(listOpportunities.mock.calls[0][0]).toMatchObject({ billable: 1, pageSize: 1 });
  });
});
