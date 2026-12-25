import { describe, expect, it } from "vitest";
import reducer, { fetchNotifications, markAllNotificationsRead, markNotificationRead, notificationReceived } from "@/slices/inboxSlice";

const run = (...actions) => actions.reduce((state, action) => reducer(state, action), undefined);
const note = (id, extra = {}) => ({ id, title: `n${id}`, priority: "medium", event: "x", read: false, ...extra });
const page = (items, total, query) => fetchNotifications.fulfilled({ items, total, unread: items.length, page: query.page, pageSize: query.pageSize, query }, "r", query);

describe("notifications inbox paging", () => {
  it("a live notice joins the first page and pushes the oldest off it", () => {
    const query = { page: 1, pageSize: 3 };
    const state = run(fetchNotifications.pending("r", query), page([note(3), note(2), note(1)], 9, query), notificationReceived(note(4)));
    expect(state.items.map((n) => n.id)).toEqual([4, 3, 2]);
    expect(state.total).toBe(10);
  });

  it("on a later page the count moves and the rows stay put", () => {
    const query = { page: 2, pageSize: 3 };
    const state = run(fetchNotifications.pending("r", query), page([note(3), note(2), note(1)], 9, query), notificationReceived(note(4)));
    expect(state.items.map((n) => n.id)).toEqual([3, 2, 1]);
    expect(state.total).toBe(10);
    expect(state.unread).toBe(4);
  });

  it("a notice that does not fit the filter only moves the unread count", () => {
    const query = { priority: "high", page: 1, pageSize: 3 };
    const state = run(fetchNotifications.pending("r", query), page([], 0, query), notificationReceived(note(4, { priority: "low" })));
    expect(state.items).toEqual([]);
    expect(state.total).toBe(0);
  });

  it("reading a notice in the unread-only list takes it out and the total down", () => {
    const query = { unread: 1, page: 1, pageSize: 3 };
    const state = run(fetchNotifications.pending("r", query), page([note(2), note(1)], 7, query), markNotificationRead.fulfilled(note(2, { read: true }), "r", 2));
    expect(state.items.map((n) => n.id)).toEqual([1]);
    expect(state.total).toBe(6);
  });

  it("marking all read empties the unread-only list", () => {
    const query = { unread: 1, page: 1, pageSize: 3 };
    const state = run(fetchNotifications.pending("r", query), page([note(2), note(1)], 7, query), markAllNotificationsRead.fulfilled(undefined, "r"));
    expect(state.items).toEqual([]);
    expect(state.total).toBe(0);
  });
});
