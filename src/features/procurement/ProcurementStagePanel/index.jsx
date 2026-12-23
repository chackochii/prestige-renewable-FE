// Stage 6 on an opportunity: the job's materials — reserve stock from the
// warehouses nearest the site, request what is missing from Inventory — in
// the place people actually work a job. Before the job reaches the stage it
// says what will happen when it does.

import { PackageSearch } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import LoadingState from "@/components/LoadingState";
import MaterialsPanel from "@/features/procurement/MaterialsPanel";
import { PERMISSIONS } from "@/constants/permissions";
import { PROCUREMENT_STAGE } from "@/constants/procurement";
import { nextStageFor, stageById } from "@/constants/stages";
import { useAuth } from "@/hooks/useAuth";
import { useProcurementJob } from "@/hooks/useProcurementJob";
import { useNotifications } from "@/hooks/useNotifications";
import { canAdvanceFrom } from "@/helpers/stageAccess";
import { advanceStage } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";

// onMoved: called once the job has moved on to the next stage from here.
export default function ProcurementStagePanel({ opp, unit, onMoved }) {
  const stage = stageById(PROCUREMENT_STAGE.id);
  const slaDays = unit?.slaDays?.[stage.id];
  const { user, hasPermission } = useAuth();
  const notThereYet = Number(opp?.stage) < PROCUREMENT_STAGE.id;
  const procurement = useProcurementJob(opp?.id, { enabled: !notThereYet });
  const dispatch = useAppDispatch();
  const { notify, error: notifyError } = useNotifications();
  const nextStage = nextStageFor(PROCUREMENT_STAGE.id, unit);
  const job = procurement.job;
  const canProceed = nextStage !== null && opp.lifecycle === "Active" && canAdvanceFrom(user, PROCUREMENT_STAGE.id) && Number(opp.stage) === PROCUREMENT_STAGE.id;

  // The API checks every product line is secured too (procurementBlocker).
  const proceed = async () => {
    try {
      const updated = await dispatch(advanceStage(opp.id)).unwrap();
      notify(`Moved to ${stageById(updated?.stage ?? nextStage).label}`);
      onMoved?.();
    } catch (err) {
      notifyError(typeof err === "string" ? err : err?.message || "The job could not move on yet.");
    }
  };

  return (
    <div className="card card-pad">
      <div className="card-head" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="card-icon">
            <PackageSearch size={16} />
          </span>
          <h2>{PROCUREMENT_STAGE.label}</h2>
        </div>
        {notThereYet ? <Badge tone="neutral">Not reached yet</Badge> : null}
      </div>
      <p className="sub">{stage.description}</p>
      {slaDays !== undefined ? (
        <p className="lede" style={{ marginBottom: 20 }}>
          SLA for this stage in {unit?.name}: {slaDays} day{Number(slaDays) === 1 ? "" : "s"}.
        </p>
      ) : null}

      {notThereYet ? (
        <Alert tone="info">
          Procurement opens when every approval is in. The materials come across from the accepted quote; nothing is reserved until then. Each product is
          reserved from the warehouse nearest the site (or split across several), and whatever is missing is requested from Inventory.
        </Alert>
      ) : procurement.status === "failed" && !job ? (
        <Alert tone="danger">{procurement.error || "The job's product allocation record could not be loaded."}</Alert>
      ) : !job ? (
        <LoadingState label="Loading product allocation…" />
      ) : (
        <>
          <MaterialsPanel
            job={job}
            canEdit={hasPermission(PERMISSIONS.PROCUREMENT_UPDATE)}
            error={procurement.error}
            onClearError={procurement.clearError}
            onReserve={procurement.reserve}
            onRelease={procurement.release}
            onSecureAll={procurement.secureAll}
            onRequestAll={procurement.requestAll}
            onRequest={procurement.requestStock}
            onWithdraw={procurement.withdrawRequest}
            onSaveBoq={procurement.saveBoq}
          />
          {canProceed ? (
            <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 28 }}>
              {!job.summary.ready ? <span className="row-meta">Every product line must be secured first.</span> : null}
              <button type="button" className="btn btn-primary" onClick={proceed} disabled={!job.summary.ready}>
                Proceed to {stageById(nextStage).label}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
