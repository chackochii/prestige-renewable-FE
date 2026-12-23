// Construction's part of the procurement record: the job created in Green Deal.
// The id is optional: the job can leave construction without it (prestige-be
// constructionBlocker). The materials themselves were secured in procurement.

import { useState } from "react";
import { PackageCheck } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import { PERMISSIONS } from "@/constants/permissions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAuth } from "@/hooks/useAuth";
import { useProcurementJob } from "@/hooks/useProcurementJob";

export default function ConstructionMaterialsPanel({ opp }) {
  const { hasPermission } = useAuth();
  const procurement = useProcurementJob(opp?.id);
  const job = procurement.job;
  const [jobId, setJobId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canEdit = hasPermission(PERMISSIONS.PROCUREMENT_UPDATE);
  const save = async (value) => {
    setBusy(true);
    setError("");
    try {
      await procurement.saveGreenDeal({ jobId: value });
      setJobId("");
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div className="card-head">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="card-icon">
            <PackageCheck size={16} />
          </span>
          <h2>Job creation in Green Deal</h2>
          <Badge tone="neutral">Optional</Badge>
        </div>
      </div>
      <p className="sub">If you create the job in Green Deal, record its id here. It is optional: the job can move on to Close without it.</p>
      {procurement.status === "failed" && !job ? (
        <Alert tone="danger">{procurement.error || "The job's record could not be loaded."}</Alert>
      ) : !job ? (
        <LoadingState label="Loading…" />
      ) : job.greenDeal.created ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Badge tone="success">Created</Badge>
          <span>
            {job.greenDeal.jobId}
            {job.greenDeal.createdAt ? ` · ${formatDate(job.greenDeal.createdAt)}` : ""}
            {job.greenDeal.by ? ` · ${job.greenDeal.by}` : ""}
          </span>
          {canEdit ? (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save("")}>
              Clear
            </button>
          ) : null}
        </div>
      ) : canEdit ? (
        <>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <Field label="Green Deal job id">
              <input value={jobId} onChange={(e) => setJobId(e.target.value)} placeholder="e.g. GD-12345" />
            </Field>
            <button type="button" className="btn btn-primary" disabled={busy || !jobId.trim()} onClick={() => save(jobId.trim())}>
              {busy ? "Saving…" : "Record job"}
            </button>
          </div>
        </>
      ) : (
        <Badge tone="neutral">Not recorded</Badge>
      )}
    </div>
  );
}
