// The crew day grid, shared by the Crew availability page and a job's crew task.
//
// Mark the days a crew is FREE: pick a brush (free all day, free morning, free
// afternoon, leave, not available, clear) and click or drag across days to paint it.
// A day with no mark has not been said to be free, so it is not offered for a job. Painting a day that already holds
// the brush clears it, so a mistaken click is one click to undo. A day heading
// paints that day for every crew (a public holiday, say). Keyboard: Tab to a
// day and press Enter or Space.

import { useEffect, useRef, useState } from "react";
import { Briefcase, CalendarOff } from "lucide-react";
import { isoDay } from "@/features/construction/tasks/dates";
import { freeHalves, takenHalves } from "@/helpers/crewBookings";

const BRUSHES = [
  { key: "full", label: "Free all day" },
  { key: "first", label: "Free morning" },
  { key: "second", label: "Free afternoon" },
  { key: "leave", label: "Leave" },
  { key: "unavailable", label: "Not available" },
  { key: "none", label: "Clear" },
];
const LONG = {
  none: "Not marked",
  full: "Free all day",
  first: "Free in the morning",
  second: "Free in the afternoon",
  leave: "On leave",
  unavailable: "Not available",
};

const FREE = "color-mix(in srgb, var(--success) 50%, transparent)";
const AWAY = "color-mix(in srgb, var(--muted) 38%, transparent)";
const FILL = {
  none: "transparent",
  full: FREE,
  first: `linear-gradient(to right, ${FREE} 50%, transparent 50%)`,
  second: `linear-gradient(to right, transparent 50%, ${FREE} 50%)`,
  leave: `repeating-linear-gradient(135deg, ${AWAY} 0 4px, transparent 4px 8px)`,
  unavailable: AWAY,
};
const EDGE = "1px solid var(--line-strong, rgba(128,128,128,.4))";
// Time a job has taken: painted over the day's mark, edged in the same blue, so a booked day cannot be mistaken for a free one.
const BOOKED = "color-mix(in srgb, var(--info) 55%, transparent)";
const BOOKED_EDGE = "1px solid var(--info)";
/** The booked halves as a background layer over the day's mark; null when nothing is booked. */
const bookedLayer = (taken) =>
  taken.size === 2
    ? `linear-gradient(${BOOKED}, ${BOOKED})`
    : taken.has("first")
      ? `linear-gradient(to right, ${BOOKED} 50%, transparent 50%)`
      : taken.has("second")
        ? `linear-gradient(to right, transparent 50%, ${BOOKED} 50%)`
        : null;
const PART_WORDS = { full: "all day", first: "morning", second: "afternoon" };
const WEEKEND = "color-mix(in srgb, var(--muted) 9%, transparent)";

function Swatch({ state, size = 22 }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-block",
        width: size,
        height: 14,
        borderRadius: 4,
        border: EDGE,
        background: FILL[state],
        flexShrink: 0,
      }}
    />
  );
}

/**
 * crews: [{ id, name, type, members }] in the order to show (headings are added
 * when `grouped`). days: Date[]. stateOf(crewId, iso) → state. setDay(crewId, iso, state).
 * heldOf(crewId, iso) → [{ id, number, part }] the jobs a crew is booked on, marked on the day.
 */
export default function CrewGrid({
  crews,
  days,
  stateOf,
  setDay,
  heldOf = null,
  canEdit,
  grouped = false,
  showFree = false,
}) {
  const [brush, setBrush] = useState("full");
  const painting = useRef(null); // the state being painted during a drag, else null
  const today = isoDay(new Date());

  useEffect(() => {
    const stop = () => {
      painting.current = null;
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const start = (crewId, day) => {
    painting.current = stateOf(crewId, day) === brush ? "none" : brush;
    setDay(crewId, day, painting.current);
  };
  const columnPaint = (day) => {
    const all = crews.every((c) => stateOf(c.id, day) === brush);
    crews.forEach((c) => setDay(c.id, day, all ? "none" : brush));
  };

  const rows = grouped
    ? ["internal", "external"].flatMap((type) => {
        const group = crews.filter((c) => c.type === type);
        return group.length ? [{ heading: type }, ...group] : [];
      })
    : crews;
  // The halves of a day a crew is still free for: marked free, and not taken by a job.
  const openHalves = (crewId, day) =>
    freeHalves(stateOf(crewId, day), heldOf ? heldOf(crewId, day) : []).length;
  // A day free all day counts 1, a free half 0.5; leave, not available, unmarked and booked time count 0.
  const availableDays = (crewId) =>
    days.reduce((n, d) => n + openHalves(crewId, isoDay(d)) / 2, 0);
  const freeOn = (day) =>
    crews.filter((c) => openHalves(c.id, day) > 0).length;
  const cellSize = { width: 44, height: 34 };

  return (
    <div>
      {canEdit ? (
        <div
          role="radiogroup"
          aria-label="Brush"
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
            marginBottom: 6,
          }}
        >
          <span className="row-meta" style={{ marginRight: 4 }}>
            Brush
          </span>
          {BRUSHES.map((b) => (
            <button
              key={b.key}
              type="button"
              role="radio"
              aria-checked={brush === b.key}
              className={`btn btn-sm ${brush === b.key ? "btn-primary" : "btn-ghost"}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              onClick={() => setBrush(b.key)}
            >
              <Swatch state={b.key} />
              {b.label}
            </button>
          ))}
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 6,
          }}
        >
          {BRUSHES.slice(0, 5).map((b) => (
            <span
              key={b.key}
              className="row-meta"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Swatch state={b.key} />
              {LONG[b.key]}
            </span>
          ))}
        </div>
      )}
      {heldOf ? (
        <p className="row-meta" style={{ marginBottom: 6 }}>
          <span
            aria-hidden="true"
            style={{ display: "inline-block", width: 22, height: 14, borderRadius: 4, border: BOOKED_EDGE, background: BOOKED, verticalAlign: "middle", marginRight: 8 }}
          />
          <strong>Booked for a job.</strong> The job number is shown, and that time cannot be given to another job.
        </p>
      ) : null}
      {canEdit ? (
        <p className="row-meta" style={{ marginBottom: 10 }}>
          Mark the days a crew is free: click or drag across days to paint. Paint a day again to clear it.
          Click a date to paint it for every crew. Days with no mark are not offered for jobs.
        </p>
      ) : null}

      <div className="table-wrap" style={{ userSelect: "none" }}>
        <table
          style={{
            borderCollapse: "separate",
            borderSpacing: 0,
            width: "auto",
          }}
        >
          <thead>
            <tr>
              <th
                style={{
                  position: "sticky",
                  left: 0,
                  zIndex: 1,
                  background: "var(--surface, var(--paper))",
                  textAlign: "left",
                  padding: "6px 12px 6px 0",
                  minWidth: 150,
                }}
              >
                Crew
              </th>
              {days.map((d) => {
                const day = isoDay(d);
                const weekend = d.getDay() === 0 || d.getDay() === 6;
                const newMonth = d.getDate() === 1 || d === days[0];
                const head = (
                  <>
                    <span
                      style={{
                        display: "block",
                        fontSize: "calc(11px * var(--text-scale))",
                        color: "var(--muted)",
                      }}
                    >
                      {d.toLocaleDateString("en-AU", { weekday: "short" })}
                    </span>
                    <span
                      style={{
                        display: "block",
                        fontSize: "calc(14px * var(--text-scale))",
                        fontWeight: 600,
                      }}
                    >
                      {d.getDate()}
                    </span>
                    <span
                      style={{
                        display: "block",
                        fontSize: "calc(11px * var(--text-scale))",
                        color: "var(--muted)",
                        minHeight: 14,
                      }}
                    >
                      {newMonth
                        ? d.toLocaleDateString("en-AU", { month: "short" })
                        : ""}
                    </span>
                  </>
                );
                return (
                  <th
                    key={day}
                    style={{
                      padding: "0 2px 6px",
                      background: weekend ? WEEKEND : undefined,
                      borderBottom:
                        day === today ? "2px solid var(--brand)" : undefined,
                      color: day === today ? "var(--brand)" : undefined,
                    }}
                  >
                    {canEdit ? (
                      <button
                        type="button"
                        title={`Paint ${d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })} for every crew`}
                        aria-label={`Paint ${day} for every crew`}
                        onClick={() => columnPaint(day)}
                        style={{
                          ...cellSize,
                          height: "auto",
                          width: cellSize.width,
                          background: "none",
                          border: 0,
                          cursor: "pointer",
                          color: "inherit",
                          padding: "2px 0",
                          borderRadius: 6,
                        }}
                      >
                        {head}
                      </button>
                    ) : (
                      <div style={{ width: cellSize.width, margin: "0 auto" }}>
                        {head}
                      </div>
                    )}
                  </th>
                );
              })}
              {showFree ? (
                <th
                  style={{
                    padding: "0 0 6px 12px",
                    textAlign: "left",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span
                    style={{
                      fontSize: "calc(12px * var(--text-scale))",
                      fontWeight: 600,
                    }}
                  >
                    Free days
                  </span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) =>
              c.heading ? (
                <tr key={c.heading}>
                  <td
                    colSpan={days.length + 1}
                    style={{ padding: "10px 0 4px" }}
                  >
                    <strong>
                      {c.heading === "internal"
                        ? "Internal crews"
                        : "External crews"}
                    </strong>
                  </td>
                </tr>
              ) : (
                <tr key={c.id}>
                  <td
                    style={{
                      position: "sticky",
                      left: 0,
                      zIndex: 1,
                      background: "var(--surface, var(--paper))",
                      padding: "3px 12px 3px 0",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <div className="row-title">{c.name}</div>
                    {c.members ? (
                      <div className="row-meta">
                        {c.members}{" "}
                        {Number(c.members) === 1 ? "person" : "people"}
                      </div>
                    ) : null}
                  </td>
                  {days.map((d) => {
                    const day = isoDay(d);
                    const state = stateOf(c.id, day);
                    const weekend = d.getDay() === 0 || d.getDay() === 6;
                    const jobs = heldOf ? heldOf(c.id, day) : [];
                    const layer = bookedLayer(takenHalves(jobs));
                    const tail = jobs.length === 1 ? String(jobs[0].number || "").split("-").pop() : "";
                    const booked = jobs.length ? `. Booked for ${jobs.map((b) => `${b.number || "a job"} (${PART_WORDS[b.part] ?? b.part})`).join(", ")}` : "";
                    const label = `${c.name}, ${d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}: ${LONG[state]}${booked}`;
                    return (
                      <td
                        key={day}
                        style={{
                          padding: 2,
                          background: weekend ? WEEKEND : undefined,
                        }}
                      >
                        <button
                          type="button"
                          disabled={!canEdit}
                          aria-label={label}
                          title={label}
                          onPointerDown={(e) => {
                            if (e.button !== 0 && e.pointerType === "mouse")
                              return;
                            e.preventDefault();
                            start(c.id, day);
                          }}
                          onPointerEnter={() =>
                            painting.current !== null &&
                            setDay(c.id, day, painting.current)
                          }
                          onClick={(e) => e.detail === 0 && start(c.id, day)}
                          onKeyUp={(e) =>
                            e.key === "Escape" && (painting.current = null)
                          }
                          style={{
                            ...cellSize,
                            display: "grid",
                            placeItems: "center",
                            border: layer ? BOOKED_EDGE : EDGE,
                            borderRadius: 6,
                            background: layer ? `${layer}, ${FILL[state]}` : FILL[state],
                            color: "var(--ink)",
                            cursor: canEdit ? "pointer" : "default",
                            touchAction: "manipulation",
                          }}
                        >
                          {jobs.length ? (
                            <span aria-hidden="true" style={{ display: "grid", justifyItems: "center", lineHeight: 1, gap: 1 }}>
                              <Briefcase size={12} />
                              {tail ? <span style={{ fontSize: "calc(10px * var(--text-scale))", fontWeight: 700 }}>{tail}</span> : null}
                            </span>
                          ) : state === "unavailable" ? (
                            <CalendarOff size={14} aria-hidden="true" />
                          ) : null}
                        </button>
                      </td>
                    );
                  })}
                  {showFree ? (
                    <td
                      className="row-meta"
                      style={{ padding: "0 0 0 12px", whiteSpace: "nowrap" }}
                    >
                      {availableDays(c.id)} of {days.length} days
                    </td>
                  ) : null}
                </tr>
              ),
            )}
            {showFree ? (
              <tr>
                <td
                  style={{
                    position: "sticky",
                    left: 0,
                    background: "var(--surface, var(--paper))",
                    padding: "10px 12px 0 0",
                  }}
                >
                  <strong>Crews free</strong>
                </td>
                {days.map((d) => (
                  <td
                    key={isoDay(d)}
                    className="row-meta"
                    style={{ textAlign: "center", paddingTop: 10 }}
                  >
                    {freeOn(isoDay(d))}/{crews.length}
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
