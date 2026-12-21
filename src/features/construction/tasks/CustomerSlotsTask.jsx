// Task 2: the dates offered to the customer, and the one they confirmed. The
// next four weeks show how many crews are free each day (from the crew calendar,
// internal and external); a free morning or afternoon is offered with one click.
// The server checks each offered slot against the calendar again, and the
// customer's choice is confirmed there.

import { useMemo, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import { isoDay } from "@/features/construction/tasks/dates";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

const WEEKS = 4;
const CLASH = { morning: ["full", "first", "leave", "unavailable"], afternoon: ["full", "second", "leave", "unavailable"] };
const TIME_LABEL = { morning: "Morning", afternoon: "Afternoon" };

// The four weeks from this Monday, Monday to Friday (weekends are not offered).
const calendarWeeks = () => {
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 5 }, (_, d) => {
      const day = new Date(start);
      day.setDate(start.getDate() + w * 7 + d);
      return day;
    }),
  );
};

export default function CustomerSlotsTask({ t, canEdit, job }) {
  const { activeCrews, stateOf } = useCrewCalendar();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const slots = useMemo(() => t.slots || [], [t.slots]);
  const weeks = useMemo(calendarWeeks, []);
  const today = isoDay(new Date());

  const freeCrews = (iso, time) => activeCrews.filter((c) => !CLASH[time].includes(stateOf(c.id, iso)));
  const offered = (iso, time) => slots.find((s) => s.date === iso && s.time === time);

  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (iso, time) => {
    const existing = offered(iso, time);
    run(() => job.offerSlots(existing ? slots.filter((s) => s.id !== existing.id) : [...slots, { date: iso, time }]));
  };

  return (
    <div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {activeCrews.length === 0 ? <Alert tone="warning">No active crews yet. Add them in the Control Centre (Crews) to see who is free.</Alert> : null}

      {canEdit ? (
        <>
          <div className="row-meta" style={{ marginBottom: 6 }}>
            Pick the mornings and afternoons to offer the customer. The number is how many crews (internal and external) are free.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 8, marginBottom: 16 }}>
            {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
              <div key={d} className="row-meta" style={{ textAlign: "center" }}>
                {d}
              </div>
            ))}
            {weeks.flat().map((day) => {
              const iso = isoDay(day);
              const past = iso < today;
              return (
                <div key={iso} className="card" style={{ padding: 8, opacity: past ? 0.45 : 1 }}>
                  <div className="row-meta" style={{ marginBottom: 4 }}>
                    {formatDate(iso)}
                  </div>
                  {["morning", "afternoon"].map((time) => {
                    const free = freeCrews(iso, time);
                    const on = Boolean(offered(iso, time));
                    return (
                      <button
                        key={time}
                        type="button"
                        className={`btn btn-sm ${on ? "btn-primary" : "btn-ghost"}`}
                        style={{ width: "100%", justifyContent: "space-between", marginBottom: 4 }}
                        disabled={busy || past || (!on && free.length === 0)}
                        title={free.length ? free.map((c) => c.name).join(", ") : "No crew is free"}
                        aria-pressed={on}
                        onClick={() => toggle(iso, time)}
                      >
                        <span>{time === "morning" ? "AM" : "PM"}</span>
                        <span>{free.length} free</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      {slots.length === 0 ? (
        <p className="lede">No slots offered yet.</p>
      ) : (
        <div className="list-stack" style={{ marginBottom: 12 }}>
          {slots.map((s) => {
            const free = job.slotCrews?.[s.id] ?? [];
            return (
              <div key={s.id} className="list-row" style={{ justifyContent: "space-between", gap: 12 }}>
                <div>
                  <span className="row-title">
                    {formatDate(s.date)} · {TIME_LABEL[s.time]}{" "}
                    {t.confirmedId === s.id ? <Badge tone="success">Customer confirmed</Badge> : null}
                  </span>
                  <div className="row-meta">{free.length ? `Free: ${free.map((c) => `${c.name} (${c.type})`).join(", ")}` : "No crew is free now - offer another date"}</div>
                </div>
                {canEdit ? (
                  <span style={{ display: "flex", gap: 6 }}>
                    {t.confirmedId !== s.id ? (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => job.confirmSlot(s.id))}>
                        <Check size={14} /> Customer chose this
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label="Remove slot" onClick={() => run(() => job.offerSlots(slots.filter((x) => x.id !== s.id)))}>
                      <Trash2 size={14} />
                    </button>
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {t.confirmedAt ? <p className="row-meta">Confirmed {formatDate(t.confirmedAt, { withTime: true })}{t.confirmedBy ? ` by ${t.confirmedBy}` : ""}.</p> : null}
    </div>
  );
}
