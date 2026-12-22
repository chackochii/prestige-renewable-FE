// One construction task: its heading, its form and its own Mark complete (or
// Approve, inside a pack that is sent on as one form).
import { Check, ChevronRight } from "lucide-react";
import Badge from "@/components/Badge";
import { PHOTOS_PER_TASK, PHOTO_TASKS } from "@/constants/constructionTasks";
import TaskBills from "@/features/construction/TaskBills";
import TaskPhotos from "@/features/construction/TaskPhotos";
import InstallationChecklist from "@/features/construction/InstallationChecklist";
import CrewAvailabilityTask from "@/features/construction/tasks/CrewAvailabilityTask";
import CustomerSlotsTask from "@/features/construction/tasks/CustomerSlotsTask";
import LockCrewTask from "@/features/construction/tasks/LockCrewTask";
import { HandoverTask, SerialsTask } from "@/features/construction/tasks/WarrantyTasks";
import ShareDocsTask from "@/features/construction/tasks/ShareDocsTask";
import { BoqTask, ExtraMaterialsTask, GreenDealPhotosTask, InstallationTask, JobDetailsTask, SwmsTask } from "@/features/construction/tasks/SimpleTasks";

// One task on a tab: its heading, its form and its own Mark complete.
export default function TaskSection({ def, opp, unit, record, update, canEdit, showHeading, confirm = false, job = null }) {
  const t = record.tasks[def.key] || {};
  const done = Boolean(t.done);
  const blocker = def.blocker(t, record);
  const setT = (patch) => update((prev) => ({ tasks: { ...prev.tasks, [def.key]: { ...prev.tasks[def.key], ...patch } } }));
  // Photos already on the job's other construction tasks, so one is not added twice.
  const takenPhotos = PHOTO_TASKS.filter((k) => k !== def.key).flatMap((k) => record.tasks[k]?.photos || []);
  const props = { opp, unit, t, setT, record, update, canEdit, tasks: record.tasks, job };
  let body;
  switch (def.key) {
    case "crew_availability":
      body = <CrewAvailabilityTask {...props} />;
      break;
    case "customer_slots":
      body = <CustomerSlotsTask {...props} />;
      break;
    case "lock_crew":
      body = <LockCrewTask {...props} />;
      break;
    case "job_details":
      body = <JobDetailsTask {...props} />;
      break;
    case "boq_signoff":
      body = <BoqTask {...props} />;
      break;
    case "swms":
      body = <SwmsTask {...props} />;
      break;
    case "installation":
      body = <InstallationTask {...props} />;
      break;
    case "extra_materials":
      body = <ExtraMaterialsTask {...props} />;
      break;
    case "green_deal_photos":
      body = <GreenDealPhotosTask {...props} />;
      break;
    case "serials":
      body = <SerialsTask {...props} />;
      break;
    case "handover":
      body = <HandoverTask {...props} />;
      break;
    case "share_docs":
      body = <ShareDocsTask {...props} />;
      break;
    default:
      body = <InstallationChecklist items={def.items} checked={t.checked} canEdit={canEdit} onToggle={(key, on) => setT({ checked: { ...t.checked, [key]: on } })} />;
  }
  return (
    <section style={showHeading ? { borderTop: "1px solid var(--line)", paddingTop: 16, marginTop: 20 } : undefined}>
      {showHeading ? (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>{def.title}</h3>
          <Badge tone={done ? "success" : "neutral"}>{done ? (confirm ? "Approved" : "Done") : "To do"}</Badge>
        </div>
      ) : null}
      <p className="sub">{def.description}</p>
      {body}
      {def.key === "extra_materials" && !t.none ? (
        <>
          <TaskPhotos opp={opp} t={t} setT={setT} canEdit={canEdit} max={PHOTOS_PER_TASK} title="Photos of the extra materials" taken={PHOTO_TASKS.flatMap((k) => record.tasks[k]?.photos || [])} />
          <TaskBills opp={opp} t={t} setT={setT} canEdit={canEdit} />
        </>
      ) : null}
      {def.photos ? <TaskPhotos opp={opp} t={t} setT={setT} canEdit={canEdit} taken={takenPhotos} /> : null}
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 12, marginTop: 16, flexWrap: "wrap" }}>
        {done ? (
          <>
            <span className="row-meta">{confirm ? `Approved${t.doneBy ? ` by ${t.doneBy}` : ""}` : "Completed"}</span>
            {canEdit ? (
              <button type="button" className="btn btn-ghost" onClick={() => setT({ done: false, doneAt: undefined })}>
                Reopen
              </button>
            ) : null}
          </>
        ) : canEdit ? (
          <>
            {blocker ? <span className="row-meta">{blocker}</span> : null}
            <button type="button" className="btn btn-primary" disabled={Boolean(blocker)} onClick={() => setT({ done: true, doneAt: new Date().toISOString() })}>
              {confirm ? <><Check size={16} /> Approve</> : <>Mark complete <ChevronRight size={16} /></>}
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}

