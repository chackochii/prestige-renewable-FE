// The crews picked for a job in the Crew availability step. A job can have several.
// Jobs saved before that hold one crew (crewId for an internal crew, externalCrewId for an external one).

/** The ids of the crews picked: [number]. */
export const crewIdsOf = (t) => {
  const ids = Array.isArray(t?.crewIds) ? t.crewIds : [t?.crewId, t?.externalCrewId];
  return [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
};
