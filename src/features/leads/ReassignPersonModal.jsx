// The Business Owner moves a job to someone else because the person on it is
// not available. Three plain steps: who to replace (one place or several —
// someone away usually holds more than one), who takes over (a list to search),
// and why. The reason is required: it is kept in the job's history and sent to
// the people being replaced. Each place is its own audited change on the API,
// so they are sent one after another; if one is refused the ones before it stay
// moved and the dialog says which is left.

import { useState } from "react";
import { ArrowRight, Check, Search, UserRoundCog } from "lucide-react";
import Alert from "@/components/Alert";
import Avatar from "@/components/Avatar";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import {
  PEOPLE,
  QUICK_REASONS,
  candidateGroups,
  holderId,
  joinLabels,
  personFor,
  reassignProblems,
  rolesToMove,
} from "@/helpers/assignmentPeople";
import { oppTitle } from "@/helpers/opportunity";
import { useAppDispatch } from "@/store";
import { reassignPerson } from "@/slices/leadsSlice";

const ORDER = PEOPLE.map((p) => p.role);
const sorted = (roles) => ORDER.filter((role) => roles.includes(role));

function Step({ number, title, hint, action, error, children }) {
  return (
    <section className="pp-step">
      <div className="pp-step-label">
        <span className="pp-step-num" aria-hidden="true">
          {number}
        </span>
        <span>{title}</span>
        {hint ? <span className="pp-step-hint">{hint}</span> : null}
        {action ? <span className="pp-step-action">{action}</span> : null}
      </div>
      {children}
      {error ? (
        <div className="field-error" role="alert">
          {error}
        </div>
      ) : null}
    </section>
  );
}

export default function ReassignPersonModal({ opp, holders, activeUsers, ready, onClose, onChanged, onDone }) {
  const dispatch = useAppDispatch();
  const [roles, setRoles] = useState([]);
  const [userId, setUserId] = useState("");
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  const groups = candidateGroups(activeUsers, roles, query);
  const chosen = activeUsers.find((u) => String(u.id) === userId) ?? null;
  const moving = chosen ? rolesToMove(opp, roles, userId) : sorted(roles);
  const replaced = [...new Set(moving.map((role) => holders.find((h) => h.role === role)?.name).filter(Boolean))];
  const onlyEmpty = roles.length > 0 && roles.every((role) => !holderId(opp, role));
  const dirty = roles.length > 0 || Boolean(userId) || reason.trim().length > 0;
  const clear = (key) => errors[key] && setErrors((current) => ({ ...current, [key]: undefined }));

  const toggle = (role) => {
    setRoles((current) => sorted(current.includes(role) ? current.filter((r) => r !== role) : [...current, role]));
    clear("roles");
    clear("userId");
  };

  const quick = (text) => {
    // A quick reason fills an empty note, or swaps another quick reason; a note somebody wrote is not overwritten.
    if (!reason.trim() || QUICK_REASONS.includes(reason.trim())) setReason(text);
    clear("reason");
  };

  // A short tag for someone who already holds one of the chosen places (it would stay as it is).
  const heldNote = (user) => {
    const held = roles.filter((role) => String(holderId(opp, role) ?? "") === String(user.id));
    if (!held.length) return "";
    if (held.length === 1) return `Already ${personFor(held[0]).label.toLowerCase()}`;
    return held.length === roles.length ? "Already holds all" : `Already holds ${held.length}`;
  };

  const submit = async (event) => {
    event.preventDefault();
    const problems = reassignProblems({ roles, userId, reason }, opp);
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    setFailure("");
    const done = [];
    for (const role of rolesToMove(opp, roles, userId)) {
      try {
        await dispatch(reassignPerson({ id: opp.id, body: { role, userId: Number(userId), reason: reason.trim() } })).unwrap();
        done.push(role);
      } catch (err) {
        const message = typeof err === "string" ? err : err?.message || "It could not be changed.";
        setFailure(done.length ? `${joinLabels(done)} moved to ${chosen?.name}. ${personFor(role).label} could not be changed: ${message}` : message);
        setRoles(sorted(roles.filter((r) => !done.includes(r))));
        if (done.length) onChanged?.();
        setBusy(false);
        return;
      }
    }
    onDone?.({ roles: done, name: chosen?.name ?? "the new person" });
  };

  const group = (label, users) =>
    users.length ? (
      <div role="presentation">
        <div className="pp-group">{label}</div>
        {users.map((user) => {
          const already = roles.length ? heldNote(user) : "";
          return (
            <label key={user.id} className="pp-person">
              <Avatar name={user.name} size={34} />
              <span className="pp-person-text">
                <b>{user.name}</b>
                {user.title ? <small>{user.title}</small> : null}
              </span>
              {already ? <Badge tone="neutral">{already}</Badge> : null}
              <input
                type="radio"
                name="pp-new-person"
                value={user.id}
                checked={String(user.id) === userId}
                disabled={busy}
                onChange={() => {
                  setUserId(String(user.id));
                  clear("userId");
                }}
              />
            </label>
          );
        })}
      </div>
    ) : null;

  const nobody = !groups.suggested.length && !groups.others.length;

  return (
    <Modal
      title="Reassign people"
      body={`${opp.number} · ${oppTitle(opp)}`}
      className="wide pp-modal"
      confirmClose={dirty && !busy}
      onClose={busy ? undefined : onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="reassign-form" className="btn btn-primary" disabled={busy || !ready}>
            <UserRoundCog size={15} />
            {busy ? "Saving…" : `${onlyEmpty ? "Assign" : "Reassign"}${moving.length > 1 ? ` ${moving.length} roles` : ""}`}
          </button>
        </>
      }
    >
      {failure ? <Alert tone="danger">{failure}</Alert> : null}
      <form id="reassign-form" onSubmit={submit} noValidate>
        <Step
          number={1}
          title="Who needs replacing?"
          hint={holders.length > 1 ? "choose one or more" : undefined}
          error={errors.roles}
          action={
            holders.length > 1 ? (
              <button type="button" className="link-btn" onClick={() => setRoles(roles.length === holders.length ? [] : ORDER)} disabled={busy}>
                {roles.length === holders.length ? "Clear" : "Select all"}
              </button>
            ) : null
          }
        >
          <div className="pp-roles">
            {holders.map((h) => (
              <label key={h.role} className="pp-pick">
                <input type="checkbox" checked={roles.includes(h.role)} onChange={() => toggle(h.role)} disabled={busy} />
                <span className="pp-pick-top">
                  <small>{h.label}</small>
                  <span className="pp-tick" aria-hidden="true">
                    <Check size={13} strokeWidth={3} />
                  </span>
                </span>
                <span className="pp-pick-body">
                  {h.name ? <Avatar name={h.name} size={30} /> : <span className="pp-empty-dot small" aria-hidden="true" />}
                  <b className={h.name ? undefined : "none"}>{h.name || "Not assigned"}</b>
                </span>
              </label>
            ))}
          </div>
        </Step>

        <Step number={2} title="Who takes over?" error={errors.userId}>
          <div className="pp-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              className="search"
              placeholder="Search by name or title"
              aria-label="Search people"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={busy}
            />
          </div>
          <div className="pp-people" role="radiogroup" aria-label="New person">
            {!ready ? <div className="pp-none">Loading people…</div> : null}
            {ready ? group(roles.length ? "Suggested for this role" : "People in this unit", groups.suggested) : null}
            {ready ? group(groups.suggested.length ? "Everyone else in this unit" : "People in this unit", groups.others) : null}
            {ready && nobody ? <div className="pp-none">{query.trim() ? `No one matches “${query.trim()}”.` : "No one else in this unit can be picked yet."}</div> : null}
          </div>
        </Step>

        <Step number={3} title="Why is it changing?" hint="kept in the job's history" error={errors.reason}>
          <div className="pp-chips" role="group" aria-label="Quick reasons">
            {QUICK_REASONS.map((text) => (
              <button key={text} type="button" className={`pp-chip${reason.trim() === text ? " on" : ""}`} onClick={() => quick(text)} disabled={busy}>
                {text}
              </button>
            ))}
          </div>
          <textarea
            className="pp-note"
            rows={2}
            value={reason}
            maxLength={2000}
            placeholder="Add a short note, for example: back on the 6th of January"
            aria-label="Reason for the change"
            onChange={(e) => {
              setReason(e.target.value);
              clear("reason");
            }}
            disabled={busy}
          />
        </Step>

        {chosen && roles.length ? (
          <div className="pp-summary" aria-live="polite">
            <ArrowRight size={16} aria-hidden="true" />
            <span>
              <b>
                {replaced.length ? replaced.join(" and ") : "Nobody"} → {chosen.name}
              </b>
              <small>Moves the {joinLabels(moving).toLowerCase() || "nothing"}. Everyone involved is told, and your reason is saved on the job.</small>
            </span>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
