// The crew day grid, shared by the Crew availability page and a job's crew task.
//
// Pick a brush (full day, first half, second half, leave, not available, clear)
// and click or drag across days to paint it. Painting a day that already holds
// the brush clears it, so a mistaken click is one click to undo. A day heading
// paints that day for every crew (a public holiday, say). Keyboard: Tab to a
// day and press Enter or Space.

import { useEffect, useRef, useState } from "react";
import { CalendarOff } from "lucide-react";
import { isoDay } from "@/features/construction/tasks/dates";

const BRUSHES = [
  { key: "full", label: "Full day" },
  { key: "first", label: "First half" },
  { key: "second", label: "Second half" },
  { key: "leave", label: "Leave" },
  { key: "unavailable", label: "Not available" },
  { key: "free", label: "Clear" },
];
const LONG = {
  free: "Free",
  full: "Full day",
  first: "First half",
  second: "Second half",
  leave: "On leave",
  unavailable: "Not available",
};

const TAKEN = "color-mix(in srgb, var(--brand) 55%, transparent)";
const AWAY = "color-mix(in srgb, var(--muted) 38%, transparent)";
const FILL = {
  free: "transparent",
  full: TAKEN,
  first: `linear-gradient(to right, ${TAKEN} 50%, transparent 50%)`,
  second: `linear-gradient(to right, transparent 50%, ${TAKEN} 50%)`,
  leave: `repeating-linear-gradient(135deg, ${AWAY} 0 4px, transparent 4px 8px)`,
  unavailable: AWAY,
};
const EDGE = "1px solid var(--line-strong, rgba(128,128,128,.4))";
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
 */
export default function CrewGrid({
  crews,
  days,
  stateOf,
  setDay,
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
    painting.current = stateOf(crewId, day) === brush ? "free" : brush;
    setDay(crewId, day, painting.current);
  };
  const columnPaint = (day) => {
    const all = crews.every((c) => stateOf(c.id, day) === brush);
    crews.forEach((c) => setDay(c.id, day, all ? "free" : brush));
  };

  const rows = grouped
    ? ["internal", "external"].flatMap((type) => {
        const group = crews.filter((c) => c.type === type);
        return group.length ? [{ heading: type }, ...group] : [];
      })
    : crews;
  // Whole free days count 1, a free half 0.5; leave and not available count 0.
  const AVAILABLE = {
    free: 1,
    full: 0,
    first: 0.5,
    second: 0.5,
    leave: 0,
    unavailable: 0,
  };
  const availableDays = (crewId) =>
    days.reduce((n, d) => n + AVAILABLE[stateOf(crewId, isoDay(d))], 0);
  const freeOn = (day) =>
    crews.filter((c) => stateOf(c.id, day) === "free").length;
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
      {canEdit ? (
        <p className="row-meta" style={{ marginBottom: 10 }}>
          Click or drag across days to paint. Paint a day again to clear it.
          Click a date to paint it for every crew.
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
                    Available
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
                    const label = `${c.name}, ${d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}: ${LONG[state]}`;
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
                            border: EDGE,
                            borderRadius: 6,
                            background: FILL[state],
                            color: "var(--ink)",
                            cursor: canEdit ? "pointer" : "default",
                            touchAction: "manipulation",
                          }}
                        >
                          {state === "unavailable" ? (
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
                  <strong>Crews available</strong>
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
