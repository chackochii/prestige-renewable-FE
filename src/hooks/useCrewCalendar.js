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
// days:  { [crewId]: { "YYYY-MM-DD": "full" | "first" | "second" | "leave" | "unavailable" } }
//        full / first / second = the crew is FREE all day / in the morning / in the afternoon;
//        leave / unavailable = away; no entry = not marked (the crew is not offered that day).
// held:  { [crewId]: { "YYYY-MM-DD": [{ id, number, part }] } }  the jobs a crew is booked on (a free day can be shared by two jobs)

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { createCrew, deleteCrew, getCrewAvailability, listCrews, setCrewDays, updateCrew } from "@/services/api/crewsApi";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";

// A day is marked free for the whole day, the first half or the second half, or as leave / not available.
// Clicking steps through them in this order: not marked → full → first → second → not marked.
export const DAY_STATES = ["none", "full", "first", "second", "leave", "unavailable"];
export const NEXT_DAY_STATE = { none: "full", full: "first", first: "second", second: "none", leave: "none", unavailable: "none" };
// The Leave control on a day: leave → not available → cleared.
export const NEXT_BLOCK_STATE = { none: "leave", full: "leave", first: "leave", second: "leave", leave: "unavailable", unavailable: "none" };
/** Whether the crew is away that day (leave or otherwise unavailable). */
export const isBlocked = (state) => state === "leave" || state === "unavailable";
/** The halves of the day a mark leaves free: the morning ("first") and / or the afternoon ("second"). */
export const FREE_PARTS = { full: ["first", "second"], first: ["first"], second: ["second"] };
/** The halves a booking part takes. */
export const partsOf = (part) => (part === "full" ? ["first", "second"] : [part]);
/** Days saved as busy/booked before this meaning counted as a full day. */
const normalise = (v) => (v === "busy" || v === "booked" ? "full" : DAY_STATES.includes(v) ? v : "none");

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
  // A day a job has booked stays free for what it booked: the server says the same.
  const jobs = (cur.held[crewId]?.[iso] || []).filter((b) => !partsOf(b.part).every((p) => (FREE_PARTS[state] || []).includes(p)));
  if (jobs.length) {
    putDays(unitId, { saveError: `${iso} is booked for ${jobs[0].number || "a job"} - release it from that job's Lock crew & date step first.` });
    return;
  }
  const mine = { ...(cur.days[crewId] || {}) };
  if (state === "none") delete mine[iso];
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
  // The jobs a crew is booked on that day (crew & dates locked): [{ id, number, part }].
  const heldOf = useCallback((crewId, day) => calendar.held[crewId]?.[day] || [], [calendar]);
  // The halves of the day the crew is free for a job: marked free, and not booked for another job
  // (`ownJob`'s own booking counts as free). ["first", "second"], one of them, or none.
  const openParts = useCallback(
    (crewId, day, ownJob = null) => {
      const taken = new Set((calendar.held[crewId]?.[day] || []).filter((b) => b.id !== ownJob).flatMap((b) => partsOf(b.part)));
      return (FREE_PARTS[normalise(calendar.days[crewId]?.[day])] || []).filter((p) => !taken.has(p));
    },
    [calendar],
  );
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
    openParts,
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
