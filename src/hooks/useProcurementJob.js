// One job's procurement record, from the procurement slice: fetched on first
// use, shared by the procurement page and the opportunity page's panels, and
// changed through the API (every change returns the whole job).

import { useCallback, useEffect } from "react";
import { useAppDispatch, useAppSelector } from "@/store";
import { clearJobError, fetchProcurementJob, releaseLine, requestAllLines, requestStock, secureAllLines, reserveLine, saveBoq, saveGreenDeal, withdrawRequest } from "@/slices/procurementSlice";

export function useProcurementJob(opportunityId, { enabled = true } = {}) {
  const id = opportunityId ? Number(opportunityId) : null;
  const dispatch = useAppDispatch();
  const job = useAppSelector((state) => (id ? state.procurement.jobs[id] : null) ?? null);
  const status = useAppSelector((state) => (id ? state.procurement.jobStatus[id] : null) ?? "idle");
  const error = useAppSelector((state) => (id ? state.procurement.jobError[id] : null) ?? null);

  useEffect(() => {
    if (enabled && id && status === "idle") dispatch(fetchProcurementJob(id));
  }, [enabled, id, status, dispatch]);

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
