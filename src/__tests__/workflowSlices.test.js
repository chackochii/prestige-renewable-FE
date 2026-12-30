import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";

vi.mock("@/services/api/notificationsApi");
vi.mock("@/services/api/approvalsApi");
vi.mock("@/services/api/procurementApi");
vi.mock("@/services/api/inventoryApi");
vi.mock("@/services/api/collaborationApi");
vi.mock("@/services/api/usersApi");
vi.mock("@/services/api/authApi", () => ({ login: vi.fn(), me: vi.fn(), setFirstPassword: vi.fn() }));

import * as notificationsApi from "@/services/api/notificationsApi";
import * as approvalsApi from "@/services/api/approvalsApi";
import * as procurementApi from "@/services/api/procurementApi";
import * as inventoryApi from "@/services/api/inventoryApi";
import * as collabApi from "@/services/api/collaborationApi";
import * as usersApi from "@/services/api/usersApi";
import inbox, * as inboxSlice from "@/slices/inboxSlice";
import approvals, * as approvalsSlice from "@/slices/approvalsSlice";
import procurement, * as procurementSlice from "@/slices/procurementSlice";
import inventory, * as inventorySlice from "@/slices/inventorySlice";
import collaboration, * as collab from "@/slices/collaborationSlice";
import employee, * as employeeSlice from "@/slices/employeeSlice";
import { logout } from "@/slices/authSlice";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const INIT = { type: "@@init" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("inbox", () => {
  let store;
  const state = () => store.getState().inbox;
  const note = (id, extra = {}) => ({ id, read: false, priority: "normal", event: "lead.created", ...extra });
  beforeEach(() => {
    store = configureStore({ reducer: { inbox } });
  });

  it("loads a page with the total and the unread count, and remembers which page it is", async () => {
    notificationsApi.listNotifications.mockResolvedValue({ items: [note(1), note(2)], total: 9, unread: 4 });
    await store.dispatch(inboxSlice.fetchNotifications({ page: 2, pageSize: 2 }));
    expect(state()).toMatchObject({ status: "succeeded", total: 9, unread: 4, query: { page: 2, pageSize: 2 } });
    expect(state().items).toHaveLength(2);
  });

  it("an older answer arriving after a newer one is thrown away", async () => {
    const slow = deferred();
    notificationsApi.listNotifications.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [note(2)], total: 1, unread: 1 });
    const first = store.dispatch(inboxSlice.fetchNotifications({ priority: "high" }));
    await store.dispatch(inboxSlice.fetchNotifications({ priority: "low" }));
    slow.resolve({ items: [note(1)], total: 1, unread: 1 });
    await first;
    expect(state().items.map((n) => n.id)).toEqual([2]);
    expect(state().query).toEqual({ priority: "low" });
  });

  it("an older failure arriving after a newer success is ignored; a current failure is reported", async () => {
    const slow = deferred();
    notificationsApi.listNotifications.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [], total: 0, unread: 0 });
    const first = store.dispatch(inboxSlice.fetchNotifications({ page: 1 }));
    await store.dispatch(inboxSlice.fetchNotifications({ page: 2 }));
    slow.reject(new Error("timeout"));
    await first;
    expect(state()).toMatchObject({ status: "succeeded", error: null });
    notificationsApi.listNotifications.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(inboxSlice.fetchNotifications());
    expect(state()).toMatchObject({ status: "failed", error: "down" });
  });

  it("the unread count and the event catalogue load on their own", async () => {
    notificationsApi.getUnreadCount.mockResolvedValue({ unread: 7 });
    await store.dispatch(inboxSlice.fetchUnreadCount());
    expect(state().unread).toBe(7);
    notificationsApi.getUnreadCount.mockResolvedValue(null);
    await store.dispatch(inboxSlice.fetchUnreadCount());
    expect(state().unread).toBe(0);
    notificationsApi.listNotificationEvents.mockResolvedValue([{ key: "a" }]);
    await store.dispatch(inboxSlice.fetchNotificationEvents());
    expect(state().events).toEqual([{ key: "a" }]);
  });

  describe("a notification arriving live", () => {
    beforeEach(async () => {
      notificationsApi.listNotifications.mockResolvedValue({ items: [note(1, { read: true })], total: 1, unread: 0 });
      await store.dispatch(inboxSlice.fetchNotifications({ page: 1, pageSize: 2 }));
    });

    it("shows at the top of the first page, counts as unread, and pushes the last row off a full page", () => {
      store.dispatch(inboxSlice.notificationReceived(note(2)));
      store.dispatch(inboxSlice.notificationReceived(note(3)));
      expect(state().items.map((n) => n.id)).toEqual([3, 2]);
      expect(state()).toMatchObject({ total: 3, unread: 2 });
    });

    it("the same notification twice is counted once; a nameless one is ignored", () => {
      store.dispatch(inboxSlice.notificationReceived(note(2)));
      store.dispatch(inboxSlice.notificationReceived(note(2)));
      store.dispatch(inboxSlice.notificationReceived({}));
      store.dispatch(inboxSlice.notificationReceived(null));
      expect(state()).toMatchObject({ total: 2, unread: 1 });
    });

    it("on a later page it only changes the counts", async () => {
      notificationsApi.listNotifications.mockResolvedValue({ items: [note(1)], total: 5, unread: 0 });
      await store.dispatch(inboxSlice.fetchNotifications({ page: 2, pageSize: 2 }));
      store.dispatch(inboxSlice.notificationReceived(note(9)));
      expect(state().items.map((n) => n.id)).toEqual([1]);
      expect(state()).toMatchObject({ total: 6, unread: 1 });
    });

    it("one that does not match the filter being viewed counts as unread but is not listed", async () => {
      notificationsApi.listNotifications.mockResolvedValue({ items: [], total: 0, unread: 0 });
      await store.dispatch(inboxSlice.fetchNotifications({ priority: "high" }));
      store.dispatch(inboxSlice.notificationReceived(note(5, { priority: "low" })));
      expect(state()).toMatchObject({ items: [], total: 0, unread: 1 });
      await store.dispatch(inboxSlice.fetchNotifications({ event: "x" })); // the server says 0 unread
      store.dispatch(inboxSlice.notificationReceived(note(6, { event: "y", read: true })));
      expect(state()).toMatchObject({ items: [], total: 0, unread: 0 }); // already read: not counted either
    });

    it("the server's own unread count replaces ours (never below zero, junk becomes zero)", () => {
      store.dispatch(inboxSlice.unreadCountReceived(12));
      expect(state().unread).toBe(12);
      store.dispatch(inboxSlice.unreadCountReceived(-4));
      expect(state().unread).toBe(0);
      store.dispatch(inboxSlice.unreadCountReceived("abc"));
      expect(state().unread).toBe(0);
    });
  });

  describe("marking as read", () => {
    beforeEach(async () => {
      notificationsApi.listNotifications.mockResolvedValue({ items: [note(1), note(2, { read: true })], total: 2, unread: 1 });
      await store.dispatch(inboxSlice.fetchNotifications({}));
    });

    it("one: marks the row and lowers the unread count once (already read: no change)", async () => {
      notificationsApi.markNotificationRead.mockImplementation(async (id) => ({ id }));
      await store.dispatch(inboxSlice.markNotificationRead(1));
      expect(notificationsApi.markNotificationRead).toHaveBeenCalledWith(1, true);
      expect(state().items[0].read).toBe(true);
      expect(state().unread).toBe(0);
      await store.dispatch(inboxSlice.markNotificationRead(2));
      await store.dispatch(inboxSlice.markNotificationRead(1));
      expect(state().unread).toBe(0);
    });

    it("on the 'unread only' view the row leaves the list", async () => {
      notificationsApi.listNotifications.mockResolvedValue({ items: [note(1), note(3)], total: 2, unread: 2 });
      await store.dispatch(inboxSlice.fetchNotifications({ unread: true }));
      notificationsApi.markNotificationRead.mockResolvedValue({ id: 1 });
      await store.dispatch(inboxSlice.markNotificationRead(1));
      expect(state().items.map((n) => n.id)).toEqual([3]);
      expect(state()).toMatchObject({ total: 1, unread: 1 });
    });

    it("a notification that is not on this page does not change the list", async () => {
      notificationsApi.markNotificationRead.mockResolvedValue({ id: 99 });
      await store.dispatch(inboxSlice.markNotificationRead(99));
      expect(state()).toMatchObject({ total: 2, unread: 1 });
    });

    it("all: marks every row, or empties the 'unread only' view", async () => {
      notificationsApi.markAllNotificationsRead.mockResolvedValue({});
      await store.dispatch(inboxSlice.markAllNotificationsRead());
      expect(state().items.every((n) => n.read)).toBe(true);
      expect(state().unread).toBe(0);

      notificationsApi.listNotifications.mockResolvedValue({ items: [note(5)], total: 1, unread: 1 });
      await store.dispatch(inboxSlice.fetchNotifications({ unread: true }));
      await store.dispatch(inboxSlice.markAllNotificationsRead());
      expect(state()).toMatchObject({ items: [], total: 0, unread: 0 });
    });
  });

  it("sign-out forgets the inbox", async () => {
    notificationsApi.listNotifications.mockResolvedValue({ items: [note(1)], total: 1, unread: 1 });
    await store.dispatch(inboxSlice.fetchNotifications({}));
    store.dispatch(logout());
    expect(state()).toEqual(inbox(undefined, INIT));
  });
});

describe("approvals", () => {
  let store;
  const state = () => store.getState().approvals;
  const job = (id, extra = {}) => ({ id, items: [{ key: "dnsp", checklist: { a: true } }, { key: "ev" }], ...extra });
  beforeEach(() => {
    store = configureStore({ reducer: { approvals } });
  });

  it("loads the board with its total and stat cards, and keeps each job for its own page", async () => {
    approvalsApi.getApprovalsBoard.mockResolvedValue({ items: [job(1), job(2)], total: 30, counts: { open: 3 } });
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 1 }));
    expect(state()).toMatchObject({ boardStatus: "succeeded", boardTotal: 30, boardCounts: { open: 3 } });
    expect(state().board.map((j) => j.id)).toEqual([1, 2]);
    expect(Object.keys(state().jobs)).toEqual(["1", "2"]);
    expect(state().jobStatus[1]).toBe("succeeded");
  });

  it("an empty answer is an empty board", async () => {
    approvalsApi.getApprovalsBoard.mockResolvedValue(undefined);
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({}));
    expect(state()).toMatchObject({ board: [], boardTotal: 0, boardCounts: null });
  });

  it("an older board answer arriving after a newer one is thrown away", async () => {
    const slow = deferred();
    approvalsApi.getApprovalsBoard.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [job(2)], total: 1 });
    const first = store.dispatch(approvalsSlice.fetchApprovalsBoard({ search: "a" }));
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ search: "ab" }));
    slow.resolve({ items: [job(1)], total: 1 });
    await first;
    expect(state().board.map((j) => j.id)).toEqual([2]);
    slow.reject?.(new Error("late"));
  });

  it("asking again for exactly the board already on its way does not ask the server twice", async () => {
    const d = deferred();
    approvalsApi.getApprovalsBoard.mockReturnValue(d.promise);
    const a = store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 1 }));
    const b = await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 1 }));
    expect(b.meta.condition).toBe(true);
    expect(approvalsApi.getApprovalsBoard).toHaveBeenCalledTimes(1);
    d.resolve({ items: [], total: 0 });
    await a;
    approvalsApi.getApprovalsBoard.mockResolvedValue({ items: [], total: 0 });
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 2 }));
    expect(approvalsApi.getApprovalsBoard).toHaveBeenCalledTimes(2);
  });

  it("a board failure is reported (an older one is not)", async () => {
    const slow = deferred();
    approvalsApi.getApprovalsBoard.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [], total: 0 });
    const first = store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 1 }));
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 2 }));
    slow.reject(new Error("late"));
    await first;
    expect(state().boardStatus).toBe("succeeded");
    approvalsApi.getApprovalsBoard.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 3 }));
    expect(state()).toMatchObject({ boardStatus: "failed", boardError: "down" });
  });

  it("a board refresh does not wipe checklist answers typed but not yet saved", async () => {
    approvalsApi.getApprovalsBoard.mockResolvedValue({ items: [job(1, { items: [{ key: "dnsp", checklist: { a: false } }] })], total: 1 });
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 1 }));
    store.dispatch(approvalsSlice.patchChecklistLocally({ id: 1, type: "dnsp", patch: { a: true, b: "typed" } }));
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({ page: 2 }));
    expect(state().jobs[1].items[0].checklist).toEqual({ a: true, b: "typed" });
  });

  it("patching an answer for a job or item that is not held does nothing", () => {
    store.dispatch(approvalsSlice.patchChecklistLocally({ id: 5, type: "dnsp", patch: { a: 1 } }));
    expect(state().jobs).toEqual({});
  });

  it("one job: shows loading, holds the job, and refreshes its row on the board", async () => {
    approvalsApi.getApprovalsBoard.mockResolvedValue({ items: [job(1, { status: "open" })], total: 1 });
    await store.dispatch(approvalsSlice.fetchApprovalsBoard({}));
    const d = deferred();
    approvalsApi.getJobApprovals.mockReturnValue(d.promise);
    const pending = store.dispatch(approvalsSlice.fetchJobApprovals(1));
    expect(state().jobStatus[1]).toBe("loading");
    d.resolve(job(1, { status: "done" }));
    await pending;
    expect(state().jobs[1].status).toBe("done");
    expect(state().board[0].status).toBe("done");
    expect(state().jobError[1]).toBeNull();
  });

  it("one job failing is recorded against that job only", async () => {
    approvalsApi.getJobApprovals.mockRejectedValue(new Error("gone"));
    await store.dispatch(approvalsSlice.fetchJobApprovals(4));
    expect(state().jobStatus[4]).toBe("failed");
    expect(state().jobError[4]).toBe("gone");
    expect(state().jobStatus[5]).toBeUndefined();
  });

  it("saving a checklist keeps answers still being typed, and a failed save is remembered until cleared", async () => {
    approvalsApi.getJobApprovals.mockResolvedValue(job(1));
    await store.dispatch(approvalsSlice.fetchJobApprovals(1));
    store.dispatch(approvalsSlice.patchChecklistLocally({ id: 1, type: "dnsp", patch: { typing: "yes" } }));
    approvalsApi.updateApproval.mockResolvedValue(job(1, { items: [{ key: "dnsp", checklist: { a: true, typing: "" } }] }));
    await store.dispatch(approvalsSlice.updateApproval({ id: 1, type: "dnsp", body: {}, fromChecklist: true }));
    expect(state().jobs[1].items[0].checklist).toEqual({ a: true, typing: "yes" });

    approvalsApi.updateApproval.mockRejectedValue(new Error("offline"));
    await store.dispatch(approvalsSlice.updateApproval({ id: 1, type: "dnsp", body: {}, fromChecklist: true }));
    expect(state().saveError[1]).toBe("offline");
    const next = approvalsApi.updateApproval.mockReturnValue(new Promise(() => {}));
    store.dispatch(approvalsSlice.updateApproval({ id: 1, type: "dnsp", body: {}, fromChecklist: true })); // saving again clears it
    expect(state().saveError[1]).toBeNull();
    expect(next).toBeDefined();
    store.dispatch(approvalsSlice.clearSaveError(1));
    expect(state().saveError[1]).toBeNull();
  });

  it("a failed save that did not come from the checklist leaves no checklist message; with no reason it says what to do", async () => {
    approvalsApi.updateApproval.mockRejectedValue(new Error("nope"));
    await store.dispatch(approvalsSlice.updateApproval({ id: 1, type: "dnsp", body: {} }));
    expect(state().saveError[1]).toBeUndefined();
    approvalsApi.updateApproval.mockRejectedValue(new Error(""));
    await store.dispatch(approvalsSlice.updateApproval({ id: 1, type: "dnsp", body: {}, fromChecklist: true }));
    expect(state().saveError[1]).toBe("Your last checklist answers could not be saved.");
  });

  it("the other job actions all hand back the job and replace it", async () => {
    const actions = [
      ["addApprovalAddendum", approvalsSlice.addApprovalAddendum, { id: 1, type: "dnsp", body: {} }],
      ["resolveRejection", approvalsSlice.resolveRejection, { id: 1, type: "dnsp", body: {} }],
      ["reopenApprovals", approvalsSlice.reopenApprovals, { id: 1, reason: "r" }],
      ["holdApprovals", approvalsSlice.holdApprovals, { id: 1, reason: "r" }],
      ["resumeApprovals", approvalsSlice.resumeApprovals, { id: 1 }],
      ["markApprovalsReviewed", approvalsSlice.markApprovalsReviewed, { id: 1, note: "n" }],
      ["setRequiredApprovals", approvalsSlice.setRequiredApprovals, { id: 1, keys: ["dnsp"], custom: [] }],
    ];
    for (const [name, thunk, arg] of actions) {
      approvalsApi[name].mockResolvedValue(job(1, { touchedBy: name }));
      await store.dispatch(thunk(arg));
      expect(state().jobs[1].touchedBy).toBe(name);
    }
    expect(approvalsApi.setRequiredApprovals).toHaveBeenCalledWith(1, ["dnsp"], { view: "approvals", custom: [] });
    expect(approvalsApi.holdApprovals).toHaveBeenCalledWith(1, "r");
  });

  it("an answer without a job id changes nothing", async () => {
    approvalsApi.resumeApprovals.mockResolvedValue({});
    await store.dispatch(approvalsSlice.resumeApprovals({ id: 1 }));
    expect(state().jobs).toEqual({});
  });

  it("sign-out forgets everything", async () => {
    approvalsApi.getJobApprovals.mockResolvedValue(job(1));
    await store.dispatch(approvalsSlice.fetchJobApprovals(1));
    store.dispatch(logout());
    expect(state()).toEqual(approvals(undefined, INIT));
  });
});

describe("procurement", () => {
  let store;
  const state = () => store.getState().procurement;
  const job = (id, extra = {}) => ({ id, lines: [], ...extra });
  beforeEach(() => {
    store = configureStore({ reducer: { procurement } });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads the board with its total and stat cards, and drops an older answer", async () => {
    procurementApi.getProcurementBoard.mockResolvedValue({ items: [job(1)], total: 12, counts: { open: 2 } });
    await store.dispatch(procurementSlice.fetchProcurementBoard({}));
    expect(state()).toMatchObject({ boardStatus: "succeeded", boardTotal: 12, boardCounts: { open: 2 } });

    const slow = deferred();
    procurementApi.getProcurementBoard.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [job(3)], total: 1 });
    const first = store.dispatch(procurementSlice.fetchProcurementBoard({ page: 1 }));
    await store.dispatch(procurementSlice.fetchProcurementBoard({ page: 2 }));
    slow.resolve({ items: [job(2)], total: 1 });
    await first;
    expect(state().board.map((j) => j.id)).toEqual([3]);
  });

  it("a board failure is reported; an older failure is not", async () => {
    const slow = deferred();
    procurementApi.getProcurementBoard.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [], total: 0 });
    const first = store.dispatch(procurementSlice.fetchProcurementBoard({ page: 1 }));
    await store.dispatch(procurementSlice.fetchProcurementBoard({ page: 2 }));
    slow.reject(new Error("late"));
    await first;
    expect(state().boardStatus).toBe("succeeded");
    procurementApi.getProcurementBoard.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(procurementSlice.fetchProcurementBoard({}));
    expect(state()).toMatchObject({ boardStatus: "failed", boardError: "down" });
  });

  it("opening a job shows loading only while there is no copy to show; a refresh keeps the copy", async () => {
    const d = deferred();
    procurementApi.getProcurementJob.mockReturnValueOnce(d.promise);
    const pending = store.dispatch(procurementSlice.fetchProcurementJob(1));
    expect(state().jobStatus[1]).toBe("loading");
    d.resolve(job(1, { v: 1 }));
    await pending;
    expect(state()).toMatchObject({ jobs: { 1: { v: 1 } }, jobStatus: { 1: "succeeded" } });
    procurementApi.getProcurementJob.mockReturnValueOnce(new Promise(() => {}));
    store.dispatch(procurementSlice.fetchProcurementJob(1));
    expect(state().jobStatus[1]).toBe("succeeded");
  });

  it("a failed open with no copy is 'failed'; a failed refresh keeps the copy and shows the error", async () => {
    procurementApi.getProcurementJob.mockRejectedValueOnce(new Error("gone"));
    await store.dispatch(procurementSlice.fetchProcurementJob(1));
    expect(state()).toMatchObject({ jobStatus: { 1: "failed" }, jobError: { 1: "gone" } });
    procurementApi.getProcurementJob.mockResolvedValueOnce(job(1));
    await store.dispatch(procurementSlice.fetchProcurementJob(1));
    expect(state().jobError[1]).toBeNull();
    procurementApi.getProcurementJob.mockRejectedValueOnce(new Error("blip"));
    await store.dispatch(procurementSlice.fetchProcurementJob(1));
    expect(state()).toMatchObject({ jobStatus: { 1: "succeeded" }, jobError: { 1: "blip" } });
    store.dispatch(procurementSlice.clearJobError(1));
    expect(state().jobError[1]).toBeNull();
  });

  it("a read that started before a save finished does not undo the save", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T10:00:00Z"));
    const slowRead = deferred();
    procurementApi.getProcurementJob.mockReturnValueOnce(slowRead.promise);
    const read = store.dispatch(procurementSlice.fetchProcurementJob(1)); // starts at 10:00:00

    vi.setSystemTime(new Date("2026-12-29T10:00:05Z"));
    procurementApi.reserveLine.mockResolvedValue(job(1, { v: "after save" }));
    await store.dispatch(procurementSlice.reserveLine({ id: 1, body: {} })); // save lands at 10:00:05

    vi.setSystemTime(new Date("2026-12-29T10:00:06Z"));
    slowRead.resolve(job(1, { v: "before save" })); // the old read answers last
    await read;
    expect(state().jobs[1].v).toBe("after save");

    procurementApi.getProcurementJob.mockResolvedValueOnce(job(1, { v: "newer read" })); // a read that began after the save wins
    vi.setSystemTime(new Date("2026-12-29T10:00:10Z"));
    await store.dispatch(procurementSlice.fetchProcurementJob(1));
    expect(state().jobs[1].v).toBe("newer read");
  });

  it("every write hands back the job and replaces it, and a failed one is recorded against the job", async () => {
    const writes = [
      ["saveBoq", procurementSlice.saveBoq, { id: 1, body: {} }, "saveBoq"],
      ["reserveLine", procurementSlice.reserveLine, { id: 1, body: {} }, "reserveLine"],
      ["secureAll", procurementSlice.secureAllLines, { id: 1 }, "secureAll"],
      ["requestAll", procurementSlice.requestAllLines, { id: 1 }, "requestAll"],
      ["releaseLine", procurementSlice.releaseLine, { id: 1, body: {} }, "releaseLine"],
      ["requestStock", procurementSlice.requestStock, { id: 1, body: {} }, "requestStock"],
      ["withdrawRequest", procurementSlice.withdrawRequest, { id: 1, requestId: 9 }, "withdrawRequest"],
      ["setGreenDeal", procurementSlice.saveGreenDeal, { id: 1, body: {} }, "setGreenDeal"],
    ];
    for (const [apiName, thunk, arg] of writes) {
      procurementApi[apiName].mockResolvedValue(job(1, { by: apiName }));
      await store.dispatch(thunk(arg));
      expect(state().jobs[1].by).toBe(apiName);
      expect(state().jobError[1]).toBeNull();

      procurementApi[apiName].mockRejectedValue(new Error(`${apiName} failed`));
      await store.dispatch(thunk(arg));
      expect(state().jobError[1]).toBe(`${apiName} failed`);
      expect(state().jobs[1].by).toBe(apiName); // the job on screen is not lost
    }
    expect(procurementApi.withdrawRequest).toHaveBeenCalledWith(1, 9);
  });

  it("a write whose answer has no job id changes nothing", async () => {
    procurementApi.saveBoq.mockResolvedValue({});
    await store.dispatch(procurementSlice.saveBoq({ id: 1, body: {} }));
    expect(state().jobs).toEqual({});
  });

  it("sign-out forgets everything", async () => {
    procurementApi.getProcurementJob.mockResolvedValue(job(1));
    await store.dispatch(procurementSlice.fetchProcurementJob(1));
    store.dispatch(logout());
    expect(state()).toEqual(procurement(undefined, INIT));
  });
});

describe("inventory", () => {
  let store;
  const state = () => store.getState().inventory;
  const answer = () => {
    inventoryApi.getInventorySummary.mockResolvedValue({ skus: 10 });
    inventoryApi.listWarehouses.mockResolvedValue([{ id: 1 }]);
    inventoryApi.listCategories.mockResolvedValue([{ id: 2 }]);
    inventoryApi.listSuppliers.mockResolvedValue({ items: [{ id: 3 }] });
  };
  beforeEach(() => {
    store = configureStore({ reducer: { inventory } });
  });

  it("loads the summary, warehouses (including switched-off ones), categories (active only) and suppliers for one unit", async () => {
    answer();
    await store.dispatch(inventorySlice.fetchInventoryBasics(5));
    expect(inventoryApi.getInventorySummary).toHaveBeenCalledWith({ businessUnitId: 5 });
    expect(inventoryApi.listWarehouses).toHaveBeenCalledWith({ businessUnitId: 5, includeInactive: 1 });
    expect(inventoryApi.listCategories).toHaveBeenCalledWith({ includeInactive: 0 });
    expect(state()).toMatchObject({ unitId: 5, status: "succeeded", summary: { skus: 10 }, warehouses: [{ id: 1 }], categories: [{ id: 2 }], suppliers: [{ id: 3 }], error: null });
  });

  it("a person who may not read suppliers still gets the page (suppliers stay empty)", async () => {
    answer();
    inventoryApi.listSuppliers.mockRejectedValue(new Error("403"));
    await store.dispatch(inventorySlice.fetchInventoryBasics(5));
    expect(state()).toMatchObject({ status: "succeeded", suppliers: [] });
  });

  it("empty answers become empty lists", async () => {
    answer();
    inventoryApi.listCategories.mockResolvedValue(null);
    inventoryApi.listSuppliers.mockResolvedValue({});
    await store.dispatch(inventorySlice.fetchInventoryBasics(5));
    expect(state()).toMatchObject({ categories: [], suppliers: [] });
  });

  it("any other failure is reported, with the page's own wording if the server gave none", async () => {
    inventoryApi.getInventorySummary.mockRejectedValue(new Error("down"));
    inventoryApi.listWarehouses.mockResolvedValue([]);
    inventoryApi.listCategories.mockResolvedValue([]);
    inventoryApi.listSuppliers.mockResolvedValue({ items: [] });
    await store.dispatch(inventorySlice.fetchInventoryBasics(5));
    expect(state()).toMatchObject({ status: "failed", error: "down" });
  });

  it("switching unit clears the old unit's figures and warehouses while the new ones load; reloading the same unit keeps them", async () => {
    answer();
    await store.dispatch(inventorySlice.fetchInventoryBasics(5));
    inventoryApi.getInventorySummary.mockReturnValue(new Promise(() => {}));
    store.dispatch(inventorySlice.fetchInventoryBasics(5));
    expect(state()).toMatchObject({ summary: { skus: 10 }, warehouses: [{ id: 1 }], status: "loading" });
    store.dispatch(inventorySlice.fetchInventoryBasics(6));
    expect(state()).toMatchObject({ summary: null, warehouses: [] });
  });

  it("refreshing just the summary", async () => {
    inventoryApi.getInventorySummary.mockResolvedValue({ skus: 99 });
    await store.dispatch(inventorySlice.refreshSummary(5));
    expect(state().summary).toEqual({ skus: 99 });
  });

  it("small changes made on the page are reflected without a reload", () => {
    store.dispatch(inventorySlice.warehousesChanged([{ id: 7 }]));
    expect(state().warehouses).toEqual([{ id: 7 }]);
    store.dispatch(inventorySlice.warehousesChanged(null));
    expect(state().warehouses).toEqual([]);

    store.dispatch(inventorySlice.categoryAdded({ id: 1 }));
    store.dispatch(inventorySlice.categoryAdded({}));
    store.dispatch(inventorySlice.categoryAdded(null));
    expect(state().categories).toEqual([{ id: 1 }]);

    store.dispatch(inventorySlice.supplierSaved({ id: 1, name: "a" }));
    store.dispatch(inventorySlice.supplierSaved({ id: 2, name: "b" }));
    store.dispatch(inventorySlice.supplierSaved({ id: 1, name: "a2" }));
    store.dispatch(inventorySlice.supplierSaved({ name: "no id" }));
    expect(state().suppliers).toEqual([{ id: 1, name: "a2" }, { id: 2, name: "b" }]);
  });

  it("sign-out forgets everything", async () => {
    answer();
    await store.dispatch(inventorySlice.fetchInventoryBasics(5));
    store.dispatch(logout());
    expect(state()).toEqual(inventory(undefined, INIT));
  });
});

describe("collaboration (requests between people)", () => {
  let store;
  const state = () => store.getState().collaboration;
  const req = (id, extra = {}) => ({ id, opportunityId: 10, title: `R${id}`, ...extra });
  beforeEach(() => {
    store = configureStore({ reducer: { collaboration } });
  });

  it("the two lists load separately, with their totals, asking for scope and 200 rows by default", async () => {
    collabApi.listRequests.mockResolvedValueOnce({ items: [req(1)], total: 1 }).mockResolvedValueOnce({ items: [req(2), req(3)], total: 2 });
    await store.dispatch(collab.fetchAssignedRequests({ status: "open" }));
    await store.dispatch(collab.fetchRaisedRequests());
    expect(collabApi.listRequests).toHaveBeenNthCalledWith(1, { scope: "assigned", pageSize: 200, status: "open" });
    expect(collabApi.listRequests).toHaveBeenNthCalledWith(2, { scope: "raised", pageSize: 200 });
    expect(state()).toMatchObject({ assignedTotal: 1, raisedTotal: 2, assignedStatus: "succeeded", raisedStatus: "succeeded" });
  });

  it.each([
    ["assigned", "fetchAssignedRequests", "assigned"],
    ["raised", "fetchRaisedRequests", "raised"],
  ])("%s list: an older answer arriving after a newer one is dropped, and an older failure is ignored", async (_label, thunkName, key) => {
    const slow = deferred();
    const slowFail = deferred();
    collabApi.listRequests.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [req(2)], total: 1 });
    const first = store.dispatch(collab[thunkName]({ status: "a" }));
    await store.dispatch(collab[thunkName]({ status: "b" }));
    slow.resolve({ items: [req(1)], total: 1 });
    await first;
    expect(state()[key].map((r) => r.id)).toEqual([2]);

    collabApi.listRequests.mockReturnValueOnce(slowFail.promise).mockResolvedValueOnce({ items: [req(3)], total: 1 });
    const third = store.dispatch(collab[thunkName]({ status: "c" }));
    await store.dispatch(collab[thunkName]({ status: "d" }));
    slowFail.reject(new Error("late"));
    await third;
    expect(state()[`${key}Status`]).toBe("succeeded");
    collabApi.listRequests.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(collab[thunkName]());
    expect(state()).toMatchObject({ [`${key}Status`]: "failed", [`${key}Error`]: "down" });
  });

  it("the tab counts come from both lists", async () => {
    collabApi.listRequests.mockImplementation(async ({ scope }) => ({ counts: { scope } }));
    await store.dispatch(collab.fetchRequestCounts(5));
    expect(state().counts).toEqual({ assigned: { scope: "assigned" }, raised: { scope: "raised" } });
    collabApi.listRequests.mockResolvedValue({});
    await store.dispatch(collab.fetchRequestCounts(5));
    expect(state().counts).toEqual({ assigned: null, raised: null });
  });

  it("one job's requests: switching job clears the old job's list at once; the answer for an older job is dropped", async () => {
    collabApi.listOpportunityRequests.mockResolvedValueOnce([req(1)]);
    await store.dispatch(collab.fetchOpportunityRequests("10"));
    expect(state()).toMatchObject({ oppId: 10, byOpp: [{ id: 1 }], byOppStatus: "succeeded" });

    const slow = deferred();
    collabApi.listOpportunityRequests.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([req(2, { opportunityId: 11 })]);
    const first = store.dispatch(collab.fetchOpportunityRequests(10));
    await store.dispatch(collab.fetchOpportunityRequests(11));
    expect(state().byOpp.map((r) => r.id)).toEqual([2]);
    slow.resolve([req(9)]);
    await first;
    expect(state()).toMatchObject({ oppId: 11, byOpp: [{ id: 2 }] });
  });

  it("one job's requests: a failure leaves an empty list and a reason; reloading the same job keeps the list while it loads", async () => {
    collabApi.listOpportunityRequests.mockResolvedValueOnce([req(1)]);
    await store.dispatch(collab.fetchOpportunityRequests(10));
    collabApi.listOpportunityRequests.mockReturnValueOnce(new Promise(() => {}));
    store.dispatch(collab.fetchOpportunityRequests(10));
    expect(state().byOpp).toHaveLength(1);
    collabApi.listOpportunityRequests.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(collab.fetchOpportunityRequests(10));
    expect(state()).toMatchObject({ byOpp: [], byOppStatus: "failed", byOppError: "down" });
  });

  it("opening a request: the newest answer wins; a failure is reported; selecting from a list shows it at once", async () => {
    const slow = deferred();
    collabApi.getRequest.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(req(2));
    const first = store.dispatch(collab.fetchRequest(1));
    await store.dispatch(collab.fetchRequest(2));
    slow.resolve(req(1));
    await first;
    expect(state().selected.id).toBe(2);

    const slowFail = deferred();
    collabApi.getRequest.mockReturnValueOnce(slowFail.promise).mockResolvedValueOnce(req(3));
    const third = store.dispatch(collab.fetchRequest(9));
    await store.dispatch(collab.fetchRequest(3));
    slowFail.reject(new Error("late"));
    await third;
    expect(state()).toMatchObject({ selectedStatus: "succeeded", selectedError: null });

    collabApi.getRequest.mockRejectedValueOnce(new Error("gone"));
    await store.dispatch(collab.fetchRequest(4));
    expect(state()).toMatchObject({ selectedStatus: "failed", selectedError: "gone" });

    store.dispatch(collab.selectRequest(req(5)));
    expect(state()).toMatchObject({ selected: { id: 5 }, selectedStatus: "succeeded", history: [] });
    store.dispatch(collab.clearSelectedRequest());
    expect(state()).toMatchObject({ selected: null, selectedStatus: "idle", selectedError: null });
    store.dispatch(collab.selectRequest(null));
    expect(state().selectedStatus).toBe("idle");
  });

  it("history loads for the open request, and a failure empties it", async () => {
    collabApi.listRequestHistory.mockResolvedValueOnce([{ id: 1 }]);
    const pending = store.dispatch(collab.fetchRequestHistory(5));
    expect(state().historyStatus).toBe("loading");
    await pending;
    expect(state()).toMatchObject({ historyStatus: "succeeded", history: [{ id: 1 }] });
    collabApi.listRequestHistory.mockResolvedValueOnce(null);
    await store.dispatch(collab.fetchRequestHistory(5));
    expect(state().history).toEqual([]);
    collabApi.listRequestHistory.mockResolvedValueOnce([{ id: 1 }]);
    await store.dispatch(collab.fetchRequestHistory(5));
    collabApi.listRequestHistory.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(collab.fetchRequestHistory(5));
    expect(state()).toMatchObject({ historyStatus: "failed", history: [] });
  });

  it("a new request goes to the top of 'raised' and, if it is for the job on screen, that job's list; never twice", async () => {
    collabApi.listOpportunityRequests.mockResolvedValue([req(1)]);
    await store.dispatch(collab.fetchOpportunityRequests(10));
    collabApi.createRequest.mockResolvedValue(req(2));
    await store.dispatch(collab.createRequest({ opportunityId: 10, body: {} }));
    expect(collabApi.createRequest).toHaveBeenCalledWith(10, {});
    expect(state().raised.map((r) => r.id)).toEqual([2]);
    expect(state().byOpp.map((r) => r.id)).toEqual([2, 1]);
    await store.dispatch(collab.createRequest({ opportunityId: 10, body: {} }));
    expect(state().raised).toHaveLength(1);
    expect(state().byOpp).toHaveLength(2);

    collabApi.createRequest.mockResolvedValue(req(3, { opportunityId: 77 }));
    await store.dispatch(collab.createRequest({ opportunityId: 77, body: {} }));
    expect(state().raised.map((r) => r.id)).toEqual([3, 2]);
    expect(state().byOpp.map((r) => r.id)).toEqual([2, 1]); // a different job's list is left alone

    collabApi.createRequest.mockResolvedValue({});
    await store.dispatch(collab.createRequest({ opportunityId: 10, body: {} }));
    expect(state().raised).toHaveLength(2);
  });

  it("any change to a request shows everywhere it appears: the lists, the job's list, the one selected and the one open", async () => {
    collabApi.listRequests.mockResolvedValueOnce({ items: [req(1)], total: 1 }).mockResolvedValueOnce({ items: [req(1)], total: 1 });
    await store.dispatch(collab.fetchAssignedRequests());
    await store.dispatch(collab.fetchRaisedRequests());
    collabApi.listOpportunityRequests.mockResolvedValue([req(1)]);
    await store.dispatch(collab.fetchOpportunityRequests(10));
    store.dispatch(collab.selectRequest(req(1)));
    store.dispatch(collab.openRequest(req(1)));

    const changes = [
      ["updateRequest", collab.updateRequest, { id: 1, body: {} }],
      ["submitResponse", collab.submitResponse, { id: 1, body: {} }],
      ["decideResponse", collab.decideResponse, { id: 1, body: {} }],
      ["addProgress", collab.addProgress, { id: 1, body: {} }],
      ["saveSiteVisitTask", collab.saveSiteVisitTask, { id: 1, body: {} }],
      ["deleteSiteVisitPhoto", collab.deleteSiteVisitPhoto, { id: 1, photoId: 2 }],
      ["cancelRequest", collab.cancelRequest, { id: 1, body: {} }],
      ["fileAttachmentOnOpportunity", collab.fileAttachmentOnOpportunity, { id: 1, body: {} }],
    ];
    for (const [name, thunk, arg] of changes) {
      collabApi[name].mockResolvedValue(req(1, { title: name }));
      await store.dispatch(thunk(arg));
      expect([state().assigned[0].title, state().raised[0].title, state().byOpp[0].title, state().selected.title, state().open.title]).toEqual(Array(5).fill(name));
    }
    collabApi.uploadRequestAttachment.mockResolvedValue({ request: req(1, { title: "uploaded" }) }); // the upload hands the request back inside
    await store.dispatch(collab.uploadRequestAttachment({ id: 1, category: "photo", file: "f", documentKey: "k" }));
    expect(collabApi.uploadRequestAttachment).toHaveBeenCalledWith(1, "photo", "f", "k");
    expect(state().open.title).toBe("uploaded");
  });

  it("a change for a request nobody holds, or with no id, adds nothing", async () => {
    collabApi.updateRequest.mockResolvedValue(req(99));
    await store.dispatch(collab.updateRequest({ id: 99, body: {} }));
    collabApi.updateRequest.mockResolvedValue({});
    await store.dispatch(collab.updateRequest({ id: 99, body: {} }));
    collabApi.uploadRequestAttachment.mockResolvedValue({});
    await store.dispatch(collab.uploadRequestAttachment({ id: 99, category: "x", file: "f" }));
    expect(state()).toMatchObject({ assigned: [], raised: [], byOpp: [], selected: null, open: null });
  });

  it("opening and closing the request view: closing another request's view leaves it open", () => {
    store.dispatch(collab.openRequest(req(1)));
    store.dispatch(collab.closeRequest(2));
    expect(state().open.id).toBe(1);
    store.dispatch(collab.closeRequest(1));
    expect(state().open).toBeNull();
    store.dispatch(collab.openRequest());
    expect(state().open).toBeNull();
  });

  it("sign-out forgets everything", async () => {
    store.dispatch(collab.openRequest(req(1)));
    store.dispatch(logout());
    expect(state()).toEqual(collaboration(undefined, INIT));
  });
});

describe("employees (accounts)", () => {
  let store;
  const state = () => store.getState().employee;
  const user = (id, name) => ({ id, name });
  beforeEach(() => {
    store = configureStore({ reducer: { employee } });
  });

  it("loads one page (25 rows unless told otherwise) with the total and how many active admins there are", async () => {
    usersApi.listUsers.mockResolvedValue({ items: [user(1, "Ann")], total: 40, activeAdmins: 2 });
    await store.dispatch(employeeSlice.fetchUsers({ search: "a" }));
    expect(usersApi.listUsers).toHaveBeenCalledWith({ pageSize: 25, search: "a" });
    expect(state()).toMatchObject({ status: "succeeded", total: 40, activeAdmins: 2, query: { search: "a" } });
    usersApi.listUsers.mockResolvedValue({ items: [], total: 0 });
    await store.dispatch(employeeSlice.fetchUsers());
    expect(state().activeAdmins).toBe(0);
  });

  it("an older answer arriving after a newer one is thrown away; so is an older failure", async () => {
    const slow = deferred();
    const slowFail = deferred();
    usersApi.listUsers.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [user(2, "Bob")], total: 1 });
    const first = store.dispatch(employeeSlice.fetchUsers({ search: "a" }));
    await store.dispatch(employeeSlice.fetchUsers({ search: "ab" }));
    slow.resolve({ items: [user(1, "Ann")], total: 1 });
    await first;
    expect(state().items.map((u) => u.id)).toEqual([2]);
    expect(state().query).toEqual({ search: "ab" });

    usersApi.listUsers.mockReturnValueOnce(slowFail.promise).mockResolvedValueOnce({ items: [user(3, "Cy")], total: 1 });
    const third = store.dispatch(employeeSlice.fetchUsers({ search: "c" }));
    await store.dispatch(employeeSlice.fetchUsers({ search: "cy" }));
    slowFail.reject(new Error("late"));
    await third;
    expect(state()).toMatchObject({ status: "succeeded", error: null });
    expect(state().items.map((u) => u.id)).toEqual([3]);
  });

  it("a failed load empties the table and says why (so no stale rows are mistaken for the answer)", async () => {
    usersApi.listUsers.mockResolvedValueOnce({ items: [user(1, "Ann")], total: 1 });
    await store.dispatch(employeeSlice.fetchUsers({}));
    usersApi.listUsers.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(employeeSlice.fetchUsers({ search: "x" }));
    expect(state()).toMatchObject({ status: "failed", error: "down", items: [], total: 0, query: { search: "x" } });
  });

  it("new and edited accounts are placed by name; a new one raises the total", async () => {
    usersApi.listUsers.mockResolvedValue({ items: [user(1, "Bob")], total: 1 });
    await store.dispatch(employeeSlice.fetchUsers({}));
    usersApi.createUser.mockResolvedValue(user(2, "Ann"));
    await store.dispatch(employeeSlice.createUser({ name: "Ann" }));
    expect(state().items.map((u) => u.name)).toEqual(["Ann", "Bob"]);
    expect(state().total).toBe(2);
    usersApi.updateUser.mockResolvedValue(user(2, "Zed"));
    await store.dispatch(employeeSlice.updateUser({ id: 2, body: { name: "Zed" } }));
    expect(state().items.map((u) => u.name)).toEqual(["Bob", "Zed"]);
    expect(state().total).toBe(2);
    expect(usersApi.resetUserPassword).not.toHaveBeenCalled();
  });

  it("an edit that includes a new password also resets it; if the reset fails the whole edit is reported as failed", async () => {
    usersApi.updateUser.mockResolvedValue(user(1, "Ann"));
    usersApi.resetUserPassword.mockResolvedValue();
    await store.dispatch(employeeSlice.updateUser({ id: 1, body: {}, password: "New-pass-1" }));
    expect(usersApi.resetUserPassword).toHaveBeenCalledWith(1, "New-pass-1");
    usersApi.resetUserPassword.mockRejectedValue(new Error("too weak"));
    const result = await store.dispatch(employeeSlice.updateUser({ id: 1, body: {}, password: "x" }));
    expect(result.payload).toBe("too weak");
  });

  it("deleting removes the row and lowers the total (never below zero)", async () => {
    usersApi.listUsers.mockResolvedValue({ items: [user(1, "Ann"), user(2, "Bob")], total: 2 });
    await store.dispatch(employeeSlice.fetchUsers({}));
    usersApi.deleteUser.mockResolvedValue();
    await store.dispatch(employeeSlice.deleteUser(1));
    expect(state().items.map((u) => u.id)).toEqual([2]);
    expect(state().total).toBe(1);
    await store.dispatch(employeeSlice.deleteUser(2));
    await store.dispatch(employeeSlice.deleteUser(3));
    expect(state().total).toBe(0);
  });

  describe("the people directory (for pickers)", () => {
    it("loads for a unit; asking again for the unit already loading does not ask twice", async () => {
      const d = deferred();
      usersApi.listDirectory.mockReturnValue(d.promise);
      const a = store.dispatch(employeeSlice.fetchDirectory(5));
      const b = await store.dispatch(employeeSlice.fetchDirectory(5));
      expect(b.meta.condition).toBe(true);
      expect(usersApi.listDirectory).toHaveBeenCalledTimes(1);
      expect(state().directory).toMatchObject({ status: "loading", unitId: 5 });
      d.resolve([{ id: 1 }]);
      await a;
      expect(state().directory).toMatchObject({ status: "succeeded", unitId: 5, items: [{ id: 1 }] });
    });

    it("another unit is a different question", async () => {
      usersApi.listDirectory.mockReturnValue(new Promise(() => {}));
      store.dispatch(employeeSlice.fetchDirectory(5));
      store.dispatch(employeeSlice.fetchDirectory(6));
      expect(usersApi.listDirectory).toHaveBeenCalledTimes(2);
    });

    it("a failure is reported against the unit asked for", async () => {
      usersApi.listDirectory.mockRejectedValue(new Error("down"));
      await store.dispatch(employeeSlice.fetchDirectory(5));
      expect(state().directory).toMatchObject({ status: "failed", error: "down", unitId: 5 });
    });

    it("adding, editing or removing an account makes the directory reload next time it is needed", async () => {
      usersApi.listDirectory.mockResolvedValue([{ id: 1 }]);
      usersApi.createUser.mockResolvedValue(user(2, "Ann"));
      usersApi.updateUser.mockResolvedValue(user(2, "Ann"));
      usersApi.deleteUser.mockResolvedValue();
      for (const act of [() => employeeSlice.createUser({}), () => employeeSlice.updateUser({ id: 2, body: {} }), () => employeeSlice.deleteUser(2)]) {
        await store.dispatch(employeeSlice.fetchDirectory(5));
        expect(state().directory.status).toBe("succeeded");
        await store.dispatch(act());
        expect(state().directory).toEqual({ items: [], unitId: null, status: "idle", error: null });
      }
    });
  });

  it("sign-out forgets everything", async () => {
    usersApi.listUsers.mockResolvedValue({ items: [user(1, "Ann")], total: 1 });
    await store.dispatch(employeeSlice.fetchUsers({}));
    store.dispatch(logout());
    expect(state()).toEqual(employee(undefined, INIT));
  });
});
