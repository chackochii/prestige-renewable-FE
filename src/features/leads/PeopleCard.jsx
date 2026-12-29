// Who is on this job — salesperson, estimator, operations coordinator — and how
// they got there, with one Reassign button that opens a dialog for moving any of
// them to someone else when the person is not available. Only the Business Owner
// and the super admin (leads.reassign) get this box at all — the job page does
// not mount it for anyone else, and the API refuses them the history. Nothing
// can change once the job is Closed or Lost.

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, History, Lock, UserRound, UserRoundCog, Users } from "lucide-react";
import Avatar from "@/components/Avatar";
import { PEOPLE, historyLine, joinLabels } from "@/helpers/assignmentPeople";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useNotifications } from "@/hooks/useNotifications";
import { useUnitUsers } from "@/hooks/useUnitUsers";
import { useAppDispatch } from "@/store";
import { fetchAssignments } from "@/slices/leadsSlice";
import ReassignPersonModal from "./ReassignPersonModal";

export default function PeopleCard({ opp, timeZone }) {
  const dispatch = useAppDispatch();
  const { notify } = useNotifications();
  const { active, ready, userName } = useUnitUsers();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [reload, setReload] = useState(0);
  const holderKey = PEOPLE.map((p) => opp[p.field] ?? "").join("-");

  useEffect(() => {
    let live = true;
    dispatch(fetchAssignments(opp.id))
      .unwrap()
      .then((data) => {
        if (!live) return;
        setInfo(data);
        setLoadError(false);
      })
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, [dispatch, opp.id, holderKey, reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  const done = useCallback(
    ({ roles, name }) => {
      setOpen(false);
      refresh();
      notify(`${joinLabels(roles)} moved to ${name}.`);
    },
    [notify, refresh],
  );

  const history = info?.history ?? [];
  const locked = info?.locked ?? null;
  const holders = PEOPLE.map((p) => ({
    ...p,
    id: opp[p.field] ?? null,
    name: info?.people?.[p.role]?.user?.name ?? userName(opp[p.field]) ?? null,
    since: info?.people?.[p.role]?.assignedAt ?? null,
  }));

  return (
    <section className="pp-card" aria-label="People on this job" data-testid="people-card">
      <header className="pp-head">
        <h2 className="pp-title">
          <span className="pp-title-icon" aria-hidden="true">
            <Users size={13} />
          </span>
          People on this job
        </h2>
        <div className="pp-actions">
          {history.length ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
              <History size={14} /> History ({history.length}) <ChevronDown size={14} className={`pp-chevron${showHistory ? " up" : ""}`} aria-hidden="true" />
            </button>
          ) : null}
          {!locked && info ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>
              <UserRoundCog size={15} /> Reassign
            </button>
          ) : null}
        </div>
      </header>

      <div className="pp-grid">
        {holders.map((h) => (
          <div key={h.role} className={`pp-tile${h.name ? "" : " empty"}`}>
            {h.name ? (
              <Avatar name={h.name} size={40} />
            ) : (
              <span className="pp-empty-dot" aria-hidden="true">
                <UserRound size={17} />
              </span>
            )}
            <div className="pp-tile-text">
              <div className="pp-role">{h.label}</div>
              <div className="pp-name" title={h.name || undefined}>
                {h.name || "Not assigned"}
              </div>
              {h.name && h.since ? <div className="pp-since">since {formatDate(h.since, { timeZone })}</div> : null}
            </div>
          </div>
        ))}
      </div>

      {locked ? (
        <div className="pp-locked">
          <Lock size={14} aria-hidden="true" /> {locked}
        </div>
      ) : null}
      {loadError && !info ? <div className="pp-locked">The history of who was on this job could not be loaded.</div> : null}

      {showHistory ? (
        <ol className="pp-history" aria-label="Who was on this job, newest first">
          {history.map((h) => (
            <li key={h.id} className="pp-event">
              <div className="pp-event-line">{historyLine(h)}</div>
              <div className="pp-event-meta">
                {formatDate(h.at, { withTime: true, timeZone })}
                {h.by?.name ? ` · by ${h.by.name}` : ""}
              </div>
              {h.reason ? <div className="pp-event-reason">{h.reason}</div> : null}
            </li>
          ))}
        </ol>
      ) : null}

      {open ? <ReassignPersonModal opp={opp} holders={holders} activeUsers={active} ready={ready} onClose={() => setOpen(false)} onChanged={refresh} onDone={done} /> : null}
    </section>
  );
}
