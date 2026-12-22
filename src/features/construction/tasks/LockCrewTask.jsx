// Task 3: book the crews on the customer's days. A job can have several crews, so
// every crew picked in the first step gets a column (and another can be added);
// say how many days the job needs and book them all in one go, or set each crew's
// day by hand. A crew can be booked when the customer can do the day, the crew
// marked itself free for it and no other job has that time. Locking holds the
// days on the crew calendar for this job; the server checks them again.

import { useEffect, useMemo, useState } from "react";
import { Lock, Unlock } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import CalendarStatus from "@/features/construction/tasks/CalendarStatus";
import { dayLabel } from "@/features/construction/tasks/dates";
import { crewIdsOf } from "@/helpers/crewTeam";
import { availabilityOf, daysOfSlots, timeLabel } from "@/helpers/customerDates";
import { formatDate, todayIso } from "@/helpers/dateTimeHelpers";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

const PART_LABEL = { full: "all day", first: "morning", second: "afternoon" };
const OPEN_LABEL = { first: "Free morning only", second: "Free afternoon only" };
const AWAY_LABEL = { leave: "On leave", unavailable: "Not available" };

// The halves of the day the customer said they can do → the booking part; and back.
const halvesOf = (day) => [...(day.morning ? ["first"] : []), ...(day.afternoon ? ["second"] : [])];
const partOfHalves = (halves) => (halves.length === 2 ? "full" : halves[0] || "");
const beyond = (part, day) => (part === "full" ? !(day.morning && day.afternoon) : part === "first" ? !day.morning : !day.afternoon);
const asBookings = (crew) => crew.map((b) => ({ crewId: b.crewId, date: b.date, part: b.part }));
const signature = (list) => list.map((b) => `${b.crewId}:${b.date}:${b.part}`).sort().join("|");

export default function LockCrewTask({ opp, unit, record, update, canEdit, tasks, t, job }) {
  const calendar = useCrewCalendar();
  const { crews, activeCrews, stateOf, heldOf, openParts, refresh, loadThrough, crewsStatus, calendarStatus } = calendar;
  const ready = crewsStatus === "ready" && calendarStatus === "ready";
  const chosen = crewIdsOf(tasks.crew_availability);
  // Nothing here is copied from the record until it is changed, so what loads or is saved elsewhere shows at once.
  const [added, setAdded] = useState([]); // crews added here on top of the ones picked in step 1
  const [draft, setDraft] = useState(null); // bookings changed here and not locked yet
  const [wanted, setWanted] = useState(null); // days needed, as typed
  const [short, setShort] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const saved = useMemo(() => asBookings(record.crew), [record.crew]);
  const bookings = draft ?? saved;
  const canDo = useMemo(() => new Map(daysOfSlots(availabilityOf(tasks.customer_slots)).map((d) => [d.date, d])), [tasks.customer_slots]);
  const today = todayIso(unit?.timezone); // the business unit's day, as the server counts it
  const upcoming = [...canDo.keys()].filter((d) => d >= today);
  const needed = wanted ?? String(new Set(saved.map((b) => b.date)).size || 1);

  // The crews on this job: picked in step 1, added here, or already booked (a crew made inactive since can be taken off).
  const teamIds = [...new Set([...chosen, ...added, ...bookings.map((b) => b.crewId)])];
  const team = teamIds.map((id) => crews.find((c) => c.id === id)).filter((c) => c && (c.active || bookings.some((b) => b.crewId === c.id)));
  const addable = activeCrews.filter((c) => !teamIds.includes(c.id));
  const rows = [...new Set([...upcoming, ...bookings.map((b) => b.date)])].sort();
  const last = rows[rows.length - 1];
  const partOf = (crewId, iso) => bookings.find((b) => b.crewId === crewId && b.date === iso)?.part || "";

  useEffect(() => {
    if (last) loadThrough(last);
  }, [last, loadThrough]);

  // What the crew can take on a day for this job: the halves it is free for (this job's own booking counts as free).
  const openFor = (crew, iso) => (crew.active && iso >= today && canDo.has(iso) ? openParts(crew.id, iso, opp.id) : []);
  const statusOf = (crew, iso) => {
    if (iso < today) return { label: "Past", tone: "neutral" };
    const open = openParts(crew.id, iso, opp.id);
    if (saved.some((b) => b.crewId === crew.id && b.date === iso)) return { label: "Booked for this job", tone: "info" };
    if (open.length === 2) return { label: "Free all day", tone: "success" };
    if (open.length === 1) return { label: OPEN_LABEL[open[0]], tone: "success" };
    const others = heldOf(crew.id, iso).filter((b) => b.id !== opp.id);
    if (others.length) return { label: `Booked for ${others[0].number || "another job"}`, tone: "warning" };
    const state = stateOf(crew.id, iso);
    return { label: AWAY_LABEL[state] ?? "Not marked free", tone: "warning" };
  };
  // Any part the crew can take on a day the customer can do; otherwise only what is booked already.
  const optionsFor = (crew, iso) => {
    const open = openFor(crew, iso);
    const keep = [partOf(crew.id, iso), saved.find((b) => b.crewId === crew.id && b.date === iso)?.part];
    return [
      ["", "Not booked"],
      ["full", "Full day"],
      ["first", "Morning"],
      ["second", "Afternoon"],
    ].filter(([value]) => value === "" || keep.includes(value) || (value === "full" ? open.length === 2 : open.includes(value)));
  };
  const setPart = (crew, iso, part) => {
    const rest = bookings.filter((b) => !(b.crewId === crew.id && b.date === iso));
    setDraft(part ? [...rest, { crewId: crew.id, date: iso, part }] : rest);
    setShort("");
  };
  // What a crew can be booked for on one of the customer's days: the halves both agree on.
  const bookable = (crew, iso) => {
    const day = canDo.get(iso);
    if (!day) return "";
    const open = openFor(crew, iso);
    return partOfHalves(halvesOf(day).filter((h) => open.includes(h)));
  };
  // The customer's next days, up to the number needed: those every crew on the job can take first, then the rest.
  // Every crew that can take a chosen day is booked on it.
  const bookNeeded = () => {
    const count = Math.floor(Number(needed));
    if (!(count >= 1)) {
      setShort("Enter how many days the job needs.");
      return;
    }
    const working = team.filter((c) => c.active);
    const past = bookings.filter((b) => b.date < today);
    const ranked = upcoming
      .map((date) => ({ date, who: working.filter((c) => bookable(c, date)) }))
      .filter((d) => d.who.length)
      .sort((a, b) => Number(b.who.length === working.length) - Number(a.who.length === working.length) || a.date.localeCompare(b.date))
      .slice(0, count)
      .sort((a, b) => a.date.localeCompare(b.date));
    setDraft([...past, ...ranked.flatMap((d) => d.who.map((c) => ({ crewId: c.id, date: d.date, part: bookable(c, d.date) })))]);
    const notAll = ranked.filter((d) => d.who.length < working.length);
    setShort(
      ranked.length < count
        ? `Only ${ranked.length} of the ${count} days can be booked. Ask the customer for more days, or add a crew that is free on other days.`
        : notAll.length
          ? `Not every crew is free on ${notAll.map((d) => dayLabel(d.date)).join(", ")}.`
          : "",
    );
  };

  const locked = Boolean(t.lockedAt) && record.crew.length > 0;
  const dirty = signature(bookings) !== signature(saved);
  const bookedDates = [...new Set(bookings.map((b) => b.date))].sort();
  const outside = [...new Set(bookings.filter((b) => b.date >= today && !canDo.has(b.date)).map((b) => b.date))].sort();
  const mismatched = bookings.filter((b) => b.date >= today && canDo.has(b.date) && beyond(b.part, canDo.get(b.date)));
  const nameOf = (id) => crews.find((c) => c.id === id)?.name ?? record.crew.find((b) => b.crewId === id)?.name ?? "Crew";
  const summary = [...new Set(bookings.map((b) => b.crewId))].map((id) => ({
    id,
    name: nameOf(id),
    days: bookings.filter((b) => b.crewId === id).sort((a, b) => a.date.localeCompare(b.date)),
  }));

  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
      setDraft(null);
      setWanted(null);
      setShort("");
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const lock = () => run(() => job.lockSchedule({ electricalContractor: record.electricalContractor, civilContractor: record.civilContractor, bookings }));
  const release = () => run(() => job.releaseSchedule());

  return (
    <div>
      {canDo.size ? (
        <p className="lede" style={{ marginBottom: 12 }}>
          The customer can do: {upcoming.length ? upcoming.map((d) => `${dayLabel(d)} (${timeLabel(canDo.get(d)).toLowerCase()})`).join(", ") : "none of the recorded days are still ahead - record new ones"}.
        </p>
      ) : (
        <Alert tone="info">Record the days the customer can do first (Customer dates).</Alert>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {outside.length ? (
        <Alert tone="warning">
          The customer has not said they can do {outside.map((d) => dayLabel(d)).join(", ")}. Change the booking, or add the day under Customer dates.
        </Alert>
      ) : null}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <Field label="Electrical contractor">
          <input disabled={!canEdit} value={record.electricalContractor} onChange={(e) => update({ electricalContractor: e.target.value })} />
        </Field>
        <Field label="Civil contractor">
          <input disabled={!canEdit} value={record.civilContractor} onChange={(e) => update({ civilContractor: e.target.value })} />
        </Field>
      </div>

      <h4 style={{ marginBottom: 8 }}>Crew days</h4>
      {!ready ? (
        <CalendarStatus calendar={calendar} />
      ) : team.length === 0 && addable.length === 0 ? (
        <Alert tone="warning">No active crews. Add internal or external crews in the Control Centre (Crews).</Alert>
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
            {canEdit ? (
              <>
                <Field label="Days needed">
                  <input type="number" min={1} max={60} style={{ width: 110 }} value={needed} onChange={(e) => setWanted(e.target.value)} />
                </Field>
                <button type="button" className="btn btn-ghost" disabled={!team.some((c) => c.active) || !upcoming.length} onClick={bookNeeded}>
                  Book these days for {team.length > 1 ? "every crew" : "the crew"}
                </button>
                {addable.length ? (
                  <Field label="Add another crew">
                    <select value="" onChange={(e) => e.target.value && setAdded([...added, Number(e.target.value)])}>
                      <option value="">Choose a crew</option>
                      {addable.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.type})
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
              </>
            ) : null}
          </div>
          {short ? <Alert tone="warning">{short}</Alert> : null}

          {team.length === 0 ? (
            <p className="row-meta">Pick the crews in Crew availability, or add one here, to see which of the customer's days they can take.</p>
          ) : rows.length === 0 ? (
            <p className="row-meta">There are no days to book yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Customer</th>
                    {team.map((c) => (
                      <th key={c.id}>
                        {c.name}
                        <div className="row-meta">{c.active ? c.type : "inactive"}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((iso) => (
                    <tr key={iso}>
                      <td>{dayLabel(iso, { year: "numeric" })}</td>
                      <td>{canDo.has(iso) ? timeLabel(canDo.get(iso)) : <Badge tone="warning">Not one of their days</Badge>}</td>
                      {team.map((c) => {
                        const s = statusOf(c, iso);
                        const options = optionsFor(c, iso);
                        return (
                          <td key={c.id}>
                            <Badge tone={s.tone}>{s.label}</Badge>
                            <div>
                              <select
                                disabled={!canEdit || options.length === 1}
                                value={partOf(c.id, iso)}
                                onChange={(e) => setPart(c, iso, e.target.value)}
                                aria-label={`${c.name}, ${dayLabel(iso)}`}
                              >
                                {options.map(([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {summary.length ? (
            <div style={{ marginTop: 10 }}>
              <p className="row-title">
                Install window: {dayLabel(bookedDates[0], { year: "numeric" })}
                {bookedDates.length > 1 ? ` to ${dayLabel(bookedDates[bookedDates.length - 1], { year: "numeric" })}` : ""} · {bookedDates.length} day{bookedDates.length === 1 ? "" : "s"}
              </p>
              {summary.map((x) => (
                <p key={x.id} className="row-meta">
                  {x.name}: {x.days.map((b) => `${dayLabel(b.date)} (${PART_LABEL[b.part]})`).join(", ")}
                </p>
              ))}
              {mismatched.length ? (
                <p className="row-meta">
                  Check the time with the customer: {mismatched.map((b) => `${nameOf(b.crewId)} on ${dayLabel(b.date)}: they said ${timeLabel(canDo.get(b.date)).toLowerCase()}, booked ${PART_LABEL[b.part]}`).join("; ")}.
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {canEdit ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
          <button type="button" className="btn btn-primary" disabled={busy || !ready || bookings.length === 0 || (locked && !dirty)} onClick={lock}>
            <Lock size={14} /> {locked ? "Update the booking" : "Lock crew & dates"}
          </button>
          {dirty ? (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setDraft(null); setShort(""); }}>
              Undo changes
            </button>
          ) : null}
          {locked ? (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={release}>
              <Unlock size={14} /> Release the crew
            </button>
          ) : null}
          {dirty ? <span className="row-meta">{bookings.length ? "Not saved yet." : "To take the crew off every day, use Release the crew."}</span> : null}
        </div>
      ) : null}
      {locked ? <p className="row-meta" style={{ marginTop: 8 }}>Locked{t.lockedBy ? ` by ${t.lockedBy}` : ""} {t.lockedAt ? formatDate(t.lockedAt, { withTime: true }) : ""}. The days are held for this job on the crew calendar.</p> : null}
    </div>
  );
}
