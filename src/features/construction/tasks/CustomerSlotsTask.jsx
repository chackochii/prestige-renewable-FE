// Task 2: the days the customer can do. Ticked here while they are on the
// phone, or picked by the customer from a link; a day can be the morning, the
// afternoon or both. Only halves the crew picked for the job (step 1) has marked
// itself free for can be ticked (from the crew calendar; any crew until one is
// picked); each day shows how many crews are free on it. The crew is booked on
// these days in the next step.

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import SendToClient from "@/components/SendToClient";
import { COMPANY } from "@/constants/proposalTerms";
import CalendarStatus from "@/features/construction/tasks/CalendarStatus";
import { dayLabel, isoDay } from "@/features/construction/tasks/dates";
import { crewIdsOf } from "@/helpers/crewTeam";
import { availabilityOf, daysOfSlots, timeLabel, TIMES } from "@/helpers/customerDates";
import { formatDate, todayIso } from "@/helpers/dateTimeHelpers";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

const WEEKS_PER_PAGE = 4;
const PAGES = 3; // twelve weeks
const REFRESH_MS = 30000;
const SHORT = { morning: "AM", afternoon: "PM" };
const PART_OF = { morning: "first", afternoon: "second" };
const FREE_WORDS = { full: "all day", first: "morning", second: "afternoon" };

// Four weeks, Monday to Friday, counted from this week's Monday.
const weeksOf = (today, page) => {
  const start = new Date(`${today}T12:00:00`);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + page * WEEKS_PER_PAGE * 7);
  return Array.from({ length: WEEKS_PER_PAGE * 5 }, (_, i) => {
    const day = new Date(start);
    day.setDate(start.getDate() + Math.floor(i / 5) * 7 + (i % 5));
    return isoDay(day);
  });
};

export default function CustomerSlotsTask({ opp, unit, t, record, canEdit, job }) {
  const calendar = useCrewCalendar();
  const { activeCrews: unitCrews, openParts, heldOf, crewsStatus, calendarStatus } = calendar;
  const ready = crewsStatus === "ready" && calendarStatus === "ready";
  // The crews that have to be free: the ones picked in step 1 (every active crew until one is picked), as the server counts them.
  const pickedKey = crewIdsOf(record.tasks.crew_availability).join(",");
  const hasPicked = pickedKey !== "";
  const activeCrews = useMemo(() => {
    const ids = pickedKey ? pickedKey.split(",").map(Number) : [];
    return ids.length ? unitCrews.filter((c) => ids.includes(c.id)) : unitCrews;
  }, [unitCrews, pickedKey]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = todayIso(unit?.timezone); // the business unit's day, as the server counts it
  const dates = useMemo(() => weeksOf(today, page), [today, page]);
  const slots = useMemo(() => availabilityOf(t), [t]);
  const chosen = useMemo(() => daysOfSlots(slots), [slots]);
  const byDate = new Map(chosen.map((d) => [d.date, d]));
  const booked = Boolean(record.tasks.lock_crew?.lockedAt) && record.crew.length > 0;
  // A link is out and the customer has not answered it yet: look again now and then.
  const waiting = Boolean(t.linkSentAt) && !booked && !(t.source === "customer" && t.confirmedAt > t.linkSentAt);
  const { refresh: refreshJob } = job;

  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(refreshJob, REFRESH_MS);
    window.addEventListener("focus", refreshJob);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refreshJob);
    };
  }, [waiting, refreshJob]);

  // A crew can be booked when it marked itself free and no other job has that time (this job's own booking counts as free).
  const freeIn = (iso, time) => activeCrews.filter((c) => openParts(c.id, iso, opp.id).includes(PART_OF[time]));
  const freeWord = (crewId, iso) => {
    const parts = openParts(crewId, iso, opp.id);
    return FREE_WORDS[parts.length === 2 ? "full" : parts[0] === "first" ? "first" : "second"];
  };
  const freeOn = (iso) => activeCrews.filter((c) => openParts(c.id, iso, opp.id).length > 0);
  // The other jobs holding the crews that have to be free, so a day that cannot be ticked says why.
  const takenBy = (iso) => [...new Set(activeCrews.flatMap((c) => heldOf(c.id, iso).filter((b) => b.id !== opp.id).map((b) => b.number || "another job")))];

  const change = async (changes) => {
    setBusy(true);
    setError("");
    try {
      await job.changeDates(changes);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const half = (date, time) => change(byDate.get(date)?.[time] ? { remove: [{ date, time }] } : { add: [{ date, time }] });
  const whole = (date) => {
    const day = byDate.get(date);
    const all = day?.morning && day?.afternoon;
    change({ [all ? "remove" : "add"]: TIMES.map((time) => ({ date, time })) });
  };
  const drop = (date) => change({ remove: TIMES.map((time) => ({ date, time })) });

  const link = (token) => `${window.location.origin}/customer-dates/${token}`;
  const business = unit?.name || COMPANY.name;
  const messageFor = (url) =>
    [`Hi ${opp.customerFirstName || "there"},`, "", `We'd like to book your installation (${opp.number}). Please tick the days that suit you here:`, url, "", "Kind regards,", business].join("\n");
  const localOnly = /\/\/(localhost|127\.)/.test(window.location.origin);

  return (
    <div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {canEdit && ready ? (
        <>
          {activeCrews.length === 0 ? (
            <Alert tone="warning">
              {hasPicked
                ? "The crew picked for this job is not active any more. Pick another crew in step 1 (Crew availability) to see who is free."
                : "No active crews yet. Add them in the Control Centre (Crews) to see who is free."}
            </Alert>
          ) : null}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <span className="row-meta">
              On the phone? Tick every day the customer can do. Only times when {hasPicked ? "the crew picked for this job" : "a crew"} is free can be ticked.
            </span>
            <span style={{ display: "flex", gap: 6 }}>
              <button type="button" className="btn btn-sm btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
                <ChevronLeft size={14} /> Earlier
              </button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={page === PAGES - 1} onClick={() => setPage(page + 1)}>
                Later <ChevronRight size={14} />
              </button>
            </span>
          </div>
          {/* A week to a row where there is room for five; fewer across on a phone. */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(max(116px, calc((100% - 24px) / 5)), 1fr))", gap: 6, marginBottom: 18 }}>
            {dates.map((iso) => {
              const past = iso < today;
              const free = freeOn(iso);
              const taken = past ? [] : takenBy(iso);
              const day = byDate.get(iso);
              const closed = (on, ...times) => busy || past || (!on && times.some((time) => freeIn(iso, time).length === 0));
              const small = { padding: "0 4px", minWidth: 0, justifyContent: "center" };
              return (
                <div key={iso} className="card" style={{ padding: 6, opacity: past ? 0.45 : 1, display: "grid", gap: 4, minWidth: 0 }}>
                  <div className="row-title">{dayLabel(iso)}</div>
                  <div className="row-meta" title={free.map((c) => `${c.name} (${freeWord(c.id, iso)})`).join(", ")}>
                    {free.length ? `${free.length} free` : "No crew free"}
                  </div>
                  {taken.length ? (
                    <div className="row-meta" style={{ color: "var(--info)", fontWeight: 600 }} title={`Already booked for ${taken.join(", ")}`}>
                      Booked:{" "}
                      {taken.map((number, i) => (
                        <span key={number} style={{ whiteSpace: "nowrap" }}>
                          {number}
                          {i < taken.length - 1 ? ", " : ""}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className={`btn btn-sm ${day?.morning && day?.afternoon ? "btn-primary" : "btn-ghost"}`}
                    style={small}
                    disabled={closed(day?.morning && day?.afternoon, ...TIMES)}
                    aria-pressed={Boolean(day?.morning && day?.afternoon)}
                    aria-label={`All day, ${dayLabel(iso)}`}
                    onClick={() => whole(iso)}
                  >
                    All day
                  </button>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                    {TIMES.map((time) => (
                      <button
                        key={time}
                        type="button"
                        className={`btn btn-sm ${day?.[time] ? "btn-primary" : "btn-ghost"}`}
                        style={small}
                        disabled={closed(day?.[time], time)}
                        aria-pressed={Boolean(day?.[time])}
                        aria-label={`${time === "morning" ? "Morning" : "Afternoon"}, ${dayLabel(iso)}`}
                        onClick={() => half(iso, time)}
                      >
                        {SHORT[time]}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : canEdit ? (
        <CalendarStatus calendar={calendar} />
      ) : null}

      <h4 style={{ marginBottom: 8 }}>
        The customer can do {chosen.length} day{chosen.length === 1 ? "" : "s"}
      </h4>
      {chosen.length === 0 ? (
        <p className="lede">No days recorded yet.</p>
      ) : (
        <div style={{ display: "grid", gap: 8, marginBottom: 8 }}>
          {chosen.map((day) => {
            // The crews free on this day: what each is free for, across the halves the customer gave.
            const found = new Map();
            for (const slot of slots.filter((s) => s.date === day.date))
              for (const c of job.slotCrews?.[slot.id] ?? []) found.set(c.id, { ...c, parts: new Set([...(found.get(c.id)?.parts ?? []), ...(c.free === "full" ? ["first", "second"] : [c.free])]) });
            const free = [...found.values()].map((c) => ({ ...c, free: c.parts.size === 2 ? "full" : [...c.parts][0] }));
            const onDay = record.crew.filter((b) => b.date === day.date);
            return (
              <div key={day.date} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <span className="row-title">
                    {dayLabel(day.date, { year: "numeric" })} · {timeLabel(day)}{" "}
                    {onDay.length ? <Badge tone="success">Booked: {onDay.map((b) => b.name).join(", ")}</Badge> : day.date < today ? <Badge tone="neutral">Past</Badge> : null}
                  </span>
                  {day.date >= today ? <div className="row-meta">{free.length ? `Free: ${free.map((c) => `${c.name} (${c.type}, ${FREE_WORDS[c.free] ?? "free"})`).join(", ")}` : "No crew is free on this day now"}</div> : null}
                </div>
                {canEdit ? (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`Remove ${dayLabel(day.date)}`} onClick={() => drop(day.date)}>
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {chosen.length && t.confirmedAt ? (
        <p className="row-meta">
          {t.source === "customer" ? `Picked by ${t.confirmedBy} from the link` : `Recorded by ${t.confirmedBy || "the office"}`}, {formatDate(t.confirmedAt, { withTime: true })}.
        </p>
      ) : null}

      {canEdit ? (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ marginBottom: 4 }}>Or let the customer pick</h4>
          <p className="row-meta">Send a link: they see the days a crew can do over the next six weeks and tick the ones that suit them. Their answer shows up here.</p>
          {booked ? <Alert tone="info">The crew is booked, so the link now only shows the booked dates.</Alert> : null}
          {localOnly ? <Alert tone="warning">This app is running on your own computer, so the link will not open on the customer's phone until the app is deployed.</Alert> : null}
          <SendToClient
            defaultEmail={opp.customerEmail ?? ""}
            defaultPhone={opp.customerPhone ?? ""}
            sends={t.sends}
            subject={`Choose your installation days - ${opp.number}`}
            messageFor={messageFor}
            onSend={async (body) => link((await job.shareDates(body)).linkToken)}
            onCopyLink={async () => link((await job.datesLink()).linkToken)}
            canEdit={canEdit}
          />
          {waiting ? (
            <p className="row-meta" style={{ marginTop: 8 }}>
              Waiting for the customer to answer.{" "}
              <button type="button" className="btn btn-sm btn-ghost" onClick={refreshJob}>
                <RefreshCw size={14} /> Check now
              </button>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
