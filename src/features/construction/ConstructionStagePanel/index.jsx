// Stage 7 on an opportunity: construction and commissioning. A rail of five tabs
// (crew & dates, pre-start, install & commission, extra materials, warranty &
// handover); each tab holds its tasks as sections, each completed on its own; Pre-start is one
// form sent to the crew. The record lives in useConstructionJob (browser-local
// until the API has construction endpoints). Moving the job on stays with the
// job page's own Proceed button.

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, HardHat } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import LoadingState from "@/components/LoadingState";
import Tabs from "@/components/Tabs";
import { CONSTRUCTION_TABS, CONSTRUCTION_TASKS, tabStatuses } from "@/constants/constructionTasks";
import { PERMISSIONS } from "@/constants/permissions";
import { stageById } from "@/constants/stages";
import { useAuth } from "@/hooks/useAuth";
import CrewFormPanel from "@/features/construction/CrewFormPanel";
import PreStartPack from "@/features/construction/PreStartPack";
import TaskSection from "@/features/construction/TaskSection";
import { useConstructionJob } from "@/hooks/useConstructionJob";

const CONSTRUCTION_STAGE_ID = 7;
const STATUS_LABEL = { done: "Done", now: "To do now", todo: "Not started" };
const STATUS_TONE = { done: "success", now: "info", todo: "neutral" };

// Tabs whose work the crew can do themselves from a form sent to them.
const CREW_FORM_TABS = ["onsite", "extras", "warranty"];
const TASKS_BY_KEY = Object.fromEntries(CONSTRUCTION_TASKS.map((d) => [d.key, d]));

export default function ConstructionStagePanel({ opp, unit, onOpenTasks, initialTab }) {
  const stage = stageById(CONSTRUCTION_STAGE_ID);
  const { hasPermission } = useAuth();
  const job = useConstructionJob(opp?.id);
  const { record, update } = job;
  const notThereYet = Number(opp?.stage) < CONSTRUCTION_STAGE_ID;
  const canEdit = hasPermission(PERMISSIONS.CONSTRUCTION_UPDATE) && !notThereYet && opp.lifecycle === "Active" && job.status === "ready";

  const statuses = tabStatuses(record.tasks);
  // Opened from another stage for one tab's work: start there.
  const [picked, setPicked] = useState(() => {
    const at = CONSTRUCTION_TABS.findIndex((tb) => tb.key === initialTab);
    return at < 0 ? null : at;
  });
  const index = picked ?? Math.max(0, statuses.indexOf("now"));
  const tab = CONSTRUCTION_TABS[index];
  const defs = tab.tasks.map((k) => TASKS_BY_KEY[k]);
  const doneCount = CONSTRUCTION_TASKS.filter((d) => record.tasks[d.key]?.done).length;
  const doneIn = (tb) => tb.tasks.filter((k) => record.tasks[k]?.done).length;

  // What still stops the job leaving construction, for the page's Proceed button.
  const openLabels = CONSTRUCTION_TASKS.filter((d) => !record.tasks[d.key]?.done)
    .map((d) => d.label)
    .join("\n");
  const report = useRef(onOpenTasks);
  useEffect(() => {
    report.current = onOpenTasks;
  }, [onOpenTasks]);
  useEffect(() => {
    if (job.status === "ready") report.current?.(openLabels ? openLabels.split("\n") : []);
  }, [openLabels, job.status]);

  return (
    <div className="card card-pad">
      <div className="card-head" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="card-icon">
            <HardHat size={16} />
          </span>
          <h2>{stage.label}</h2>
        </div>
        {notThereYet ? <Badge tone="neutral">Not reached yet</Badge> : <Badge tone={doneCount === CONSTRUCTION_TASKS.length ? "success" : "info"}>{doneCount} of {CONSTRUCTION_TASKS.length} done</Badge>}
      </div>
      <p className="sub">{stage.description}</p>
      {notThereYet ? <Alert tone="info">Construction opens once product allocation is complete. Tasks can be read here but not changed until then.</Alert> : null}
      {job.status === "loading" ? <LoadingState label="Loading construction…" /> : null}
      {job.status === "failed" ? (
        <Alert tone="danger">
          {job.error}{" "}
          <button type="button" className="btn btn-sm btn-ghost" onClick={job.reload}>
            Try again
          </button>
        </Alert>
      ) : null}
      {job.saveError ? (
        <Alert tone="danger">
          {job.saveError}{" "}
          <button type="button" className="btn btn-sm btn-ghost" onClick={job.clearSaveError}>
            Dismiss
          </button>
        </Alert>
      ) : null}

      <Tabs
        value={tab.key}
        onChange={(key) => setPicked(CONSTRUCTION_TABS.findIndex((tb) => tb.key === key))}
        items={CONSTRUCTION_TABS.map((tb, i) => ({
          key: tb.key,
          label: `${i + 1}. ${tb.label}`,
          icon: statuses[i] === "done" ? <Check size={14} /> : undefined,
          count: statuses[i] === "done" ? undefined : `${doneIn(tb)}/${tb.tasks.length}`,
        }))}
      />

      <div style={{ marginTop: 16 }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h2>
              {index + 1}. {tab.title}
            </h2>
            <Badge tone={STATUS_TONE[statuses[index]]}>{STATUS_LABEL[statuses[index]]}</Badge>
          </div>
          <p className="sub">{tab.description}</p>
          {/* First on the tab: the coordinator sends the form to the crew lead before anything is filled in here. */}
          {CREW_FORM_TABS.includes(tab.key) ? <CrewFormPanel key={tab.key} tab={tab} defs={defs} opp={opp} record={record} canEdit={canEdit} job={job} /> : null}
          {tab.key === "prestart" ? (
            <PreStartPack defs={defs} opp={opp} unit={unit} record={record} update={update} canEdit={canEdit} job={job} />
          ) : (
            defs.map((def) => <TaskSection key={def.key} def={def} opp={opp} unit={unit} record={record} update={update} canEdit={canEdit} showHeading={defs.length > 1} job={job} />)
          )}
          {index < CONSTRUCTION_TABS.length - 1 && statuses[index] === "done" ? (
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
              <button type="button" className="btn btn-primary" onClick={() => setPicked(index + 1)}>
                Next: {CONSTRUCTION_TABS[index + 1].label} <ChevronRight size={16} />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
