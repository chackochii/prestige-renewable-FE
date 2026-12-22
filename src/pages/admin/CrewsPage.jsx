// Administration → Crews. The unit's two kinds of crew, kept apart:
//  - Internal crews: the unit's own installers, scheduled first.
//  - External crews: contractor teams used when no internal crew is free.
// Both appear on the Crew availability page; the construction tasks offer internal
// crews first and external ones when none is available. The crews are kept on
// the server; changing the lists needs admin.update.

import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import AdminNav from "@/components/AdminNav";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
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
    nameLabel: "New internal crew",
    placeholder: "e.g. Crew C",
    empty: "No internal crews yet.",
  },
  external: {
    title: "External crews",
    blurb: "Contractor teams used when no internal crew is available.",
    nameLabel: "New external crew",
    placeholder: "e.g. Sparky Installs",
    empty: "No external crews yet.",
  },
};

const FIELDS = ["name", "leadName", "members", "email", "whatsapp", "active"];
const dirtyOf = (draft, crew) => FIELDS.some((f) => (draft[f] ?? "") !== (crew[f] ?? ""));

// One crew's row: edits are held here until Save, then sent to the server.
function CrewRow({ crew, all, canEdit, onSave, onRemove }) {
  const [draft, setDraft] = useState(crew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (change) => setDraft((d) => ({ ...d, ...change }));
  const dirty = dirtyOf(draft, crew);
  const taken = all.some((c) => c.id !== crew.id && c.name.trim().toLowerCase() === draft.name.trim().toLowerCase());
  const bad = !draft.name.trim() || taken || emailError(draft.email) || whatsappError(draft.whatsapp);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const saved = await onSave(crew.id, { name: draft.name.trim(), leadName: draft.leadName, members: Number(draft.members) || 1, email: draft.email, whatsapp: draft.whatsapp, active: draft.active });
      setDraft(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await onRemove(crew.id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <tr>
      <td>
        <input aria-label="Name" disabled={!canEdit} value={draft.name} onChange={(e) => set({ name: e.target.value })} />
        {taken ? <div className="field-error">A crew with that name exists.</div> : null}
        {error ? <div className="field-error">{error}</div> : null}
      </td>
      <td>
        <input aria-label="Crew lead" disabled={!canEdit} value={draft.leadName || ""} onChange={(e) => set({ leadName: e.target.value })} />
      </td>
      <td>
        <NumberInput value={draft.members} min={1} disabled={!canEdit} onChange={(v) => set({ members: v })} />
      </td>
      <td>
        <input type="email" aria-label="Email" disabled={!canEdit} value={draft.email || ""} placeholder="name@example.com" aria-invalid={Boolean(emailError(draft.email))} onChange={(e) => set({ email: e.target.value })} />
        {emailError(draft.email) ? <div className="field-error">{emailError(draft.email)}</div> : null}
      </td>
      <td>
        <input type="tel" aria-label="WhatsApp number" disabled={!canEdit} value={draft.whatsapp || ""} placeholder="+61 4xx xxx xxx" aria-invalid={Boolean(whatsappError(draft.whatsapp))} onChange={(e) => set({ whatsapp: e.target.value })} />
        {whatsappError(draft.whatsapp) ? <div className="field-error">{whatsappError(draft.whatsapp)}</div> : null}
      </td>
      <td>
        <input type="checkbox" aria-label="Active" disabled={!canEdit} checked={Boolean(draft.active)} onChange={(e) => set({ active: e.target.checked })} />
      </td>
      <td style={{ whiteSpace: "nowrap" }}>
        {canEdit ? (
          <>
            {dirty ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || Boolean(bad)} onClick={save}>
                <Save size={14} /> Save
              </button>
            ) : null}
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${crew.name}`} disabled={busy} onClick={remove}>
              <Trash2 size={14} />
            </button>
          </>
        ) : null}
      </td>
    </tr>
  );
}

function CrewSection({ type, crews, onAdd, onSave, onRemove, canEdit }) {
  const meta = SECTIONS[type];
  const [name, setName] = useState("");
  const [leadName, setLeadName] = useState("");
  const [members, setMembers] = useState(2);
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mine = crews.filter((c) => c.type === type);
  const active = mine.filter((c) => c.active);
  const people = active.reduce((n, c) => n + (Number(c.members) || 0), 0);
  const taken = crews.some((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const contactBad = Boolean(emailError(email) || whatsappError(whatsapp));

  const add = async () => {
    setBusy(true);
    setError("");
    try {
      await onAdd({ name: name.trim(), type, leadName: leadName.trim(), members: Number(members) || 1, email: email.trim(), whatsapp: whatsapp.trim(), active: true });
      setName("");
      setLeadName("");
      setMembers(2);
      setEmail("");
      setWhatsapp("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div className="card-head">
        <h2>{meta.title}</h2>
      </div>
      <p className="sub">
        {meta.blurb} {active.length} active, {people} {people === 1 ? "person" : "people"}.
      </p>
      {mine.length === 0 ? (
        <p className="lede">{meta.empty}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{type === "internal" ? "Crew" : "Team or company"}</th>
                <th>Crew lead</th>
                <th>People</th>
                <th>Email</th>
                <th>WhatsApp</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {mine.map((c) => (
                <CrewRow key={`${c.id}-${c.name}-${c.members}-${c.email}-${c.whatsapp}-${c.leadName}-${c.active}`} crew={c} all={crews} canEdit={canEdit} onSave={onSave} onRemove={onRemove} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canEdit ? (
        <>
          {error ? <Alert tone="danger" style={{ marginTop: 12 }}>{error}</Alert> : null}
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginTop: 16 }}>
            <Field label={meta.nameLabel} error={taken ? "A crew with that name exists." : ""}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={meta.placeholder} />
            </Field>
            <Field label="Crew lead" hint="optional">
              <input value={leadName} onChange={(e) => setLeadName(e.target.value)} />
            </Field>
            <Field label="People">
              <NumberInput value={members} min={1} onChange={setMembers} />
            </Field>
            <Field label="Email" hint="optional" error={emailError(email)}>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
            </Field>
            <Field label="WhatsApp" hint="optional" error={whatsappError(whatsapp)}>
              <input type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+61 4xx xxx xxx" />
            </Field>
            <button type="button" className="btn btn-primary" disabled={!name.trim() || taken || contactBad || busy} onClick={add}>
              <Plus size={14} /> {busy ? "Adding…" : `Add ${type} crew`}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function CrewsPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission(PERMISSIONS.ADMIN_UPDATE);
  const { crews, crewsStatus, crewsError, addCrew, editCrew, removeCrew, reloadCrews } = useCrewCalendar();
  return (
    <>
      <PageHeader title="Crews" />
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
          <CrewSection type="internal" crews={crews} onAdd={addCrew} onSave={editCrew} onRemove={removeCrew} canEdit={canEdit} />
          <CrewSection type="external" crews={crews} onAdd={addCrew} onSave={editCrew} onRemove={removeCrew} canEdit={canEdit} />
        </>
      )}
    </>
  );
}
