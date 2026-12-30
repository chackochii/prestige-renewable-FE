// Task 1: who does the job. The crew calendar is shown to look at only - the days
// a crew is free are marked on the Crew availability page - and the coordinator
// picks the crews for the job: one or several, internal and external alike.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import { crewIdsOf } from "@/helpers/crewTeam";
import CalendarStatus from "@/features/construction/tasks/CalendarStatus";
import { nextWorkingDays } from "@/features/construction/tasks/dates";
import CrewGrid from "@/features/construction/CrewGrid";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

const DAYS_PER_PAGE = 10;
const PAGES = 6; // twelve weeks
const readOnly = () => {};

export default function CrewAvailabilityTask({ t, setT, canEdit }) {
  const calendar = useCrewCalendar();
  const { activeCrews, stateOf, heldOf, refresh, crewsStatus, calendarStatus } = calendar;
  const [page, setPage] = useState(0);
  const days = useMemo(() => nextWorkingDays(DAYS_PER_PAGE * (page + 1)).slice(-DAYS_PER_PAGE), [page]);
  const internal = activeCrews.filter((c) => c.type === "internal");
  const external = activeCrews.filter((c) => c.type === "external");
  const ready = crewsStatus === "ready" && calendarStatus === "ready";

  // Read again on opening: days may have changed on the crew availability page or another job.
  useEffect(() => {
    refresh();
  }, [refresh]);

  // The crews picked; ticking or unticking changes the list, and the step is to be completed again.
  const picked = crewIdsOf(t);
  const toggle = (crew) => {
    const next = picked.includes(crew.id) ? picked.filter((id) => id !== crew.id) : [...picked, crew.id];
    const chosen = activeCrews.filter((c) => next.includes(c.id));
    const first = (type) => chosen.find((c) => c.type === type);
    setT({
      crewIds: next,
      // What older screens read: the first internal and the first external crew.
      internal: first("internal") ? "yes" : next.length ? "no" : "",
      crewId: first("internal")?.id ?? "",
      crewName: chosen.filter((c) => c.type === "internal").map((c) => c.name).join(", "),
      externalCrewId: first("external")?.id ?? "",
      externalTeam: chosen.filter((c) => c.type === "external").map((c) => c.name).join(", "),
      ...(next.length ? {} : { done: false, doneAt: undefined }),
    });
  };
  const gone = ready && picked.filter((id) => !activeCrews.some((c) => c.id === id));

  return (
    <div>
      {ready ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <span className="row-meta">
              View only. Crews mark the days they are free on the <Link to="/crew-availability">crew availability page</Link>.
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
          {activeCrews.length ? (
            <CrewGrid crews={[...internal, ...external]} days={days} stateOf={stateOf} setDay={readOnly} heldOf={heldOf} canEdit={false} grouped showFree />
          ) : (
            <p className="lede">No crews yet. Add them in the Control Centre (Crews).</p>
          )}
        </>
      ) : (
        <CalendarStatus calendar={calendar} />
      )}

      <h3 style={{ margin: "20px 0 8px" }}>Which crews do this job?</h3>
      <p className="row-meta" style={{ marginBottom: 8 }}>
        Tick one crew, or several to work the job together. You book them on dates and offer those to the customer in the next step (Customer dates).
      </p>
      {gone?.length ? <Alert tone="warning">A crew chosen before is no longer active. Untick it, or pick another.</Alert> : null}
      {activeCrews.length === 0 ? (
        <Field label="External team" hint="no crews in the Control Centre yet">
          <input disabled={!canEdit} value={t.externalTeam || ""} onChange={(e) => setT({ externalTeam: e.target.value, ...(e.target.value.trim() ? {} : { done: false, doneAt: undefined }) })} />
        </Field>
      ) : (
        [
          ["Internal crews", internal],
          ["External crews", external],
        ].map(([heading, list]) =>
          list.length ? (
            <div key={heading} style={{ marginBottom: 10 }}>
              <div className="row-title" style={{ marginBottom: 4 }}>
                {heading}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {list.map((c) => (
                  <button key={c.id} type="button" disabled={!canEdit} aria-pressed={picked.includes(c.id)} className={`btn ${picked.includes(c.id) ? "btn-primary" : "btn-ghost"}`} onClick={() => toggle(c)}>
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null,
        )
      )}
      {picked.length ? <p className="row-meta">{picked.length} crew{picked.length === 1 ? "" : "s"} on this job.</p> : null}
    </div>
  );
}
