// The unit's crews and their calendar. Crews are kept on the server and managed
// in the Control Centre (Crews tab); their days are set on the Crew availability
// page and read by the construction tasks, so all three stay in step.
//
// Both come from the crews API, shared by every screen that uses this hook and
// loaded once per business unit: the crews, and their calendar (internal and
// external alike). A day change shows at once and is saved a moment later, with
// the days painted together sent in one go.
//
// crews: [{ id, name, type: "internal" | "external", leadName, members, email, whatsapp, notes, active }]
// days:  { [crewId]: { "YYYY-MM-DD": "full" | "first" | "second" | "leave" | "unavailable" } }  (no entry = free)

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { createCrew, deleteCrew, getCrewAvailability, listCrews, setCrewDays, updateCrew } from "@/services/api/crewsApi";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";

// A day is free, or taken for the whole day, the first half or the second half.
// Clicking steps through them in this order: free → full → first → second → free.
export const DAY_STATES = ["free", "full", "first", "second", "leave", "unavailable"];
export const NEXT_DAY_STATE = { free: "full", full: "first", first: "second", second: "free", leave: "free", unavailable: "free" };
// The Leave control on a day: leave → not available → cleared. A crew that is
// away cannot be booked, so this replaces whatever the day held.
export const NEXT_BLOCK_STATE = { free: "leave", full: "leave", first: "leave", second: "leave", leave: "unavailable", unavailable: "free" };
/** Whether the crew cannot work the day at all (leave or otherwise unavailable). */
export const isBlocked = (state) => state === "leave" || state === "unavailable";
/** Days saved as busy/booked before half days existed count as a full day. */
const normalise = (v) => (v === "busy" || v === "booked" ? "full" : DAY_STATES.includes(v) ? v : "free");

const listeners = new Set();
const notify = () => listeners.forEach((l) => l());
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const errorText = (err, fallback) => err?.response?.data?.message || err?.message || fallback;
const isoOf = (d) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
const todayIso = () => isoOf(new Date());

// ---- the crews, from the server ---------------------------------------------------

const EMPTY = { crews: [], status: "idle", error: "" }; // status: idle | loading | ready | failed
const crewStore = new Map(); // unit id → { crews, status, error }
const crewsOf = (unitId) => crewStore.get(unitId) ?? EMPTY;
const putCrews = (unitId, next) => {
  crewStore.set(unitId, next);
  notify();
};

async function loadCrews(unitId) {
  putCrews(unitId, { ...crewsOf(unitId), status: "loading", error: "" });
  try {
    const r = await listCrews({ businessUnitId: unitId, includeInactive: 1 });
    putCrews(unitId, { crews: r.items, status: "ready", error: "" });
  } catch (err) {
    putCrews(unitId, { crews: [], status: "failed", error: errorText(err, "Could not load the crews.") });
  }
}

// ---- the calendar, from the server ------------------------------------------------

const DAYS_EMPTY = { days: {}, held: {}, loadedTo: "", status: "idle", error: "", saveError: "" };
const dayStore = new Map(); // unit id → { days: { [crewId]: { iso: state } }, loadedTo, status, error, saveError }
const daysOf = (unitId) => dayStore.get(unitId) ?? DAYS_EMPTY;
const putDays = (unitId, patch) => {
  dayStore.set(unitId, { ...daysOf(unitId), ...patch });
  notify();
};
const DEFAULT_AHEAD = 120;
const MAX_SPAN = 399; // the server answers at most 400 days at a time

/** Fetches [from, to] and swaps those days in for what the store held. */
async function loadRange(unitId, from, to) {
  try {
    const r = await getCrewAvailability({ businessUnitId: unitId, from, to });
    const cur = daysOf(unitId).days;
    const curHeld = daysOf(unitId).held;
    const merged = {};
    const held = {};
    for (const crewId of Object.keys(r.days)) {
      const outside = ([d]) => d < r.from || d > r.to;
      merged[crewId] = { ...Object.fromEntries(Object.entries(cur[crewId] || {}).filter(outside)), ...r.days[crewId] };
      held[crewId] = { ...Object.fromEntries(Object.entries(curHeld[crewId] || {}).filter(outside)), ...(r.held?.[crewId] || {}) };
    }
    const loadedTo = daysOf(unitId).loadedTo;
    putDays(unitId, { days: merged, held, loadedTo: loadedTo > r.to ? loadedTo : r.to, status: "ready", error: "" });
  } catch (err) {
    putDays(unitId, { status: "failed", error: errorText(err, "Could not load the crew calendar.") });
  }
}

/** Makes sure the calendar is loaded up to `iso` (and at least the default window ahead). */
async function ensureThrough(unitId, iso) {
  const want = iso > addDays(todayIso(), DEFAULT_AHEAD) ? iso : addDays(todayIso(), DEFAULT_AHEAD);
  const cur = daysOf(unitId);
  if (cur.status === "loading") return;
  if (cur.loadedTo && cur.loadedTo >= want) return;
  const from = cur.loadedTo ? addDays(cur.loadedTo, 1) : todayIso();
  const to = addDays(from, MAX_SPAN) < want ? addDays(from, MAX_SPAN) : want;
  if (!cur.loadedTo) putDays(unitId, { status: "loading", error: "" });
  await loadRange(unitId, from, to);
  const after = daysOf(unitId);
  if (after.status === "ready" && after.loadedTo < want) await ensureThrough(unitId, want);
}

// Changes wait a moment so a drag across many days is one request per crew.
const pending = new Map(); // unit id → { [crewId]: { iso: state } }
const timers = new Map();
const FLUSH_MS = 350;

async function flush(unitId) {
  timers.delete(unitId);
  const batch = pending.get(unitId) || {};
  pending.delete(unitId);
  const failed = [];
  await Promise.all(
    Object.entries(batch).map(async ([crewId, changes]) => {
      try {
        await setCrewDays(crewId, changes);
      } catch (err) {
        failed.push({ crewId, changes, message: errorText(err, "Could not save the crew calendar.") });
      }
    }),
  );
  if (failed.length) {
    // Show what the server holds again for the days that did not save.
    putDays(unitId, { saveError: failed[0].message });
    const all = failed.flatMap((f) => Object.keys(f.changes)).sort();
    await loadRange(unitId, all[0], all[all.length - 1]);
  }
}

function queueDay(unitId, crewId, iso, state) {
  const cur = daysOf(unitId);
  const job = cur.held[crewId]?.[iso];
  if (job) {
    putDays(unitId, { saveError: `${iso} is booked for ${job.number || "a job"} - release it from that job's Lock crew & date step first.` });
    return;
  }
  const mine = { ...(cur.days[crewId] || {}) };
  if (state === "free") delete mine[iso];
  else mine[iso] = state;
  putDays(unitId, { days: { ...cur.days, [crewId]: mine }, saveError: "" });
  const batch = pending.get(unitId) || {};
  batch[crewId] = { ...(batch[crewId] || {}), [iso]: state };
  pending.set(unitId, batch);
  clearTimeout(timers.get(unitId));
  timers.set(unitId, setTimeout(() => flush(unitId), FLUSH_MS));
}

export function useCrewCalendar() {
  const { unitId } = useBusinessUnit();
  const server = useSyncExternalStore(subscribe, () => crewsOf(unitId));
  const calendar = useSyncExternalStore(subscribe, () => daysOf(unitId));

  useEffect(() => {
    if (!unitId) return;
    if (crewsOf(unitId).status === "idle") loadCrews(unitId);
    if (daysOf(unitId).status === "idle") ensureThrough(unitId, addDays(todayIso(), DEFAULT_AHEAD));
  }, [unitId]);

  const reloadCrews = useCallback(() => (unitId ? loadCrews(unitId) : Promise.resolve()), [unitId]);
  // Each of these rejects with the server's message, for the screen to show.
  const addCrew = useCallback(
    async (body) => {
      try {
        const crew = await createCrew({ ...body, businessUnitId: unitId });
        putCrews(unitId, { ...crewsOf(unitId), crews: [...crewsOf(unitId).crews, crew], status: "ready" });
        return crew;
      } catch (err) {
        throw new Error(errorText(err, "Could not add the crew."));
      }
    },
    [unitId],
  );
  const editCrew = useCallback(
    async (id, body) => {
      try {
        const crew = await updateCrew(id, body);
        putCrews(unitId, { ...crewsOf(unitId), crews: crewsOf(unitId).crews.map((c) => (c.id === id ? crew : c)) });
        return crew;
      } catch (err) {
        throw new Error(errorText(err, "Could not save the crew."));
      }
    },
    [unitId],
  );
  const removeCrew = useCallback(
    async (id) => {
      try {
        await deleteCrew(id);
        putCrews(unitId, { ...crewsOf(unitId), crews: crewsOf(unitId).crews.filter((c) => c.id !== id) });
      } catch (err) {
        throw new Error(errorText(err, "Could not remove the crew."));
      }
    },
    [unitId],
  );

  const setDay = useCallback((crewId, day, value) => unitId && queueDay(unitId, crewId, day, value), [unitId]);
  // The job a day is booked for (crew & dates locked): { id, number }, or undefined.
  const heldOf = useCallback((crewId, day) => calendar.held[crewId]?.[day], [calendar]);
  const stateOf = useCallback((crewId, day) => normalise(calendar.days[crewId]?.[day]), [calendar]);
  const loadThrough = useCallback((iso) => (unitId ? ensureThrough(unitId, iso) : Promise.resolve()), [unitId]);
  // Re-reads the days already loaded, for after something else (a job's crew lock) changed them.
  const refresh = useCallback(() => (unitId && daysOf(unitId).loadedTo ? loadRange(unitId, todayIso(), daysOf(unitId).loadedTo) : Promise.resolve()), [unitId]);
  const clearSaveError = useCallback(() => unitId && putDays(unitId, { saveError: "" }), [unitId]);
  const crews = server.crews;
  const activeCrews = useMemo(() => crews.filter((c) => c.active), [crews]);

  return {
    crews,
    activeCrews,
    days: calendar.days,
    setDay,
    stateOf,
    heldOf,
    loadThrough,
    refresh,
    calendarStatus: calendar.status,
    calendarError: calendar.error,
    saveError: calendar.saveError,
    clearSaveError,
    crewsStatus: server.status,
    crewsError: server.error,
    reloadCrews,
    addCrew,
    editCrew,
    removeCrew,
  };
}
