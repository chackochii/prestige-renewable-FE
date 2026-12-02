// Home: a quiet view of the business unit — what is live, what is yours, what is late.
// Counts only: no dollar figures.

import { useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Briefcase, CircleCheck, History, Layers, Target, TriangleAlert, UserCheck } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import Card from "@/components/Card";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import WaitingFor from "@/features/dashboard/WaitingFor";
import { oppTitle } from "@/helpers/opportunity";
import { waitingForGroups } from "@/helpers/waitingFor";
import { boardPathFor, enabledStagesFor, stageById } from "@/constants/stages";
import { PERMISSIONS } from "@/constants/permissions";
import { isOverdue, periodStart, slaStatus, timeAgo } from "@/helpers/dateTimeHelpers";
import { approvalTimers } from "@/helpers/approvals";
import { firstName } from "@/utils/text";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useOpportunities } from "@/hooks/useOpportunities";
import { useUnitUsers } from "@/hooks/useUnitUsers";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchRaisedRequests } from "@/slices/collaborationSlice";

const TONE_COLOR = { success: "var(--brand)", warning: "var(--warning)", danger: "var(--danger)" };

const owners = (o) => [o.leadOwnerId, o.estimatorId, o.salespersonId, o.deliveryOwnerId].filter(Boolean);

// One colour per stage for the activity chips (see .stage-chip).
const STAGE_CHIP_COLORS = {
  1: "#2563eb",
  2: "#7c3aed",
  3: "#0d9488",
  4: "#0891b2",
  5: "#d97706",
  6: "#db2777",
  7: "#65a30d",
  8: "#0284c7",
  9: "#9333ea",
  10: "#475569",
  11: "#475569",
};

export default function HomePage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { user, hasPermission } = useAuth();
  const { unit, unitId } = useBusinessUnit();
  const raisedRequests = useAppSelector((s) => s.collaboration.raised);
  const canReadLeads = hasPermission(PERMISSIONS.LEADS_READ);
  const { items, status, error, ready } = useOpportunities({}, { enabled: canReadLeads });
  const { users, userName } = useUnitUsers();

  // What this person is waiting on from other teams (see the Waiting For card).
  useEffect(() => {
    if (unitId) dispatch(fetchRaisedRequests({ businessUnitId: unitId }));
  }, [unitId, dispatch]);

  const data = useMemo(() => {
    const active = items.filter((o) => o.lifecycle === "Active");
    const leads = active.filter((o) => Number(o.stage) === 1);
    const pipeline = active.filter((o) => Number(o.stage) >= 2);
    const overdue = active.filter((o) => isOverdue(o.slaDueAt));
    const mine = active.filter((o) => owners(o).includes(user.id));
    // The week / month / quarter as the unit counts it, not the viewer's browser.
    const since = periodStart("month", unit?.timezone);
    const closed = items.filter(
      (o) => ["Won", "Closed"].includes(o.lifecycle) && new Date(o.closedAt || o.updatedAt) >= since,
    );
    const byStage = enabledStagesFor(unit).map((s) => ({
      ...s,
      count: active.filter((o) => Number(o.stage) === s.id).length,
    }));
    const health = { success: 0, warning: 0, danger: 0 };
    pipeline.forEach((o) => {
      const tone = slaStatus(o.slaDueAt).tone;
      health[tone === "neutral" ? "success" : tone] += 1;
    });
    const activity = [...items].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 7);
    const attention = [
      ...overdue.map((o) => ({
        id: `sla-${o.id}`,
        oppId: o.id,
        tone: "danger",
        title: oppTitle(o),
        meta: `${stageById(o.stage).label} · ${slaStatus(o.slaDueAt).label}`,
        cta: "Open opportunity",
      })),
      ...leads
        .filter((o) => o.nextActionDueAt && isOverdue(o.nextActionDueAt) && !isOverdue(o.slaDueAt))
        .map((o) => ({
          id: `next-${o.id}`,
          oppId: o.id,
          tone: "warning",
          title: oppTitle(o),
          meta: `Next action overdue · ${o.nextAction || "no action set"}`,
          cta: "Review lead",
        })),
      // Jobs sitting at approvals with nothing happening (TR-02, the unit's limit).
      ...active
        .filter((o) => Number(o.stage) === 5 && !isOverdue(o.slaDueAt))
        .map((o) => ({ o, days: Math.floor((Date.now() - new Date(o.lastActivityAt || o.updatedAt).getTime()) / 86400000) }))
        .filter(({ days }) => days > approvalTimers(unit).idleDays)
        .map(({ o, days }) => ({
          id: `idle-${o.id}`,
          oppId: o.id,
          tone: "warning",
          title: oppTitle(o),
          meta: `Approvals · no activity for ${days} days`,
          cta: "Open approvals",
        })),
      ...leads
        .filter((o) => o.qualification === "qualified")
        .map((o) => ({
          id: `potential-${o.id}`,
          oppId: o.id,
          tone: "success",
          title: oppTitle(o),
          meta: "Potential client - ready for estimation team inputs",
          cta: o.estimatorId ? "Advance to estimation" : "Assign an estimator",
        })),
    ].slice(0, 6);
    // Handoffs on the viewer's own jobs that another team has to move.
    const waiting = waitingForGroups(active, {
      ownedBy: user.id,
      userName,
      timeZone: unit?.timezone,
      requests: raisedRequests,
      user,
    });
    return { active, leads, pipeline, overdue, mine, closed, byStage, health, activity, attention, waiting };
  }, [items, user, unit, userName, raisedRequests]);

  const healthTotal = Math.max(1, data.health.success + data.health.warning + data.health.danger);
  const donut = {
    background: `conic-gradient(var(--brand) 0 ${(data.health.success / healthTotal) * 360}deg, var(--warning) ${(data.health.success / healthTotal) * 360}deg ${((data.health.success + data.health.warning) / healthTotal) * 360}deg, var(--danger) ${((data.health.success + data.health.warning) / healthTotal) * 360}deg 360deg)`,
  };
  const maxStage = Math.max(1, ...data.byStage.map((s) => s.count));

  return (
    <>
      <PageHeader
        title={`Good Day, ${firstName(user.name)}`}
        actions={
          hasPermission(PERMISSIONS.LEADS_CREATE) ? (
            <Link className="btn btn-primary" to="/leads/new">
              New lead
            </Link>
          ) : null
        }
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {status === "loading" && !ready ? <LoadingState label="Loading the unit…" /> : null}
      {!canReadLeads ? (
        <Alert tone="info">
          Your roles don't include access to leads and the pipeline in {unit?.name}, so the figures below stay at
          zero. The pages you can open are listed in the sidebar.
        </Alert>
      ) : null}

      <div className="stats">
        <StatCard
          icon={<Briefcase size={17} />}
          label="Leads to Qualify"
          value={data.leads.length}
          hint={canReadLeads ? <Link to="/leads">Open leads</Link> : null}
          style={{ "--i": 0 }}
        />
        <StatCard icon={<Layers size={17} />} label="Active Jobs" value={data.pipeline.length} style={{ "--i": 1 }} />
        <StatCard icon={<UserCheck size={17} />} label="My Work" value={data.mine.length} style={{ "--i": 2 }} />
        <StatCard icon={<TriangleAlert size={17} />} label="Past SLA" value={data.overdue.length} style={{ "--i": 3 }} />
        <StatCard icon={<CircleCheck size={17} />} label="Closed This Month" value={data.closed.length} style={{ "--i": 4 }} />
      </div>

      <div className="grid-2">
        <div>
          <Card title="Needs Attention">
            {data.attention.length === 0 ? (
              <p className="lede">Nothing needs attention right now.</p>
            ) : (
              <div className="attn-list">
                {data.attention.map((a) => (
                  <button key={a.id} type="button" className="attn-row" onClick={() => navigate(`/opportunities/${a.oppId}`)}>
                    <div className="attn-row-top">
                      <span className="attn-title">
                        <span className="attn-dot" style={{ background: TONE_COLOR[a.tone] }} />
                        {a.title}
                      </span>
                      <Target size={13} style={{ color: "var(--muted)" }} />
                    </div>
                    <div className="attn-meta">{a.meta}</div>
                    <div className="attn-cta">{a.cta} →</div>
                  </button>
                ))}
              </div>
            )}
          </Card>
          <Card title="My Queue" style={{ marginTop: 20 }}>
            {data.mine.length === 0 ? (
              <p className="lede">Nothing assigned to you in this unit.</p>
            ) : (
              <div className="list-stack">
                {data.mine.slice(0, 5).map((o) => {
                  const sla = slaStatus(o.slaDueAt);
                  return (
                    <button key={o.id} type="button" className="list-row" onClick={() => navigate(`/opportunities/${o.id}`)}>
                      <div>
                        <div className="row-title">{oppTitle(o)}</div>
                        <div className="row-meta">
                          {o.number} · {stageById(o.stage).label}
                        </div>
                      </div>
                      <span className={`badge ${sla.tone}`}>{sla.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <WaitingFor groups={data.waiting} timeZone={unit?.timezone} />

        </div>

        <div>
          <Card title="Pipeline by Stage">
            <div className="stage-list">
              {data.byStage.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  className={`stage-row${s.count ? "" : " stage-empty"}`}
                  style={{ "--i": i }}
                  title={`${s.label} · open in the ${boardPathFor(s.id) === "/leads" ? "Lead Board" : "Jobs Board"}`}
                  onClick={() => navigate(`${boardPathFor(s.id)}?stage=${s.id}`)}
                >
                  <span className="stage-label">{s.short}</span>
                  <span className="stage-track">
                    <i style={{ width: `${(s.count / maxStage) * 100}%` }} />
                  </span>
                  <span className="stage-count">{s.count}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card title="Pipeline Health" style={{ marginTop: 20 }}>
            {data.pipeline.length === 0 ? (
              <p className="lede">No qualified opportunities in the pipeline yet.</p>
            ) : (
              <div className="donut-wrap">
                <div className="donut" style={donut}>
                  <div className="donut-center">
                    <strong>{data.pipeline.length}</strong>
                    <span>deals</span>
                  </div>
                </div>
                <div className="donut-legend">
                  {[
                    ["danger", "Stalled", data.health.danger],
                    ["warning", "At risk", data.health.warning],
                    ["success", "On track", data.health.success],
                  ].map(([tone, label, count]) => (
                    <div key={tone} className="donut-legend-row">
                      <span className="dl-label">
                        <span className="dl-dot" style={{ background: TONE_COLOR[tone] }} /> {label}
                      </span>
                      <span className="dl-value">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card title="Latest Activity" style={{ marginTop: 20 }}>
            {data.activity.length === 0 ? (
              <p className="lede">No activity recorded yet.</p>
            ) : (
              <div className="activity-feed">
                {data.activity.map((o) => (
                  <div key={o.id} className="activity-row">
                    <span className="activity-icon">
                      <History size={15} />
                    </span>
                    <div>
                      <div className="activity-text">
                        <b>{userName(o.salespersonId || o.leadOwnerId) || "Someone"}</b> updated{" "}
                        <Link to={`/opportunities/${o.id}`}>
                          <b>{oppTitle(o)}</b>
                        </Link>{" "}
                        {/* The stage the update happened at, as a small chip in that stage's colour. */}
                        <span className="stage-chip" style={{ "--chip": STAGE_CHIP_COLORS[o.stage] ?? "#64748b" }}>
                          {stageById(o.stage).label}
                        </span>
                      </div>
                      <div className="activity-time">{timeAgo(o.updatedAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          {users.length === 0 && ready ? (
            <Card title="Your Team" style={{ marginTop: 20 }}>
              <p className="lede" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <Bell size={14} /> Add people in Administration to start assigning work.
              </p>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
