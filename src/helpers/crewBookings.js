// How a crew's day is split between its mark (free) and the jobs booked onto it.
// A day has two halves: the morning ("first") and the afternoon ("second").

/** The halves of the day a mark leaves free. */
export const FREE_PARTS = { full: ["first", "second"], first: ["first"], second: ["second"] };

/** The halves a booking part takes. */
export const partsOf = (part) => (part === "full" ? ["first", "second"] : [part]);

/** The halves of a day that jobs hold: a Set of "first" / "second". */
export const takenHalves = (jobs) => new Set((jobs || []).flatMap((b) => partsOf(b.part)));

/** The halves a crew is still free for: marked free, and not held by a job. */
export const freeHalves = (mark, jobs) => {
  const taken = takenHalves(jobs);
  return (FREE_PARTS[mark] ?? []).filter((p) => !taken.has(p));
};
