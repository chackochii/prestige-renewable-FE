import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, loadSession, saveSession } from "@/services/api/tokenStore";
import { sharedBlob } from "@/services/api/blobCache";

// A tiny stand-in for the browser's storage (the tests run without a browser).
const fakeStorage = () => {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
};

const keysOf = (storage) => Array.from({ length: storage.length }, (_, i) => storage.key(i));

describe("signing out", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("sessionStorage", fakeStorage());
    saveSession({ token: "tok-A", user: { id: 1 } });
    localStorage.setItem("prestige.unit", '{"1":2}');
    localStorage.setItem("prestige.theme", "dark");
    localStorage.setItem("lead-draft:5", "{}");
    localStorage.setItem("invoice-payment-details:2", "bank details");
    localStorage.setItem("invoice-extras:9", "[]");
    localStorage.setItem("site-visit-draft:abc", "{}");
    sessionStorage.setItem("anything", "1");
  });

  it("empties the browser's storage, keeping only the device's theme and unbilled invoice extras", () => {
    clearSession("tok-A");
    expect(keysOf(localStorage).sort()).toEqual(["invoice-extras:9", "prestige.theme"]);
    expect(sessionStorage.length).toBe(0);
    expect(loadSession()).toBeNull();
  });

  it("does not end a newer sign-in made in another tab", () => {
    saveSession({ token: "tok-B", user: { id: 2 } });
    clearSession("tok-A"); // the old tab's expiry timer
    expect(loadSession()?.token).toBe("tok-B");
    expect(localStorage.getItem("lead-draft:5")).toBe("{}");
  });

  it("forgets the files held in memory for the last person's screens", async () => {
    const load = vi.fn(async () => "file");
    await sharedBlob("1:2", load);
    await sharedBlob("1:2", load);
    expect(load).toHaveBeenCalledTimes(1); // shared while kept
    clearSession("tok-A");
    await sharedBlob("1:2", load);
    expect(load).toHaveBeenCalledTimes(2); // gone after signing out
  });
});

describe("sharedBlob", () => {
  it("joins a download already on its way and retries after a failure", async () => {
    let calls = 0;
    const slow = () => new Promise((resolve) => setTimeout(() => resolve(`file-${++calls}`), 5));
    const [a, b] = await Promise.all([sharedBlob("9:9", slow), sharedBlob("9:9", slow)]);
    expect(a).toBe(b);
    expect(calls).toBe(1);

    const failing = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("ok");
    await expect(sharedBlob("8:8", failing)).rejects.toThrow("boom");
    await expect(sharedBlob("8:8", failing)).resolves.toBe("ok");
  });
});
