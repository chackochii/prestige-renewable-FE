// The days the customer can do (Construction → Crew & dates). They are kept as
// half-days { date: "YYYY-MM-DD", time: "morning" | "afternoon" }.

export const TIMES = ["morning", "afternoon"];

/** A record from before these were kept holds the offered slots and the one confirmed: only that one counts. */
export const availabilityOf = (task) => {
  const slots = task?.slots ?? [];
  return task?.source ? slots : slots.filter((s) => s.id === task?.confirmedId);
};

/** [{ date, morning, afternoon }], soonest first. */
export const daysOfSlots = (slots) => {
  const days = new Map();
  for (const s of slots) days.set(s.date, { ...(days.get(s.date) ?? { date: s.date, morning: false, afternoon: false }), [s.time]: true });
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
};

export const timeLabel = (day) => (day.morning && day.afternoon ? "All day" : day.morning ? "Morning only" : "Afternoon only");
