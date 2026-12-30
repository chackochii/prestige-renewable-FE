import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The store hands two handlers to the API client; keep them so the tests can fire them the way the client would.
const handlers = {};
vi.mock("@/services/api/client", async (importOriginal) => ({
  ...(await importOriginal()),
  setUnauthorizedHandler: (fn) => {
    handlers.unauthorized = fn;
  },
  setForbiddenHandler: (fn) => {
    handlers.forbidden = fn;
  },
}));
vi.mock("@/services/api/authApi", () => ({ login: vi.fn(), me: vi.fn(), setFirstPassword: vi.fn() }));

const fakeStorage = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
};
// A token the app can read the expiry of (it never checks the signature).
const tokenFor = (exp = Math.floor(Date.now() / 1000) + 3600) => `${btoa("{}")}.${btoa(JSON.stringify({ exp }))}.sig`;

let mod; // { store, makeStore, reducer }
let auth; // the auth slice module
let authApi;

beforeAll(async () => {
  vi.stubGlobal("localStorage", fakeStorage());
  vi.stubGlobal("sessionStorage", fakeStorage());
  mod = await import("@/store");
  auth = await import("@/slices/authSlice");
  authApi = await import("@/services/api/authApi");
});

const INIT = { type: "@@test/init" };
const initialOf = (key) => mod.reducer[key](undefined, INIT);

describe("the store", () => {
  it("mounts every slice the app reads, and nothing it does not", () => {
    expect(Object.keys(mod.reducer).sort()).toEqual(
      [
        "aiSkills", "approvals", "auth", "businessUnits", "collaboration", "dnspNetworks", "employee", "energyProposals", "inbox",
        "inventory", "invoicing", "leads", "marketing", "notifications", "pages", "priceList", "procurement", "referrals", "roles",
      ].sort(),
    );
    expect(Object.keys(mod.store.getState()).sort()).toEqual(Object.keys(mod.reducer).sort());
  });

  it("starts every slice as plain data (nothing a store cannot keep, so no serialisation warnings)", () => {
    for (const key of Object.keys(mod.reducer)) {
      const state = initialOf(key);
      expect(JSON.parse(JSON.stringify(state)), key).toEqual(state);
    }
  });

  it("makeStore gives independent stores", () => {
    const a = mod.makeStore();
    const b = mod.makeStore();
    a.dispatch({ type: "notifications/pushToast", payload: { id: "t1", message: "hi", tone: "success", leaving: false } });
    expect(a.getState().notifications.toasts).toHaveLength(1);
    expect(b.getState().notifications.toasts).toHaveLength(0);
  });
});

describe("signing out", () => {
  // Toasts are the screen's own, short-lived messages and the auth slice keeps the session notice; every other slice holds
  // somebody's records and must be emptied so the next person to sign in on this tab never sees them.
  const KEEPS = ["auth", "notifications"];

  it("empties every slice that holds records", () => {
    for (const key of Object.keys(mod.reducer).filter((k) => !KEEPS.includes(k))) {
      const empty = initialOf(key);
      const dirty = { ...empty, __leftover: "someone else's data" };
      expect(mod.reducer[key](dirty, auth.logout()), `${key} must reset on logout`).toEqual(empty);
    }
  });

  it("also empties the slices after real use (leads and invoicing, the two that hold the most)", async () => {
    const s = mod.makeStore();
    s.dispatch({ type: "leads/fetchAll/pending", meta: { requestId: "r1", arg: {} } });
    s.dispatch({ type: "leads/fetchAll/fulfilled", meta: { requestId: "r1", arg: {} }, payload: { items: [{ id: 1, stage: 1 }], total: 1, page: 1, pageSize: 200, query: {}, append: false } });
    const { fetchSummary } = await import("@/slices/invoicingSlice");
    s.dispatch(fetchSummary.fulfilled({ totals: { owedInc: 9 } }, "req-1", 7));
    expect(s.getState().leads.items).toHaveLength(1);
    expect(s.getState().invoicing.summary).not.toBeNull();
    s.dispatch(auth.logout());
    expect(s.getState().leads).toEqual(initialOf("leads"));
    expect(s.getState().invoicing).toEqual(initialOf("invoicing"));
  });

  it("the session ends: no user, no token, the reason kept for the sign-in page", () => {
    const s = mod.makeStore();
    s.dispatch(auth.adoptSession({ token: tokenFor(), user: { id: 3, name: "Pat" } }));
    expect(s.getState().auth.user.id).toBe(3);
    s.dispatch(auth.logout({ notice: auth.SESSION_NOTICES.EXPIRED }));
    expect(s.getState().auth).toMatchObject({ user: null, token: null, notice: "expired", initialized: true });
  });
});

describe("the handlers the store gives the API client", () => {
  const signIn = () => mod.store.dispatch(auth.adoptSession({ token: tokenFor(), user: { id: 1, name: "Pat" } }));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T10:00:00Z"));
    authApi.me.mockReset();
    authApi.me.mockResolvedValue({ id: 1, name: "Pat", permissions: ["leads.read"] });
    mod.store.dispatch(auth.logout());
  });
  afterEach(() => vi.useRealTimers());

  it("an expired session signs the person out with the 'expired' notice", () => {
    signIn();
    handlers.unauthorized({ reason: "expired" });
    expect(mod.store.getState().auth).toMatchObject({ token: null, notice: "expired" });
  });

  it("any other refusal signs them out with the 'unauthorized' notice", () => {
    signIn();
    handlers.unauthorized({});
    expect(mod.store.getState().auth.notice).toBe("unauthorized");
  });

  it("a refusal while nobody is signed in changes nothing", () => {
    mod.store.dispatch(auth.clearSessionNotice());
    handlers.unauthorized({ reason: "expired" });
    expect(mod.store.getState().auth.notice).toBeNull();
  });

  it("a 403 refreshes the person's permissions, but at most once every five seconds", async () => {
    signIn();
    handlers.forbidden();
    handlers.forbidden();
    handlers.forbidden();
    await vi.advanceTimersByTimeAsync(0);
    expect(authApi.me).toHaveBeenCalledTimes(1);
    expect(mod.store.getState().auth.user.permissions).toEqual(["leads.read"]);
    vi.setSystemTime(new Date("2027-01-01T10:00:06Z"));
    handlers.forbidden();
    await vi.advanceTimersByTimeAsync(0);
    expect(authApi.me).toHaveBeenCalledTimes(2);
  });

  it("a 403 with nobody signed in asks for nothing", async () => {
    vi.setSystemTime(new Date("2027-01-01T11:00:00Z"));
    handlers.forbidden();
    await vi.advanceTimersByTimeAsync(0);
    expect(authApi.me).not.toHaveBeenCalled();
  });
});
