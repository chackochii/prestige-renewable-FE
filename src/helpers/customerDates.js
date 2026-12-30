// The install dates the office offers the customer (Construction → Crew & dates).
// The customer can only accept them, or reject them with a reason. Each offer is
// kept on the customer_slots task (task.offers, newest last) with its answer.
// Mirrors prestige-renewable-BE/modules/construction/dateOffers.js.

export const PART_LABEL = { full: "All day", first: "Morning", second: "Afternoon" };

/** The newest offer on the customer_slots task, or null when none was ever made. */
export const currentOffer = (task) => {
  const list = Array.isArray(task?.offers) ? task.offers : [];
  return list.length ? list[list.length - 1] : null;
};

/** The offers before the newest one, newest first: what the customer was offered and said before. */
export const earlierOffers = (task) => (Array.isArray(task?.offers) ? task.offers.slice(0, -1).reverse() : []);

/** Whether an offer is still standing: waiting for the customer's answer, or accepted and not yet locked. */
export const isStanding = (offer) => offer?.status === "offered" || offer?.status === "accepted";

/** "Mon 5 Jan – Thu 8 Jan" style range of an offer's dates, as [first, last] ISO dates ("" when none). */
export const offerRange = (offer) => {
  const days = (offer?.days ?? []).map((d) => d.date);
  return [days[0] ?? "", days[days.length - 1] ?? ""];
};

/**
 * Why the Customer dates step cannot be marked complete yet ("" when it can): the customer has to
 * have accepted the dates on offer.
 */
export const offerBlocker = (task) => {
  const offer = currentOffer(task);
  if (!offer || offer.status === "withdrawn") return "Offer dates to the customer first.";
  if (offer.status === "offered") return "Waiting for the customer to accept the dates.";
  if (offer.status === "rejected") return "The customer rejected the dates. Offer new ones.";
  return "";
};

/** Where the office's side of the offer stands, for a badge: { label, tone }. */
export const offerBadge = (offer, locked) => {
  if (locked) return { label: "Locked in", tone: "success" };
  switch (offer?.status) {
    case "offered":
      return { label: "Waiting for the customer", tone: "warning" };
    case "accepted":
      return { label: "Accepted", tone: "success" };
    case "rejected":
      return { label: "Rejected", tone: "danger" };
    case "withdrawn":
      return { label: "Withdrawn", tone: "neutral" };
    default:
      return { label: "Not offered", tone: "neutral" };
  }
};

/** The next `count` working days (Monday to Friday) from `from` (inclusive), as ISO dates. */
export const workingDays = (from, count) => {
  const out = [];
  const day = new Date(`${from}T12:00:00Z`);
  while (out.length < count) {
    const dow = day.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
};
