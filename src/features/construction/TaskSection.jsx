// One construction task: its heading, its form and its own Mark complete (or
// Approve, inside a pack that is sent on as one form).
import { useState } from "react";
import { Check, ChevronRight, Trash2 } from "lucide-react";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import { PHOTO_TASKS, completeGreenDeal, greenDealLocked, unapprovedPhotos } from "@/constants/constructionTasks";
import TaskBills from "@/features/construction/TaskBills";
import TaskPhotos from "@/features/construction/TaskPhotos";
import InstallationChecklist from "@/features/construction/InstallationChecklist";
import CrewAvailabilityTask from "@/features/construction/tasks/CrewAvailabilityTask";
import OfferDatesTask from "@/features/construction/tasks/OfferDatesTask";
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
  // Completing the Green Deal check deletes the photos not approved, so it is asked about first.
  const [deleting, setDeleting] = useState(null); // the unapproved photos, while that is asked
  const complete = () => {
    if (def.key !== "green_deal_photos") return setT({ done: true, doneAt: new Date().toISOString() });
    const gone = unapprovedPhotos(record.tasks);
    if (gone.length) return setDeleting(gone);
    return update((prev) => ({ tasks: completeGreenDeal(prev.tasks) }));
  };
  const confirmComplete = () => {
    update((prev) => ({ tasks: completeGreenDeal(prev.tasks) }));
    setDeleting(null);
  };
  // Photos already on the job's other construction tasks, so one is not added twice.
  const takenPhotos = PHOTO_TASKS.filter((k) => k !== def.key).flatMap((k) => record.tasks[k]?.photos || []);
  const props = { opp, unit, t, setT, record, update, canEdit, tasks: record.tasks, job };
  let body;
  switch (def.key) {
    case "crew_availability":
      body = <CrewAvailabilityTask {...props} />;
      break;
    case "customer_slots":
      body = <OfferDatesTask {...props} />;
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
          <TaskPhotos opp={opp} t={t} setT={setT} canEdit={canEdit} min={1} title="Photos of the extra materials" taken={PHOTO_TASKS.flatMap((k) => record.tasks[k]?.photos || [])} />
          <TaskBills opp={opp} t={t} setT={setT} canEdit={canEdit} />
        </>
      ) : null}
      {def.photos ? <TaskPhotos opp={opp} t={t} setT={setT} canEdit={canEdit} taken={takenPhotos} locked={greenDealLocked(record.tasks)} /> : null}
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
            <button type="button" className="btn btn-primary" disabled={Boolean(blocker)} onClick={complete}>
              {confirm ? <><Check size={16} /> Approve</> : <>Mark complete <ChevronRight size={16} /></>}
            </button>
          </>
        ) : null}
      </div>
      {deleting ? (
        <Modal
          title="Delete the photos that are not approved?"
          body={`${deleting.length} photo${deleting.length === 1 ? " is" : "s are"} not approved. Completing the Green Deal check deletes ${deleting.length === 1 ? "it" : "them"} from this job and from storage. This can't be undone. The approved photos stay.`}
          confirmClose={false}
          onClose={() => setDeleting(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmComplete}>
                <Trash2 size={14} /> Delete {deleting.length} and complete
              </button>
            </>
          }
        />
      ) : null}
    </section>
  );
}

