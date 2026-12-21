// Task 3: lock the crew and the dates. The install window, then for each crew
// (internal or external) the days it works the job, taken from the crew
// calendar: a day that is free can be booked, one that is on leave, not
// available or booked for another job cannot. Locking holds the days on the
// calendar for this job; the server refuses a day that is no longer free.

import { useMemo, useState } from "react";
import { Lock, Unlock } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import { isoDay } from "@/features/construction/tasks/dates";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

const PARTS = [
  ["", "Not booked"],
  ["full", "Full day"],
  ["first", "Morning"],
  ["second", "Afternoon"],
];
const STATE_LABEL = { full: "Booked all day", first: "Booked morning", second: "Booked afternoon", leave: "On leave", unavailable: "Not available" };
const MAX_ROWS = 62;

const daysBetween = (start, end) => {
  const out = [];
  if (!start || !end || end < start) return out;
  const d = new Date(`${start}T12:00:00`);
  while (isoDay(d) <= end && out.length <= MAX_ROWS) {
    out.push(isoDay(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
};
const isWeekday = (iso) => ![0, 6].includes(new Date(`${iso}T12:00:00`).getDay());

export default function LockCrewTask({ opp, record, update, canEdit, tasks, t, job }) {
  const { activeCrews, stateOf, heldOf, refresh } = useCrewCalendar();
  const slot = (tasks.customer_slots?.slots || []).find((s) => s.id === tasks.customer_slots?.confirmedId);
  const chosen = tasks.crew_availability?.internal === "no" ? tasks.crew_availability?.externalCrewId : tasks.crew_availability?.crewId;
  const [start, setStart] = useState(record.installWindowStart || slot?.date || "");
  const [end, setEnd] = useState(record.installWindowEnd || record.installWindowStart || slot?.date || "");
  const [crewId, setCrewId] = useState(String(chosen || record.crew[0]?.crewId || ""));
  const [bookings, setBookings] = useState(() => record.crew.map((b) => ({ crewId: b.crewId, date: b.date, part: b.part })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = Boolean(t.lockedAt) && record.crew.length > 0;
  const bad = start && end && end < start;
  const days = useMemo(() => daysBetween(start, end), [start, end]);
  const crew = activeCrews.find((c) => String(c.id) === crewId);
  const partOf = (iso) => bookings.find((b) => String(b.crewId) === crewId && b.date === iso)?.part || "";

  // A day is bookable for this job when it is free, or already held for this job.
  const status = (iso) => {
    const held = heldOf(crew.id, iso);
    if (held && held.id === opp.id) return { ok: true };
    const state = stateOf(crew.id, iso);
    if (state === "free") return { ok: true };
    return { ok: false, label: held ? `Booked for ${held.number || "another job"}` : STATE_LABEL[state] };
  };
  const setPart = (iso, part) =>
    setBookings((bs) => {
      const rest = bs.filter((b) => !(String(b.crewId) === crewId && b.date === iso));
      return part ? [...rest, { crewId: crew.id, date: iso, part }] : rest;
    });
  const fillWeekdays = () =>
    setBookings((bs) => [
      ...bs.filter((b) => String(b.crewId) !== crewId),
      ...days.filter((iso) => isWeekday(iso) && status(iso).ok).map((iso) => ({ crewId: crew.id, date: iso, part: "full" })),
    ]);
  const summary = activeCrews
    .map((c) => ({ crew: c, n: bookings.filter((b) => b.crewId === c.id).length }))
    .filter((x) => x.n > 0);

  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const lock = () => run(async () => {
    const inWindow = bookings.filter((b) => b.date >= start && b.date <= end);
    await job.lockSchedule({ installWindowStart: start, installWindowEnd: end, electricalContractor: record.electricalContractor, civilContractor: record.civilContractor, bookings: inWindow });
  });
  const release = () => run(async () => {
    await job.releaseSchedule();
    setBookings([]);
  });

  return (
    <div>
      {slot ? (
        <p className="lede" style={{ marginBottom: 12 }}>
          Customer confirmed {formatDate(slot.date)} ({slot.time}).
        </p>
      ) : (
        <Alert tone="info">The customer has not confirmed a date yet (Customer slots).</Alert>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {bad ? <Alert tone="danger">The window ends before it starts.</Alert> : null}
      {days.length > MAX_ROWS ? <Alert tone="warning">Showing the first {MAX_ROWS} days of the window.</Alert> : null}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <Field label="Install start">
          <input type="date" disabled={!canEdit} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Install end">
          <input type="date" disabled={!canEdit} min={start || undefined} value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="Electrical contractor">
          <input disabled={!canEdit} value={record.electricalContractor} onChange={(e) => update({ electricalContractor: e.target.value })} />
        </Field>
        <Field label="Civil contractor">
          <input disabled={!canEdit} value={record.civilContractor} onChange={(e) => update({ civilContractor: e.target.value })} />
        </Field>
      </div>

      <h3 style={{ marginBottom: 8 }}>Crew days</h3>
      {activeCrews.length === 0 ? (
        <Alert tone="warning">No active crews. Add internal or external crews in the Control Centre (Crews).</Alert>
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
            <Field label="Crew" hint="book one crew at a time; pick another to add it">
              <select value={crewId} onChange={(e) => setCrewId(e.target.value)}>
                <option value="">Choose a crew</option>
                {activeCrews.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
            </Field>
            {canEdit && crew && days.length ? (
              <button type="button" className="btn btn-ghost" onClick={fillWeekdays}>
                Book every free weekday
              </button>
            ) : null}
          </div>

          {crew && days.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>{crew.name} on the calendar</th>
                    <th>Book</th>
                  </tr>
                </thead>
                <tbody>
                  {days.slice(0, MAX_ROWS).map((iso) => {
                    const s = status(iso);
                    const held = heldOf(crew.id, iso)?.id === opp.id;
                    return (
                      <tr key={iso}>
                        <td>{formatDate(iso)}</td>
                        <td>{s.ok ? <Badge tone={held ? "info" : "success"}>{held ? "Booked for this job" : "Free"}</Badge> : <Badge tone="warning">{s.label}</Badge>}</td>
                        <td>
                          <select disabled={!canEdit || !s.ok} value={partOf(iso)} onChange={(e) => setPart(iso, e.target.value)} aria-label={`Booking for ${iso}`}>
                            {PARTS.map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="row-meta">{crew ? "Set the install window to see the days." : "Choose a crew to see which days it is free."}</p>
          )}

          {summary.length ? (
            <p className="row-meta" style={{ marginTop: 8 }}>
              Booked: {summary.map((x) => `${x.crew.name} ${x.n} day${x.n === 1 ? "" : "s"}`).join(" · ")}
            </p>
          ) : null}
        </>
      )}

      {canEdit ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <button type="button" className="btn btn-primary" disabled={busy || bad || !start || !end || bookings.length === 0} onClick={lock}>
            <Lock size={14} /> {locked ? "Update the booking" : "Lock crew & dates"}
          </button>
          {locked ? (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={release}>
              <Unlock size={14} /> Release the crew
            </button>
          ) : null}
        </div>
      ) : null}
      {locked ? <p className="row-meta" style={{ marginTop: 8 }}>Locked{t.lockedBy ? ` by ${t.lockedBy}` : ""} {t.lockedAt ? formatDate(t.lockedAt, { withTime: true }) : ""}. The days are held for this job on the crew calendar.</p> : null}
    </div>
  );
}
