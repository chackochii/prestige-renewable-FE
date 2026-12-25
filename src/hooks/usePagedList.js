// One page of a list the API pages, held by the component that shows it.
//
//   const list = usePagedList(listSuppliers, unitId ? { page, pageSize: PAGE_SIZE, search } : null);
//   list.items  – the rows of the page (empty while a different list is loading)
//   list.total  – how many rows match across every page, for <Pagination>
//   list.extra  – whatever else the endpoint sends about the whole list (counts, totals)
//   list.loading / list.ready / list.error / list.reload()
//
// `fetcher(params)` is an api module function that returns { items, total, ...extra }
// (see unwrapList). Pass `null` as the params to wait (no unit yet, no permission).
//
// Changing the page keeps the rows already on screen until the next page lands
// (they show dimmed through `loading`, instead of flashing an empty list); changing
// anything else — the search, a filter, the unit — shows nothing of the old list.
// Answers that arrive late for an earlier request are dropped.

import { useCallback, useEffect, useState } from "react";
import { getErrorMessage } from "@/services/api/client";

const PAGE_KEYS = ["page", "pageSize"];

/** The params without the page: what makes it the same list. */
const listIdentity = (params) => JSON.stringify(Object.fromEntries(Object.entries(params ?? {}).filter(([key]) => !PAGE_KEYS.includes(key))));

const NOTHING = { key: null, identity: null, items: [], total: 0, extra: {}, error: "" };

export function usePagedList(fetcher, params) {
  const key = params ? JSON.stringify(params) : null;
  const identity = params ? listIdentity(params) : null;
  const [held, setHeld] = useState(NOTHING);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (key === null) return undefined;
    let alive = true;
    fetcher(JSON.parse(key))
      .then((result) => {
        // eslint-disable-next-line no-unused-vars
        const { items, total, page, pageSize, ...extra } = result;
        if (alive) setHeld({ key, identity, items, total, extra, error: "" });
      })
      .catch((err) => {
        if (alive) setHeld({ ...NOTHING, key, identity, error: getErrorMessage(err, "The list could not be loaded.") });
      });
    return () => {
      alive = false;
    };
    // `key` and `identity` stand for `params`; `fetcher` is a module function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const answered = held.key === key;
  // Rows of another page of this same list stay up while the new page loads.
  const sameList = held.identity === identity;
  const shown = answered || sameList;
  return {
    items: shown ? held.items : NOTHING.items,
    total: shown ? held.total : 0,
    extra: shown ? held.extra : NOTHING.extra,
    error: answered ? held.error : "",
    loading: key !== null && !answered,
    ready: answered,
    reload,
  };
}

export default usePagedList;
