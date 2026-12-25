// What arrived from the lead, shown inside the estimation requirements check.
//
// The mandatory rows are read-only — sales had to complete them before the
// handover, so there is nothing for estimation to do but read them. The
// optional rows are different: sales was never required to fill them in, so
// anything still blank is collected here, from the client, by the estimator.

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Circle, Pencil, Send, UserPlus, X } from "lucide-react";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import FileDropzone from "@/components/FileDropzone";
import NumberInput from "@/components/NumberInput";
import RequestFormModal from "@/features/collaboration/RequestFormModal";
import { DRAWING_CATEGORY, SITE_PHOTO_CATEGORY } from "@/constants/estimationInput";
import { countDone, groupOptionalItems, leadMandatoryItems, leadOptionalItems } from "@/helpers/leadChecklist";
import { useNotifications } from "@/hooks/useNotifications";
import { useUnitUsers } from "@/hooks/useUnitUsers";
import { useAppDispatch } from "@/store";
import { createRequest } from "@/slices/collaborationSlice";
import { collectEstimationInputs, submitEstimatorChecklist } from "@/slices/leadsSlice";

const errText = (err, fallback) => (typeof err === "string" ? err : err?.message || fallback);

/**
 * A row estimation can ask sales about. Rows read off the record are not
 * questions, and files are asked for through the request's own document
 * slots rather than as an answer field.
 */
const askable = (row) => row.type !== "readonly";

/** A section heading that expands or collapses the rows under it. */
function SectionToggle({ open, onToggle, children }) {
  return (
    <button type="button" className="group-toggle" onClick={onToggle} aria-expanded={open}>
      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      {children}
    </button>
  );
}

function Tick({ done, label, value }) {
  return (
    <div className="lead-input-row">
      <span className={`status-icon ${done ? "done" : "pending"}`}>
        {done ? <Check size={15} /> : <Circle size={15} />}
      </span>
      <span className="lead-input-label">{label}</span>
      <span className={`lead-input-value${done ? "" : " is-missing"}`}>{done ? value || "Confirmed" : "Not supplied"}</span>
    </div>
  );
}

/** One optional row: read-only when sales supplied it, editable when they didn't. */
function OptionalRow({ row, canEdit, onSave, saving, selecting = false, selected = false, onSelect, upload }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(row.value ?? "");

  // Autosave: a typed answer saves when the field is left, a choice or a tick
  // the moment it is made. Nothing changed, nothing sent.
  const commit = async (next = value) => {
    const answer = row.type === "checkbox" ? Boolean(next) : next;
    const before = row.type === "checkbox" ? Boolean(row.value) : (row.value ?? "");
    if (String(answer) !== String(before)) await onSave(row.field, answer);
    setEditing(false);
  };
  const choose = (next) => {
    setValue(next);
    commit(next);
  };

  const control = () => {
    if (row.type === "textarea")
      return <textarea rows={2} value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => commit()} autoFocus />;
    if (row.type === "number") return <NumberInput value={value} min={0} onChange={setValue} onBlur={() => commit()} />;
    if (row.type === "yesno")
      return (
        <select value={value} onChange={(e) => choose(e.target.value)}>
          <option value="">Select</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    if (row.type === "select")
      return (
        <select value={value} onChange={(e) => choose(e.target.value)}>
          <option value="">Select</option>
          {row.options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      );
    if (row.type === "checkbox")
      return (
        <label className="check" style={{ margin: 0 }}>
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => choose(e.target.checked)} />
          Confirmed
        </label>
      );
    return <input type="text" value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => commit()} autoFocus />;
  };

  // While estimation is picking what to ask sales, every row is a checkbox.
  if (selecting) {
    const pickable = askable(row);
    return (
      <label className={`lead-input-row is-picking${pickable ? "" : " is-locked"}`}>
        <span className="status-icon pick">
          <input type="checkbox" checked={selected} disabled={!pickable} onChange={() => onSelect(row.field)} />
        </span>
        <span className="lead-input-label">{row.label}</span>
        <span className={`lead-input-value${row.done ? "" : " is-missing"}`}>
          {!pickable
            ? "Comes off the record - nothing to ask"
            : row.done
              ? row.display || "Confirmed"
              : "Not supplied by sales"}
        </span>
      </label>
    );
  }

  // Files live on the job, not in the estimation-input object — the row is an
  // upload slot with whatever is already attached listed under it.
  if (row.type === "files") {
    const count = Number(row.value) || 0;
    return (
      <div className="lead-input-row is-files">
        <span className={`status-icon ${row.done ? "done" : "pending"}`}>
          {row.done ? <Check size={15} /> : <Circle size={15} />}
        </span>
        <span className="lead-input-label">{row.label}</span>
        <span className="lead-input-value">
          {canEdit ? (
            <label className="check" style={{ margin: "0 0 10px" }}>
              <input
                type="checkbox"
                checked={Boolean(row.confirmed)}
                disabled={saving}
                onChange={(e) => onSave(row.confirmField, e.target.checked)}
              />
              {row.confirmLabel}
            </label>
          ) : (
            <span className={row.done ? "" : "is-missing"} style={{ display: "block", marginBottom: 8 }}>
              {count ? `${count} attached` : row.confirmed ? "On file" : "Nothing attached"}
            </span>
          )}
          {canEdit && upload?.onSelect ? (
            <FileDropzone files={upload.files || []} onSelect={upload.onSelect} uploading={Boolean(upload.uploading)} />
          ) : upload?.files?.length ? (
            // Read-only: what is attached still opens in the file viewer.
            <FileDropzone files={upload.files} />
          ) : null}
        </span>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="lead-input-row is-editing">
        <span className="status-icon pending">
          <Circle size={15} />
        </span>
        <span className="lead-input-label">{row.label}</span>
        <span className="lead-input-value">
          <Field hint="saves as you go - collected from the client">{control()}</Field>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            {/* mousedown keeps the field from blurring first, so Save sends once and Cancel sends nothing. */}
            <button type="button" className="btn btn-primary btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => commit()} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </button>
          </div>
        </span>
      </div>
    );
  }

  return (
    <div className="lead-input-row">
      <span className={`status-icon ${row.done ? "done" : "pending"}`}>
        {row.done ? <Check size={15} /> : <Circle size={15} />}
      </span>
      <span className="lead-input-label">{row.label}</span>
      <span className={`lead-input-value${row.done ? "" : " is-missing"}`}>
        {row.done ? row.display || "Confirmed" : "Not supplied by sales"}
        {canEdit && row.type !== "readonly" ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginLeft: 8 }}
            onClick={() => {
              setValue(row.value ?? "");
              setEditing(true);
            }}
          >
            <Pencil size={13} /> {row.done ? "Update" : "Collect"}
          </button>
        ) : null}
      </span>
    </div>
  );
}

export default function LeadInputs({
  opp,
  canEdit = false,
  stage = 2,
  billFiles = [],
  drawings = [],
  sitePhotos = [],
  // Estimation can attach site photos and drawings straight from the rows.
  onUploadSitePhotos,
  uploadingSitePhotos = false,
  onUploadDrawings,
  uploadingDrawings = false,
}) {
  const dispatch = useAppDispatch();
  const { notify, error: notifyError } = useNotifications();
  const { active } = useUnitUsers();
  const [saving, setSaving] = useState(false);
  // Assigning the blanks back to sales: tick the rows, then raise one
  // information request for all of them. Starts with nothing ticked — the
  // estimator picks exactly what to ask for.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState([]);
  const [requesting, setRequesting] = useState(false);
  // The sections work as an accordion: one open at a time, starting on the
  // first (the mandatory items from the lead); opening another folds the rest.
  // While picking rows to ask sales about, all of them show so any row can be ticked.
  const [openSection, setOpenSection] = useState("mandatory");
  const isOpen = (key) => selecting || openSection === key;
  const toggleSection = (key) => setOpenSection((current) => (current === key ? null : key));

  const mandatory = leadMandatoryItems(opp, { billCount: billFiles.length });
  const optional = leadOptionalItems(opp, { drawingCount: drawings.length, sitePhotoCount: sitePhotos.length });
  const optionalGroups = groupOptionalItems(optional);
  const mandatoryDone = countDone(mandatory);
  const optionalDone = countDone(optional);
  const outstanding = optional.filter((row) => !row.done && askable(row));
  const uploads = {
    [SITE_PHOTO_CATEGORY]: { files: sitePhotos, onSelect: onUploadSitePhotos, uploading: uploadingSitePhotos },
    [DRAWING_CATEGORY]: { files: drawings, onSelect: onUploadDrawings, uploading: uploadingDrawings },
  };
  const pickedRows = optional.filter((row) => picked.includes(row.field));

  const startPicking = () => {
    setPicked([]);
    setSelecting(true);
  };

  const stopPicking = () => {
    setSelecting(false);
    setPicked([]);
  };

  const togglePick = (field) =>
    setPicked((list) => (list.includes(field) ? list.filter((f) => f !== field) : [...list, field]));

  const saveField = async (field, value) => {
    setSaving(true);
    try {
      // "Pre-site inspection required" is also the estimator's own answer on the
      // pre-site visit tab — keep the two the same, so Continue and the quote
      // gate follow whichever was answered last.
      if (field === "preSiteInspectionRequired") {
        const required = value === "yes" ? true : value === "no" ? false : null;
        await dispatch(submitEstimatorChecklist({ id: opp.id, body: { preSiteInspectionRequired: required } })).unwrap();
      }
      await dispatch(collectEstimationInputs({ id: opp.id, body: { input: { [field]: value } } })).unwrap();
      notify("Saved to the job");
    } catch (err) {
      notifyError(errText(err, "Could not save it."));
    } finally {
      setSaving(false);
    }
  };

  const raiseRequest = async (body) => {
    await dispatch(createRequest({ opportunityId: opp.id, body })).unwrap();
    notify("Request sent to sales");
    stopPicking();
  };

  return (
    <>
      <div className="section" style={{ marginTop: 24 }}>
        {/* Headed the way the lead checklist heads its groups. */}
        <div className="input-group-head">
          <SectionToggle open={isOpen("mandatory")} onToggle={() => toggleSection("mandatory")}>
            <h4>Required Information</h4>
          </SectionToggle>
          <span>
            {mandatoryDone}/{mandatory.length}
          </span>
        </div>
        {isOpen("mandatory") ? (
          <>
            <div className="lead-input-list">
              {mandatory.map((row) => (
                <Tick key={row.key} done={row.done} label={row.label} value={row.value} />
              ))}
            </div>
          </>
        ) : null}
      </div>

      <div className="section" style={{ marginTop: 24 }}>
        <div className="estimation-item-head">
          <h3>From the lead · optional</h3>
          <div className="lead-input-actions">
            <Badge tone={outstanding.length ? "warning" : "success"}>
              {optionalDone}/{optional.length} supplied
            </Badge>
            {canEdit && !selecting ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={startPicking}>
                <UserPlus size={14} /> Assign to sales
              </button>
            ) : null}
            {canEdit && selecting ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!pickedRows.length}
                  onClick={() => setRequesting(true)}
                >
                  <Send size={14} /> Request{pickedRows.length ? ` (${pickedRows.length})` : ""}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={stopPicking}>
                  <X size={14} /> Cancel
                </button>
              </>
            ) : null}
          </div>
        </div>
        <p className="lede" style={{ marginBottom: 12 }}>
          {selecting
            ? "Tick everything sales has to confirm, then Request - they go across as one information request."
            : outstanding.length
              ? `${outstanding.length} optional detail${outstanding.length === 1 ? " was" : "s were"} not provided by Sales (left blank or marked N/A). If you need them, collect them from the client and record them here, or send them back to Sales.`
              : "Everything optional was supplied with the lead."}
        </p>
        {optionalGroups.map((group) => (
          <div key={group.title} className="input-group">
            <div className="input-group-head">
              <SectionToggle open={isOpen(group.title)} onToggle={() => toggleSection(group.title)}>
                <h4>{group.title}</h4>
              </SectionToggle>
              <span>
                {countDone(group.rows)}/{group.rows.length}
              </span>
            </div>
            {isOpen(group.title) ? (
            <div className="lead-input-list">
              {group.rows.map((row) => (
                <OptionalRow
                  key={row.field}
                  row={row}
                  canEdit={canEdit}
                  onSave={saveField}
                  saving={saving}
                  selecting={selecting}
                  selected={picked.includes(row.field)}
                  onSelect={togglePick}
                  upload={row.category ? uploads[row.category] : undefined}
                />
              ))}
            </div>
            ) : null}
          </div>
        ))}
      </div>

      {requesting ? (
        <RequestFormModal
          opportunity={opp}
          stage={stage}
          kind="information"
          department="sales"
          template="site_details"
          people={active}
          initial={{
            title: `Lead information needed - ${pickedRows.length} item${pickedRows.length === 1 ? "" : "s"}`,
            fields: pickedRows
              .filter((row) => row.type !== "files")
              .map((row) => ({ key: row.field, label: row.label })),
            documents: pickedRows
              .filter((row) => row.type === "files")
              .map((row) => ({
                key: row.field,
                label: row.label,
                type: row.category === SITE_PHOTO_CATEGORY ? "image" : "document",
                comment: "",
              })),
          }}
          onClose={() => setRequesting(false)}
          onSubmit={async (body) => {
            try {
              await raiseRequest(body);
            } catch (err) {
              notifyError(errText(err, "Could not raise the request."));
              throw err;
            }
          }}
        />
      ) : null}
    </>
  );
}
