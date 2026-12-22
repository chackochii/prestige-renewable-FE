// The current unit's approved marketing campaigns, for a lead's "Campaign"
// picker. Read once per unit. Anyone who captures or edits leads may read
// them; without that permission the list is simply empty and the picker hidden.

import { useEffect, useState } from "react";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { listCampaignOptions } from "@/services/api/marketingApi";

const cache = new Map(); // unit id → options

export function useCampaignOptions() {
  const { unitId } = useBusinessUnit();
  const [options, setOptions] = useState(() => cache.get(unitId) || []);

  useEffect(() => {
    if (!unitId) return undefined;
    let alive = true;
    listCampaignOptions({ businessUnitId: unitId })
      .then((list) => {
        cache.set(unitId, list || []);
        if (alive) setOptions(list || []);
      })
      .catch(() => {
        if (alive) setOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [unitId]);

  return options;
}

export default useCampaignOptions;
