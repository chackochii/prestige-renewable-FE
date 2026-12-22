// What the Crew & dates steps show until the crews and their calendar have
// loaded: without them every day would look free.

import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";

export default function CalendarStatus({ calendar }) {
  const { crewsStatus, calendarStatus, crewsError, calendarError, reloadCrews, refresh, loadThrough } = calendar;
  if (crewsStatus !== "failed" && calendarStatus !== "failed") return <LoadingState label="Loading the crew calendar…" />;
  const retry = () => {
    if (crewsStatus === "failed") reloadCrews();
    if (calendarStatus === "failed") {
      refresh(); // reloads what was loaded before
      loadThrough(""); // or loads for the first time
    }
  };
  return (
    <Alert tone="danger">
      {crewsError || calendarError || "The crew calendar could not be loaded."}{" "}
      <button type="button" className="btn btn-sm btn-ghost" onClick={retry}>
        Try again
      </button>
    </Alert>
  );
}
