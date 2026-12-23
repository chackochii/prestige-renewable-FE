// Administration → Crews. The unit's two kinds of crew, kept apart:
//  - Internal crews: the unit's own installers, scheduled first.
//  - External crews: contractor teams used when no internal crew is free.
// Both appear on the Crew availability page; the construction tasks offer internal
// crews first and external ones when none is available. The crews are kept on
// the server; changing the lists needs admin.update.
//
// Same pattern as Suppliers: a read-only list, "Add crew" in the header, and
// add / edit / remove through dialogs.

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import AdminNav from "@/components/AdminNav";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import PageHeader from "@/components/PageHeader";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";
import { isEmail } from "@/utils/validators";

// Optional contact details: blank is fine, anything typed has to look right.
const emailError = (v) => (v?.trim() && !isEmail(v.trim()) ? "Enter a valid email." : "");
const whatsappError = (v) => {
  const t = v?.trim();
  if (!t) return "";
  if (!/^\+?[\d\s()-]+$/.test(t)) return "Digits only, with an optional + at the start.";
  const digits = t.replace(/\D/g, "").length;
  return digits < 8 || digits > 15 ? "Enter 8 to 15 digits." : "";
};

const SECTIONS = {
  internal: {
    title: "Internal crews",
    blurb: "The unit's own installation crews. Checked first when a job is scheduled.",
    nameLabel: "Crew name",
    placeholder: "e.g. Crew C",
    empty: "No internal crews yet.",
  },
  external: {
    title: "External crews",
    blurb: "Contractor teams used when no internal crew is available.",
    nameLabel: "Team or company",
    placeholder: "e.g. Sparky Installs",
    empty: "No external crews yet.",
  },
};

const blank = (type) => ({ type, name: "", leadName: "", members: 2, email: "", whatsapp: "", active: true });

// Add (no `crew`) or edit (`crew`) one crew. The type can be picked when adding and is fixed afterwards.
function CrewModal({ crew, startType, all, onSave, onClose }) {
  const editing = Boolean(crew);
  const [form, setForm] = useState(() => (crew ? { ...blank(crew.type), ...crew, leadName: crew.leadName || "", email: crew.email || "", whatsapp: crew.whatsapp || "" } : blank(startType)));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (change) => setForm((f) => ({ ...f, ...change }));
  const meta = SECTIONS[form.type];

  const nameProblem = !form.name.trim()
    ? "Enter the crew's name."
    : all.some((c) => c.id !== crew?.id && c.name.trim().toLowerCase() === form.name.trim().toLowerCase())
      ? "A crew with that name exists."
      : "";
  const email = emailError(form.email);
  const whatsapp = whatsappError(form.whatsapp);

  const save = async () => {
    setTried(true);
    if (nameProblem || email || whatsapp) return;
    setSaving(true);
    setError("");
    try {
      await onSave({
        ...(editing ? {} : { type: form.type }),
        name: form.name.trim(),
        leadName: form.leadName.trim(),
        members: Number(form.members) || 1,
        email: form.email.trim(),
        whatsapp: form.whatsapp.trim(),
        active: form.active,
      });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? `Edit ${crew.name}` : "Add a crew"}
      body="Crews show on the Crew availability page and can be picked when a job is scheduled."
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add crew"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label="Type">
          <select value={form.type} disabled={editing} onChange={(e) => set({ type: e.target.value })}>
            <option value="internal">Internal (own crew)</option>
            <option value="external">External (contractor)</option>
          </select>
        </Field>
        <Field label="People">
          <NumberInput value={form.members} min={1} onChange={(v) => set({ members: v })} />
        </Field>
        <Field label={meta.nameLabel} required error={tried ? nameProblem : ""}>
          <input value={form.name} maxLength={120} placeholder={meta.placeholder} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Crew lead" hint="optional">
          <input value={form.leadName} maxLength={120} onChange={(e) => set({ leadName: e.target.value })} />
        </Field>
        <Field label="Email" hint="optional" error={email}>
          <input type="email" value={form.email} maxLength={200} placeholder="name@example.com" onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field label="WhatsApp" hint="optional" error={whatsapp}>
          <input type="tel" value={form.whatsapp} maxLength={30} placeholder="+61 4xx xxx xxx" onChange={(e) => set({ whatsapp: e.target.value })} />
        </Field>
        <label className="check span-2">
          <input type="checkbox" checked={Boolean(form.active)} onChange={(e) => set({ active: e.target.checked })} /> Active — can be picked for new jobs
        </label>
      </div>
    </Modal>
  );
}

function CrewSection({ type, crews, canEdit, onEdit, onRemove, onAdd }) {
  const meta = SECTIONS[type];
  const mine = crews.filter((c) => c.type === type);
  const active = mine.filter((c) => c.active);
  const people = active.reduce((n, c) => n + (Number(c.members) || 0), 0);

  return (
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div className="card-head">
        <h2>{meta.title}</h2>
      </div>
      <p className="sub">
        {meta.blurb} {active.length} active, {people} {people === 1 ? "person" : "people"}.
      </p>
      {mine.length === 0 ? (
        <EmptyState
          title={meta.empty}
          body={canEdit ? "Add the first one to see it on the Crew availability page." : ""}
          action={
            canEdit ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onAdd(type)}>
                <Plus size={14} /> Add crew
              </button>
            ) : null
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table stack crew-table">
            <thead>
              <tr>
                <th>{type === "internal" ? "Crew" : "Team or company"}</th>
                <th>Crew lead</th>
                <th>People</th>
                <th>Contact</th>
                <th>Status</th>
                {canEdit ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {mine.map((c) => (
                <tr key={c.id} onClick={canEdit ? () => onEdit(c) : undefined}>
                  <td data-label="Crew">
                    <div className="row-title">{c.name}</div>
                  </td>
                  <td data-label="Crew lead">{c.leadName || "—"}</td>
                  <td data-label="People">{c.members}</td>
                  <td data-label="Contact">
                    {c.email || c.whatsapp ? (
                      <div className="crew-contact">
                        {c.email ? <div>{c.email}</div> : null}
                        {c.whatsapp ? <div className={c.email ? "row-meta" : undefined}>{c.whatsapp}</div> : null}
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td data-label="Status">{c.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}</td>
                  {canEdit ? (
                    <td data-label="" className="row-actions-cell">
                      <button type="button" className="btn btn-sm btn-ghost" aria-label={`Edit ${c.name}`} onClick={(e) => { e.stopPropagation(); onEdit(c); }}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${c.name}`} onClick={(e) => { e.stopPropagation(); onRemove(c); }}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function CrewsPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission(PERMISSIONS.ADMIN_UPDATE);
  const { crews, crewsStatus, crewsError, addCrew, editCrew, removeCrew, reloadCrews } = useCrewCalendar();
  const [editing, setEditing] = useState(null); // { crew } to edit, or { type } to add
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");

  const saveCrew = async (body) => {
    if (editing.crew) await editCrew(editing.crew.id, body);
    else await addCrew({ ...body });
    setEditing(null);
  };
  const confirmRemove = async () => {
    setBusy(true);
    setRemoveError("");
    try {
      await removeCrew(removing.id);
      setRemoving(null);
    } catch (err) {
      setRemoveError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Crews"
        description="Internal crews are checked first when a job is scheduled; external teams fill the gaps."
        actions={
          canEdit ? (
            <button type="button" className="btn btn-primary" onClick={() => setEditing({ type: "internal" })}>
              <Plus size={14} /> Add crew
            </button>
          ) : null
        }
      />
      <AdminNav />
      {crewsStatus === "failed" ? (
        <Alert tone="danger">
          {crewsError}{" "}
          <button type="button" className="btn btn-sm btn-ghost" onClick={reloadCrews}>
            Try again
          </button>
        </Alert>
      ) : null}
      {crewsStatus === "idle" || crewsStatus === "loading" ? (
        <LoadingState label="Loading crews…" />
      ) : (
        <>
          {["internal", "external"].map((type) => (
            <CrewSection
              key={type}
              type={type}
              crews={crews}
              canEdit={canEdit}
              onAdd={(t) => setEditing({ type: t })}
              onEdit={(crew) => setEditing({ crew })}
              onRemove={(crew) => {
                setRemoveError("");
                setRemoving(crew);
              }}
            />
          ))}
        </>
      )}
      {editing ? <CrewModal crew={editing.crew} startType={editing.type} all={crews} onSave={saveCrew} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <Modal
          confirmClose={false}
          title={`Remove ${removing.name}?`}
          body="The crew is taken off the lists. If it has bookings you may need to clear them first, or set the crew inactive instead."
          onClose={() => setRemoving(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmRemove} disabled={busy}>
                {busy ? "Removing…" : "Remove"}
              </button>
            </>
          }
        >
          {removeError ? <Alert tone="danger">{removeError}</Alert> : null}
        </Modal>
      ) : null}
    </>
  );
}
