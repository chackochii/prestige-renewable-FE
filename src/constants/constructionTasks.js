// The construction stage's tasks, in order. `blocker(t, record)` returns why a
// task cannot be marked complete yet ("" when it can); `t` is the task's own
// data, `record` the whole site-works record (see useConstructionJob).
import { isoDay } from "@/features/construction/tasks/dates";
import { availabilityOf } from "@/helpers/customerDates";
import { crewIdsOf } from "@/helpers/crewTeam";

const allTicked = (items) => (t) => (items.every((i) => t.checked?.[i.key]) ? "" : "Tick every item first.");

export const TOOL_ITEMS = [
  { key: "drill", label: "Drills, bits and impact driver" },
  { key: "ladders", label: "Ladders and roof access gear" },
  { key: "harness", label: "Harnesses and edge protection" },
  { key: "meter", label: "Multimeter and insulation tester" },
  { key: "crimp", label: "MC4 crimpers and cable cutters" },
  { key: "ppe", label: "PPE for every crew member" },
];
export const LABELLING_ITEMS = [
  { key: "isolators", label: "AC and DC isolators labelled" },
  { key: "board", label: "Switchboard labelled, including the solar supply main switch" },
  { key: "cables", label: "DC cabling labelled" },
  { key: "inverter", label: "Inverter and meter labelled" },
  { key: "shutdown", label: "Rapid shutdown / warning signage fitted" },
];
export const COMMISSIONING_ITEMS = [
  { key: "testing", label: "Electrical tests recorded (insulation, polarity, earth)" },
  { key: "grid", label: "Inverter energised and grid settings confirmed" },
  { key: "monitoring", label: "Monitoring online and reporting" },
  { key: "walkthrough", label: "Customer walkthrough done and handover pack given" },
];
export const CLEANUP_ITEMS = [
  { key: "waste", label: "Packaging and offcuts removed" },
  { key: "swept", label: "Roof, gutters and driveway swept" },
  { key: "access", label: "Gates, doors and switchboard left as found" },
  { key: "customer", label: "Customer happy with the site" },
];

const signed = (what) => (t) => (t.signedBy?.trim() ? "" : `Enter who signed the ${what} off.`);

export const CONSTRUCTION_TASKS = [
  {
    key: "crew_availability",
    label: "Crew availability",
    title: "Crew availability",
    description: "See which crews are free and choose who does the job. Pick one crew or several.",
    blocker: (t) => (crewIdsOf(t).length || t.externalTeam?.trim() ? "" : "Pick at least one crew."),
  },
  {
    key: "customer_slots",
    label: "Customer dates",
    title: "Customer dates",
    description: "The days the customer can do: tick them on the phone, or let the customer pick from a link.",
    blocker: (t) => (availabilityOf(t).length ? "" : "Record at least one day the customer can do."),
  },
  {
    key: "lock_crew",
    label: "Lock crew & date",
    title: "Lock crew & date",
    description: "Book the crew on the customer's days.",
    blocker: (t, r) => {
      if (!t.lockedAt) return "Lock the crew and dates first.";
      if (!r.installWindowStart || !r.installWindowEnd) return "Set the install start and end dates.";
      if (r.installWindowEnd < r.installWindowStart) return "The window ends before it starts.";
      if (r.crew.length === 0) return "Book at least one crew day.";
      const canDo = new Set(availabilityOf(r.tasks.customer_slots).map((s) => s.date));
      const today = isoDay(new Date());
      if (r.crew.some((b) => b.date >= today && !canDo.has(b.date))) return "A booked day is not one the customer can do: update the booking.";
      return "";
    },
  },
  {
    key: "job_details",
    label: "Job details to crew",
    title: "Job details to crew",
    description: "The job pack for the crew: address, system, access notes and anything the customer asked for.",
    blocker: () => "",
  },
  {
    key: "boq_signoff",
    label: "BOQ sign-off",
    title: "BOQ sign-off",
    description: "The crew lead confirms the bill of quantities matches what was delivered.",
    blocker: signed("BOQ"),
  },
  { key: "tools", label: "Tools checklist", title: "Tools checklist", description: "Everything on the truck before leaving the yard.", items: TOOL_ITEMS, blocker: (t) => allTicked(TOOL_ITEMS)(t) },
  { key: "swms", label: "SWMS sign-off", title: "SWMS sign-off", description: "Safe work method statement read and signed by the crew on site.", blocker: (t) => (t.signedBy?.trim() ? (t.file ? "" : "Upload the signed SWMS.") : "Enter who signed the SWMS off.") },
  {
    key: "installation",
    label: "Installation",
    title: "Installation",
    description: "Record when the install started and finished.",
    blocker: (t) => {
      if (!t.startedOn) return "Enter the day the install started.";
      if (!t.finishedOn) return "Enter the day the install finished.";
      if (t.finishedOn < t.startedOn) return "It finished before it started.";
      return "";
    },
  },
  {
    key: "extra_materials",
    label: "Extra materials",
    title: "Extra materials",
    description: "Anything used beyond the accepted quote. Each one is a variation for the customer to approve. Add photos of what was used and upload the bills.",
    blocker: (t, r) => {
      if (t.none) return "";
      if (r.variations.length === 0) return "Add the extras, or tick that none were needed.";
      if (!(t.photos || []).length) return "Add a photo of the extra materials.";
      if (!(t.bills || []).length) return "Upload the bill for the extra materials.";
      return "";
    },
  },
  { key: "labelling", label: "Labelling", title: "Labelling", description: "Labels and signage the installation standard calls for.", items: LABELLING_ITEMS, blocker: (t) => allTicked(LABELLING_ITEMS)(t) },
  { key: "commissioning", label: "Commissioning", title: "Commissioning", description: "Test, energise and hand over.", items: COMMISSIONING_ITEMS, blocker: (t) => allTicked(COMMISSIONING_ITEMS)(t) },
  {
    key: "green_deal_photos",
    label: "Green Deal photos",
    title: "Green Deal photos",
    description: "Installation photos uploaded against the Green Deal job.",
    blocker: (t) => (t.uploaded ? "" : "Tick that the photos are uploaded."),
  },
  { key: "cleanup", label: "Site clean-up", title: "Site clean-up", description: "Leave the site as you found it.", items: CLEANUP_ITEMS, blocker: (t) => allTicked(CLEANUP_ITEMS)(t) },
  {
    key: "serials",
    label: "Warranty & serial numbers",
    title: "Warranty & serial numbers",
    description: "Record the serial number and warranty period of each installed product (panels, inverter, battery).",
    blocker: (t) => ((t.serials || []).some((r) => r.serial?.trim()) || t.noSerials ? "" : "Add the serial numbers, or tick that none apply."),
  },
  {
    key: "handover",
    label: "Handover to the client",
    title: "Handover to the client",
    description: "Give the customer their warranty certificates and documents (manuals, test results, monitoring login).",
    blocker: (t) => {
      if (!t.sentTo?.trim()) return "Say who the warranty and documents were given to.";
      if (!t.sentOn) return "Enter the handover date.";
      if (!t.docsSent) return "Tick that the warranty and documents have been handed over.";
      return "";
    },
  },
  {
    key: "share_docs",
    label: "Share documents",
    title: "Share documents",
    description: "Documents the client has to be given, sent as a secure download link.",
    blocker: (t) => {
      if (!t.ccew) return "Upload the CCEW.";
      if (t.ccewShare?.fileId === Number(t.ccew.id)) return "";
      return t.ccewShare ? "The CCEW has changed: share it with the client again." : "Share the CCEW with the client.";
    },
  },
];

// Photos: each of these four tasks needs PHOTOS_PER_TASK photos before it can be
// completed; the Green Deal task then checks every one of them.
export const PHOTOS_PER_TASK = 10;
export const PHOTO_TASKS = ["installation", "labelling", "commissioning", "cleanup"];
for (const def of CONSTRUCTION_TASKS) {
  if (!PHOTO_TASKS.includes(def.key)) continue;
  const base = def.blocker;
  def.photos = PHOTOS_PER_TASK;
  def.blocker = (t, r) => {
    const missing = PHOTOS_PER_TASK - (t.photos || []).length;
    return base(t, r) || (missing > 0 ? `Add ${missing} more photo${missing === 1 ? "" : "s"} (${PHOTOS_PER_TASK} needed).` : "");
  };
}
const greenDeal = CONSTRUCTION_TASKS.find((d) => d.key === "green_deal_photos");
greenDeal.blocker = (t, r) => {
  for (const key of PHOTO_TASKS) {
    const photos = r.tasks[key]?.photos || [];
    const label = CONSTRUCTION_TASKS.find((d) => d.key === key).label;
    if (photos.length < PHOTOS_PER_TASK) return `${label}: add ${PHOTOS_PER_TASK - photos.length} more photo(s) first.`;
    if (photos.some((p) => !p.valid)) return `${label}: approve every photo for Green Deal.`;
  }
  return t.uploaded ? "" : "Tick that the photos are uploaded.";
};

/**
 * What the crew sees: five tabs, each holding the tasks above that belong
 * together. The tasks keep their own record keys, so nothing saved is lost.
 */
export const CONSTRUCTION_TABS = [
  { key: "scheduling", label: "Crew & dates", title: "Crew and dates", description: "Find a crew, record the days the customer can do and book the crew on them.", tasks: ["crew_availability", "customer_slots", "lock_crew"] },
  { key: "prestart", label: "Pre-start", title: "Before leaving for site", description: "Job pack, bill of quantities, tools and safety paperwork.", tasks: ["job_details", "boq_signoff", "tools", "swms"] },
  { key: "onsite", label: "Install & commission", title: "Install and commission", description: "The work on site, from the first panel to a clean driveway.", tasks: ["installation", "labelling", "commissioning", "green_deal_photos", "cleanup"] },
  { key: "extras", label: "Extra materials", title: "Extra materials", description: "Anything used beyond the accepted quote.", tasks: ["extra_materials"] },
  { key: "warranty", label: "Warranty & handover", title: "Warranty and handover", description: "Serial numbers and warranties, then the handover pack to the client.", tasks: ["serials", "handover", "share_docs"] },
];

/** A tab's state from its tasks: done once all are, otherwise the first open tab is "now". */
export function tabStatuses(tasks) {
  let nowSeen = false;
  return CONSTRUCTION_TABS.map((tab) => {
    if (tab.tasks.every((k) => tasks[k]?.done)) return "done";
    if (!nowSeen) {
      nowSeen = true;
      return "now";
    }
    return "todo";
  });
}
