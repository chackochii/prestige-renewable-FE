import { beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";

vi.mock("@/services/api/businessUnitsApi");
vi.mock("@/services/api/pagesApi");
vi.mock("@/services/api/rolesApi");
vi.mock("@/services/api/dnspNetworksApi");
vi.mock("@/services/api/marketingApi");
vi.mock("@/services/api/aiSkillsApi");
vi.mock("@/services/api/energyProposalsApi");
vi.mock("@/services/api/referrersApi");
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
vi.stubGlobal("localStorage", fakeStorage());
vi.stubGlobal("sessionStorage", fakeStorage());

import * as buApi from "@/services/api/businessUnitsApi";
import * as pagesApi from "@/services/api/pagesApi";
import * as rolesApi from "@/services/api/rolesApi";
import * as dnspApi from "@/services/api/dnspNetworksApi";
import * as marketingApi from "@/services/api/marketingApi";
import * as skillsApi from "@/services/api/aiSkillsApi";
import * as proposalsApi from "@/services/api/energyProposalsApi";
import * as referrersApi from "@/services/api/referrersApi";
import businessUnits, * as bu from "@/slices/businessUnitsSlice";
import pages, * as pagesSlice from "@/slices/pagesSlice";
import roles, * as rolesSlice from "@/slices/rolesSlice";
import notifications, * as toasts from "@/slices/notificationsSlice";
import dnsp, * as dnspSlice from "@/slices/dnspNetworksSlice";
import marketing, * as marketingSlice from "@/slices/marketingSlice";
import aiSkills, * as skills from "@/slices/aiSkillsSlice";
import energyProposals, * as proposals from "@/slices/energyProposalsSlice";
import referrals, * as referralsSlice from "@/slices/referralsSlice";
import { loadUnitChoice } from "@/services/api/tokenStore";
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

let userId;
const makeStore = (reducers) =>
  configureStore({
    reducer: { auth: (state = { user: userId ? { id: userId } : null }) => state, ...reducers },
  });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  userId = 5;
});

describe("business units", () => {
  let store;
  const state = () => store.getState().businessUnits;
  const units = [
    { id: 1, code: "SYD", name: "Sydney" },
    { id: 2, code: "MEL", name: "Melbourne" },
  ];
  beforeEach(() => {
    store = makeStore({ businessUnits });
  });

  it("loads the units; with several and no earlier choice, none is picked for the person", async () => {
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state()).toMatchObject({ status: "succeeded", items: units, currentId: null });
  });

  it("a single unit is picked automatically", async () => {
    buApi.listBusinessUnits.mockResolvedValue([units[0]]);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state().currentId).toBe(1);
  });

  it("the unit this person chose last time comes back, but only if it still exists", async () => {
    store.dispatch(bu.setCurrentUnit(2, 5));
    store = makeStore({ businessUnits }); // a new visit
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state().currentId).toBe(2);

    store = makeStore({ businessUnits });
    buApi.listBusinessUnits.mockResolvedValue([units[0]]); // unit 2 has since been removed
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state().currentId).toBe(1);
  });

  it("a choice made by someone else on this browser is not used", async () => {
    store.dispatch(bu.setCurrentUnit(2, 99)); // person 99 chose it…
    store = makeStore({ businessUnits }); // …and now person 5 signs in
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state().currentId).toBeNull();
  });

  it("the unit in use is kept on reload, and dropped if it is gone", async () => {
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    store.dispatch(bu.setCurrentUnit(2));
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state().currentId).toBe(2);
    buApi.listBusinessUnits.mockResolvedValue([units[0], { id: 3, code: "BNE", name: "Brisbane" }]);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state().currentId).toBeNull();
  });

  it("choosing a unit remembers it for that person only when we know who they are", () => {
    store.dispatch(bu.setCurrentUnit(2, 5));
    expect(state().currentId).toBe(2);
    expect(loadUnitChoice(5)).toBe(2);
    store.dispatch(bu.setCurrentUnit(1)); // no person: this tab only
    expect(state().currentId).toBe(1);
    expect(loadUnitChoice(5)).toBe(2);
  });

  it("selectCurrentUnit gives the unit itself, or nothing", async () => {
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(bu.selectCurrentUnit(store.getState())).toBeNull();
    store.dispatch(bu.setCurrentUnit(2));
    expect(bu.selectCurrentUnit(store.getState())).toMatchObject({ code: "MEL" });
  });

  it("a failed load reports why", async () => {
    buApi.listBusinessUnits.mockRejectedValue(new Error("down"));
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state()).toMatchObject({ status: "failed", error: "down" });
  });

  it("load with nobody signed in still works (nothing remembered)", async () => {
    userId = null;
    store = makeStore({ businessUnits });
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    expect(state()).toMatchObject({ status: "succeeded", currentId: null });
  });

  it("create adds a unit in code order with no pages switched off; update merges into it; config merges too", async () => {
    buApi.listBusinessUnits.mockResolvedValue([units[1]]);
    await store.dispatch(bu.fetchBusinessUnits());
    buApi.createBusinessUnit.mockResolvedValue(units[0]);
    await store.dispatch(bu.createBusinessUnit({ name: "Sydney" }));
    expect(state().items.map((u) => u.code)).toEqual(["MEL", "SYD"]);
    expect(state().items[1].disabledPages).toEqual([]);

    buApi.updateBusinessUnit.mockResolvedValue({ id: 1, code: "SYD", name: "Sydney 2" });
    await store.dispatch(bu.updateBusinessUnit({ id: 1, body: {} }));
    expect(state().items[1]).toMatchObject({ name: "Sydney 2", disabledPages: [] }); // what it already had survives

    buApi.updateBusinessUnitConfig.mockResolvedValue({ id: 1, code: "SYD", disabledPages: ["marketing"] });
    await store.dispatch(bu.updateBusinessUnitConfig({ id: 1, body: {} }));
    expect(state().items[1]).toMatchObject({ name: "Sydney 2", disabledPages: ["marketing"] });
  });

  it("removing a unit drops it, and un-picks it if it was in use", async () => {
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    store.dispatch(bu.setCurrentUnit(2));
    buApi.deleteBusinessUnit.mockResolvedValue();
    await store.dispatch(bu.removeBusinessUnit(1));
    expect(state().currentId).toBe(2);
    await store.dispatch(bu.removeBusinessUnit(2));
    expect(state()).toMatchObject({ items: [], currentId: null });
  });

  it("signing out forgets everything", async () => {
    buApi.listBusinessUnits.mockResolvedValue(units);
    await store.dispatch(bu.fetchBusinessUnits());
    store.dispatch(logout());
    expect(state()).toEqual(businessUnits(undefined, INIT));
  });
});

describe("pages (the sidebar registry)", () => {
  let store;
  const state = () => store.getState().pages;
  beforeEach(() => {
    store = makeStore({ pages });
  });

  it("keeps them in menu order: sort order first, then code", async () => {
    pagesApi.listPages.mockResolvedValue([
      { code: "b", sortOrder: 2 },
      { code: "z", sortOrder: 1 },
      { code: "a", sortOrder: 2 },
    ]);
    await store.dispatch(pagesSlice.fetchPages());
    expect(state().items.map((p) => p.code)).toEqual(["z", "a", "b"]);
    expect(state().status).toBe("succeeded");
  });

  it("create, update (moving it) and remove keep the order and the list right", async () => {
    pagesApi.listPages.mockResolvedValue([{ code: "a", sortOrder: 1 }, { code: "b", sortOrder: 2 }]);
    await store.dispatch(pagesSlice.fetchPages());
    pagesApi.createPage.mockResolvedValue({ code: "c", sortOrder: 0 });
    await store.dispatch(pagesSlice.createPage({}));
    expect(state().items.map((p) => p.code)).toEqual(["c", "a", "b"]);

    pagesApi.updatePage.mockResolvedValue({ code: "c", sortOrder: 9 });
    await store.dispatch(pagesSlice.updatePage({ code: "c", body: {} }));
    expect(pagesApi.updatePage).toHaveBeenCalledWith("c", {});
    expect(state().items.map((p) => p.code)).toEqual(["a", "b", "c"]);

    pagesApi.deletePage.mockResolvedValue();
    await store.dispatch(pagesSlice.removePage("a"));
    expect(state().items.map((p) => p.code)).toEqual(["b", "c"]);
  });

  it("a failed load reports why; a failed removal changes nothing; sign-out empties it", async () => {
    pagesApi.listPages.mockRejectedValue(new Error("down"));
    await store.dispatch(pagesSlice.fetchPages());
    expect(state()).toMatchObject({ status: "failed", error: "down" });
    pagesApi.listPages.mockResolvedValue([{ code: "a", sortOrder: 1 }]);
    await store.dispatch(pagesSlice.fetchPages());
    pagesApi.deletePage.mockRejectedValue(new Error("in use"));
    await store.dispatch(pagesSlice.removePage("a"));
    expect(state().items).toHaveLength(1);
    store.dispatch(logout());
    expect(state()).toEqual(pages(undefined, INIT));
  });
});

describe("roles and permissions", () => {
  let store;
  const state = () => store.getState().roles;
  beforeEach(() => {
    store = makeStore({ roles });
  });

  it("loads roles in the server's order; create/update/set-permissions replace in place and sort by code", async () => {
    rolesApi.listRoles.mockResolvedValue([{ code: "SAL", isActive: true }, { code: "ADM", isActive: true }]);
    await store.dispatch(rolesSlice.fetchRoles());
    expect(state().roles.map((r) => r.code)).toEqual(["SAL", "ADM"]);

    rolesApi.createRole.mockResolvedValue({ code: "EST", isActive: false });
    await store.dispatch(rolesSlice.createRole({}));
    expect(state().roles.map((r) => r.code)).toEqual(["ADM", "EST", "SAL"]);

    rolesApi.updateRole.mockResolvedValue({ code: "EST", isActive: true, name: "Estimator" });
    await store.dispatch(rolesSlice.updateRole({ code: "EST", body: {} }));
    expect(rolesApi.updateRole).toHaveBeenCalledWith("EST", {});
    expect(state().roles).toHaveLength(3);
    expect(state().roles[1]).toMatchObject({ name: "Estimator", isActive: true });

    rolesApi.setRolePermissions.mockResolvedValue({ code: "EST", isActive: true, permissions: ["leads.read"] });
    await store.dispatch(rolesSlice.setRolePermissions({ code: "EST", permissionCodes: ["leads.read"] }));
    expect(rolesApi.setRolePermissions).toHaveBeenCalledWith("EST", ["leads.read"]);
    expect(state().roles[1].permissions).toEqual(["leads.read"]);
  });

  it("selectActiveRoles leaves out the switched-off roles", async () => {
    rolesApi.listRoles.mockResolvedValue([{ code: "A", isActive: true }, { code: "B", isActive: false }]);
    await store.dispatch(rolesSlice.fetchRoles());
    expect(rolesSlice.selectActiveRoles(store.getState()).map((r) => r.code)).toEqual(["A"]);
  });

  it("removes a role", async () => {
    rolesApi.listRoles.mockResolvedValue([{ code: "A" }, { code: "B" }]);
    await store.dispatch(rolesSlice.fetchRoles());
    rolesApi.deleteRole.mockResolvedValue();
    await store.dispatch(rolesSlice.removeRole("A"));
    expect(state().roles.map((r) => r.code)).toEqual(["B"]);
  });

  it("keeps permissions grouped by category then code; remove works; failures are reported", async () => {
    rolesApi.listPermissions.mockResolvedValue([{ code: "z.1", category: "Z" }, { code: "a.2", category: "A" }]);
    const pending = store.dispatch(rolesSlice.fetchPermissions());
    expect(state().permissionsStatus).toBe("loading");
    await pending;
    rolesApi.createPermission.mockResolvedValue({ code: "a.1", category: "A" });
    await store.dispatch(rolesSlice.createPermission({}));
    rolesApi.createPermission.mockResolvedValue({ code: "n.1" }); // no category: sorts first
    await store.dispatch(rolesSlice.createPermission({}));
    expect(state().permissions.map((p) => p.code)).toEqual(["n.1", "a.1", "a.2", "z.1"]);
    rolesApi.deletePermission.mockResolvedValue();
    await store.dispatch(rolesSlice.removePermission("a.1"));
    expect(state().permissions.map((p) => p.code)).toEqual(["n.1", "a.2", "z.1"]);

    rolesApi.listPermissions.mockRejectedValue(new Error("down"));
    await store.dispatch(rolesSlice.fetchPermissions());
    expect(state()).toMatchObject({ permissionsStatus: "failed", error: "down" });
    rolesApi.listRoles.mockRejectedValue(new Error("down 2"));
    await store.dispatch(rolesSlice.fetchRoles());
    expect(state()).toMatchObject({ status: "failed", error: "down 2" });
  });

  it("sign-out forgets roles and permissions", async () => {
    rolesApi.listRoles.mockResolvedValue([{ code: "A" }]);
    await store.dispatch(rolesSlice.fetchRoles());
    store.dispatch(logout());
    expect(state()).toEqual(roles(undefined, INIT));
  });
});

describe("toasts", () => {
  it("push adds one with its own id (default tone success); two pushes never share an id", () => {
    let s = notifications(undefined, INIT);
    s = notifications(s, toasts.pushToast({ message: "Saved" }));
    s = notifications(s, toasts.pushToast({ message: "Oops", tone: "error" }));
    expect(s.toasts).toMatchObject([
      { message: "Saved", tone: "success", leaving: false },
      { message: "Oops", tone: "error", leaving: false },
    ]);
    expect(s.toasts[0].id).not.toBe(s.toasts[1].id);
  });

  it("dismissing goes in two steps (fade out, then gone); unknown ids are ignored; clear empties", () => {
    let s = notifications(undefined, toasts.pushToast({ message: "A" }));
    const { id } = s.toasts[0];
    s = notifications(s, toasts.startDismissToast(id));
    expect(s.toasts[0].leaving).toBe(true);
    s = notifications(s, toasts.startDismissToast("nope"));
    s = notifications(s, toasts.dismissToast("nope"));
    expect(s.toasts).toHaveLength(1);
    s = notifications(s, toasts.dismissToast(id));
    expect(s.toasts).toEqual([]);
    s = notifications(s, toasts.pushToast({ message: "B" }));
    s = notifications(s, toasts.clearToasts());
    expect(s.toasts).toEqual([]);
  });
});

describe("DNSP networks", () => {
  let store;
  const state = () => store.getState().dnspNetworks;
  beforeEach(() => {
    store = makeStore({ dnspNetworks: dnsp });
  });

  it("loads; create and update keep the order (sort order, then name); remove drops it", async () => {
    dnspApi.listDnspNetworks.mockResolvedValue([{ id: 1, name: "Ausgrid", sortOrder: 1 }]);
    await store.dispatch(dnspSlice.fetchDnspNetworks());
    expect(state().status).toBe("succeeded");
    dnspApi.createDnspNetwork.mockResolvedValue({ id: 2, name: "Endeavour", sortOrder: 1 });
    await store.dispatch(dnspSlice.createDnspNetwork({}));
    dnspApi.createDnspNetwork.mockResolvedValue({ id: 3, name: "Essential", sortOrder: 0 });
    await store.dispatch(dnspSlice.createDnspNetwork({}));
    expect(state().items.map((n) => n.name)).toEqual(["Essential", "Ausgrid", "Endeavour"]);

    dnspApi.updateDnspNetwork.mockResolvedValue({ id: 3, name: "Essential", sortOrder: 5 });
    await store.dispatch(dnspSlice.updateDnspNetwork({ id: 3, body: {} }));
    expect(dnspApi.updateDnspNetwork).toHaveBeenCalledWith(3, {});
    expect(state().items.map((n) => n.id)).toEqual([1, 2, 3]);

    dnspApi.deleteDnspNetwork.mockResolvedValue();
    await store.dispatch(dnspSlice.removeDnspNetwork(1));
    expect(state().items.map((n) => n.id)).toEqual([2, 3]);
  });

  it("a failed load reports why, and sign-out empties it", async () => {
    dnspApi.listDnspNetworks.mockRejectedValue(new Error("down"));
    await store.dispatch(dnspSlice.fetchDnspNetworks());
    expect(state()).toMatchObject({ status: "failed", error: "down" });
    store.dispatch(logout());
    expect(state()).toEqual(dnsp(undefined, INIT));
  });

  it("an empty answer is an empty list", async () => {
    dnspApi.listDnspNetworks.mockResolvedValue(null);
    await store.dispatch(dnspSlice.fetchDnspNetworks());
    expect(state().items).toEqual([]);
  });
});

describe("marketing", () => {
  let store;
  const state = () => store.getState().marketing;
  beforeEach(() => {
    store = makeStore({ marketing });
  });

  it("holds one page of campaigns with the counts and totals that go with it", async () => {
    marketingApi.listCampaigns.mockResolvedValue({ items: [{ id: 1 }], total: 40, counts: { all: 40 }, totals: { spend: 9 }, unapproved: [{ id: 3 }] });
    await store.dispatch(marketingSlice.fetchCampaigns({ page: 2 }));
    expect(marketingApi.listCampaigns).toHaveBeenCalledWith({ page: 2 });
    expect(state()).toMatchObject({ status: "succeeded", total: 40, counts: { all: 40 }, totals: { spend: 9 }, unapproved: [{ id: 3 }], query: { page: 2 } });
  });

  it("falls back sensibly when the server leaves figures out", async () => {
    marketingApi.listCampaigns.mockResolvedValue({ items: [{ id: 1 }, { id: 2 }] });
    await store.dispatch(marketingSlice.fetchCampaigns());
    expect(state()).toMatchObject({ total: 2, counts: null, totals: null, unapproved: [], query: null });
  });

  it("an older answer arriving after a newer one is thrown away (typing in the search box)", async () => {
    const slow = deferred();
    marketingApi.listCampaigns.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [{ id: 2 }], total: 1 });
    const first = store.dispatch(marketingSlice.fetchCampaigns({ search: "s" }));
    await store.dispatch(marketingSlice.fetchCampaigns({ search: "solar" }));
    slow.resolve({ items: [{ id: 1 }], total: 1 });
    await first;
    expect(state().items).toEqual([{ id: 2 }]);
    expect(state().query).toEqual({ search: "solar" });
  });

  it("an older failure after a newer success does not show an error", async () => {
    const slow = deferred();
    marketingApi.listCampaigns.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ items: [], total: 0 });
    const first = store.dispatch(marketingSlice.fetchCampaigns({ search: "s" }));
    await store.dispatch(marketingSlice.fetchCampaigns({ search: "so" }));
    slow.reject(new Error("timeout"));
    await first;
    expect(state()).toMatchObject({ status: "succeeded", error: null });
  });

  it("a failed load reports why", async () => {
    marketingApi.listCampaigns.mockRejectedValue(new Error("down"));
    await store.dispatch(marketingSlice.fetchCampaigns({}));
    expect(state()).toMatchObject({ status: "failed", error: "down" });
  });

  it("Google Ads: loads the connection of one unit, and clears the old unit's connections while another loads", async () => {
    marketingApi.getGoogleAdsStatus.mockResolvedValueOnce({ setup: { ready: true }, connections: [{ id: 1 }] });
    await store.dispatch(marketingSlice.fetchGoogleAdsStatus(10));
    expect(marketingApi.getGoogleAdsStatus).toHaveBeenCalledWith({ businessUnitId: 10 });
    expect(state().googleAds).toMatchObject({ status: "succeeded", unitId: 10, connections: [{ id: 1 }], setup: { ready: true }, error: null });

    marketingApi.getGoogleAdsStatus.mockReturnValueOnce(new Promise(() => {}));
    store.dispatch(marketingSlice.fetchGoogleAdsStatus(10)); // same unit again: keep showing what we have
    expect(state().googleAds.connections).toHaveLength(1);
    store.dispatch(marketingSlice.fetchGoogleAdsStatus(11)); // another unit: its list starts empty
    expect(state().googleAds).toMatchObject({ status: "loading", connections: [] });
  });

  it("Google Ads: a failure is reported; a changed connection is replaced or added", async () => {
    marketingApi.getGoogleAdsStatus.mockRejectedValueOnce(new Error("no token"));
    await store.dispatch(marketingSlice.fetchGoogleAdsStatus(10));
    expect(state().googleAds).toMatchObject({ status: "failed", error: "no token" });

    marketingApi.getGoogleAdsStatus.mockResolvedValueOnce({ connections: [{ id: 1, state: "a" }] });
    await store.dispatch(marketingSlice.fetchGoogleAdsStatus(10));
    store.dispatch(marketingSlice.googleAdsConnectionChanged({ id: 1, state: "b" }));
    store.dispatch(marketingSlice.googleAdsConnectionChanged({ id: 2, state: "c" }));
    store.dispatch(marketingSlice.googleAdsConnectionChanged({ nothing: true })); // ignored
    store.dispatch(marketingSlice.googleAdsConnectionChanged(null));
    expect(state().googleAds.connections).toEqual([{ id: 1, state: "b" }, { id: 2, state: "c" }]);
  });

  it("sign-out forgets the campaigns and the Google Ads connection", async () => {
    marketingApi.listCampaigns.mockResolvedValue({ items: [{ id: 1 }], total: 1 });
    await store.dispatch(marketingSlice.fetchCampaigns({}));
    store.dispatch(logout());
    expect(state()).toEqual(marketing(undefined, INIT));
  });
});

describe("AI skills", () => {
  let store;
  const state = () => store.getState().aiSkills;
  const skill = (id, extra = {}) => ({ id, purpose: "quote", name: `S${id}`, content: "abcd", isActive: false, defaults: { a: 1 }, ...extra });
  beforeEach(() => {
    store = makeStore({ aiSkills });
  });

  it("the list holds summaries only (no full text), and the open skill the full record", async () => {
    skillsApi.listSkills.mockResolvedValue([{ id: 1, name: "S1", contentLength: 4 }]);
    const pending = store.dispatch(skills.fetchSkills());
    expect(state().listStatus).toBe("loading");
    await pending;
    expect(state()).toMatchObject({ listStatus: "succeeded", list: [{ id: 1 }] });

    skillsApi.getSkill.mockResolvedValue(skill(1));
    await store.dispatch(skills.fetchSkill(1));
    expect(state()).toMatchObject({ currentStatus: "succeeded", current: { id: 1, content: "abcd" } });
  });

  it("saving puts the full record on screen and a summary in the list", async () => {
    skillsApi.createSkill.mockResolvedValue(skill(1));
    await store.dispatch(skills.createSkill({}));
    expect(state().current.content).toBe("abcd");
    expect(state().list[0]).toMatchObject({ id: 1, contentLength: 4 });
    expect(state().list[0].content).toBeUndefined();
    expect(state().list[0].defaults).toBeUndefined();

    skillsApi.updateSkill.mockResolvedValue(skill(1, { name: "Renamed", content: "abcdefgh" }));
    await store.dispatch(skills.updateSkill({ id: 1, body: {} }));
    expect(state().list).toHaveLength(1);
    expect(state().list[0]).toMatchObject({ name: "Renamed", contentLength: 8 });
  });

  it("making a skill the active one for its purpose switches the others of that purpose off", async () => {
    skillsApi.listSkills.mockResolvedValue([
      { id: 1, purpose: "quote", isActive: true },
      { id: 2, purpose: "quote", isActive: false },
      { id: 3, purpose: "email", isActive: true },
    ]);
    await store.dispatch(skills.fetchSkills());
    skillsApi.updateSkill.mockResolvedValue(skill(2, { isActive: true }));
    await store.dispatch(skills.updateSkill({ id: 2, body: {} }));
    expect(state().list.map((s) => [s.id, s.isActive])).toEqual([[1, false], [2, true], [3, true]]);
  });

  it("every other save (reset, file, reference, restore) updates the same way", async () => {
    const calls = [
      ["resetSkillSettings", skills.resetSkillSettings, 1],
      ["uploadSkillFile", skills.uploadSkillFile, { id: 1, file: "f", target: "t", note: "n" }],
      ["updateSkillReference", skills.updateSkillReference, { id: 1, name: "r", body: {} }],
      ["removeSkillReference", skills.removeSkillReference, { id: 1, name: "r" }],
      ["restoreSkillVersion", skills.restoreSkillVersion, { id: 1, version: 2 }],
    ];
    for (const [name, thunk, arg] of calls) {
      skillsApi[name].mockResolvedValue(skill(1, { name }));
      await store.dispatch(thunk(arg));
      expect(state().current.name).toBe(name);
    }
    expect(skillsApi.uploadSkillFile).toHaveBeenCalledWith(1, "f", { target: "t", note: "n" });
  });

  it("versions and failures", async () => {
    skillsApi.listSkillVersions.mockResolvedValue([{ version: 2 }, { version: 1 }]);
    await store.dispatch(skills.fetchSkillVersions(1));
    expect(state().versions).toHaveLength(2);
    skillsApi.listSkills.mockRejectedValue(new Error("down"));
    await store.dispatch(skills.fetchSkills());
    expect(state()).toMatchObject({ listStatus: "failed", error: "down" });
    skillsApi.getSkill.mockRejectedValue(new Error("gone"));
    await store.dispatch(skills.fetchSkill(9));
    expect(state()).toMatchObject({ currentStatus: "failed", error: "gone" });
  });

  it("sign-out forgets everything", async () => {
    skillsApi.createSkill.mockResolvedValue(skill(1));
    await store.dispatch(skills.createSkill({}));
    store.dispatch(logout());
    expect(state()).toEqual(aiSkills(undefined, INIT));
  });
});

describe("energy proposals", () => {
  let store;
  const state = () => store.getState().energyProposals;
  const proposal = (id, extra = {}) => ({
    id,
    number: `P-${id}`,
    revision: 1,
    title: `T${id}`,
    status: "draft",
    updatedAt: "2026-12-01",
    result: { net: { incGst: 100 }, prices: { totalIncGst: 110 }, savings: { annualBenefit: 50 }, system: { nominalKwh: 6, solarKw: 6.6, evChargers: 1, secret: "x" }, flags: [1, 2] },
    ...extra,
  });
  beforeEach(() => {
    store = makeStore({ energyProposals });
  });

  it("the list holds a short row for each proposal; the open one holds all of it", async () => {
    proposalsApi.getEnergyProposal.mockResolvedValue(proposal(1));
    proposalsApi.listEnergyProposals.mockResolvedValue([]);
    await store.dispatch(proposals.fetchEnergyProposals(10)); // sets the record
    await store.dispatch(proposals.fetchEnergyProposal({ oppId: 10, id: 1 }));
    expect(state().current.id).toBe(1);
    expect(state().list[0]).toEqual({
      id: 1, number: "P-1", revision: 1, title: "T1", status: "draft", preparedOn: undefined,
      netIncGst: 100, totalIncGst: 110, annualBenefit: 50, system: { nominalKwh: 6, solarKw: 6.6, evChargers: 1 },
      openItems: 2, pdf: null, createdBy: null, updatedAt: "2026-12-01",
    });
  });

  it("an empty answer to the list is an empty list", async () => {
    proposalsApi.listEnergyProposals.mockResolvedValue(undefined);
    await store.dispatch(proposals.fetchEnergyProposals(10));
    expect(state().list).toEqual([]);
  });

  it("a proposal with no result yet still makes a row", async () => {
    proposalsApi.createEnergyProposal.mockResolvedValue({ id: 2, title: "Blank", status: "draft", updatedAt: "x" });
    await store.dispatch(proposals.createEnergyProposal({ oppId: 10, body: {} }));
    expect(state().list[0]).toMatchObject({ id: 2, netIncGst: null, totalIncGst: null, annualBenefit: null, system: null, openItems: 0 });
  });

  it("new ones go to the top; changes replace the row in place", async () => {
    proposalsApi.createEnergyProposal.mockResolvedValueOnce(proposal(1));
    proposalsApi.createEnergyProposal.mockResolvedValueOnce(proposal(2));
    await store.dispatch(proposals.createEnergyProposal({ oppId: 10, body: {} }));
    await store.dispatch(proposals.createEnergyProposal({ oppId: 10, body: {} }));
    expect(state().list.map((p) => p.id)).toEqual([2, 1]);
    proposalsApi.updateEnergyProposal.mockResolvedValue(proposal(1, { title: "New title" }));
    await store.dispatch(proposals.updateEnergyProposal({ oppId: 10, id: 1, body: {} }));
    expect(state().list.map((p) => p.title)).toEqual(["T2", "New title"]);
    expect(state().current.id).toBe(1);
  });

  it("every action that returns the proposal updates it the same way", async () => {
    const calls = [
      ["draftEnergyProposalWithAi", proposals.draftEnergyProposalWithAi, { oppId: 10, body: {} }],
      ["rewriteEnergyProposalText", proposals.rewriteEnergyProposalText, { oppId: 10, id: 1, body: {} }],
      ["finaliseEnergyProposal", proposals.finaliseEnergyProposal, { oppId: 10, id: 1 }],
      ["reviseEnergyProposal", proposals.reviseEnergyProposal, { oppId: 10, id: 1 }],
      ["saveEnergyProposalPdf", proposals.saveEnergyProposalPdf, { oppId: 10, id: 1, blob: "b", filename: "f.pdf" }],
    ];
    for (const [name, thunk, arg] of calls) {
      proposalsApi[name].mockResolvedValue(proposal(7, { title: name }));
      await store.dispatch(thunk(arg));
      expect(state().current.title).toBe(name);
    }
    expect(proposalsApi.saveEnergyProposalPdf).toHaveBeenCalledWith(10, 1, "b", "f.pdf");
  });

  it("deleting removes it from the list and closes it if open; closing keeps the list", async () => {
    proposalsApi.createEnergyProposal.mockResolvedValueOnce(proposal(1));
    proposalsApi.createEnergyProposal.mockResolvedValueOnce(proposal(2));
    await store.dispatch(proposals.createEnergyProposal({ oppId: 10, body: {} }));
    await store.dispatch(proposals.createEnergyProposal({ oppId: 10, body: {} }));
    proposalsApi.deleteEnergyProposal.mockResolvedValue();
    await store.dispatch(proposals.deleteEnergyProposal({ oppId: 10, id: 1 }));
    expect(state().list.map((p) => p.id)).toEqual([2]);
    expect(state().current.id).toBe(2); // the open one was another
    await store.dispatch(proposals.deleteEnergyProposal({ oppId: 10, id: 2 }));
    expect(state().current).toBeNull();
    proposalsApi.createEnergyProposal.mockResolvedValue(proposal(3));
    await store.dispatch(proposals.createEnergyProposal({ oppId: 10, body: {} }));
    store.dispatch(proposals.closeEnergyProposal());
    expect(state()).toMatchObject({ current: null, list: [{ id: 3 }] });
  });

  it("opening another record empties the old record's list, options and open proposal at once", async () => {
    proposalsApi.listEnergyProposals.mockResolvedValue([proposal(1)]);
    proposalsApi.getProposalOptions.mockResolvedValue({ bills: [] });
    await store.dispatch(proposals.fetchEnergyProposals(10));
    await store.dispatch(proposals.fetchProposalOptions(10));
    proposalsApi.getEnergyProposal.mockResolvedValue(proposal(1));
    await store.dispatch(proposals.fetchEnergyProposal({ oppId: 10, id: 1 }));
    expect(state()).toMatchObject({ oppId: 10, options: { bills: [] }, current: { id: 1 } });

    proposalsApi.listEnergyProposals.mockReturnValue(new Promise(() => {}));
    store.dispatch(proposals.fetchEnergyProposals(11));
    expect(state()).toMatchObject({ oppId: 11, list: [], options: null, current: null, listStatus: "loading" });
  });

  it("reloading the same record keeps what is on screen", async () => {
    proposalsApi.listEnergyProposals.mockResolvedValue([proposal(1)]);
    await store.dispatch(proposals.fetchEnergyProposals(10));
    proposalsApi.listEnergyProposals.mockReturnValue(new Promise(() => {}));
    store.dispatch(proposals.fetchEnergyProposals(10));
    expect(state().list).toHaveLength(1);
  });

  it("a list that arrives after another record was opened is thrown away", async () => {
    const slow = deferred();
    proposalsApi.listEnergyProposals.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([proposal(2)]);
    const first = store.dispatch(proposals.fetchEnergyProposals(10));
    await store.dispatch(proposals.fetchEnergyProposals(11));
    slow.resolve([proposal(1)]);
    await first;
    expect(state().list.map((p) => p.id)).toEqual([2]);
    expect(state().oppId).toBe(11);
  });

  it("a failure for the record that went away does not mark the new one as failed; one for the current record does", async () => {
    const slow = deferred();
    proposalsApi.listEnergyProposals.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([]);
    const first = store.dispatch(proposals.fetchEnergyProposals(10));
    await store.dispatch(proposals.fetchEnergyProposals(11));
    slow.reject(new Error("late"));
    await first;
    expect(state()).toMatchObject({ listStatus: "succeeded", error: null });
    proposalsApi.listEnergyProposals.mockRejectedValueOnce(new Error("down"));
    await store.dispatch(proposals.fetchEnergyProposals(11));
    expect(state()).toMatchObject({ listStatus: "failed", error: "down" });
  });

  it("options for the record that went away are thrown away too; options before any record is chosen are kept", async () => {
    proposalsApi.getProposalOptions.mockResolvedValueOnce({ bills: [1] });
    await store.dispatch(proposals.fetchProposalOptions(10));
    expect(state().options).toEqual({ bills: [1] });

    proposalsApi.listEnergyProposals.mockResolvedValue([]);
    await store.dispatch(proposals.fetchEnergyProposals(11));
    proposalsApi.getProposalOptions.mockResolvedValueOnce({ bills: [2] });
    await store.dispatch(proposals.fetchProposalOptions(10)); // 10 is no longer the open record
    expect(state().options).toBeNull();
  });

  it("sign-out forgets everything", async () => {
    proposalsApi.listEnergyProposals.mockResolvedValue([proposal(1)]);
    await store.dispatch(proposals.fetchEnergyProposals(10));
    store.dispatch(logout());
    expect(state()).toEqual(energyProposals(undefined, INIT));
  });
});

describe("referrers", () => {
  let store;
  const state = () => store.getState().referrals;
  beforeEach(() => {
    store = makeStore({ referrals });
  });

  it("loads, reports a failure, and forgets at sign-out", async () => {
    referrersApi.listReferrers.mockResolvedValue([{ id: 1 }]);
    const pending = store.dispatch(referralsSlice.fetchReferrers({ status: "active" }));
    expect(state().status).toBe("loading");
    await pending;
    expect(referrersApi.listReferrers).toHaveBeenCalledWith({ status: "active" });
    expect(state()).toMatchObject({ status: "succeeded", items: [{ id: 1 }] });
    referrersApi.listReferrers.mockRejectedValue(new Error("down"));
    await store.dispatch(referralsSlice.fetchReferrers({}));
    expect(state()).toMatchObject({ status: "failed", error: "down" });
    store.dispatch(logout());
    expect(state()).toEqual(referrals(undefined, INIT));
  });
});
