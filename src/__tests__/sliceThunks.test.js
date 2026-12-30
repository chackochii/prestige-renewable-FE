// Every thunk of every slice, run against a mocked API: the same contract for all of them.
//  - the API fails       → the thunk ends "rejected" with the server's message (never throws, never leaks an axios object),
//                          and the slice is left in a state a screen can show (failed, not stuck on "loading");
//  - the API answers     → the thunk ends "fulfilled" and asked the API (it did not quietly stop calling it).
// The slices' own rules are in the other test files; this one is the safety net across all of them.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/api/aiSkillsApi");
vi.mock("@/services/api/approvalsApi");
vi.mock("@/services/api/authApi");
vi.mock("@/services/api/businessUnitsApi");
vi.mock("@/services/api/collaborationApi");
vi.mock("@/services/api/dnspNetworksApi");
vi.mock("@/services/api/energyProposalsApi");
vi.mock("@/services/api/inventoryApi");
vi.mock("@/services/api/invoicingApi");
vi.mock("@/services/api/leadsApi");
vi.mock("@/services/api/marketingApi");
vi.mock("@/services/api/notificationsApi");
vi.mock("@/services/api/pagesApi");
vi.mock("@/services/api/procurementApi");
vi.mock("@/services/api/referrersApi");
vi.mock("@/services/api/rolesApi");
vi.mock("@/services/api/usersApi");

const fakeStorage = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
  };
};

const API_MODULES = [
  "aiSkillsApi", "approvalsApi", "authApi", "businessUnitsApi", "collaborationApi", "dnspNetworksApi", "energyProposalsApi", "inventoryApi",
  "invoicingApi", "leadsApi", "marketingApi", "notificationsApi", "pagesApi", "procurementApi", "referrersApi", "rolesApi", "usersApi",
];
const SLICES = [
  "aiSkills", "approvals", "auth", "businessUnits", "collaboration", "dnspNetworks", "employee", "energyProposals", "inbox", "inventory",
  "invoicing", "leads", "marketing", "pages", "priceList", "procurement", "referrals", "roles",
];

// One argument that suits every thunk: thunks that take an id read `id`, ones that take { id, body } read both, and the API is a mock.
const ARG = {
  id: 1, itemId: 2, costId: 3, versionId: 4, unitId: 5, userId: 6, roleId: 7, code: "CODE", name: "Name", body: { name: "x" }, params: {}, data: {},
  category: "photo", file: new Blob(["x"]), email: "a@example.com", password: "Pass-word-1", view: "jobs", status: "open", role: "salesperson",
  setupToken: "t", newPassword: "New-pass-1", opportunityId: 1, businessUnitId: 5, permissions: [], items: [],
};
// What a successful API answers with: an object (with items) that also behaves as a list, so any thunk can read what it expects.
const ANSWER = () => Object.assign([], { items: [], total: 0, page: 1, pageSize: 20, id: 1, unread: 0, opportunityId: 1, record: {}, token: "tok", user: { id: 1 } });

let modules = {}; // slice name → module
let apis = {}; // api name → module
let reducer; // the real root reducer map
let configureStore;

const thunksOf = (mod) => Object.entries(mod).filter(([, v]) => typeof v === "function" && v.pending && v.fulfilled && v.rejected);
const apiFns = () => Object.values(apis).flatMap((m) => Object.values(m).filter((v) => typeof v === "function" && "mock" in v));
// What a screen shows: the payload is the message itself (or { message, status }); an Error object is not plain data and must never get into the store.
const messageOf = (action) => {
  const p = action.payload;
  if (typeof p === "string") return p;
  if (p && typeof p === "object" && !(p instanceof Error) && Object.getPrototypeOf(p) === Object.prototype) return p.message;
  return undefined;
};

beforeAll(async () => {
  vi.stubGlobal("localStorage", fakeStorage());
  vi.stubGlobal("sessionStorage", fakeStorage());
  ({ configureStore } = await import("@reduxjs/toolkit"));
  ({ reducer } = await import("@/store"));
  for (const name of SLICES) modules[name] = await import(`@/slices/${name}Slice.js`);
  for (const name of API_MODULES) apis[name] = await import(`@/services/api/${name}.js`);
});

beforeEach(() => {
  vi.clearAllMocks();
});

const freshStore = () => configureStore({ reducer });

describe("every thunk, when the API fails", () => {
  it("covers all the slices (a new slice has to be added to this list)", () => {
    expect(Object.keys(modules).sort()).toEqual(SLICES.slice().sort());
    const total = SLICES.reduce((n, name) => n + thunksOf(modules[name]).length, 0);
    expect(total).toBeGreaterThan(100);
  });

  it("each one ends rejected with the server's message and leaves no slice stuck loading", async () => {
    const problems = [];
    for (const name of SLICES) {
      for (const [thunkName, thunk] of thunksOf(modules[name])) {
        for (const fn of apiFns()) fn.mockReset().mockRejectedValue(Object.assign(new Error("boom"), { status: 500 }));
        const store = freshStore();
        let result;
        try {
          result = await store.dispatch(thunk(ARG));
        } catch (err) {
          problems.push(`${name}.${thunkName} threw instead of rejecting: ${err.message}`);
          continue;
        }
        if (result.type !== thunk.rejected.type) {
          // A thunk can stop before it calls the API when its own guard says so (a request already running); that is not a failure.
          if (result.meta?.condition) continue;
          problems.push(`${name}.${thunkName} ended ${result.type.split("/").pop()} though the API failed`);
          continue;
        }
        if (messageOf(result) !== "boom") problems.push(`${name}.${thunkName} rejected with ${JSON.stringify(result.payload ?? result.error?.message)} instead of the server's message`);
        const state = store.getState()[name];
        const stuck = JSON.stringify(state).includes('"loading"');
        if (stuck) problems.push(`${name}.${thunkName} left the slice on "loading" after it failed`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("every thunk, when the API answers", () => {
  it("each one ends fulfilled and did ask the API", async () => {
    const problems = [];
    for (const name of SLICES) {
      for (const [thunkName, thunk] of thunksOf(modules[name])) {
        for (const fn of apiFns()) fn.mockReset().mockResolvedValue(ANSWER());
        const store = freshStore();
        let result;
        try {
          result = await store.dispatch(thunk(ARG));
        } catch (err) {
          problems.push(`${name}.${thunkName} threw: ${err.message}`);
          continue;
        }
        if (result.type !== thunk.fulfilled.type) {
          if (result.meta?.condition) continue;
          problems.push(`${name}.${thunkName} ended ${result.type.split("/").pop()} (${messageOf(result) ?? result.error?.message ?? ""})`);
          continue;
        }
        if (!apiFns().some((fn) => fn.mock.calls.length > 0) && !["auth.logoutNow"].includes(`${name}.${thunkName}`)) problems.push(`${name}.${thunkName} did not call the API`);
      }
    }
    expect(problems).toEqual([]);
  });
});
