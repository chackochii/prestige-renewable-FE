// The smaller task views: job pack, BOQ, SWMS, installation, extra materials,
// photos. Each gets { opp, t, setT, record, update, canEdit }.

import { useRef, useState } from "react";
import { CheckCheck, FileCheck2, Upload } from "lucide-react";
import { oppTitle } from "@/helpers/opportunity";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import ConstructionMaterialsPanel from "@/features/procurement/ConstructionMaterialsPanel";
import VariationQuote from "@/features/construction/VariationQuote";
import { useProcurementJob } from "@/hooks/useProcurementJob";
import { uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";
import { MAX_PHOTOS_PER_TASK, MIN_PHOTOS_PER_TASK } from "@/constants/constructionTasks";
import { PhotoThumb } from "@/features/construction/TaskPhotos";
import StoredFileLink from "@/components/StoredFileLink";

const today = () => new Date().toISOString().slice(0, 10);

function Tick({ label, checked, disabled, onChange }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0" }}>
      <input type="checkbox" checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function SignOff({ t, setT, canEdit, label }) {
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
      <Field label={label}>
        <input disabled={!canEdit} value={t.signedBy || ""} onChange={(e) => setT({ signedBy: e.target.value, signedOn: e.target.value ? t.signedOn || today() : "" })} />
      </Field>
      <Field label="Date">
        <input type="date" disabled={!canEdit} value={t.signedOn || ""} onChange={(e) => setT({ signedOn: e.target.value })} />
      </Field>
    </div>
  );
}

export function JobDetailsTask({ opp, t, setT, canEdit }) {
  const site = [opp.siteLine1, [opp.siteSuburb, opp.siteState, opp.sitePostcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <div>
      <div className="list-stack" style={{ marginBottom: 12 }}>
        <div className="list-row">
          <span className="row-meta">Customer</span> <span className="row-title">{oppTitle(opp)}</span>
        </div>
        <div className="list-row">
          <span className="row-meta">Site</span> <span className="row-title">{site || "-"}</span>
        </div>
        <div className="list-row">
          <span className="row-meta">System</span> <span className="row-title">{opp.systemSummary || "-"}</span>
        </div>
      </div>
      <Field label="Notes for the crew" hint="access, pets, roof type, customer requests">
        <textarea rows={4} disabled={!canEdit} value={t.notes || ""} onChange={(e) => setT({ notes: e.target.value })} />
      </Field>
    </div>
  );
}

export function BoqTask({ opp, t, setT, canEdit }) {
  const procurement = useProcurementJob(opp?.id);
  const lines = procurement.job?.boq || [];
  return (
    <div>
      {procurement.status === "failed" && !procurement.job ? (
        <Alert tone="danger">{procurement.error || "The bill of quantities could not be loaded."}</Alert>
      ) : !procurement.job ? (
        <LoadingState label="Loading BOQ…" />
      ) : lines.length === 0 ? (
        <p className="lede">No lines on the BOQ.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Brand</th>
                <th>Qty</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key}>
                  <td>{l.item}</td>
                  <td>{l.brand || "-"}</td>
                  <td>
                    {l.siteQty} {l.unit || ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SignOff t={t} setT={setT} canEdit={canEdit} label="Signed off by (crew lead)" />
    </div>
  );
}

export function SwmsTask({ opp, t, setT, canEdit }) {
  const dispatch = useAppDispatch();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const saved = await dispatch(uploadOpportunityAttachment({ id: opp.id, category: "swms", file })).unwrap();
      setT({ file: { id: saved.id, name: file.name } });
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "The file could not be uploaded.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };
  return (
    <div>
      <Tick label="Hazards for this site identified (roof, electrical, working at heights)" checked={t.hazards} disabled={!canEdit} onChange={(hazards) => setT({ hazards })} />
      <Tick label="Every crew member has read the SWMS" checked={t.read} disabled={!canEdit} onChange={(read) => setT({ read })} />
      <SignOff t={t} setT={setT} canEdit={canEdit} label="Signed by (crew lead)" />
      <div style={{ marginTop: 12 }}>
        <div className="row-meta" style={{ marginBottom: 6 }}>Signed SWMS (PDF or photo)</div>
        {t.file ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <FileCheck2 size={16} /> <StoredFileLink oppId={opp.id} file={t.file} className="row-title" />
            {canEdit ? (
              <>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>Replace</button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setT({ file: undefined })}>Remove</button>
              </>
            ) : null}
          </div>
        ) : canEdit ? (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Upload size={14} /> {busy ? "Uploading…" : "Upload the signed SWMS"}
          </button>
        ) : (
          <span className="row-meta">Not uploaded yet.</span>
        )}
        <input ref={inputRef} type="file" accept=".pdf,image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
        {error ? <Alert tone="danger" style={{ marginTop: 8 }}>{error}</Alert> : null}
      </div>
    </div>
  );
}

export function InstallationTask({ t, setT, canEdit }) {
  return (
    <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Field label="Started">
          <input type="date" disabled={!canEdit} value={t.startedOn || ""} onChange={(e) => setT({ startedOn: e.target.value })} />
        </Field>
        <Field label="Finished">
          <input type="date" disabled={!canEdit} min={t.startedOn || undefined} value={t.finishedOn || ""} onChange={(e) => setT({ finishedOn: e.target.value })} />
        </Field>
      </div>
      <Field label="Install notes" hint="anything that differed from the plan">
        <textarea rows={4} disabled={!canEdit} value={t.notes || ""} onChange={(e) => setT({ notes: e.target.value })} />
      </Field>
    </div>
  );
}

export function ExtraMaterialsTask({ t, setT, record, update, canEdit }) {
  return (
    <div>
      <VariationQuote
        variations={record.variations}
        canEdit={canEdit}
        // Extras on the list mean extras were needed.
        onChange={(variations) => update((prev) => ({ variations, tasks: variations.length && prev.tasks.extra_materials?.none ? { ...prev.tasks, extra_materials: { ...prev.tasks.extra_materials, none: false } } : prev.tasks }))}
      />
      <Tick label="No extra materials were needed" checked={t.none} disabled={!canEdit || record.variations.length > 0} onChange={(none) => setT({ none })} />
    </div>
  );
}

const PHOTO_GROUPS = [
  { key: "installation", label: "Installation" },
  { key: "labelling", label: "Labelling" },
  { key: "commissioning", label: "Commissioning" },
  { key: "cleanup", label: "Site clean-up" },
];

// Green Deal's check of the photos taken in the four tasks above: at least ten
// of each looked at and approved before they are uploaded to Green Deal. Marking
// the check complete deletes the ones not approved (TaskSection asks first);
// after that the approvals stay as they are until the check is reopened.
export function GreenDealPhotosTask({ opp, t, setT, canEdit: mayEdit, record, update }) {
  const canEdit = mayEdit && !t.done;
  const setValid = (taskKey, id, valid) =>
    update((prev) => ({
      tasks: { ...prev.tasks, [taskKey]: { ...prev.tasks[taskKey], photos: (prev.tasks[taskKey]?.photos || []).map((p) => (p.id === id ? { ...p, valid } : p)) } },
    }));
  // Approve every photo in the given tasks at once (the ones already approved stay approved).
  const approveAll = (taskKeys) =>
    update((prev) => ({
      tasks: {
        ...prev.tasks,
        ...Object.fromEntries(taskKeys.map((key) => [key, { ...prev.tasks[key], photos: (prev.tasks[key]?.photos || []).map((p) => (p.valid ? p : { ...p, valid: true })) }])),
      },
    }));
  const totals = PHOTO_GROUPS.map((g) => {
    const photos = record.tasks[g.key]?.photos || [];
    return { ...g, photos, approved: photos.filter((p) => p.valid).length };
  });
  const allGood = totals.every((g) => g.approved >= MIN_PHOTOS_PER_TASK);
  const toApprove = totals.reduce((sum, g) => sum + g.photos.length - g.approved, 0);
  return (
    <div>
      <ConstructionMaterialsPanel opp={opp} />
      <h4 style={{ margin: "16px 0 6px" }}>Photo check for Green Deal</h4>
      <p className="row-meta">
        Each task needs at least {MIN_PHOTOS_PER_TASK} approved photos (up to {MAX_PHOTOS_PER_TASK} can be added). Look at every one and approve the good ones, or approve a whole task once you have checked them.
        Photos you don&apos;t approve are deleted from the job when this check is marked complete.
      </p>
      {t.done ? <p className="row-meta">This check is complete, so the photos and approvals can&apos;t be changed. Reopen it to change them.</p> : null}
      {canEdit ? (
        <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 8 }} disabled={toApprove === 0} onClick={() => approveAll(PHOTO_GROUPS.map((g) => g.key))}>
          <CheckCheck size={14} /> Approve all photos{toApprove ? ` (${toApprove})` : ""}
        </button>
      ) : null}
      {totals.map((g) => (
        <div key={g.key} style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span className="row-title">{g.label}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="row-meta">
                {g.photos.length} photo{g.photos.length === 1 ? "" : "s"} · {g.approved} approved (at least {MIN_PHOTOS_PER_TASK} needed)
              </span>
              {canEdit && g.approved < g.photos.length ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => approveAll([g.key])}>
                  Approve all
                </button>
              ) : null}
            </span>
          </div>
          {g.photos.length < MIN_PHOTOS_PER_TASK ? (
            <Alert tone="warning">
              Add {MIN_PHOTOS_PER_TASK - g.photos.length} more photo(s) in {g.label}.
            </Alert>
          ) : g.approved < MIN_PHOTOS_PER_TASK ? (
            <Alert tone="warning">
              Approve at least {MIN_PHOTOS_PER_TASK - g.approved} more photo(s) in {g.label}.
            </Alert>
          ) : null}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 10, marginTop: 8 }}>
            {g.photos.map((p) => (
              <div key={p.id} style={{ display: "grid", gap: 4 }}>
                {/* The photo opens in the image viewer, so it sits outside the approve label. */}
                <PhotoThumb oppId={opp.id} photo={p} size={110} gallery={g.photos} />
                <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: canEdit ? "pointer" : "default" }}>
                  <input type="checkbox" checked={Boolean(p.valid)} disabled={!canEdit} onChange={(e) => setValid(g.key, p.id, e.target.checked)} />
                  <span className="row-meta">{p.valid ? "Approved" : "Approve"}</span>
                </label>
              </div>
            ))}
          </div>
        </div>
      ))}
      {allGood ? (
        <Alert tone="success">
          Every task has at least {MIN_PHOTOS_PER_TASK} approved photos - ready for Green Deal.
          {toApprove ? ` ${toApprove} photo${toApprove === 1 ? " is" : "s are"} not approved and will be deleted when this check is marked complete.` : ""}
        </Alert>
      ) : null}
      <Tick label="Installation photos uploaded to Green Deal" checked={t.uploaded} disabled={!canEdit || !allGood} onChange={(uploaded) => setT({ uploaded })} />
    </div>
  );
}
