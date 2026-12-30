// Task 3: lock the crew and dates in. The crew's days were booked and held for the
// job when the dates were offered to the customer (the previous step); once the
// customer has accepted them, the office locks them in here, which sets the install
// window. Releasing the crew frees the days and withdraws the offer, so the
// customer has to be offered dates again.

import { useState } from "react";
import { Lock, Unlock } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import { dayLabel } from "@/features/construction/tasks/dates";
import { PART_LABEL, currentOffer, offerBadge } from "@/helpers/customerDates";
import { formatDate } from "@/helpers/dateTimeHelpers";

export default function LockCrewTask({ record, update, canEdit, t, tasks, job }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [releasing, setReleasing] = useState(false);
  const offer = currentOffer(tasks.customer_slots);
  const locked = Boolean(t.lockedAt) && record.crew.length > 0;
  const accepted = offer?.status === "accepted";
  const badge = offerBadge(offer, locked);
  const held = [...new Set(record.crew.map((b) => b.crewId))].map((id) => ({
    id,
    name: record.crew.find((b) => b.crewId === id)?.name || "Crew",
    days: record.crew.filter((b) => b.crewId === id).sort((a, b) => a.date.localeCompare(b.date)),
  }));
  const dates = [...new Set(record.crew.map((b) => b.date))].sort();

  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
      setReleasing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <Field label="Electrical contractor">
          <input disabled={!canEdit} value={record.electricalContractor} onChange={(e) => update({ electricalContractor: e.target.value })} />
        </Field>
        <Field label="Civil contractor">
          <input disabled={!canEdit} value={record.civilContractor} onChange={(e) => update({ civilContractor: e.target.value })} />
        </Field>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <h4 style={{ margin: 0 }}>Crew days</h4>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>

      {!offer && !locked ? <Alert tone="info">Offer the customer dates first (Customer dates).</Alert> : null}
      {offer?.status === "offered" && !locked ? <Alert tone="info">Waiting for the customer to accept the dates (Customer dates). You can lock them in once they have.</Alert> : null}
      {offer?.status === "rejected" && !locked ? <Alert tone="warning">The customer rejected the dates. Offer new ones under Customer dates.</Alert> : null}

      {held.length ? (
        <div style={{ marginBottom: 10 }}>
          <p className="row-title">
            Install window: {dayLabel(dates[0], { year: "numeric" })}
            {dates.length > 1 ? ` to ${dayLabel(dates[dates.length - 1], { year: "numeric" })}` : ""} · {dates.length} day{dates.length === 1 ? "" : "s"}
          </p>
          {held.map((x) => (
            <p key={x.id} className="row-meta">
              {x.name}: {x.days.map((b) => `${dayLabel(b.date)} (${PART_LABEL[b.part].toLowerCase()})`).join(", ")}
            </p>
          ))}
          {!locked ? <p className="row-meta">These days are held for this job on the crew calendar, but not locked in yet.</p> : null}
        </div>
      ) : null}

      {canEdit ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
          {!locked ? (
            <button type="button" className="btn btn-primary" disabled={busy || !accepted} onClick={() => run(() => job.lockSchedule())}>
              <Lock size={14} /> Lock crew & dates
            </button>
          ) : null}
          {held.length ? (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setReleasing(true)}>
              <Unlock size={14} /> Release the crew
            </button>
          ) : null}
          {!locked && !accepted ? <span className="row-meta">Needs the customer's acceptance first.</span> : null}
        </div>
      ) : null}
      {locked ? <p className="row-meta" style={{ marginTop: 8 }}>Locked{t.lockedBy ? ` by ${t.lockedBy}` : ""} {t.lockedAt ? formatDate(t.lockedAt, { withTime: true }) : ""}. The days are held for this job on the crew calendar.</p> : null}

      {releasing ? (
        <Modal
          title="Release the crew?"
          body={`This frees the crew's days on the calendar${offer && offer.status !== "withdrawn" ? " and withdraws the dates offered to the customer" : ""}. You would have to offer the customer dates again.`}
          confirmClose={false}
          onClose={() => setReleasing(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setReleasing(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => run(() => job.releaseSchedule())}>
                <Unlock size={14} /> Release the crew
              </button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
