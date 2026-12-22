// One campaign: its figures, the brief, the leads it produced, and the
// workflow actions the person may take — send for approval, approve or reject
// (never a brief you sent yourself), close, reopen, edit, delete.

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import Modal from "@/components/Modal";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import SectionHead from "@/components/SectionHead";
import StatCard from "@/components/StatCard";
import { PERMISSIONS } from "@/constants/permissions";
import { lifecycleMeta, qualificationMeta, stageById } from "@/constants/stages";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/services/api/client";
import { campaignAction, deleteCampaign, getCampaign } from "@/services/api/marketingApi";
import { formatCurrency, formatNumber } from "@/utils/formatCurrency";
import { campaignStatus, formatRatio, formatRoi, roiTone } from "./campaignOptions";
import CampaignFormModal from "./CampaignFormModal";

const small = { fontSize: "calc(13px * var(--text-scale))", color: "var(--ink-soft)" };

function Detail({ label, children }) {
  return (
    <div>
      <div style={{ ...small, color: "var(--muted)" }}>{label}</div>
      <div style={{ color: "var(--ink)" }}>{children || "—"}</div>
    </div>
  );
}

export default function CampaignDetailModal({ campaignId, onClose, onChanged }) {
  const { user, hasPermission, isSuperAdmin } = useAuth();
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setCampaign(await getCampaign(campaignId));
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the campaign."));
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action, body) => {
    setBusy(action);
    setError("");
    try {
      const next = await campaignAction(campaignId, action, body);
      setCampaign(next);
      setRejecting(false);
      setReason("");
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, "That did not work."));
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    setBusy("delete");
    setError("");
    try {
      await deleteCampaign(campaignId);
      onChanged?.();
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, "Could not delete the campaign."));
      setBusy("");
    }
  };

  const status = campaign ? campaignStatus(campaign.status) : null;
  const perf = campaign?.performance;
  const canUpdate = hasPermission(PERMISSIONS.MARKETING_UPDATE);
  const canApprove = hasPermission(PERMISSIONS.MARKETING_APPROVE);
  const ownSubmission = campaign && Number(campaign.submittedBy?.id) === Number(user?.id) && !isSuperAdmin;

  const actions = campaign ? (
    <>
      {hasPermission(PERMISSIONS.MARKETING_DELETE) && ["draft", "rejected"].includes(campaign.status) && !perf.leads ? (
        <button type="button" className="btn btn-ghost" onClick={remove} disabled={Boolean(busy)} style={{ marginRight: "auto" }}>
          {busy === "delete" ? "Deleting…" : "Delete"}
        </button>
      ) : null}
      {canUpdate && campaign.status !== "submitted" ? (
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)} disabled={Boolean(busy)}>
          Edit
        </button>
      ) : null}
      {canUpdate && campaign.status === "approved" ? (
        <button type="button" className="btn btn-ghost" onClick={() => run("close")} disabled={Boolean(busy)}>
          {busy === "close" ? "Closing…" : "Close campaign"}
        </button>
      ) : null}
      {canUpdate && campaign.status === "closed" ? (
        <button type="button" className="btn btn-ghost" onClick={() => run("reopen")} disabled={Boolean(busy)}>
          {busy === "reopen" ? "Reopening…" : "Reopen"}
        </button>
      ) : null}
      {canUpdate && ["draft", "rejected"].includes(campaign.status) ? (
        <button type="button" className="btn btn-primary" onClick={() => run("submit")} disabled={Boolean(busy)}>
          {busy === "submit" ? "Sending…" : "Send for approval"}
        </button>
      ) : null}
      {canApprove && campaign.status === "submitted" && !ownSubmission ? (
        <>
          <button type="button" className="btn btn-danger" onClick={() => setRejecting(true)} disabled={Boolean(busy) || rejecting}>
            Reject
          </button>
          <button type="button" className="btn btn-primary" onClick={() => run("approve")} disabled={Boolean(busy)}>
            {busy === "approve" ? "Approving…" : "Approve"}
          </button>
        </>
      ) : null}
    </>
  ) : null;

  return (
    <>
      <Modal title={campaign?.name || "Campaign"} className="document" confirmClose={false} onClose={onClose} actions={actions}>
        {loading && !campaign ? <LoadingState label="Loading campaign…" /> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}

        {campaign ? (
          <>
            <div className="meta-row" style={{ marginBottom: 16 }}>
              <Badge tone={status.tone}>{status.label}</Badge>
              <Badge tone="neutral">{campaign.platformLabel}</Badge>
              {campaign.externalStatus ? <span>In {campaign.platformLabel}: {campaign.externalStatus.toLowerCase()}</span> : null}
              {campaign.channel ? <span>{campaign.channel}</span> : null}
              <span>
                {campaign.startDate ? formatDate(campaign.startDate) : "No start date"}
                {campaign.endDate ? ` – ${formatDate(campaign.endDate)}` : ""}
              </span>
            </div>

            {campaign.runningUnapproved ? (
              <Alert tone="warning" style={{ marginBottom: 16 }}>
                <AlertTriangle size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                This campaign is live in {campaign.platformLabel} but its brief is not approved. Its leads are still counted here.
              </Alert>
            ) : null}
            {campaign.status === "submitted" ? (
              <Alert tone="info" style={{ marginBottom: 16 }}>
                Sent for approval by {campaign.submittedBy?.name || "someone"} {campaign.submittedAt ? `on ${formatDate(campaign.submittedAt, { withTime: true })}` : ""}.
                {ownSubmission ? " Someone else with marketing approval has to decide it." : ""}
              </Alert>
            ) : null}
            {campaign.status === "rejected" ? (
              <Alert tone="danger" style={{ marginBottom: 16 }}>
                Rejected by {campaign.approver?.name || "an approver"}: {campaign.rejectionReason}
              </Alert>
            ) : null}

            {rejecting ? (
              <div className="card card-pad" style={{ marginBottom: 16 }}>
                <Field label="Why is it rejected?" required hint="the owner sees this">
                  <textarea rows={3} value={reason} autoFocus onChange={(e) => setReason(e.target.value)} placeholder="What needs to change before it can be approved" />
                </Field>
                <div className="modal-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setRejecting(false)} disabled={busy === "reject"}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-danger" onClick={() => run("reject", { reason })} disabled={!reason.trim() || busy === "reject"}>
                    {busy === "reject" ? "Rejecting…" : "Reject brief"}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="stats" style={{ marginBottom: 20 }}>
              <StatCard label="Spend" value={formatCurrency(campaign.actualSpend)} hint={`${formatRatio(perf.budgetUsed)} of ${formatCurrency(campaign.budget)} budget`} spark={campaign.daily.map((d) => d.cost)} />
              <StatCard
                label="Leads"
                value={formatNumber(perf.leads)}
                hint={perf.platformLeadsPending ? `${perf.platformLeadsPending} more waiting in the inbox` : `${formatRatio(perf.qualifiedRate)} qualified`}
              />
              <StatCard label="Won" value={formatNumber(perf.won)} hint={`${formatCurrency(perf.wonValue)} · ${formatRatio(perf.winRate)} of leads`} />
              <StatCard label="Cost per lead" value={perf.costPerLead === null ? "–" : formatCurrency(perf.costPerLead)} hint={perf.costPerWon === null ? "no wins yet" : `${formatCurrency(perf.costPerWon)} per win`} />
              <StatCard label="Return on spend" value={formatRoi(perf.roi)} hint={`${formatCurrency(perf.pipelineValue)} still in the pipeline`} hintTone={roiTone(perf.roi)} />
            </div>

            {campaign.platform === "google_ads" && campaign.metricsSyncedAt ? (
              <p style={{ ...small, marginBottom: 16 }}>
                Google Ads: {formatNumber(campaign.impressions)} impressions · {formatNumber(campaign.clicks)} clicks ({formatRatio(perf.ctr, 1)} CTR) ·{" "}
                {formatNumber(campaign.conversions)} conversions · synced {formatDate(campaign.metricsSyncedAt, { withTime: true })}
              </p>
            ) : null}

            <SectionHead title="Brief" />
            <div className="form-grid" style={{ marginBottom: 20 }}>
              <Detail label="Objective">{campaign.objective}</Detail>
              <Detail label="Audience">{campaign.audience}</Detail>
              <Detail label="Owner">{campaign.owner?.name}</Detail>
              <Detail label="Approved by">
                {campaign.approvedAt ? `${campaign.approver?.name || "—"}, ${formatDate(campaign.approvedAt)}` : null}
              </Detail>
              <div className="span-2">
                <Detail label="Brief">
                  {campaign.brief ? <span style={{ whiteSpace: "pre-wrap" }}>{campaign.brief}</span> : null}
                </Detail>
              </div>
              {campaign.externalCampaignId ? (
                <Detail label={`${campaign.platformLabel} campaign id`}>{campaign.externalCampaignId}</Detail>
              ) : null}
            </div>

            <SectionHead title={`Leads (${perf.leads})`} />
            {campaign.leads.length ? (
              <div className="table-wrap">
                <table className="table stack">
                  <thead>
                    <tr>
                      <th>Job</th>
                      <th>Customer</th>
                      <th>Stage</th>
                      <th>Value</th>
                      <th>Captured</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaign.leads.map((lead) => (
                      <tr key={lead.id}>
                        <td data-label="Job">
                          <Link to={`/opportunities/${lead.id}`} onClick={onClose}>
                            {lead.number}
                          </Link>
                        </td>
                        <td data-label="Customer">
                          <div className="row-title">{lead.customerLegalName || "—"}</div>
                          <div className="row-meta">
                            <Badge tone={qualificationMeta(lead.qualification).tone}>{qualificationMeta(lead.qualification).label}</Badge>
                          </div>
                        </td>
                        <td data-label="Stage">
                          {stageById(lead.stage).short}
                          {lead.lifecycle !== "Active" ? (
                            <>
                              {" "}
                              <Badge tone={lifecycleMeta(lead.lifecycle).tone}>{lifecycleMeta(lead.lifecycle).label}</Badge>
                            </>
                          ) : null}
                        </td>
                        <td data-label="Value">{lead.value ? formatCurrency(lead.value) : "—"}</td>
                        <td data-label="Captured">{formatDate(lead.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={small}>
                No leads yet. Ad-platform leads attribute themselves when converted from the lead inbox; anyone capturing a lead by hand can pick this
                campaign once it is approved.
              </p>
            )}
          </>
        ) : null}
      </Modal>

      {editing && campaign ? (
        <CampaignFormModal
          campaign={campaign}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            setCampaign(saved);
            onChanged?.();
          }}
        />
      ) : null}
    </>
  );
}
