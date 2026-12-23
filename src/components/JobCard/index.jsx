// Kanban card for one opportunity (used on the pipeline board).

import Avatar from "@/components/Avatar";
import Badge from "@/components/Badge";
import { oppNumberParts, oppTitle } from "@/helpers/opportunity";
import { daysSince } from "@/helpers/dateTimeHelpers";
import { jobStatus } from "@/helpers/jobStatus";

export default function JobCard({ opp, owner, userName, draggable, dragging, onDragStart, onDragEnd, onOpen }) {
  // New, Blocked, Re-quote or Variation — see helpers/jobStatus. A blocked
  // card's tooltip names whoever is holding it.
  const badge = jobStatus(opp, { userName });
  const inStage = daysSince(opp.slaStartedAt || opp.createdAt);
  const title = oppTitle(opp);
  const numbers = oppNumberParts(opp);

  return (
    <div
      className={`kanban-card ${dragging ? "dragging" : ""}`.trim()}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen?.();
      }}
      role="button"
      tabIndex={0}
      title={draggable ? "Drag to move to the next stage" : undefined}
    >
      <div className="kanban-card-top">
        <span className="row-title">{title}</span>
        {badge ? (
          <Badge tone={badge.tone} title={badge.title}>
            {badge.label}
          </Badge>
        ) : null}
      </div>
      {numbers.length ? (
        <div className="kanban-card-company">
          {numbers.map((n, i) => (
            <span key={n}>
              {i ? " · " : ""}
              <span style={{ whiteSpace: "nowrap" }}>{n}</span>
            </span>
          ))}
        </div>
      ) : null}
      {opp.qualification ? (
        <div className="kanban-card-value-row">
          <span className="kanban-card-pct">{opp.qualification}</span>
        </div>
      ) : null}
      <div className="kanban-card-foot">
        <Avatar name={owner?.name || "-"} size={24} />
        <span className="row-meta">{inStage != null ? `${inStage}d in stage` : "-"}</span>
      </div>
    </div>
  );
}
