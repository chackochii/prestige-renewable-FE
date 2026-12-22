// The Home page's figures for the current unit, asked for on every visit. Pass
// { enabled: false } for someone who cannot read leads. `data` is null until it
// has loaded; a unit switch never shows the previous unit's figures.

import { useEffect, useState } from "react";
import { getHomeSummary } from "@/services/api/leadsApi";
import { getErrorMessage } from "@/services/api/client";

export function useHomeSummary({ unitId, closedSince, idleDays, enabled = true }) {
  const [state, setState] = useState({ key: "", data: null, error: "" });
  const wanted = enabled && unitId;
  const key = wanted ? `${unitId}|${closedSince}|${idleDays}` : "";

  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    getHomeSummary({ businessUnitId: unitId, closedSince, idleDays })
      .then((data) => alive && setState({ key, data, error: "" }))
      .catch((err) => alive && setState({ key, data: null, error: getErrorMessage(err, "Could not load the unit.") }));
    return () => {
      alive = false;
    };
  }, [key, unitId, closedSince, idleDays]);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : "", loading: Boolean(key) && !current };
}

export default useHomeSummary;
