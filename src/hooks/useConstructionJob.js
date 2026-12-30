// A job's site-works record (stage 7): install window, contractors, the
// construction tasks, the crew's booked days and variations. It is kept on the
// server (constructionApi); the crews and their calendar are the unit's own
// (see useCrewCalendar).
//
// update(patch | fn(prev) → patch) changes the record on screen at once and
// saves what changed a moment later. The install window and the booked crew
// days are not saved that way: the dates offered to the customer go through
// offerDates (which holds the crew's days), the customer's answer through
// answerDates (or the customer's own link), and the lock through lockSchedule /
// releaseSchedule, which the server checks against the crew calendar. Each of
// those returns the saved record.

import { useCallback, useEffect, useRef, useState } from "react";
import { answerCustomerDates, getCcewLink, getCustomerDatesLink, getConstruction, getCrewFormLink, getPreStartLink, lockCrewSchedule, offerCustomerDates, releaseCrewSchedule, saveConstruction, sendCrewForm, sendPreStartPack, shareCcewWithClient, shareCustomerDates } from "@/services/api/constructionApi";
import { useNotifications } from "@/hooks/useNotifications";

const keyOf = (id) => `prestige.construction.${id}`; // where the record was kept in the browser before the server

export const emptyConstruction = () => ({
  installWindowStart: "",
  installWindowEnd: "",
  electricalContractor: "",
  civilContractor: "",
  tasks: {}, // { [taskKey]: { done, doneAt, ...the task's own fields } }
  crew: [], // the days booked for this job: { id, crewId, type, name, date, part }
  variations: [], // { id, description, amount, status: "draft" | "sent" | "approved" | "declined" }
});

const SETTABLE = ["electricalContractor", "civilContractor", "variations"];
// Written only by the server's own calls (slots, the lock, the pre-start send and the crew's approvals).
const CREW_FORM_FIELDS = ["crewId", "crewName", "phone", "email", "via", "sentAt", "sentBy", "sentById", "submittedAt", "submittedBy", "sends"];
const SERVER_OWNED = {
  customer_slots: ["offers", "slots", "source", "confirmedId", "confirmedAt", "confirmedBy", "offeredAt", "offeredBy", "linkSentAt", "linkSentBy", "linkSentById", "sends"],
  lock_crew: ["lockedAt", "lockedBy"],
  share_docs: ["ccewShare"],
  prestart_pack: ["crewId", "crewName", "phone", "sentAt", "sentBy", "sentById", "crew", "submittedAt"],
  crew_form_onsite: CREW_FORM_FIELDS,
  crew_form_extras: CREW_FORM_FIELDS,
  crew_form_warranty: CREW_FORM_FIELDS,
};
const SAVE_DELAY_MS = 500;
const errorText = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// Saves queue per job, outliving the screen that asked: one at a time, so each
// goes with the revisions the one before it returned.
const saves = new Map(); // job id → settles when the last queued save is done
const revisions = new Map(); // job id → { field or task: the revision the screen's values came from }
const noChanges = () => ({ set: {}, tasks: {} });
const keysOf = (batch) => [...Object.keys(batch.set), ...Object.keys(batch.tasks)];

function queueSave(id, batch) {
  const send = async () => {
    const keys = keysOf(batch);
    const known = revisions.get(id) ?? {};
    const data = await saveConstruction(id, { ...batch, base: Object.fromEntries(keys.map((k) => [k, known[k] ?? 0])) });
    // Only what was sent: anything else someone changed stays unseen here, so editing it is still refused.
    revisions.set(id, { ...revisions.get(id), ...Object.fromEntries(keys.map((k) => [k, data.record.revs?.[k] ?? 0])) });
  };
  const result = (saves.get(id) ?? Promise.resolve()).then(send);
  const settled = result
    .catch(() => {})
    .then(() => {
      if (saves.get(id) === settled) saves.delete(id);
    });
  saves.set(id, settled);
  return result;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What an earlier version of the app kept in this browser: the tasks and the extras, to be moved to the server once.
const takeBrowserRecord = (id) => {
  try {
    const raw = localStorage.getItem(keyOf(id));
    if (!raw) return null;
    const old = JSON.parse(raw);
    return old && typeof old === "object" && Object.keys(old.tasks || {}).length ? old : null;
  } catch {
    return null;
  }
};

export function useConstructionJob(opportunityId) {
  const [record, setRecord] = useState(emptyConstruction);
  const [status, setStatus] = useState("loading"); // loading | ready | failed
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const recordRef = useRef(record);
  const pending = useRef(noChanges());
  const timer = useRef(null);
  const { error: notifyError } = useNotifications();
  const notifyRef = useRef(notifyError);
  useEffect(() => {
    notifyRef.current = notifyError;
  }, [notifyError]);

  const take = useCallback((data) => {
    revisions.set(data.opportunityId, data.record.revs ?? {});
    const next = { ...emptyConstruction(), ...data.record };
    recordRef.current = next;
    setRecord(next);
  }, []);

  const load = useCallback(async () => {
    if (!opportunityId) return;
    setStatus("loading");
    setError("");
    try {
      await saves.get(opportunityId); // a change still being saved must be in what is read
      let data = await getConstruction(opportunityId);
      const old = data.version === 0 ? takeBrowserRecord(opportunityId) : null;
      if (old) {
        // Move what this browser held to the server, once.
        const tasks = Object.fromEntries(
          Object.entries(old.tasks).map(([k, v]) => [k, Object.fromEntries(Object.entries(v || {}).filter(([f]) => !(SERVER_OWNED[k] || []).includes(f)))]),
        );
        data = await saveConstruction(opportunityId, { tasks, set: Object.fromEntries(SETTABLE.filter((k) => old[k] !== undefined).map((k) => [k, old[k]])) });
        localStorage.removeItem(keyOf(opportunityId));
      }
      take(data);
      setStatus("ready");
    } catch (err) {
      setError(errorText(err, "Could not load the construction record."));
      setStatus("failed");
    }
  }, [opportunityId, take]);

  useEffect(() => {
    pending.current = noChanges();
    clearTimeout(timer.current);
    load();
    return () => {
      clearTimeout(timer.current);
      // Leaving with a change still waiting: send it now rather than drop it.
      const batch = pending.current;
      pending.current = noChanges();
      if (keysOf(batch).length) queueSave(opportunityId, batch).catch((err) => notifyRef.current(errorText(err, "Your last construction change was not saved.")));
    };
  }, [load, opportunityId]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const batch = pending.current;
    pending.current = noChanges();
    if (!keysOf(batch).length) {
      await saves.get(opportunityId);
      return;
    }
    try {
      await queueSave(opportunityId, batch);
    } catch (err) {
      // Someone else got there first: what is waiting was typed over their old values, so it goes too.
      if ((err?.status ?? err?.response?.status) === 409) {
        clearTimeout(timer.current);
        pending.current = noChanges();
      }
      setSaveError(errorText(err, "Your last change was not saved."));
      load(); // show what the server holds
    }
  }, [opportunityId, load]);

  const update = useCallback(
    (change) => {
      const prev = recordRef.current;
      const next = { ...prev, ...(typeof change === "function" ? change(prev) : change) };
      for (const key of SETTABLE) if (!same(prev[key], next[key])) pending.current.set[key] = next[key];
      for (const key of Object.keys(next.tasks || {})) if (!same(prev.tasks?.[key], next.tasks[key])) pending.current.tasks[key] = next.tasks[key];
      recordRef.current = next;
      setRecord(next);
      setSaveError("");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  // Closing or reloading the tab with a change unsaved: save, and let the browser ask first.
  useEffect(() => {
    const warn = (event) => {
      if (!keysOf(pending.current).length && !saves.has(opportunityId)) return;
      flush();
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [flush, opportunityId]);

  // The scheduling calls: save what is waiting first, then take the server's record back.
  const run = useCallback(
    async (call) => {
      await flush();
      try {
        const data = await call();
        take(data);
        return data;
      } catch (err) {
        throw new Error(errorText(err, "That did not work."));
      }
    },
    [flush, take],
  );
  // The install dates offered to the customer, who accepts or rejects them on the link (share and link return linkToken);
  // answerDates writes down an answer the customer gave by phone.
  const offerDates = useCallback((body) => run(() => offerCustomerDates(opportunityId, body)), [run, opportunityId]);
  const answerDates = useCallback((body) => run(() => answerCustomerDates(opportunityId, body)), [run, opportunityId]);
  const shareDates = useCallback((body) => run(() => shareCustomerDates(opportunityId, body)), [run, opportunityId]);
  const datesLink = useCallback(() => run(() => getCustomerDatesLink(opportunityId)), [run, opportunityId]);
  const lockSchedule = useCallback(() => run(() => lockCrewSchedule(opportunityId)), [run, opportunityId]);
  const releaseSchedule = useCallback(() => run(() => releaseCrewSchedule(opportunityId)), [run, opportunityId]);
  // Crew forms (tab: "onsite" | "extras" | "warranty"): the send is recorded on the job with the number or address used; both return the record and linkToken.
  const sendForm = useCallback((tab, body) => run(() => sendCrewForm(opportunityId, tab, body)), [run, opportunityId]);
  const formLink = useCallback((tab) => run(() => getCrewFormLink(opportunityId, tab)), [run, opportunityId]);
  // Pre-start: both return the record and linkToken (the crew's link).
  const sendPreStart = useCallback((body) => run(() => sendPreStartPack(opportunityId, body)), [run, opportunityId]);
  const preStartLink = useCallback(() => run(() => getPreStartLink(opportunityId)), [run, opportunityId]);

  // The client's CCEW link: sharing records who it goes to; both return the record and linkToken.
  const shareCcew = useCallback((body) => run(() => shareCcewWithClient(opportunityId, body)), [run, opportunityId]);
  const ccewLink = useCallback(() => run(() => getCcewLink(opportunityId)), [run, opportunityId]);

  // Reads the record again without the loading state, to show what the crew have filled in. Skipped while a change of ours is still waiting to be saved.
  const refresh = useCallback(async () => {
    const busy = () => keysOf(pending.current).length || saves.has(opportunityId);
    if (!opportunityId || busy()) return;
    try {
      const data = await getConstruction(opportunityId);
      if (!busy()) take(data);
    } catch {
      // The next refresh tries again; the screen keeps what it has.
    }
  }, [opportunityId, take]);

  return {
    record,
    update,
    persistence: "server",
    status,
    error,
    saveError,
    clearSaveError: () => setSaveError(""),
    reload: load,
    offerDates,
    answerDates,
    shareDates,
    datesLink,
    lockSchedule,
    releaseSchedule,
    sendPreStart,
    preStartLink,
    sendForm,
    formLink,
    shareCcew,
    ccewLink,
    refresh,
  };
}
