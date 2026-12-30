import { beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";

vi.mock("@/services/api/leadsApi");
vi.mock("@/services/api/approvalsApi", () => ({ setRequiredApprovals: vi.fn() }));
vi.mock("@/services/api/authApi", () => ({ login: vi.fn(), me: vi.fn(), setFirstPassword: vi.fn() }));

import * as api from "@/services/api/leadsApi";
import reducer, * as leads from "@/slices/leadsSlice";
import { logout } from "@/slices/authSlice";

const makeStore = () => configureStore({ reducer: { leads: reducer } });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const opp = (id, extra = {}) => ({ id, stage: 1, businessUnitId: 1, lifecycle: "active", ...extra });

let store;
const state = () => store.getState().leads;
const ids = () => state().items.map((o) => o.id);

beforeEach(() => {
  vi.clearAllMocks();
  store = makeStore();
});

describe("listIdentity (what makes one list different from another)", () => {
  it("ignores paging, keeps every filter", () => {
    expect(leads.listIdentity({ stage: 2, page: 3, pageSize: 50, append: true, search: "x" })).toEqual({ stage: 2, search: "x" });
    expect(leads.listIdentity()).toEqual({});
  });
});

describe("loading a list", () => {
  it("asks for page 1 of 200 by default, and holds what comes back with the list it belongs to", async () => {
    api.listOpportunities.mockResolvedValue({ items: [opp(1), opp(2)], total: 2, totals: { value: 10 } });
    await store.dispatch(leads.fetchOpportunities({ businessUnitId: 1 }));
    expect(api.listOpportunities).toHaveBeenCalledWith({ businessUnitId: 1, page: 1, pageSize: 200 });
    expect(state()).toMatchObject({ status: "succeeded", total: 2, page: 1, pageSize: 200, totals: { value: 10 }, query: { businessUnitId: 1 }, error: null });
    expect(ids()).toEqual([1, 2]);
  });

  it("shows loading while waiting, and remembers what was asked for (not yet what is held)", () => {
    api.listOpportunities.mockReturnValue(new Promise(() => {}));
    store.dispatch(leads.fetchOpportunities({ stage: 3, page: 2 }));
    expect(state()).toMatchObject({ status: "loading", requested: { stage: 3, page: 2, pageSize: 200 }, query: null });
  });

  it("a second page replaces the rows; 'append' adds to them without repeating a row", async () => {
    api.listOpportunities.mockResolvedValueOnce({ items: [opp(1), opp(2)], total: 4 });
    await store.dispatch(leads.fetchOpportunities({ pageSize: 2 }));
    api.listOpportunities.mockResolvedValueOnce({ items: [opp(2), opp(3)], total: 4 });
    await store.dispatch(leads.fetchOpportunities({ pageSize: 2, page: 2, append: true }));
    expect(ids()).toEqual([1, 2, 3]);
    expect(state()).toMatchObject({ page: 2, pageSize: 2, total: 4 });
    api.listOpportunities.mockResolvedValueOnce({ items: [opp(9)], total: 1 });
    await store.dispatch(leads.fetchOpportunities({ pageSize: 2, page: 1 }));
    expect(ids()).toEqual([9]);
  });

  it("figures across the whole list are cleared when the next answer has none", async () => {
    api.listOpportunities.mockResolvedValueOnce({ items: [], total: 0, totals: { value: 5 } });
    await store.dispatch(leads.fetchOpportunities());
    api.listOpportunities.mockResolvedValueOnce({ items: [], total: 0 });
    await store.dispatch(leads.fetchOpportunities({ stage: 2 }));
    expect(state().totals).toBeNull();
  });

  it("an older answer arriving after a newer one is thrown away", async () => {
    const slow = deferred();
    const fast = deferred();
    api.listOpportunities.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    const first = store.dispatch(leads.fetchOpportunities({ stage: 1 }));
    const second = store.dispatch(leads.fetchOpportunities({ stage: 2 }));
    fast.resolve({ items: [opp(20, { stage: 2 })], total: 1 });
    await second;
    slow.resolve({ items: [opp(10, { stage: 1 })], total: 1 });
    await first;
    expect(ids()).toEqual([20]);
    expect(state().query).toEqual({ stage: 2 });
  });

  it("an older failure arriving after a newer success does not turn the page into an error", async () => {
    const slow = deferred();
    api.listOpportunities.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [opp(1)], total: 1 });
    const first = store.dispatch(leads.fetchOpportunities({ stage: 1 }));
    await store.dispatch(leads.fetchOpportunities({ stage: 2 }));
    slow.reject(new Error("timeout"));
    await first;
    expect(state()).toMatchObject({ status: "succeeded", error: null });
  });

  it("asking again for exactly what is already on its way does not ask the server twice", async () => {
    const d = deferred();
    api.listOpportunities.mockReturnValue(d.promise);
    const a = store.dispatch(leads.fetchOpportunities({ stage: 1 }));
    const b = store.dispatch(leads.fetchOpportunities({ stage: 1 }));
    expect(api.listOpportunities).toHaveBeenCalledTimes(1);
    expect((await b).meta.condition).toBe(true); // skipped
    d.resolve({ items: [], total: 0 });
    await a;
    // a different page or filter is a different question
    api.listOpportunities.mockResolvedValue({ items: [], total: 0 });
    await store.dispatch(leads.fetchOpportunities({ stage: 1, page: 2 }));
    expect(api.listOpportunities).toHaveBeenCalledTimes(2);
  });

  it("a failure keeps the rows already shown and reports the message", async () => {
    api.listOpportunities.mockResolvedValueOnce({ items: [opp(1)], total: 1 });
    await store.dispatch(leads.fetchOpportunities());
    api.listOpportunities.mockRejectedValueOnce(new Error("Server unavailable"));
    await store.dispatch(leads.fetchOpportunities({ stage: 2 }));
    expect(state()).toMatchObject({ status: "failed", error: "Server unavailable" });
    expect(ids()).toEqual([1]);
  });
});

describe("opening one record", () => {
  it("holds the record, and shows the previous one's details are not carried over", async () => {
    api.getOpportunity.mockResolvedValueOnce(opp(1, { name: "A" })).mockResolvedValueOnce(opp(2, { name: "B" }));
    api.listOpportunityHistory.mockResolvedValue([{ id: 100 }]);
    await store.dispatch(leads.fetchOpportunity(1));
    await store.dispatch(leads.fetchOpportunityHistory(1));
    expect(state()).toMatchObject({ openId: 1, selected: { name: "A" }, selectedStatus: "succeeded", history: [{ id: 100 }] });

    store.dispatch(leads.fetchOpportunity(2)); // switching: the old record's bits go straight away
    expect(state()).toMatchObject({ openId: 2, selected: null, history: [], historyStatus: "idle", selectedStatus: "loading" });
  });

  it("opening the same record again keeps what is shown while it reloads", async () => {
    api.getOpportunity.mockResolvedValue(opp(1, { name: "A" }));
    await store.dispatch(leads.fetchOpportunity(1));
    api.getOpportunity.mockReturnValue(new Promise(() => {}));
    store.dispatch(leads.fetchOpportunity(1));
    expect(state()).toMatchObject({ selected: { name: "A" }, selectedStatus: "loading" });
  });

  it("accepts an object with an id as well as a bare id", async () => {
    api.getOpportunity.mockResolvedValue(opp(5));
    await store.dispatch(leads.fetchOpportunity({ id: 5 }));
    expect(state().openId).toBe(5);
  });

  it("an answer for a record that is no longer the open one is thrown away", async () => {
    const slow = deferred();
    api.getOpportunity.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(opp(2));
    const first = store.dispatch(leads.fetchOpportunity(1));
    await store.dispatch(leads.fetchOpportunity(2));
    slow.resolve(opp(1));
    await first;
    expect(state().selected.id).toBe(2);
  });

  it("a failed open shows the reason and holds no record", async () => {
    api.getOpportunity.mockRejectedValue(new Error("Not found"));
    await store.dispatch(leads.fetchOpportunity(1));
    expect(state()).toMatchObject({ selected: null, selectedStatus: "failed", selectedError: "Not found" });
  });

  it("clearSelected closes the record and everything hanging off it", async () => {
    api.getOpportunity.mockResolvedValue(opp(1));
    api.getOpportunityQuote.mockResolvedValue({ items: [], additionalCosts: [] });
    await store.dispatch(leads.fetchOpportunity(1));
    await store.dispatch(leads.fetchOpportunityQuote(1));
    store.dispatch(leads.clearSelected());
    expect(state()).toMatchObject({ selected: null, selectedStatus: "idle", quote: null, quoteStatus: "idle", history: [], meetings: [], attachments: [], versions: [] });
  });
});

describe("changing a record (the list and the open record stay in step)", () => {
  beforeEach(async () => {
    api.listOpportunities.mockResolvedValue({ items: [opp(1), opp(2), opp(3)], total: 3 });
    await store.dispatch(leads.fetchOpportunities({ minStage: 1, maxStage: 3 }));
    api.getOpportunity.mockResolvedValue(opp(2));
    await store.dispatch(leads.fetchOpportunity(2));
  });

  it("an update replaces the row and the open record", async () => {
    api.updateLead.mockResolvedValue(opp(2, { name: "Renamed" }));
    await store.dispatch(leads.updateLead({ id: 2, body: { name: "Renamed" } }));
    expect(api.updateLead).toHaveBeenCalledWith(2, { name: "Renamed" });
    expect(state().items.find((o) => o.id === 2).name).toBe("Renamed");
    expect(state().selected.name).toBe("Renamed");
  });

  it("a change that moves a record out of the list being shown removes the row and lowers the count", async () => {
    api.advanceOpportunity.mockResolvedValue(opp(2, { stage: 5 }));
    await store.dispatch(leads.advanceStage({ id: 2, body: { note: "go" } }));
    expect(api.advanceOpportunity).toHaveBeenCalledWith(2, { note: "go" });
    expect(ids()).toEqual([1, 3]);
    expect(state().total).toBe(2);
    expect(state().selected.stage).toBe(5); // the open record still follows it
  });

  it("advanceStage also accepts a bare id", async () => {
    api.advanceOpportunity.mockResolvedValue(opp(1, { stage: 2 }));
    await store.dispatch(leads.advanceStage(1));
    expect(api.advanceOpportunity).toHaveBeenCalledWith(1, undefined);
  });

  it("a change to a record that is not in the list does not add it", async () => {
    api.updateLead.mockResolvedValue(opp(99));
    await store.dispatch(leads.updateLead({ id: 99, body: {} }));
    expect(ids()).toEqual([1, 2, 3]);
    expect(state().total).toBe(3);
  });

  it("the total never goes below zero", async () => {
    store = makeStore();
    api.listOpportunities.mockResolvedValue({ items: [opp(1)], total: 0 });
    await store.dispatch(leads.fetchOpportunities({ maxStage: 1 }));
    api.updateLead.mockResolvedValue(opp(1, { stage: 4 }));
    await store.dispatch(leads.updateLead({ id: 1, body: {} }));
    expect(state().total).toBe(0);
  });

  it.each([
    ["by business unit", { businessUnitId: 7 }, opp(1, { businessUnitId: 8 })],
    ["by exact stage", { stage: 2 }, opp(1, { stage: 3 })],
    ["by lifecycle", { lifecycle: "closed" }, opp(1, { lifecycle: "active" })],
    ["by lowest stage", { minStage: 2 }, opp(1, { stage: 1 })],
  ])("keeps the list's own rules (%s)", async (_label, query, changed) => {
    store = makeStore();
    api.listOpportunities.mockResolvedValue({ items: [opp(1, { businessUnitId: 7, stage: 2, lifecycle: "closed" })], total: 1 });
    await store.dispatch(leads.fetchOpportunities(query));
    api.updateLead.mockResolvedValue(changed);
    await store.dispatch(leads.updateLead({ id: 1, body: {} }));
    expect(ids()).toEqual([]);
  });

  it("an empty stage filter and a list with no rules keep every row", async () => {
    store = makeStore();
    api.listOpportunities.mockResolvedValue({ items: [opp(1)], total: 1 });
    await store.dispatch(leads.fetchOpportunities({ stage: "" }));
    api.updateLead.mockResolvedValue(opp(1, { stage: 9 }));
    await store.dispatch(leads.updateLead({ id: 1, body: {} }));
    expect(ids()).toEqual([1]);
  });

  it("every action that returns the changed record updates it", async () => {
    const changing = [
      [leads.assignSalesperson, "assignSalesperson"],
      [leads.assignEstimator, "assignEstimator"],
      [leads.assignCoordinator, "assignCoordinator"],
      [leads.reassignPerson, "reassignPerson"],
    ];
    for (const [thunk, name] of changing) {
      api[name].mockResolvedValue(opp(1, { touchedBy: name }));
      await store.dispatch(thunk({ id: 1, body: {} }));
      expect(state().items.find((o) => o.id === 1).touchedBy).toBe(name);
    }
  });

  it("deleting removes the row, lowers the count and closes it if it was open", async () => {
    api.deleteLead.mockResolvedValue();
    await store.dispatch(leads.deleteLead(2));
    expect(ids()).toEqual([1, 3]);
    expect(state().total).toBe(2);
    expect(state().selected).toBeNull();
  });

  it("deleting a record that is not in the list leaves the count alone", async () => {
    api.deleteLead.mockResolvedValue();
    await store.dispatch(leads.deleteLead(77));
    expect(state().total).toBe(3);
    expect(state().selected.id).toBe(2);
  });

  it("a failed delete changes nothing and reports why", async () => {
    api.deleteLead.mockRejectedValue(new Error("Not allowed"));
    const result = await store.dispatch(leads.deleteLead(2));
    expect(result.payload).toBe("Not allowed");
    expect(ids()).toEqual([1, 2, 3]);
  });
});

describe("the open record's history, meetings and files", () => {
  beforeEach(async () => {
    api.getOpportunity.mockResolvedValue(opp(1));
    await store.dispatch(leads.fetchOpportunity(1));
  });

  it.each([
    ["history", "listOpportunityHistory", "fetchOpportunityHistory", "history"],
    ["meetings", "listOpportunityMeetings", "fetchOpportunityMeetings", "meetings"],
    ["files", "listOpportunityAttachments", "fetchOpportunityAttachments", "attachments"],
  ])("%s: loads, reports a failure, and treats a missing answer as an empty list", async (_label, apiName, thunkName, key) => {
    api[apiName].mockResolvedValueOnce([{ id: 1 }]);
    await store.dispatch(leads[thunkName](1));
    expect(state()[key]).toEqual([{ id: 1 }]);
    expect(state()[`${key}Status`]).toBe("succeeded");

    api[apiName].mockResolvedValueOnce(null);
    await store.dispatch(leads[thunkName](1));
    expect(state()[key]).toEqual([]);

    api[apiName].mockRejectedValueOnce(new Error("boom"));
    await store.dispatch(leads[thunkName](1));
    expect(state()).toMatchObject({ [`${key}Status`]: "failed", [`${key}Error`]: "boom" });
  });

  it("an answer for another record than the open one is ignored", async () => {
    api.listOpportunityHistory.mockResolvedValue([{ id: 1 }]);
    await store.dispatch(leads.fetchOpportunityHistory(2)); // 2 is not open
    expect(state().history).toEqual([]);
    api.listOpportunityMeetings.mockRejectedValue(new Error("x"));
    await store.dispatch(leads.fetchOpportunityMeetings(2));
    expect(state().meetingsError).toBeNull();
  });

  it("a new note, meeting or file goes on top of the list", async () => {
    api.listOpportunityHistory.mockResolvedValue([{ id: 1 }]);
    await store.dispatch(leads.fetchOpportunityHistory(1));
    api.addOpportunityHistory.mockResolvedValue({ id: 2 });
    await store.dispatch(leads.addOpportunityHistoryEntry({ id: 1, body: { note: "n" } }));
    expect(state().history.map((h) => h.id)).toEqual([2, 1]);

    api.addOpportunityMeeting.mockResolvedValue({ id: 5 });
    await store.dispatch(leads.addOpportunityMeeting({ id: 1, body: {} }));
    expect(state().meetings.map((m) => m.id)).toEqual([5]);

    api.uploadOpportunityAttachment.mockResolvedValue({ id: 8 });
    await store.dispatch(leads.uploadOpportunityAttachment({ id: 1, category: "bill", file: "f" }));
    expect(api.uploadOpportunityAttachment).toHaveBeenCalledWith(1, "bill", "f");
    expect(state().attachments.map((a) => a.id)).toEqual([8]);
  });

  it("a note added to a record that is no longer open is not shown on the open one", async () => {
    api.addOpportunityHistory.mockResolvedValue({ id: 2 });
    await store.dispatch(leads.addOpportunityHistoryEntry({ id: 50, body: {} }));
    expect(state().history).toEqual([]);
  });
});

describe("the open record's quote", () => {
  const quote = () => ({ id: 9, items: [{ id: 1, qty: 1 }, { id: 2, qty: 2 }], additionalCosts: [{ id: 1, amount: 5 }] });
  beforeEach(async () => {
    api.getOpportunity.mockResolvedValue(opp(1));
    await store.dispatch(leads.fetchOpportunity(1));
    api.getOpportunityQuote.mockResolvedValue(quote());
    await store.dispatch(leads.fetchOpportunityQuote(1));
  });

  it("loads, and a record with no quote yet holds none", async () => {
    expect(state()).toMatchObject({ quoteStatus: "succeeded", quote: { id: 9 } });
    api.getOpportunityQuote.mockResolvedValue(null);
    await store.dispatch(leads.fetchOpportunityQuote(1));
    expect(state().quote).toBeNull();
  });

  it("a failed load reports why", async () => {
    api.getOpportunityQuote.mockRejectedValue(new Error("nope"));
    await store.dispatch(leads.fetchOpportunityQuote(1));
    expect(state()).toMatchObject({ quoteStatus: "failed", quoteError: "nope" });
  });

  it("an older quote answer arriving after a newer one is dropped", async () => {
    const slow = deferred();
    api.getOpportunityQuote.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ id: 10, items: [], additionalCosts: [] });
    const first = store.dispatch(leads.fetchOpportunityQuote(1));
    await store.dispatch(leads.fetchOpportunityQuote(1));
    slow.resolve({ id: 99, items: [], additionalCosts: [] });
    await first;
    expect(state().quote.id).toBe(10);
  });

  it("adds, changes and removes lines", async () => {
    api.addQuoteItem.mockResolvedValue({ id: 3, qty: 1 });
    await store.dispatch(leads.addQuoteItem({ id: 1, body: {} }));
    expect(state().quote.items.map((i) => i.id)).toEqual([1, 2, 3]);

    api.updateQuoteItem.mockResolvedValue({ id: 2, qty: 20 });
    await store.dispatch(leads.updateQuoteItem({ id: 1, itemId: 2, body: { qty: 20 } }));
    expect(api.updateQuoteItem).toHaveBeenCalledWith(1, 2, { qty: 20 });
    expect(state().quote.items.find((i) => i.id === 2).qty).toBe(20);

    api.updateQuoteItem.mockResolvedValue({ id: 404, qty: 1 }); // a line that is not there: nothing changes
    await store.dispatch(leads.updateQuoteItem({ id: 1, itemId: 404, body: {} }));
    expect(state().quote.items).toHaveLength(3);

    api.deleteQuoteItem.mockResolvedValue();
    await store.dispatch(leads.deleteQuoteItem({ id: 1, itemId: 1 }));
    expect(state().quote.items.map((i) => i.id)).toEqual([2, 3]);
  });

  it("adds, changes and removes extra costs", async () => {
    api.addQuoteCost.mockResolvedValue({ id: 2, amount: 7 });
    await store.dispatch(leads.addQuoteCost({ id: 1, body: {} }));
    expect(state().quote.additionalCosts.map((c) => c.id)).toEqual([1, 2]);

    api.updateQuoteCost.mockResolvedValue({ id: 1, amount: 50 });
    await store.dispatch(leads.updateQuoteCost({ id: 1, costId: 1, body: { amount: 50 } }));
    expect(api.updateQuoteCost).toHaveBeenCalledWith(1, 1, { amount: 50 });
    expect(state().quote.additionalCosts[0].amount).toBe(50);

    api.deleteQuoteCost.mockResolvedValue();
    await store.dispatch(leads.deleteQuoteCost({ id: 1, costId: 1 }));
    expect(state().quote.additionalCosts.map((c) => c.id)).toEqual([2]);
  });

  it("line changes with no quote held do nothing (and do not crash)", async () => {
    store.dispatch(leads.clearSelected());
    api.getOpportunity.mockResolvedValue(opp(1));
    await store.dispatch(leads.fetchOpportunity(1));
    api.addQuoteItem.mockResolvedValue({ id: 3 });
    api.deleteQuoteItem.mockResolvedValue();
    api.updateQuoteItem.mockResolvedValue({ id: 3 });
    await store.dispatch(leads.addQuoteItem({ id: 1, body: {} }));
    await store.dispatch(leads.updateQuoteItem({ id: 1, itemId: 3, body: {} }));
    await store.dispatch(leads.deleteQuoteItem({ id: 1, itemId: 3 }));
    expect(state().quote).toBeNull();
  });

  it("creating, updating, drafting, AI-filling or applying an outside quote replaces the quote", async () => {
    const cases = [
      [leads.createOpportunityQuote, "createOpportunityQuote", 1],
      [leads.updateOpportunityQuote, "updateOpportunityQuote", { id: 1, body: {} }],
      [leads.startQuoteDraft, "startQuoteDraft", 1],
      [leads.applyAiQuote, "applyAiQuote", { id: 1, body: {} }],
      [leads.applyExternalQuote, "applyExternalQuote", { id: 1, body: {} }],
    ];
    for (const [thunk, name, arg] of cases) {
      api[name].mockResolvedValue({ id: name, items: [], additionalCosts: [] });
      await store.dispatch(thunk(arg));
      expect(state().quote.id).toBe(name);
    }
    api.startQuoteDraft.mockResolvedValue(null); // an empty answer leaves the quote alone
    await store.dispatch(leads.startQuoteDraft(1));
    expect(state().quote.id).toBe("applyExternalQuote");
  });

  it("an answer for a record that is not open does not touch the open quote", async () => {
    api.createOpportunityQuote.mockResolvedValue({ id: 55, items: [], additionalCosts: [] });
    await store.dispatch(leads.createOpportunityQuote(2));
    expect(state().quote.id).toBe(9);
  });
});

describe("quote versions", () => {
  beforeEach(async () => {
    api.getOpportunity.mockResolvedValue(opp(1));
    await store.dispatch(leads.fetchOpportunity(1));
    api.listQuoteVersions.mockResolvedValue([{ id: 1 }]);
    await store.dispatch(leads.fetchQuoteVersions(1));
  });

  it("lists, and reports a failure", async () => {
    expect(state().versions).toEqual([{ id: 1 }]);
    api.listQuoteVersions.mockRejectedValue(new Error("nope"));
    await store.dispatch(leads.fetchQuoteVersions(1));
    expect(state()).toMatchObject({ versionsStatus: "failed", versionsError: "nope" });
  });

  it("saving a version puts it first, refreshes the quote, and never lists it twice", async () => {
    api.createQuoteVersion.mockResolvedValue({ id: 2, label: "v2", quote: { id: 9, items: [], additionalCosts: [] } });
    await store.dispatch(leads.saveQuoteVersion({ id: 1, body: {} }));
    expect(state().versions.map((v) => v.id)).toEqual([2, 1]);
    expect(state().versions[0]).toEqual({ id: 2, label: "v2" }); // the quote is kept apart from the version
    expect(state().quote.id).toBe(9);
    await store.dispatch(leads.saveQuoteVersion({ id: 1, body: {} }));
    expect(state().versions.map((v) => v.id)).toEqual([2, 1]);
  });

  it("saving an uploaded quote lists it once", async () => {
    api.createUploadedQuoteVersion.mockResolvedValue({ id: 3 });
    await store.dispatch(leads.saveUploadedQuoteVersion({ id: 1, body: {} }));
    await store.dispatch(leads.saveUploadedQuoteVersion({ id: 1, body: {} }));
    expect(state().versions.map((v) => v.id)).toEqual([3, 1]);
  });

  it("an empty answer changes nothing", async () => {
    api.createQuoteVersion.mockResolvedValue(null);
    api.createUploadedQuoteVersion.mockResolvedValue(null);
    await store.dispatch(leads.saveQuoteVersion({ id: 1, body: {} }));
    await store.dispatch(leads.saveUploadedQuoteVersion({ id: 1, body: {} }));
    expect(state().versions.map((v) => v.id)).toEqual([1]);
  });
});

describe("signing out", () => {
  it("forgets every list and record", async () => {
    api.listOpportunities.mockResolvedValue({ items: [opp(1)], total: 1 });
    api.getOpportunity.mockResolvedValue(opp(1));
    await store.dispatch(leads.fetchOpportunities());
    await store.dispatch(leads.fetchOpportunity(1));
    store.dispatch(logout());
    expect(state()).toEqual(reducer(undefined, { type: "@@init" }));
    expect(state()).toMatchObject({ items: [], selected: null, openId: null, query: null });
  });
});
