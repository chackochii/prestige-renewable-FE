// Close (stage 9): the last checklist, then the job is finished.
// Most items are read from the job itself (payments, the warranty handover, the
// CCEW, the customer's feedback) and show what is still missing; the rest are
// ticked here by hand. The server decides what is done, and refuses to finish a job with an open item.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CircleDashed, ShieldCheck } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import FeedbackSection from "@/features/closeout/FeedbackSection";
import StageRequestsPanel from "@/features/collaboration/StageRequestsPanel";
import { PERMISSIONS } from "@/constants/permissions";
import { stageById } from "@/constants/stages";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAuth } from "@/hooks/useAuth";
import { useNotifications } from "@/hooks/useNotifications";
import { finishJob, getCloseout, setCloseoutItem } from "@/services/api/closeoutApi";

const CLOSE_STAGE_ID = 9;
const messageOf = (err) => err?.response?.data?.message || err?.message || "Something went wrong.";

export default function CloseoutStagePanel({ opp, unit, canEdit = false, onOpenConstruction, onFinished }) {
  const stage = stageById(CLOSE_STAGE_ID);
  const { hasPermission } = useAuth();
  const { notify } = useNotifications();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [confirming, setConfirming] = useState(false);
  const reload = () => getCloseout(opp.id).then(setData).catch((err) => setError(messageOf(err)));

  useEffect(() => {
    let live = true;
    getCloseout(opp.id)
      .then((next) => {
        if (!live) return;
        setData(next);
        setError("");
      })
      .catch((err) => live && setError(messageOf(err)));
    return () => {
      live = false;
    };
  }, [opp.id, opp.stage, opp.lifecycle]);

  // The client answers from their own phone: look again on coming back to the page.
  useEffect(() => {
    const refresh = () => getCloseout(opp.id).then(setData).catch(() => {});
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [opp.id]);

  const current = data?.opportunityId === opp.id ? data : null;
  const items = current?.items ?? [];
  const doneCount = items.filter((i) => i.done).length;
  const finished = current?.lifecycle === "Closed";
  const canWork = hasPermission(PERMISSIONS.WARRANTY_UPDATE) && current?.stage === CLOSE_STAGE_ID && current?.lifecycle === "Active";
  const canOpenInvoicing = hasPermission(PERMISSIONS.INVOICING_READ);
  const canOpenConstruction = hasPermission(PERMISSIONS.CONSTRUCTION_READ);

  const tick = async (key, done) => {
    setBusy(key);
    setError("");
    try {
      setData(await setCloseoutItem(opp.id, key, done));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy("");
    }
  };

  const finish = async () => {
    setConfirming(false);
    setBusy("finish");
    setError("");
    try {
      setData(await finishJob(opp.id));
      notify(`${opp.number} is finished`);
      onFinished?.();
    } catch (err) {
      setError(messageOf(err));
      // Something changed since the list was read: show it as it is now.
      getCloseout(opp.id).then(setData).catch(() => {});
    } finally {
      setBusy("");
    }
  };

  const fixLink = (item) => {
    if (item.done || finished) return null;
    if (item.fix === "invoicing" && canOpenInvoicing) {
      return (
        <Link className="btn btn-ghost btn-sm" to={`/billing?job=${opp.id}`}>
          Open Invoicing
        </Link>
      );
    }
    if (item.fix === "construction" && canOpenConstruction) {
      return (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenConstruction(item.tab)}>
          Open Construction
        </button>
      );
    }
    return null;
  };

  return (
    <div className="card card-pad">
      <div className="card-head" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="card-icon">
            <ShieldCheck size={16} />
          </span>
          <h2>{stage.label}</h2>
        </div>
        {finished ? <Badge tone="success">Finished</Badge> : current ? <Badge tone={doneCount === items.length ? "success" : "info"}>{doneCount} of {items.length} done</Badge> : null}
      </div>
      <p className="sub">{stage.description}</p>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!current && !error ? <LoadingState label="Loading the checklist…" /> : null}
      {finished ? (
        <Alert tone="success">
          This job was finished{current.closedAt ? ` on ${formatDate(current.closedAt, { timeZone: unit?.timezone })}` : ""}.
        </Alert>
      ) : null}

      {items.map((item) => (
        <div key={item.key} className="list-row" style={{ alignItems: "center", gap: 12 }}>
          {item.kind === "manual" ? (
            <input
              type="checkbox"
              id={`closeout-${item.key}`}
              checked={item.done}
              disabled={!canWork || Boolean(busy)}
              onChange={(e) => tick(item.key, e.target.checked)}
              style={{ flexShrink: 0, width: 16, height: 16 }}
            />
          ) : item.done ? (
            <Check size={16} aria-hidden="true" style={{ flexShrink: 0, color: "var(--success)" }} />
          ) : (
            <CircleDashed size={16} aria-hidden="true" style={{ flexShrink: 0, color: "var(--muted)" }} />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            {item.kind === "manual" ? (
              <label className="row-title" htmlFor={`closeout-${item.key}`}>
                {item.label}
              </label>
            ) : (
              <div className="row-title">{item.label}</div>
            )}
            <div className="row-meta">
              {item.detail}
              {item.at ? ` on ${formatDate(item.at, { timeZone: unit?.timezone })}.` : ""}
            </div>
          </div>
          {fixLink(item)}
          <Badge tone={item.done ? "success" : "warning"}>{item.done ? "Done" : "To do"}</Badge>
        </div>
      ))}

      {current ? <FeedbackSection opp={opp} unit={unit} feedback={current.feedback} canWork={canWork} onSaved={setData} onSent={reload} /> : null}

      {current && !finished && canWork ? (
        <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {!current.ready ? <span className="row-meta">Every item has to be done before the job can be finished.</span> : null}
          <button type="button" className="btn btn-primary" disabled={!current.ready || Boolean(busy)} onClick={() => setConfirming(true)}>
            {busy === "finish" ? "Finishing…" : "Finish job"}
          </button>
        </div>
      ) : null}

      <StageRequestsPanel opp={opp} stage={CLOSE_STAGE_ID} unit={unit} canEdit={canEdit} />

      {confirming ? (
        <Modal
          title="Finish job"
          confirmClose={false}
          body={`Finish ${opp.number}? It is marked Closed and leaves the active pipeline.`}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={finish}>
                Finish job
              </button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
