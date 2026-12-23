// The quote price list with its live stock figures, kept fresh: read when the
// screen opens (so stock received in Inventory shows the moment someone comes
// to quote) and again when the browser tab is brought back, at most every
// FRESH_MS. Returns { items, status, unitId }; see slices/priceListSlice.

import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchPriceList } from "@/slices/priceListSlice";

const FRESH_MS = 15000;

export default function usePriceList(businessUnitId) {
  const dispatch = useAppDispatch();
  const items = useAppSelector((s) => s.priceList.items);
  const status = useAppSelector((s) => s.priceList.status);
  const unitId = useAppSelector((s) => s.priceList.unitId);
  const fetchedAt = useAppSelector((s) => s.priceList.fetchedAt);
  const fetchedAtRef = useRef(fetchedAt);
  fetchedAtRef.current = fetchedAt;
  const wanted = businessUnitId ?? null;

  // Every time a screen that needs the list opens (or its unit changes).
  useEffect(() => {
    dispatch(fetchPriceList(wanted));
  }, [wanted, dispatch]);

  // Back on this tab after receiving stock somewhere else.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible" && Date.now() - fetchedAtRef.current > FRESH_MS) dispatch(fetchPriceList(wanted));
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
  }, [wanted, dispatch]);

  return { items, status, unitId };
}
