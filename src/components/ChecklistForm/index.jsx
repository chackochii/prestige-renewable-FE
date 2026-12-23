// One stage checklist on a job — an approvals table (CL-07/08/09) or a
// procurement one (CL-10 to CL-14) — item by item as the checklist numbers
// them, each with the control its "Field Type" calls for. The definition is
// data (constants/*Checklists.js) and the rules are helpers/checklist.js;
// this file only draws them. The stage's wrapper supplies what comes from
// its records: the rows an auto item shows, the conditions, and whether the
// checklist is open yet.
//
// section    — the checklist definition
// answers    — this section's answers; onChange(patch) merges into them
// ctx        — the rules' context (conditions, autoAnswered)
// canEdit    — may complete the checklist; canApprove — may complete the items
//              another owner signs (item.owner); both false = read only
// locked     — a sentence saying why the checklist cannot be worked yet, or null
// autoRows   — (source) => [[label, value, missingText?]] for auto items
// upload     — async (itemKey, files) => [{ id, filename, url }]: where a stage
//              files the documents attached on an item. Without it, files are
//              kept by name with the answers.
// actions    — a node shown beside the summary at the top and again under the
//              items (a Save button with its saved state, say); optional.

import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ExternalLink, Leaf, Lock, Paperclip, Send, TriangleAlert, X } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import FileLink from "@/components/FileLink";
import Field from "@/components/Field";
import NumberInput from "@/components/NumberInput";
import {
  appliesTo,
  blank,
  checklistSummary,
  dateError,
  fieldRequired,
  isNmi,
  itemDone,
  itemRange,
  itemShown,
  optionsOf,
  sectionApplies,
  shownBy,
  statusBlockers,
  statusOf,
  statusRecords,
  today,
  validationError,
} from "@/helpers/checklist";

const ACTION_ICONS = { leaf: Leaf, send: Send };

function AutoRows({ rows }) {
  return (
    <div className="list-stack cl-auto">
      {rows.map(([label, value, missing]) => (
        <div className="list-row" key={label}>
          <span className="row-meta">{label}</span>
          {blank(value) ? (
            <span className="row-meta cl-missing">{missing ?? "Not on the job record"}</span>
          ) : (
            <span className="row-title" style={{ textAlign: "right" }}>
              {value}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Attached documents. With an uploader they go on the job and come back with a
 * link; without one they are kept by name with the checklist.
 */
export function FilePicker({ id, files = [], onChange, disabled, upload = null, emptyText = "No files attached yet." }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async (list) => {
    const chosen = Array.from(list || []);
    if (!chosen.length) return;
    const known = new Set(files.map((file) => file.id));
    if (!upload) {
      const added = chosen.map((file) => ({ id: `${file.name}-${file.size}-${file.lastModified}`, filename: file.name }));
      onChange([...files, ...added.filter((file) => !known.has(file.id))]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const uploaded = await upload(chosen);
      onChange([...files, ...uploaded.filter((file) => !known.has(file.id))]);
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "The file could not be uploaded.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="cl-files">
      {files.length ? (
        <div className="list-stack">
          {files.map((file) => (
            <div className="list-row" key={file.id}>
              <span style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
                <Paperclip size={14} />
                {file.url ? (
                  <FileLink file={file} files={files} className="row-title cl-filename" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    {file.filename} <ExternalLink size={12} />
                  </FileLink>
                ) : (
                  <span className="row-title cl-filename">{file.filename}</span>
                )}
              </span>
              {!disabled ? (
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${file.filename}`} onClick={() => onChange(files.filter((f) => f.id !== file.id))}>
                  <X size={14} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : emptyText ? (
        <span className="row-meta">{emptyText}</span>
      ) : null}
      {error ? <span className="row-meta cl-missing">{error}</span> : null}
      {!disabled ? (
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => inputRef.current?.click()} disabled={busy}>
            <Paperclip size={14} /> {busy ? "Uploading…" : `Attach ${files.length ? "another file" : "file"}`}
          </button>
          <input
            ref={inputRef}
            id={id}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
        </>
      ) : null}
    </div>
  );
}

function Select({ id, value, options, onChange, disabled, placeholder = "Select…" }) {
  const groups = [...new Set(options.map((option) => option.group).filter(Boolean))];
  const option = (entry) => (
    <option key={entry.value} value={entry.value}>
      {entry.label}
    </option>
  );
  return (
    <select id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {groups.length
        ? groups.map((group) => (
            <optgroup key={group} label={group}>
              {options.filter((entry) => entry.group === group).map(option)}
            </optgroup>
          ))
        : options.map(option)}
    </select>
  );
}

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

// autoFix    — (source) => { href, label } | null: where a gap in an auto item's
//              record is fixed (a `blockWhenMissing` item links to it)
// flagAction — (flag) => node: the button beside a field's flag (a field's
//              `flags: [{ when: { key, in }, text, approval }]`)
// lapseOnly  — read only, except that the status can still be set to Revoked or
//              Expired (with their records): approvals after the job has moved on
// statusActions — (status, answers) => node: what can be done from a status
//              (finance declined: resubmit, change the payment method, …)
export default function ChecklistForm({
  section,
  answers = {},
  ctx,
  canEdit = false,
  canApprove = canEdit,
  locked = null,
  autoRows = () => [],
  autoFix = () => null,
  flagAction = () => null,
  statusActions = () => null,
  lapseOnly = false,
  onChange,
  upload = null,
  intro = null,
  actions = null,
}) {
  const summary = checklistSummary(section, answers, ctx, { locked: Boolean(locked) });
  const set = (key, value) => onChange?.({ [key]: value });
  const uploaderFor = (key) => (upload ? (files) => upload(key, files) : null);
  // A locked checklist is shown, not hidden — the coordinator can see what is coming.
  const editable = (item) => !locked && (item?.owner ? canApprove : canEdit);
  const owners = [...new Set(section.items.map((item) => item.owner).filter(Boolean))];

  /** One answer, as the control its field calls for. */
  const control = (field, value, onValue, id, disabled) => {
    switch (field.kind) {
      case "select":
        return <Select id={id} value={value} options={optionsOf(field, answers)} onChange={onValue} disabled={disabled} />;
      case "yesno":
        return <Select id={id} value={value} options={YES_NO} onChange={onValue} disabled={disabled} />;
      case "number":
        return <NumberInput id={id} value={value ?? ""} min={0} disabled={disabled} onChange={onValue} />;
      case "date":
        return (
          <input
            id={id}
            type="date"
            value={value ?? ""}
            disabled={disabled}
            min={field.notBefore ? answers[field.notBefore] || undefined : undefined}
            max={field.noFuture ? today() : undefined}
            onChange={(e) => onValue(e.target.value)}
          />
        );
      case "multi": {
        // Chips; an `exclusive` choice ("None") clears the others and is cleared by them.
        const chosen = Array.isArray(value) ? value : [];
        const toggle = (choice) => {
          if (chosen.includes(choice)) return onValue(chosen.filter((entry) => entry !== choice));
          if (choice === field.exclusive) return onValue([choice]);
          return onValue([...chosen.filter((entry) => entry !== field.exclusive), choice]);
        };
        return (
          <div className="choice-grid" id={id}>
            {field.options.map((option) => (
              <label key={option.value} className="choice">
                <input type="checkbox" checked={chosen.includes(option.value)} disabled={disabled} onChange={() => toggle(option.value)} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        );
      }
      case "time":
        return <input id={id} type="time" value={value ?? ""} disabled={disabled} onChange={(e) => onValue(e.target.value)} />;
      case "textarea":
        return <textarea id={id} rows={3} value={value ?? ""} disabled={disabled} maxLength={2000} placeholder={field.placeholder} onChange={(e) => onValue(e.target.value)} />;
      case "checkbox":
        return (
          <label className="check cl-check">
            <input id={id} type="checkbox" checked={value === true} disabled={disabled} onChange={(e) => onValue(e.target.checked)} />
            <span>{field.label}</span>
          </label>
        );
      case "files":
        return <FilePicker id={id} files={value ?? []} onChange={onValue} disabled={disabled} upload={uploaderFor(field.key)} />;
      case "auto":
        return <AutoRows rows={autoRows(field.source)} />;
      default:
        return <input id={id} value={value ?? ""} disabled={disabled} maxLength={500} placeholder={field.placeholder} onChange={(e) => onValue(e.target.value)} />;
    }
  };

  // Not-optional fields carry the asterisk, unless the definition says otherwise.
  const isRequired = (field) => field.required ?? (fieldRequired(field, answers) && field.kind !== "auto" && !field.readOnly);

  /** A field inside a group or a status record, with its label. */
  const labelled = (field, value, onValue, id, disabled, { span = false, required } = {}) =>
    field.kind === "checkbox" ? (
      <div key={field.key} className={span ? "span-2" : undefined}>
        {control(field, value, onValue, id, disabled)}
      </div>
    ) : field.kind === "auto" ? (
      // The auto rows carry their own labels.
      <div key={field.key} className="span-2">
        {control(field, value, onValue, id, disabled)}
      </div>
    ) : (
      <Field
        key={field.key}
        className={span ? "span-2" : undefined}
        label={field.labels?.[answers.status] ?? field.label}
        hint={field.optional ? "optional" : field.hint}
        required={required ?? isRequired(field)}
        error={dateError(field, value, answers) || validationError(field, value) || undefined}
        htmlFor={id}
      >
        {control(field, value, onValue, id, disabled)}
      </Field>
    );

  /** A field's or an item's flags that apply now ("a tenant needs Landlord Consent"), each with its button. */
  const flagsOf = (flags = []) =>
    flags
      .filter((flag) => shownBy({ showIf: flag.when }, answers))
      .map((flag) => (
        <Alert key={flag.text} tone="info" style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span>{flag.text}</span>
          {flagAction(flag)}
        </Alert>
      ));

  const spans = (field) => field.kind === "files" || field.kind === "textarea" || field.kind === "checkbox" || field.kind === "auto" || field.kind === "multi" || field.span;

  const body = (item) => {
    const id = `cl-${section.key}-${item.key}`;
    const disabled = !editable(item);
    const applies = appliesTo(item, ctx);
    if (applies === false) return <div className="row-meta cl-not-needed">{item.notNeeded ?? "Not needed on this job."}</div>;
    if (applies === null)
      return <div className="row-meta cl-not-needed">{item.waitingOn ? `Answer ${itemRange(section, item.waitingOn)} first.` : "Answer the earlier items first."}</div>;

    switch (item.kind) {
      case "auto": {
        const rows = autoRows(item.source);
        // Gaps are fixed where the value comes from, not here: until then it cannot be confirmed.
        const missing = item.blockWhenMissing ? rows.filter(([, value]) => blank(value)).map(([label]) => label) : [];
        const fix = missing.length ? autoFix(item.source) : null;
        return (
          <>
            <AutoRows rows={rows} />
            {missing.length ? (
              <Alert tone="warning" className="cl-lock">
                <TriangleAlert size={14} /> Missing from the job record: {missing.join(", ")}. Fix it at the source before confirming.
                {fix ? (
                  <>
                    {" "}
                    <Link to={fix.href}>{fix.label}</Link>
                  </>
                ) : null}
              </Alert>
            ) : null}
            <label className="check cl-check">
              <input
                id={id}
                type="checkbox"
                checked={answers[item.key] === true && !missing.length}
                disabled={disabled || missing.length > 0}
                onChange={(e) => set(item.key, e.target.checked)}
              />
              <span>{item.confirmLabel ?? "Shown correctly - details confirmed"}</span>
            </label>
          </>
        );
      }
      case "checkbox":
        return control(item, answers[item.key], (value) => set(item.key, value), id, disabled);
      case "checkDetails":
        return (
          <>
            <label className="check cl-check">
              <input id={id} type="checkbox" checked={answers[item.key] === true} disabled={disabled} onChange={(e) => set(item.key, e.target.checked)} />
              <span>{item.checkLabel}</span>
            </label>
            <Field label={item.detailsLabel} hint={item.detailsRequired ? undefined : item.detailsHint} htmlFor={`${id}-details`}>
              <input
                id={`${id}-details`}
                value={answers[item.detailsKey] ?? ""}
                disabled={disabled}
                maxLength={500}
                placeholder={item.placeholder}
                onChange={(e) => set(item.detailsKey, e.target.value)}
              />
            </Field>
          </>
        );
      case "group": {
        const Icon = ACTION_ICONS[item.action?.icon] ?? Leaf;
        return (
          <>
            {item.action ? (
              <div className="cl-action">
                <button type="button" className="btn btn-primary btn-sm" disabled title={item.action.title}>
                  <Icon size={14} /> {item.action.label}
                </button>
                <span className="row-meta">{item.action.note}</span>
              </div>
            ) : null}
            <div className="form-grid cl-grid">
              {item.fields
                .filter((field) => appliesTo(field, ctx) === true && shownBy(field, answers))
                .map((field) => labelled(field, answers[field.key], (value) => set(field.key, value), `${id}-${field.key}`, disabled || field.readOnly, { span: spans(field) }))}
            </div>
            {flagsOf(item.fields.flatMap((field) => field.flags ?? []))}
          </>
        );
      }
      case "documents": {
        const documents = answers.documents ?? {};
        return (
          <div className="cl-slots">
            {item.slots.map((slot) => (
              <div key={slot.key} className="cl-slot">
                <div className="cl-slot-head">
                  <span className="row-title">{slot.label}</span>
                  {documents[slot.key]?.length ? <Badge tone="success">Attached</Badge> : <Badge tone="neutral">Missing</Badge>}
                </div>
                <FilePicker id={`${id}-${slot.key}`} files={documents[slot.key] ?? []} emptyText={null} disabled={disabled} upload={uploaderFor(slot.key)} onChange={(files) => set("documents", { ...documents, [slot.key]: files })} />
              </div>
            ))}
          </div>
        );
      }
      case "files":
        return <FilePicker id={id} files={answers[item.key] ?? []} disabled={disabled} upload={uploaderFor(item.key)} onChange={(files) => set(item.key, files)} />;
      case "status": {
        // The status first, then only the records that status needs; what
        // is missing for it is listed under them and stops it counting as
        // done (and stops Save - see the approvals workflow).
        const current = statusOf(section, answers);
        const required = new Set(current.required ?? []);
        // After the job has moved on only a failure can be recorded: the current status, Revoked or Expired.
        const LAPSED = ["revoked", "expired"];
        const lapse = disabled && lapseOnly && !locked;
        const statuses = lapse ? item.statuses.filter((status) => status.value === current.value || LAPSED.includes(status.value)) : item.statuses;
        const recordsDisabled = disabled && !(lapse && LAPSED.includes(current.value));
        const problems = current.value === item.statuses[0].value ? [] : statusBlockers(section, answers, ctx);
        return (
          <>
            <div className="form-grid cl-grid">
              <Field label={item.statusLabel ?? "Status"} required htmlFor={id}>
                <select id={id} value={current.value} disabled={disabled && !lapse} onChange={(e) => set("status", e.target.value)}>
                  {statuses.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {item.helper ? <div className="row-meta cl-note">{item.helper}</div> : null}
            {(item.warnings ?? [])
              .filter((warning) => warning.when(answers, ctx ?? {}))
              .map((warning) => (
                <Alert key={warning.text} tone="warning" style={{ marginTop: 10 }}>
                  <TriangleAlert size={14} /> {warning.text}
                </Alert>
              ))}
            <div className="form-grid cl-grid" style={{ marginTop: 12 }}>
              {statusRecords(section, answers).map((record) =>
                labelled(record, answers[record.key], (value) => set(record.key, value), `${id}-${record.key}`, recordsDisabled || record.readOnly, {
                  span: spans(record),
                  required: required.has(record.key),
                }),
              )}
            </div>
            {statusActions(current, answers)}
            {problems.length ? (
              <div className="cl-problems">
                {problems.map((problem) => (
                  <div key={problem} className="field-error">
                    {problem}
                  </div>
                ))}
              </div>
            ) : null}
          </>
        );
      }
      default: {
        const value = answers[item.key];
        const invalid = item.validate === "nmi" && !blank(value) && !isNmi(value);
        return (
          <Field error={invalid ? "An NMI is 10 characters - 11 with its checksum digit." : undefined} htmlFor={id}>
            {control(item, value, (next) => set(item.key, next), id, disabled)}
          </Field>
        );
      }
    }
  };

  // Items hidden until they apply are skipped, and the rest numbered without gaps.
  const items = section.items.filter((item) => itemShown(item, ctx)).map((item, index) => {
    const done = itemDone(section, item, answers, ctx);
    const number = index + 1;
    return (
      <div key={item.key} className={`cl-item ${done ? "done" : ""}`.trim()} id={`${section.key}-item-${number}`}>
        <span className="cl-no" aria-label={done ? `Item ${number} done` : `Item ${number}`}>
          {done ? <Check size={14} /> : number}
        </span>
        <div className="cl-body">
          {item.kind !== "checkbox" || item.owner || item.tag ? (
            <div className="cl-label">
              {item.kind !== "checkbox" ? item.label : null}
              {item.tag ? <Badge tone="neutral">{item.tag}</Badge> : null}
              {item.owner ? <Badge tone="gold">{item.owner}</Badge> : null}
            </div>
          ) : null}
          {body(item)}
          {flagsOf(item.flags)}
          {item.note ? <div className="row-meta cl-note">{item.note}</div> : null}
        </div>
      </div>
    );
  });

  const readOnly = !canEdit && !canApprove;
  return (
    <div className="cl">
      <div className="cl-head">
        <div style={{ minWidth: 0 }}>
          <div className="cl-title">
            <strong>{section.title}</strong>
          </div>
          {owners.length || readOnly ? (
            <div className="row-meta">
              {owners.length ? `Items marked ${owners.join(", ")} are theirs to sign` : ""}
              {readOnly ? `${owners.length ? " · " : ""}Read only` : ""}
            </div>
          ) : null}
        </div>
        <div className="cl-head-right">
          <Badge tone={summary.tone}>{summary.label}</Badge>
          {actions}
        </div>
      </div>

      {intro}

      {section.optional ? (
        <label className="check cl-check cl-applies">
          <input type="checkbox" checked={answers.applies === true} disabled={!canEdit} onChange={(e) => set("applies", e.target.checked)} />
          <span>{section.appliesLabel ?? "This applies to the job"}</span>
        </label>
      ) : null}

      {!sectionApplies(section, answers) ? (
        <Alert tone="info">{section.notApplicableText ?? "Not needed on this job."}</Alert>
      ) : (
        <>
          {locked ? (
            <Alert tone="info" className="cl-lock">
              <Lock size={14} /> {locked}
            </Alert>
          ) : summary.done === summary.total ? (
            <Alert tone="success">{section.completeText ?? `${section.title} complete.`}</Alert>
          ) : null}
          <div className="checklist-progress">
            <span className="cp-label">
              {summary.done} of {summary.total} Complete
            </span>
            <div className="cp-track">
              <i style={{ width: `${(summary.done / summary.total) * 100}%` }} />
            </div>
          </div>
          <div className="cl-items">{items}</div>
          {actions ? <div className="cl-foot">{actions}</div> : null}
        </>
      )}
    </div>
  );
}
