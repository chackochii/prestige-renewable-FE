// Task 1: the crew calendar for the next ten working days - internal crews first,
// then external ones - and which crew will do the job. Free days are the ones
// with no mark; the calendar is the unit's own, kept on the server.

import { useMemo } from "react";
import { Link } from "react-router-dom";
import Field from "@/components/Field";
import { isoDay, nextWorkingDays } from "@/features/construction/tasks/dates";
import CrewGrid from "@/features/construction/CrewGrid";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

export default function CrewAvailabilityTask({ t, setT, canEdit }) {
  const { activeCrews, setDay, stateOf } = useCrewCalendar();
  const internal = activeCrews.filter((c) => c.type === "internal");
  const external = activeCrews.filter((c) => c.type === "external");
  const days = useMemo(() => nextWorkingDays(10), []);
  const HALF = {
    free: 1,
    full: 0,
    first: 0.5,
    second: 0.5,
    leave: 0,
    unavailable: 0,
  };
  const freeDays = (c) =>
    days.reduce((n, d) => n + HALF[stateOf(c.id, isoDay(d))], 0);

  return (
    <div>
      <h3 style={{ marginBottom: 8 }}>Internal crews</h3>
      {internal.length === 0 ? (
        <p className="lede">
          No internal crews. Add them in the Control Centre (Crews).
        </p>
      ) : (
        <CrewGrid
          crews={internal}
          days={days}
          stateOf={stateOf}
          setDay={setDay}
          canEdit={canEdit}
        />
      )}
      <h3 style={{ margin: "20px 0 8px" }}>External crews</h3>
      {external.length === 0 ? (
        <p className="lede">No external crews. Add them in the Control Centre (Crews).</p>
      ) : (
        <CrewGrid crews={external} days={days} stateOf={stateOf} setDay={setDay} canEdit={canEdit} />
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "8px 0" }}>
        {external.map((c) => (
          <span key={c.id} className="row-meta">
            {c.name} · {freeDays(c)} days free
          </span>
        ))}
      </div>
      <p className="row-meta" style={{ marginTop: 8 }}>
        Crews come from the Control Centre (Crews); edit days here or on the{" "}
        <Link to="/crew-availability">crew availability page</Link>.
      </p>

      <h3 style={{ margin: "20px 0 8px" }}>
        Is an internal installation crew available?
      </h3>
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
      >
        {internal.map((c) => (
          <span key={c.id} className="row-meta">
            {c.name} · {freeDays(c)} days free
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {[
          ["yes", "Yes, available"],
          ["no", "No, use an external team"],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            disabled={!canEdit}
            className={`btn ${t.internal === value ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setT({ internal: value })}
          >
            {label}
          </button>
        ))}
      </div>
      {t.internal === "yes" ? (
        <Field label="Crew">
          <select
            disabled={!canEdit}
            value={t.crewId || ""}
            onChange={(e) => setT({ crewId: e.target.value ? Number(e.target.value) : "", crewName: internal.find((c) => String(c.id) === e.target.value)?.name || "" })}
          >
            <option value="">Choose a crew</option>
            {internal.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {t.internal === "no" ? (
        external.length ? (
          <Field label="External crew">
            <select
              disabled={!canEdit}
              value={t.externalCrewId || ""}
              onChange={(e) => setT({ externalCrewId: e.target.value ? Number(e.target.value) : "", externalTeam: external.find((c) => String(c.id) === e.target.value)?.name || "" })}
            >
              <option value="">Choose an external crew</option>
              {external.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field
            label="External team"
            hint="no external crews in the Control Centre yet"
          >
            <input
              disabled={!canEdit}
              value={t.externalTeam || ""}
              onChange={(e) => setT({ externalTeam: e.target.value })}
            />
          </Field>
        )
      ) : null}
    </div>
  );
}
