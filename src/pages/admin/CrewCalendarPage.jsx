// Construction → Crew availability. Every active crew over a window of 20 days,
// starting today, internal and external crews alike. Each crew marks the days it
// is FREE: a full day, the first half or the second half; or leave / not available.
// A day with no mark is not offered. The arrows move the window 20 days at a time.
// The calendar is kept on the server; the construction tasks offer a job only the
// days crews marked free.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Alert from "@/components/Alert";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import PageHeader from "@/components/PageHeader";
import { PERMISSIONS } from "@/constants/permissions";
import CrewGrid from "@/features/construction/CrewGrid";
import { useAuth } from "@/hooks/useAuth";
import { isoDay } from "@/features/construction/tasks/dates";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";

const WINDOW_DAYS = 20;
const windowFrom = (start) =>
  Array.from({ length: WINDOW_DAYS }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d;
  });
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export default function CrewCalendarPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission(PERMISSIONS.CONSTRUCTION_UPDATE) || hasPermission(PERMISSIONS.ADMIN_UPDATE);
  const { activeCrews, setDay, stateOf, heldOf, loadThrough, calendarStatus, calendarError, saveError, clearSaveError } = useCrewCalendar();
  // How many days the window has moved from today; never before today.
  const [shift, setShift] = useState(0);
  const days = useMemo(() => {
    const start = startOfToday();
    start.setDate(start.getDate() + shift);
    return windowFrom(start);
  }, [shift]);
  // Windows further ahead than what is loaded are fetched as they are reached.
  const lastDay = isoDay(days[days.length - 1]);
  useEffect(() => {
    loadThrough(lastDay);
  }, [lastDay, loadThrough]);
  return (
    <>
      <PageHeader
        title="Crew availability"
        actions={
          <>
            <Link className="btn btn-ghost" to="/construction">
              Construction jobs
            </Link>
            <Link className="btn btn-ghost" to="/admin/crews">
              Manage crews
            </Link>
          </>
        }
      />
      {calendarStatus === "failed" ? (
        <Alert tone="danger">
          {calendarError}{" "}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => loadThrough(lastDay)}>
            Try again
          </button>
        </Alert>
      ) : null}
      {saveError ? (
        <Alert tone="danger">
          {saveError} The days shown are what is saved.{" "}
          <button type="button" className="btn btn-sm btn-ghost" onClick={clearSaveError}>
            Dismiss
          </button>
        </Alert>
      ) : null}
      <div className="card card-pad">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Previous 20 days"
              disabled={shift === 0}
              onClick={() => setShift((n) => Math.max(0, n - WINDOW_DAYS))}
            >
              <ChevronLeft size={14} />
            </button>
            <strong>{shift === 0 ? "Next 20 days" : "20 days"}</strong>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Next 20 days"
              onClick={() => setShift((n) => n + WINDOW_DAYS)}
            >
              <ChevronRight size={14} />
            </button>
            {shift !== 0 ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShift(0)}
              >
                Today
              </button>
            ) : null}
          </div>
        </div>

        {calendarStatus === "idle" || calendarStatus === "loading" ? (
          <LoadingState label="Loading the crew calendar…" />
        ) : activeCrews.length === 0 ? (
          <EmptyState
            title="No active crews"
            body="Add crews in the Control Centre to schedule them here."
          />
        ) : (
          <CrewGrid
            crews={activeCrews}
            days={days}
            stateOf={stateOf}
            setDay={setDay}
            heldOf={heldOf}
            canEdit={canEdit}
            grouped
            showFree
          />
        )}
      </div>
    </>
  );
}
