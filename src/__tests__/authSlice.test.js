import { beforeEach, describe, expect, it, vi } from "vitest";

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
const tokenFor = (exp) => `${btoa("{}")}.${btoa(JSON.stringify({ exp }))}.sig`;
const inAnHour = () => Math.floor(Date.now() / 1000) + 3600;
const anHourAgo = () => Math.floor(Date.now() / 1000) - 3600;

const SESSION_KEY = () => import("@/services/api/tokenStore").then((m) => m.SESSION_STORAGE_KEY);

// The slice reads the stored session when it is first loaded, so every case loads a fresh copy of it.
async function load({ stored } = {}) {
  vi.resetModules();
  vi.stubGlobal("localStorage", fakeStorage());
  vi.stubGlobal("sessionStorage", fakeStorage());
  if (stored) localStorage.setItem(await SESSION_KEY(), JSON.stringify(stored));
  const slice = await import("@/slices/authSlice");
  const authApi = await import("@/services/api/authApi");
  const { configureStore } = await import("@reduxjs/toolkit");
  const store = configureStore({ reducer: { auth: slice.default } });
  return { ...slice, authApi, store, state: () => store.getState().auth, saved: async () => JSON.parse(localStorage.getItem(await SESSION_KEY())) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("starting up", () => {
  it("with nothing stored: signed out, and ready (nothing to wait for)", async () => {
    const { state } = await load();
    expect(state()).toMatchObject({ user: null, token: null, expiresAt: null, initialized: true, notice: null });
  });

  it("with a stored session that is still valid: carries on signed in, but waits for the server to confirm", async () => {
    const token = tokenFor(inAnHour());
    const { state } = await load({ stored: { token, user: { id: 7, name: "Sam" } } });
    expect(state()).toMatchObject({ token, user: { id: 7, name: "Sam" }, initialized: false, notice: null });
    expect(state().expiresAt).toBeGreaterThan(Date.now());
  });

  it("with a stored session that has run out: signed out, the stored copy wiped, and the person is told it expired", async () => {
    const { state, saved } = await load({ stored: { token: tokenFor(anHourAgo()), user: { id: 7 } } });
    expect(state()).toMatchObject({ token: null, user: null, initialized: true, notice: "expired" });
    expect(await saved()).toBeNull();
  });

  it("a stored token with no expiry is trusted (the server decides)", async () => {
    const token = `${btoa("{}")}.${btoa("{}")}.sig`;
    const { state } = await load({ stored: { token, user: { id: 1 } } });
    expect(state().token).toBe(token);
    expect(state().expiresAt).toBeNull();
  });

  it("a garbled stored session is ignored", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("sessionStorage", fakeStorage());
    localStorage.setItem(await SESSION_KEY(), "{not json");
    const { default: reducer } = await import("@/slices/authSlice");
    expect(reducer(undefined, { type: "@@init" })).toMatchObject({ token: null, user: null, initialized: true });
  });
});

describe("signing in", () => {
  it("a good password signs in, keeps the session for the next visit and clears any old notice", async () => {
    const { store, state, login, authApi, saved } = await load({ stored: { token: tokenFor(anHourAgo()), user: { id: 1 } } });
    expect(state().notice).toBe("expired");
    const token = tokenFor(inAnHour());
    authApi.login.mockResolvedValue({ token, user: { id: 2, name: "Ann" } });

    const pending = store.dispatch(login({ email: "a@b.c", password: "pw" }));
    expect(state().status).toBe("loading");
    await pending;

    expect(authApi.login).toHaveBeenCalledWith("a@b.c", "pw");
    expect(state()).toMatchObject({ status: "succeeded", token, user: { id: 2, name: "Ann" }, initialized: true, notice: null, noticeSeen: false });
    expect(await saved()).toEqual({ token, user: { id: 2, name: "Ann" } });
  });

  it("a wrong password shows the server's words and signs nobody in", async () => {
    const { store, state, login, authApi, saved } = await load();
    authApi.login.mockRejectedValue(new Error("Wrong email or password"));
    await store.dispatch(login({ email: "a@b.c", password: "bad" }));
    expect(state()).toMatchObject({ status: "failed", error: "Wrong email or password", token: null, user: null });
    expect(await saved()).toBeNull();
  });

  it("starting another try clears the old error", async () => {
    const { store, state, login, authApi } = await load();
    authApi.login.mockRejectedValueOnce(new Error("nope"));
    await store.dispatch(login({ email: "a", password: "b" }));
    expect(state().error).toBe("nope");
    authApi.login.mockReturnValue(new Promise(() => {}));
    store.dispatch(login({ email: "a", password: "b" }));
    expect(state()).toMatchObject({ status: "loading", error: null });
  });

  it("a temporary password signs nobody in and stores nothing: the person must choose their own first", async () => {
    const { store, state, login, authApi, saved } = await load();
    authApi.login.mockResolvedValue({ token: "setup-token", user: { id: 3 }, mustChangePassword: true });
    const result = await store.dispatch(login({ email: "a@b.c", password: "temp" }));
    expect(result.payload).toEqual({ passwordSetup: { token: "setup-token", user: { id: 3 } } });
    expect(state()).toMatchObject({ status: "idle", token: null, user: null });
    expect(await saved()).toBeNull();
  });

  it("choosing their own password signs them in", async () => {
    const { store, state, completePasswordSetup, authApi, saved } = await load();
    const token = tokenFor(inAnHour());
    authApi.setFirstPassword.mockResolvedValue({ token, user: { id: 3 } });
    await store.dispatch(completePasswordSetup({ setupToken: "setup-token", newPassword: "mine" }));
    expect(authApi.setFirstPassword).toHaveBeenCalledWith("setup-token", "mine");
    expect(state()).toMatchObject({ status: "succeeded", token, user: { id: 3 }, initialized: true });
    expect(await saved()).toEqual({ token, user: { id: 3 } });
  });

  it("a rejected new password shows why", async () => {
    const { store, state, completePasswordSetup, authApi } = await load();
    authApi.setFirstPassword.mockRejectedValue(new Error("Too short"));
    await store.dispatch(completePasswordSetup({ setupToken: "t", newPassword: "x" }));
    expect(state()).toMatchObject({ status: "failed", error: "Too short", token: null });
  });

  it("clearAuthError removes the message", async () => {
    const { store, state, login, authApi, clearAuthError } = await load();
    authApi.login.mockRejectedValue(new Error("nope"));
    await store.dispatch(login({ email: "a", password: "b" }));
    store.dispatch(clearAuthError());
    expect(state().error).toBeNull();
  });
});

describe("confirming the session with the server (fetchMe)", () => {
  const signedInStore = async () => {
    const token = tokenFor(inAnHour());
    return { token, ...(await load({ stored: { token, user: { id: 7, name: "Old" } } })) };
  };

  it("refreshes the person's details (roles, permissions) and keeps them for the next visit", async () => {
    const { store, state, fetchMe, authApi, saved, token } = await signedInStore();
    authApi.me.mockResolvedValue({ id: 7, name: "New", permissions: ["x"] });
    await store.dispatch(fetchMe());
    expect(state()).toMatchObject({ status: "succeeded", initialized: true, user: { id: 7, name: "New", permissions: ["x"] }, token });
    expect(await saved()).toEqual({ token, user: { id: 7, name: "New", permissions: ["x"] } });
  });

  it("the server saying 401 signs them out, wipes the stored copy and says why", async () => {
    const { store, state, fetchMe, authApi, saved } = await signedInStore();
    authApi.me.mockRejectedValue(Object.assign(new Error("Unauthorized"), { status: 401 }));
    await store.dispatch(fetchMe());
    expect(state()).toMatchObject({ user: null, token: null, expiresAt: null, initialized: true, status: "idle", notice: "unauthorized" });
    expect(await saved()).toBeNull();
  });

  it("any other failure (server down, offline) keeps them signed in and just reports it", async () => {
    const { store, state, fetchMe, authApi, saved, token } = await signedInStore();
    authApi.me.mockRejectedValue(Object.assign(new Error("Server unavailable"), { status: 503 }));
    await store.dispatch(fetchMe());
    expect(state()).toMatchObject({ status: "failed", initialized: true, error: "Server unavailable", token, user: { id: 7, name: "Old" } });
    expect(await saved()).toMatchObject({ token });
  });

  it("a failure with no status code is treated the same way (not a sign-out)", async () => {
    const { store, state, fetchMe, authApi, token } = await signedInStore();
    authApi.me.mockRejectedValue(new Error("Network Error"));
    await store.dispatch(fetchMe());
    expect(state()).toMatchObject({ error: "Network Error", token });
  });

  it("becomes ready even when the answer is a failure (the page must not wait forever)", async () => {
    const { store, state, fetchMe, authApi } = await signedInStore();
    expect(state().initialized).toBe(false);
    authApi.me.mockRejectedValue(new Error("x"));
    await store.dispatch(fetchMe());
    expect(state().initialized).toBe(true);
  });
});

describe("signing out", () => {
  it("clears the person, the stored session and the browser's other saved details, and says they signed out", async () => {
    const token = tokenFor(inAnHour());
    const { store, state, logout, saved } = await load({ stored: { token, user: { id: 1 } } });
    localStorage.setItem("lead-draft:5", "{}");
    store.dispatch(logout());
    expect(state()).toMatchObject({ user: null, token: null, expiresAt: null, initialized: true, status: "idle", error: null, notice: "signed_out", noticeSeen: false });
    expect(await saved()).toBeNull();
    expect(localStorage.getItem("lead-draft:5")).toBeNull();
  });

  it("can carry a reason (the notice shown on the sign-in page)", async () => {
    const { store, state, logout } = await load({ stored: { token: tokenFor(inAnHour()), user: { id: 1 } } });
    store.dispatch(logout({ notice: "expired" }));
    expect(state().notice).toBe("expired");
  });

  it("following another tab's sign-out leaves the stored session alone (that tab owns it)", async () => {
    const token = tokenFor(inAnHour());
    const { store, state, logout, saved } = await load({ stored: { token, user: { id: 1 } } });
    store.dispatch(logout({ elsewhere: true }));
    expect(state()).toMatchObject({ token: null, user: null });
    expect(await saved()).toEqual({ token, user: { id: 1 } });
  });

  it("this tab's old token does not wipe a newer sign-in made in another tab", async () => {
    const mine = tokenFor(inAnHour());
    const { store, state, logout, saved } = await load({ stored: { token: mine, user: { id: 1 } } });
    const theirs = tokenFor(inAnHour() + 60);
    localStorage.setItem(await SESSION_KEY(), JSON.stringify({ token: theirs, user: { id: 1 } }));
    store.dispatch(logout());
    expect(state().token).toBeNull(); // this tab is signed out…
    expect((await saved()).token).toBe(theirs); // …but the other tab's session survives
  });
});

describe("tabs, notices and adopting a session", () => {
  it("adoptSession switches this tab to the session another tab signed in with", async () => {
    const { store, state, adoptSession, logout } = await load();
    store.dispatch(logout({ notice: "expired" }));
    const token = tokenFor(inAnHour());
    store.dispatch(adoptSession({ token, user: { id: 9 } }));
    expect(state()).toMatchObject({ token, user: { id: 9 }, initialized: true, status: "succeeded", notice: null, noticeSeen: false });
    expect(state().expiresAt).toBeGreaterThan(Date.now());
  });

  it("adoptSession without a token, or without a user, is handled", async () => {
    const token = tokenFor(inAnHour());
    const { store, state, adoptSession } = await load({ stored: { token, user: { id: 1 } } });
    store.dispatch(adoptSession({ user: { id: 99 } })); // no token: ignored
    store.dispatch(adoptSession());
    expect(state().user).toEqual({ id: 1 });
    store.dispatch(adoptSession({ token: tokenFor(inAnHour() + 5) })); // no user: keeps the one it has
    expect(state().user).toEqual({ id: 1 });
  });

  it("the sign-in notice can be marked as seen, and cleared; seen does nothing when there is no notice", async () => {
    const { store, state, logout, markSessionNoticeSeen, clearSessionNotice } = await load();
    store.dispatch(markSessionNoticeSeen());
    expect(state().noticeSeen).toBe(false);
    store.dispatch(logout());
    store.dispatch(markSessionNoticeSeen());
    expect(state()).toMatchObject({ notice: "signed_out", noticeSeen: true });
    store.dispatch(clearSessionNotice());
    expect(state()).toMatchObject({ notice: null, noticeSeen: false });
  });
});
