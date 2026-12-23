// One job's procurement record, from the procurement slice: shared by the
// procurement page and the opportunity page's panels, and changed through the
// API (every change returns the whole job). Whether every line is secured
// (job.summary.ready, which Proceed to Construction waits on) changes outside
// this screen — stock is received in Inventory — so the job is read again each
// time a screen that needs it opens, and when the browser tab is brought back.

import { useCallback, useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "@/store";
import { clearJobError, fetchProcurementJob, releaseLine, requestAllLines, requestStock, secureAllLines, reserveLine, saveBoq, saveGreenDeal, withdrawRequest } from "@/slices/procurementSlice";

const FRESH_MS = 15000;
// Several panels on one page ask for the same job at once: one request serves them all.
const reading = new Set();
const readAgain = (dispatch, id) => {
  if (reading.has(id)) return;
  reading.add(id);
  dispatch(fetchProcurementJob(id)).finally(() => reading.delete(id));
};

export function useProcurementJob(opportunityId, { enabled = true } = {}) {
  const id = opportunityId ? Number(opportunityId) : null;
  const dispatch = useAppDispatch();
  const job = useAppSelector((state) => (id ? state.procurement.jobs[id] : null) ?? null);
  const status = useAppSelector((state) => (id ? state.procurement.jobStatus[id] : null) ?? "idle");
  const error = useAppSelector((state) => (id ? state.procurement.jobError[id] : null) ?? null);
  const fetchedAt = useAppSelector((state) => (id ? state.procurement.jobFetchedAt[id] : 0) ?? 0);
  const fetchedAtRef = useRef(fetchedAt);
  fetchedAtRef.current = fetchedAt;

  // Every time a screen that needs the job opens (or the job it shows changes).
  useEffect(() => {
    if (enabled && id) readAgain(dispatch, id);
  }, [enabled, id, dispatch]);

  // Back on this tab after receiving stock somewhere else.
  useEffect(() => {
    if (!enabled || !id) return undefined;
    const again = () => {
      if (document.visibilityState === "visible" && Date.now() - fetchedAtRef.current > FRESH_MS) readAgain(dispatch, id);
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
  }, [enabled, id, dispatch]);

  const run = useCallback((thunk) => dispatch(thunk).unwrap(), [dispatch]);
  const reload = useCallback(() => (id ? dispatch(fetchProcurementJob(id)) : null), [id, dispatch]);

  return {
    job,
    status,
    error,
    reload,
    clearError: useCallback(() => id && dispatch(clearJobError(id)), [id, dispatch]),
    saveBoq: useCallback((body) => run(saveBoq({ id, body })), [id, run]),
    reserve: useCallback((body) => run(reserveLine({ id, body })), [id, run]),
    secureAll: useCallback(() => run(secureAllLines({ id })), [id, run]),
    requestAll: useCallback(() => run(requestAllLines({ id })), [id, run]),
    release: useCallback((body) => run(releaseLine({ id, body })), [id, run]),
    requestStock: useCallback((body) => run(requestStock({ id, body })), [id, run]),
    withdrawRequest: useCallback((requestId) => run(withdrawRequest({ id, requestId })), [id, run]),
    saveGreenDeal: useCallback((body) => run(saveGreenDeal({ id, body })), [id, run]),
  };
}
