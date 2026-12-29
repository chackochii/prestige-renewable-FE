// Opportunity detail: hero, stage stepper, stage work and history.

import { useApprovalJob } from "@/hooks/useApprovalJob";
import { reviewNeeded, reviewReasons } from "@/helpers/approvals";
import { approvalConditions } from "@/helpers/approvalChecklist";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, Clock, FileStack, FileText, FolderOpen, MessageSquareShare, Send } from "lucide-react";
import Badge from "@/components/Badge";
import Alert from "@/components/Alert";
import Tabs from "@/components/Tabs";
import Modal from "@/components/Modal";
import LoadingState from "@/components/LoadingState";
import EmptyState from "@/components/EmptyState";
import StageStepper from "@/components/StageStepper";
import HistoryTab from "@/components/HistoryTab";
import JobDocuments from "@/features/documents/JobDocuments";
import EnergyProposalsPanel from "@/features/energyProposal/EnergyProposalsPanel";
import { oppTitle } from "@/helpers/opportunity";
import LeadPackPanel from "@/features/leads/LeadPackPanel";
import PeopleCard from "@/features/leads/PeopleCard";
import EstimationPanel from "@/features/pipeline/EstimationPanel";
import StagePanel from "@/features/pipeline/StagePanel";
import ProcurementStagePanel from "@/features/procurement/ProcurementStagePanel";
import StageRequestsPanel from "@/features/collaboration/StageRequestsPanel";
import ConstructionStagePanel from "@/features/construction/ConstructionStagePanel";
import CloseoutStagePanel from "@/features/closeout/CloseoutStagePanel";
import { useProcurementJob } from "@/hooks/useProcurementJob";
import ApprovalsStagePanel from "@/features/approvals/ApprovalsStagePanel";
import { APPROVALS_STAGE } from "@/constants/approvals";
import ProposalStagePanel from "@/features/proposals/ProposalStagePanel";
import { PROPOSAL_STAGE_ID } from "@/helpers/proposals";
import { PROCUREMENT_STAGE } from "@/constants/procurement";
import { boardPathFor, enabledStagesFor, lifecycleMeta, nextStageFor, stageById } from "@/constants/stages";
import { PERMISSIONS } from "@/constants/permissions";
import { canAdvanceFrom, stageHiddenReason, viewableStages } from "@/helpers/stageAccess";
import { advanceState } from "@/helpers/stageTransition";
import { dateIsoInZone, slaStatus } from "@/helpers/dateTimeHelpers";
import { useMinDate } from "@/hooks/useMinDate";
import { joinAddress } from "@/utils/text";
import { useAppDispatch, useAppSelector } from "@/store";
import { advanceStage, clearSelected, deleteLead, fetchOpportunity, fetchOpportunityQuote } from "@/slices/leadsSlice";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useNotifications } from "@/hooks/useNotifications";

const CONSTRUCTION_STAGE_ID = 7;
const CLOSE_STAGE_ID = 9;

export default function OpportunityPage() {
  const { id } = useParams();
  // ?stage=5 opens a stage other than the current one — the approvals and
  // procurement lists link straight to their own stage of the job.
  const [searchParams] = useSearchParams();
  const stageParam = Number(searchParams.get("stage")) || null;
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { user, hasPermission, isSuperAdmin } = useAuth();
  const { unit, units, switchUnit } = useBusinessUnit();
  const { notify } = useNotifications();
  const { selected: opp, selectedStatus, selectedError, quote, versions } = useAppSelector((s) => s.leads);
  // Procurement and construction are let go on the procurement record (PO
  // release; then material receipt and Green Deal), so it is read here for the gate.
  // No task date on the job before the day the lead was created.
  const pageRef = useRef(null);
  useMinDate(pageRef, opp ? dateIsoInZone(opp.createdAt, unit?.timezone) : "");
  const procurementRecord = useProcurementJob(opp?.id, { enabled: [6, 7].includes(Number(opp?.stage)) });
  // The construction tasks still open, as the construction screen reports them while it is used.
  const [siteTasks, setSiteTasks] = useState(null);
  // Approvals are read from the approvals stage on: the stage-5 gate is their states, and later a failed one needs a review.
  const approvalRecord = useApprovalJob(Number(opp?.stage) >= 5 ? opp?.id : null);
  const [tab, setTab] = useState("work");
  const [viewStage, setViewStage] = useState(stageParam);
  const [constructionTab, setConstructionTab] = useState(null); // the tab the Close checklist asked for
  const [advanceError, setAdvanceError] = useState("");
  const [advancing, setAdvancing] = useState(false);
  // Bumped by the header's "Send to Proposal" to open estimation's hand-over step.
  const [handoverAsk, setHandoverAsk] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    dispatch(fetchOpportunity(id));
    dispatch(fetchOpportunityQuote(id));
    setViewStage(stageParam);
    setTab("work");
    setAdvanceError("");
    return () => {
      dispatch(clearSelected());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a different record resets the view
  }, [id, dispatch]);

  // The record belongs to a unit the person can work in but is not currently
  // in — switch the workspace so lists and pickers line up.
  useEffect(() => {
    if (opp && unit && opp.businessUnitId !== unit.id && units.some((u) => u.id === opp.businessUnitId))
      switchUnit(opp.businessUnitId);
  }, [opp, unit, units, switchUnit]);

  // Depends only on the person and the unit, so it belongs with the other
  // hooks — the early returns below mean anything after them runs on some
  // renders and not others.
  const viewableStageIds = useMemo(
    () => viewableStages(user, enabledStagesFor(unit)).map((s) => s.id),
    [user, unit],
  );

  if (selectedStatus === "loading" || (selectedStatus === "idle" && !opp)) return <LoadingState label="Loading record…" />;

  if (!opp) {
    return (
      <div className="card card-pad">
        <EmptyState
          title="Opportunity not found"
          body={selectedError || "It may belong to another business unit, or you may not have access."}
          action={
            <Link to="/pipeline" className="btn btn-primary">
              Back to pipeline
            </Link>
          }
        />
      </div>
    );
  }

  const canEdit = hasPermission(PERMISSIONS.LEADS_UPDATE);
  const canSeeDocuments = [PERMISSIONS.LEADS_READ, PERMISSIONS.ESTIMATION_READ, PERMISSIONS.PROCUREMENT_READ].some((code) => hasPermission(code));
  const canEditEstimation = hasPermission(PERMISSIONS.ESTIMATION_UPDATE);
  const inProcurement = Number(opp?.stage) === PROCUREMENT_STAGE.id;
  const canSeeRequests = hasPermission(PERMISSIONS.PROCUREMENT_READ);
  const canSeeProposals = [PERMISSIONS.LEADS_READ, PERMISSIONS.ESTIMATION_READ].some((code) => hasPermission(code));
  const canDelete = isSuperAdmin && Number(opp.stage) === 1;
  const current = Number(opp.stage);
  // A stage asked for that the job has not reached yet shows the current one.
  const viewing = viewStage && viewStage <= current ? viewStage : current;
  // Product Allocation's own panel carries the Proceed button (it knows when every line is secured), so the header and foot ones step aside there.
  // Construction has its own horizontal tabs; Documents and Proposal PDF are left off it.
  const onConstruction = current === CONSTRUCTION_STAGE_ID && viewing === CONSTRUCTION_STAGE_ID;
  // The Solar + BESS proposal PDF is the estimator's pricing tool: a record still at Leads
  // has nobody pricing it and nothing to put in a proposal, so the tab waits for Estimation.
  const showProposalPdf = canSeeProposals && !onConstruction && current > 1;
  const panelHasProceed = current === PROCUREMENT_STAGE.id && viewing === PROCUREMENT_STAGE.id;
  const stage = stageById(current);
  const next = nextStageFor(current, unit);
  const gate = advanceState(opp, { quote, versions, user, procurementJob: procurementRecord.job, approvalJob: approvalRecord.job, openConstructionTasks: siteTasks?.id === opp.id ? siteTasks.open : undefined });
  const stageHidden = stageHiddenReason(user, viewing);
  const sla = slaStatus(opp.slaDueAt);
  const life = lifecycleMeta(opp.lifecycle);
  const timeZone = unit?.timezone;

  // Leaving estimation is a hand-over, not a bare stage move: the header
  // button opens estimation's "Send to proposal" step, which saves the quote
  // version and takes a note to sales.
  const openHandover = () => {
    setTab("work");
    setViewStage(null);
    setHandoverAsk((n) => n + 1);
    requestAnimationFrame(() => document.querySelector(".tabs [role='tab'][aria-selected='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const advance = async () => {
    setAdvancing(true);
    setAdvanceError("");
    try {
      const updated = await dispatch(advanceStage(opp.id)).unwrap();
      setViewStage(null);
      notify(`Moved to ${stageById(updated.stage).label}`);
    } catch (err) {
      setAdvanceError(typeof err === "string" ? err : err?.message || "Could not advance the record.");
    } finally {
      setAdvancing(false);
    }
  };

  const remove = async () => {
    try {
      await dispatch(deleteLead(opp.id)).unwrap();
      notify("Lead deleted", "info");
      navigate("/leads");
    } catch (err) {
      notify(typeof err === "string" ? err : err?.message || "Could not delete the lead.", "danger");
      setDeleteOpen(false);
    }
  };

  return (
    <div ref={pageRef}>
      <Link to={boardPathFor(current)} className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }}>
        {boardPathFor(current) === "/leads" ? "Lead Board" : "Jobs Board"}
      </Link>

      <div className="opp-hero">
        <div>
          <div className="kicker">
            {opp.number}
            {opp.leadNumber && opp.leadNumber !== opp.number ? <span style={{ textTransform: "none", letterSpacing: 0 }}> · from lead {opp.leadNumber}</span> : null}
          </div>
          <h1>{oppTitle(opp)}</h1>
          <div className="meta-row">
            <span>{joinAddress(opp.siteLine1, `${opp.siteSuburb || ""} ${opp.siteState || ""} ${opp.sitePostcode || ""}`.trim()) || "No site yet"}</span>
            <Badge tone={life.tone}>{life.label}</Badge>
            <Badge tone={sla.tone}>{sla.label}</Badge>
            {opp.variationPending ? <Badge tone="warning">Variation pending</Badge> : null}
            {opp.referrer?.organisation || opp.referrerName ? (
              <Badge tone="neutral">Referred by {opp.referrer?.organisation || opp.referrerName}</Badge>
            ) : null}
          </div>
        </div>
        <div className="opp-hero-actions">
          {canDelete ? (
            <button type="button" className="btn btn-danger" onClick={() => setDeleteOpen(true)}>
              Delete
            </button>
          ) : null}
          {/* Approvals has its own way out (Send to Product Allocation, with its checks and confirmation). */}
          {canAdvanceFrom(user, current) && next !== null && opp.lifecycle === "Active" && current !== 5 && !panelHasProceed ? (
            current === 2 ? (
              <button type="button" className="btn btn-primary" onClick={openHandover}>
                <Send size={16} /> Send to {stageById(next).short} <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={advance}
                disabled={!gate.canAdvance || advancing}
                title={gate.canAdvance ? undefined : gate.missing.join(", ")}
              >
                {advancing ? "Moving…" : `Proceed to ${stageById(next).short}`} <ArrowRight size={16} />
              </button>
            )
          ) : null}
        </div>
      </div>

      {/* Who is on the job, the history, and Reassign: the Business Owner's and the super admin's, nobody else's. */}
      {hasPermission(PERMISSIONS.LEADS_REASSIGN) ? <PeopleCard opp={opp} timeZone={timeZone} /> : null}

      <StageStepper
        stage={current}
        viewStage={viewing}
        enabledStageIds={unit?.enabledStages}
        viewableStageIds={viewableStageIds}
        onSelect={(s) => {
          setTab("work");
          setViewStage(s);
          setConstructionTab(null);
        }}
      />

      {viewing !== current ? (
        <Alert tone="info" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span>
            Viewing {stageById(viewing).label}. Current stage is {stage.label}.
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewStage(null)}>
            Back to current stage
          </button>
        </Alert>
      ) : null}

      {advanceError ? <Alert tone="warning">{advanceError}</Alert> : null}
      {/* The lead panel says this in its own words, against its own checklist,
          so saying it twice here is noise. The Advance button still carries
          the detail in its tooltip at every stage. */}
      {!gate.canAdvance && viewing !== 1 && opp.lifecycle === "Active" && next !== null && !advanceError ? (
        <Alert tone="info">
          {current === 5
            ? `When all required approvals are approved, the job is ready to send to Product Allocation. Still open: ${gate.missing.join(" · ")}`
            : current === 2 || current === 3
              ? gate.missing.join(" ")
              : `To leave ${stage.label}: ${gate.missing.join(" · ")}`}
        </Alert>
      ) : null}
      {/* Sent back from approvals (Return to Estimation / Sales): why, until it is back at approvals. */}
      {opp.approvalReturn && current < 5 ? (
        <Alert tone="warning">
          <strong>{opp.approvalReturn.to === "sales" ? "Returned to Sales" : "Returned to Estimation"} from Approvals</strong>
          {opp.approvalReturn.approval ? ` (${opp.approvalReturn.approval} rejected)` : ""}: {opp.approvalReturn.reason}
          {opp.approvalReturn.by ? ` - ${opp.approvalReturn.by}` : ""}
          {Array.isArray(opp.approvalReturn.resets) && opp.approvalReturn.resets.length ? (
            <div style={{ marginTop: 4 }}>Approvals that will reset to Not Started: {opp.approvalReturn.resets.join(", ")}</div>
          ) : null}
        </Alert>
      ) : null}
      {/* The conditions approvals were given with, for procurement and installation to work to. */}
      {approvalRecord.job && [6, 7].includes(current) && approvalConditions(approvalRecord.job).length ? (
        <Alert tone="warning">
          <strong>Approval conditions:</strong>{" "}
          {approvalConditions(approvalRecord.job)
            .map((entry) => `${entry.label}: ${entry.conditions}`)
            .join(" · ")}
        </Alert>
      ) : null}
      {/* The quote revised after approvals were lodged, or an approval revoked or expired after the job moved on. */}
      {approvalRecord.job && reviewNeeded(approvalRecord.job) ? (
        <Alert tone="warning" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span>
            <strong>Approval Review Needed:</strong> {reviewReasons(approvalRecord.job).join(" · ")}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewStage(5)}>
            Open Approvals
          </button>
        </Alert>
      ) : null}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: "work", label: "Stage Tasks", icon: <FileStack size={14} /> },
          // Every file on the job, whatever stage it came in at - for anyone who may read them (GET /attachments).
          ...(canSeeDocuments && !onConstruction ? [{ key: "documents", label: "Documents", icon: <FolderOpen size={14} /> }] : []),
          // The commercial Solar + BESS proposal PDF (energy proposals, drafted to the admin's AI skill), from Estimation on.
          // In procurement this tab is the stage's Request / Response (request information, assign an activity), not the proposal.
          ...(inProcurement
            ? canSeeRequests
              ? [{ key: "requestResponse", label: "Request / Response", icon: <MessageSquareShare size={14} /> }]
              : []
            : showProposalPdf
              ? [{ key: "energyProposal", label: "Proposal PDF", icon: <FileText size={14} /> }]
              : []),
          { key: "history", label: "History", icon: <Clock size={14} /> },
        ]}
      />

      {tab === "work" ? (
        <div className="panel">
          {stageHidden ? (
            // The record stays reachable — it may well be this person's deal —
            // but the stage another team is working is not theirs to read.
            <div className="card card-pad">
              <EmptyState
                title={`${stageById(viewing).label} is not visible to your role`}
                body={stageHidden}
              />
            </div>
          ) : viewing === 1 ? (
            <LeadPackPanel key={opp.id} opp={opp} unit={unit} canEdit={canEdit} onMoved={() => setViewStage(null)} />
          ) : viewing === 2 ? (
            <EstimationPanel key={opp.id} opp={opp} unit={unit} canEdit={canEditEstimation} onViewLead={() => setViewStage(1)} focusHandover={handoverAsk} onSent={() => setViewStage(null)} />
          ) : viewing === PROPOSAL_STAGE_ID ? (
            <ProposalStagePanel key={opp.id} opp={opp} unit={unit} canEdit={canEdit} onMoved={() => dispatch(fetchOpportunity(opp.id))} />
          ) : viewing === APPROVALS_STAGE.id ? (
            <ApprovalsStagePanel
              key={opp.id}
              opp={opp}
              unit={unit}
              canEdit={canEdit}
              onMoved={() => {
                dispatch(fetchOpportunity(opp.id));
                setViewStage(null);
              }}
            />
          ) : viewing === PROCUREMENT_STAGE.id ? (
            <ProcurementStagePanel
              key={opp.id}
              opp={opp}
              unit={unit}
              onMoved={() => {
                dispatch(fetchOpportunity(opp.id));
                setViewStage(null);
              }}
            />
          ) : viewing === CONSTRUCTION_STAGE_ID ? (
            <ConstructionStagePanel
              initialTab={constructionTab}
              key={opp.id}
              opp={opp}
              unit={unit}
              onOpenTasks={(open) => setSiteTasks({ id: opp.id, open })}
              onMoved={() => {
                dispatch(fetchOpportunity(opp.id));
                setViewStage(null);
              }}
            />
          ) : viewing === CLOSE_STAGE_ID ? (
            <CloseoutStagePanel
              key={opp.id}
              opp={opp}
              unit={unit}
              onOpenConstruction={(key) => {
                setConstructionTab(key);
                setViewStage(CONSTRUCTION_STAGE_ID);
              }}
              onFinished={() => dispatch(fetchOpportunity(opp.id))}
            />
          ) : (
            <StagePanel stageId={viewing} opp={opp} unit={unit} canEdit={canEdit} />
          )}

          {/* From proposal on, the stage panels save as they go — there is no
              Save button to rename — so the step that ends the stage sits under
              the work: Proceed to the next stage, once the stage can be left.
              The lead pack and estimation's hand-over carry their own. */}
          {!stageHidden && viewing === current && current > 2 && current !== 5 && !panelHasProceed && next !== null && opp.lifecycle === "Active" && canAdvanceFrom(user, current) && gate.canAdvance ? (
            <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-primary" onClick={advance} disabled={advancing}>
                {advancing ? "Moving…" : `Proceed to ${stageById(next).label}`} <ArrowRight size={16} />
              </button>
            </div>
          ) : null}
        </div>
      ) : tab === "documents" && canSeeDocuments ? (
        <JobDocuments opp={opp} timeZone={timeZone} />
      ) : tab === "requestResponse" && inProcurement && canSeeRequests ? (
        <StageRequestsPanel opp={opp} stage={PROCUREMENT_STAGE.id} unit={unit} canEdit={canEdit} />
      ) : tab === "energyProposal" && showProposalPdf && !inProcurement ? (
        <EnergyProposalsPanel opp={opp} canEdit={canEdit || canEditEstimation} />
      ) : (
        <HistoryTab opp={opp} timeZone={timeZone} canEdit={canEdit} />
      )}


      {deleteOpen ? (
        <Modal
          title="Delete lead"
          confirmClose={false}
          body={`Remove ${oppTitle(opp)} (${opp.number})? Only records still at lead capture can be deleted.`}
          onClose={() => setDeleteOpen(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={remove}>
                Delete
              </button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
