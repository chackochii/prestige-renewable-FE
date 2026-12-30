// The crew's form at /crew-form/:token - the link in the WhatsApp message or
// email the office sent. No sign-in: the token names this one job's form. Three
// tabs of construction send one:
//   Install & commission - dates and notes, ticks, 10 to 20 photos for each
//                          section (fixed once the office has checked them
//                          for Green Deal)
//   Extra materials      - the extras used, their photos, and the bills
//   Warranty & handover  - serial numbers and warranty years, and the handover
// Everything typed saves as it is entered; photos and bills upload one at a
// time from the phone. The crew submit once, and the office sees it all arrive.

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Camera, Check, CheckCircle2, FileText, HardHat, Plus, Trash2, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import { useImageViewer } from "@/hooks/useImageViewer";
import LoadingState from "@/components/LoadingState";
import { unitLogo } from "@/helpers/brand";
import { compressImage } from "@/helpers/compressImage";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { getErrorMessage } from "@/services/api/client";
import {
  deleteCrewFormBill,
  deleteCrewFormPhoto,
  fetchCrewFormPhoto,
  getPublicCrewForm,
  saveCrewFormSections,
  submitCrewForm,
  uploadCrewFormBill,
  uploadCrewFormPhoto,
} from "@/services/api/constructionApi";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // the server's limit
const SAVE_DELAY_MS = 600;

const newId = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const sizeText = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);

/** Why a picked file is not taken, or "". `taken` are the files already on the form. */
function fileProblem(file, taken, kind) {
  const photo = /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|gif|bmp)$/i.test(file.name);
  if (kind === "photo" ? !photo : !(photo || file.type === "application/pdf" || /\.pdf$/i.test(file.name))) return kind === "photo" ? `${file.name} is not a photo.` : `${file.name} is not a PDF or photo.`;
  if (file.size > MAX_FILE_BYTES) return `${file.name} is over 10 MB.`;
  if (taken.some((p) => p.name === file.name && p.size === file.size)) return `${file.name} is already on this form.`;
  return "";
}

/** The rows of an entry as they would be sent: only what is filled in. */
const filled = (rows = []) => rows.filter((r) => String(r.description ?? "").trim());

/** What a section short of photos is asked for (worded as the server does). */
function photoNeed(rule, missing) {
  if (rule.min === rule.max) return `Add ${plural(missing, "more photo")} (${rule.min} needed).`;
  if (rule.min === 1) return "Add at least 1 photo.";
  return `Add ${plural(missing, "more photo")} (at least ${rule.min} needed).`;
}

/** What a section still needs, from what is on screen now (the same rules the office's Mark complete uses). */
function needsOf(section, entry, photos, bills) {
  const out = [];
  if (section.dates) {
    if (!entry.startedOn) out.push("Enter the day the install started.");
    else if (!entry.finishedOn) out.push("Enter the day the install finished.");
    else if (entry.finishedOn < entry.startedOn) out.push("It finished before it started.");
  }
  if (section.items && !section.items.every((i) => entry.checked?.[i.key])) out.push("Tick every item.");
  const noExtras = Boolean(section.extras && entry.none);
  if (section.extras && !noExtras && !filled(entry.extras).length) out.push("List the extras used, or tick that none were needed.");
  if (section.photoRule && !noExtras) {
    const missing = section.photoRule.min - photos.length;
    if (missing > 0) out.push(photoNeed(section.photoRule, missing));
  }
  if (section.billRule && !noExtras && bills.length < section.billRule.min) out.push("Upload the bill for the extra materials.");
  if (section.serials && !entry.noSerials && !(entry.serials || []).some((r) => String(r.serial ?? "").trim())) out.push("Add the serial numbers, or tick that none apply.");
  if (section.handover) {
    if (!String(entry.sentTo ?? "").trim()) out.push("Say who the warranty and documents were given to.");
    else if (!entry.sentOn) out.push("Enter the handover date.");
    else if (!entry.docsSent) out.push("Tick that the warranty and documents have been handed over.");
  }
  return out;
}

// A photo: the crew's own pick is shown from the phone's copy; one already on the form is fetched.
// Pressing it shows it full size on the page (Previous / Next through `gallery`).
function Thumb({ token, photo, previews, gallery }) {
  const [url, setUrl] = useState(previews.current.get(photo.id) || "");
  const { show, viewer } = useImageViewer();
  useEffect(() => {
    if (url) return undefined;
    let live = true;
    let made = "";
    fetchCrewFormPhoto(token, photo.id)
      .then((blob) => {
        if (!live) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {});
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [token, photo.id, url]);
  const view = () => {
    const list = gallery?.length ? gallery : [photo];
    show(
      list.map((p) => (p.id === photo.id ? { name: p.name, src: url } : { name: p.name, load: () => fetchCrewFormPhoto(token, p.id) })),
      Math.max(list.findIndex((p) => p.id === photo.id), 0),
    );
  };
  return url ? (
    <>
      <button type="button" onClick={view} title={`View ${photo.name}`} aria-label={`View ${photo.name}`} style={{ display: "block", width: "100%", padding: 0, border: 0, background: "none", cursor: "zoom-in" }}>
        <img src={url} alt={photo.name} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 8, display: "block" }} />
      </button>
      {viewer}
    </>
  ) : (
    <div style={{ width: "100%", aspectRatio: "1", borderRadius: 8, background: "var(--surface-2)" }} aria-label="Loading photo" />
  );
}

// Uploads the picked files one at a time into a section: kind "photo" or "bill".
function useUploads({ token, section, kind, list, taken, max, onList, previews }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState("");
  const [problems, setProblems] = useState([]);
  const room = max - list.length;
  const upload = kind === "photo" ? uploadCrewFormPhoto : uploadCrewFormBill;
  const remove = kind === "photo" ? deleteCrewFormPhoto : deleteCrewFormBill;

  const add = async (picked) => {
    const picks = [...picked];
    if (!picks.length) return;
    setBusy("Preparing…");
    // Each photo is made a smaller file first, one at a time; a PDF is left as it is.
    const files = [];
    for (const pick of picks) files.push(await compressImage(pick));
    const notes = [];
    const accepted = [];
    for (const file of files) {
      const why = fileProblem(file, [...taken, ...accepted.map((f) => ({ name: f.name, size: f.size }))], kind);
      if (why) notes.push(why);
      else if (accepted.length >= room) notes.push(`${file.name}: only ${max} ${kind}s fit here.`);
      else accepted.push(file);
    }
    for (let i = 0; i < accepted.length; i += 1) {
      setBusy(`Uploading ${i + 1} of ${accepted.length}…`);
      try {
        const res = await upload(token, section.key, accepted[i]);
        if (kind === "photo") previews.current.set(res.file.id, URL.createObjectURL(accepted[i]));
        onList(res.files);
      } catch (err) {
        notes.push(`${accepted[i].name}: ${getErrorMessage(err, "could not be uploaded - please try again.")}`);
      }
    }
    setBusy("");
    setProblems(notes);
    if (inputRef.current) inputRef.current.value = "";
  };

  const take = async (item) => {
    try {
      onList((await remove(token, item.id)).files);
      if (kind === "photo") {
        URL.revokeObjectURL(previews.current.get(item.id) || "");
        previews.current.delete(item.id);
      }
    } catch (err) {
      setProblems([getErrorMessage(err, `That ${kind} could not be removed.`)]);
    }
  };
  return { inputRef, busy, problems, room, add, take };
}

const Problems = ({ problems }) =>
  problems.length ? (
    <Alert tone="warning" style={{ marginTop: 8 }}>
      {problems.map((p) => (
        <div key={p}>{p}</div>
      ))}
    </Alert>
  ) : null;

function PhotoBox({ token, section, photos, taken, disabled, previews, onList }) {
  const rule = section.photoRule;
  const up = useUploads({ token, section, kind: "photo", list: photos, taken, max: rule.max, onList, previews });
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong>
          Photos: {photos.length} of {rule.max}
          {rule.min !== rule.max ? ` (at least ${rule.min})` : ""}
        </strong>
        {!disabled && up.room > 0 ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(up.busy)} onClick={() => up.inputRef.current?.click()}>
            <Camera size={14} /> {up.busy || "Add photos"}
          </button>
        ) : null}
      </div>
      <input ref={up.inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => up.add(e.target.files)} />
      {section.photosLocked ? <p className="row-meta" style={{ marginTop: 6 }}>{section.photosLocked}</p> : null}
      <Problems problems={up.problems} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))", gap: 10, marginTop: 10 }}>
        {photos.map((p) => (
          <div key={p.id} style={{ position: "relative" }}>
            <Thumb token={token} photo={p} previews={previews} gallery={photos} />
            {!disabled && p.mine ? (
              <button type="button" className="btn btn-sm btn-ghost thumb-remove" aria-label={`Remove ${p.name}`} onClick={() => up.take(p)}>
                <Trash2 size={14} />
              </button>
            ) : null}
          </div>
        ))}
        {Array.from({ length: Math.max(0, rule.min - photos.length) }).map((_, i) => (
          <div key={`e${i}`} style={{ width: "100%", aspectRatio: "1", borderRadius: 8, border: "1px dashed var(--line)" }} aria-hidden />
        ))}
      </div>
    </div>
  );
}

function BillsBox({ token, section, bills, disabled, onList }) {
  const rule = section.billRule;
  const up = useUploads({ token, section, kind: "bill", list: bills, taken: bills, max: rule.max, onList, previews: null });
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong>Bills: {bills.length}</strong>
        {!disabled && up.room > 0 ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(up.busy)} onClick={() => up.inputRef.current?.click()}>
            <Upload size={14} /> {up.busy || "Upload bills"}
          </button>
        ) : null}
      </div>
      <input ref={up.inputRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => up.add(e.target.files)} />
      <Problems problems={up.problems} />
      {bills.length ? (
        <div className="list-stack" style={{ marginTop: 8 }}>
          {bills.map((b) => (
            <div key={b.id} className="list-row">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <FileText size={16} /> <span className="row-title" style={{ overflowWrap: "anywhere" }}>{b.name}</span> <span className="row-meta">{sizeText(b.size)}</span>
              </span>
              {!disabled && b.mine ? (
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${b.name}`} onClick={() => up.take(b)}>
                  <Trash2 size={14} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="row-meta" style={{ marginTop: 6 }}>No bills uploaded yet. A PDF or a photo of each bill or receipt.</p>
      )}
    </div>
  );
}

const Tick = ({ label, checked, disabled, onChange }) => (
  <label style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "8px 0" }}>
    <input type="checkbox" style={{ width: 22, height: 22, flexShrink: 0 }} disabled={disabled} checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
    <span>{label}</span>
  </label>
);

// Extra materials: what was used (each becomes a variation the office prices), or none.
function ExtrasFields({ section, entry, off, change }) {
  const rows = entry.extras || [];
  const set = (next) => change(section.key, { extras: next }, { extras: filled(next.filter((r) => r.mine)).map(({ id, description }) => ({ id, description })) });
  return (
    <div style={{ marginTop: 12 }}>
      <Tick label="No extra materials were needed" checked={entry.none} disabled={off || rows.length > 0} onChange={(none) => change(section.key, { none })} />
      {!entry.none ? (
        <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div className="field" style={{ flex: 1, minWidth: 0 }}>
                <input
                  aria-label="What was used"
                  disabled={off || !r.mine}
                  value={r.description}
                  maxLength={200}
                  placeholder="e.g. 10 m of 6 mm cable"
                  onChange={(e) => set(rows.map((x) => (x.id === r.id ? { ...x, description: e.target.value } : x)))}
                />
              </div>
              {!off && r.mine ? (
                <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove this extra" onClick={() => set(rows.filter((x) => x.id !== r.id))}>
                  <Trash2 size={14} />
                </button>
              ) : null}
            </div>
          ))}
          {!off ? (
            <div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => set([...rows, { id: newId("c"), description: "", mine: true }])}>
                <Plus size={14} /> Add an extra
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// Serial numbers and warranty years, one card per product.
function SerialsFields({ section, entry, off, change }) {
  const rows = entry.serials || [];
  const set = (next) => change(section.key, { serials: next });
  const setRow = (id, patch) => set(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <div style={{ marginTop: 12 }}>
      {rows.length ? (
        <div style={{ display: "grid", gap: 12 }}>
          {rows.map((r) => (
            <div key={r.id} className="card card-pad stack-fields" style={{ background: "var(--surface-2)" }}>
              <Field label="Product" htmlFor={`${r.id}-product`}>
                <input id={`${r.id}-product`} disabled={off} value={r.product} maxLength={200} placeholder="e.g. Hybrid inverter" onChange={(e) => setRow(r.id, { product: e.target.value })} />
              </Field>
              <div className="field-row">
                <Field label="Serial number" htmlFor={`${r.id}-serial`}>
                  <input id={`${r.id}-serial`} disabled={off} value={r.serial} maxLength={120} autoCapitalize="characters" onChange={(e) => setRow(r.id, { serial: e.target.value })} />
                </Field>
                <Field label="Warranty (years)" htmlFor={`${r.id}-years`}>
                  <input id={`${r.id}-years`} type="number" inputMode="numeric" min="0" max="99" step="1" style={{ maxWidth: 120 }} disabled={off} value={r.warrantyYears} onChange={(e) => setRow(r.id, { warrantyYears: e.target.value })} />
                </Field>
              </div>
              {!off ? (
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${r.product || "this product"}`} onClick={() => set(rows.filter((x) => x.id !== r.id))}>
                  <Trash2 size={14} /> Remove
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="row-meta">No products listed yet.</p>
      )}
      {!off ? (
        <div style={{ margin: "10px 0" }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => set([...rows, { id: newId("s"), product: "", serial: "", warrantyYears: "" }])}>
            <Plus size={14} /> Add a product
          </button>
        </div>
      ) : null}
      <Tick label="No serial numbers apply on this job" checked={entry.noSerials} disabled={off || rows.some((r) => String(r.serial ?? "").trim())} onChange={(noSerials) => change(section.key, { noSerials })} />
    </div>
  );
}

function HandoverFields({ section, entry, off, change }) {
  return (
    <div className="stack-fields" style={{ marginTop: 12 }}>
      <div className="field-row">
        <Field label="Given to" hint="the customer's name or email" htmlFor={`${section.key}-to`}>
          <input id={`${section.key}-to`} disabled={off} value={entry.sentTo || ""} maxLength={200} onChange={(e) => change(section.key, { sentTo: e.target.value })} />
        </Field>
        <Field label="Handover date" htmlFor={`${section.key}-on`}>
          <input id={`${section.key}-on`} type="date" disabled={off} value={entry.sentOn || ""} onChange={(e) => change(section.key, { sentOn: e.target.value })} />
        </Field>
      </div>
      <Field label="What was handed over" hint="warranty certificates, manuals, test results, monitoring login" htmlFor={`${section.key}-notes`}>
        <textarea id={`${section.key}-notes`} rows={3} maxLength={2000} disabled={off} value={entry.notes || ""} onChange={(e) => change(section.key, { notes: e.target.value })} />
      </Field>
      <Tick
        label="Warranty and documents handed over to the client"
        checked={entry.docsSent}
        disabled={off}
        onChange={(docsSent) => change(section.key, { docsSent, ...(docsSent && !entry.sentOn ? { sentOn: today() } : {}) })}
      />
    </div>
  );
}

/** A section's own fields as the page keeps them, from what the server sent. */
const entryOf = (s) => ({
  ...(s.dates || {}),
  checked: Object.fromEntries((s.items || []).map((i) => [i.key, i.ticked])),
  ...(s.extras ? { none: s.none, extras: s.extras } : {}),
  ...(s.serials ? { serials: s.serials, noSerials: s.noSerials } : {}),
  ...(s.handover || {}),
});

export default function CrewFormPage() {
  const { token } = useParams();
  const [view, setView] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [entries, setEntries] = useState({}); // { [section]: the fields as on screen }
  const [photos, setPhotos] = useState({}); // { [section]: [photo] }
  const [bills, setBills] = useState({}); // { [section]: [bill] }
  const [name, setName] = useState("");
  const [saveState, setSaveState] = useState(""); // "" | saving | saved | failed
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef({});
  const timer = useRef(null);
  const previews = useRef(new Map()); // photo id → a blob address of the phone's own copy

  useEffect(() => {
    let cancelled = false;
    getPublicCrewForm(token)
      .then((data) => {
        if (cancelled) return;
        setView(data);
        setName((n) => n || data.crewName || "");
        setEntries(Object.fromEntries(data.sections.map((s) => [s.key, entryOf(s)])));
        setPhotos(Object.fromEntries(data.sections.map((s) => [s.key, s.photos])));
        setBills(Object.fromEntries(data.sections.map((s) => [s.key, s.bills])));
      })
      .catch((err) => !cancelled && setLoadError(getErrorMessage(err, "This form could not be loaded.")));
    const urls = previews.current;
    return () => {
      cancelled = true;
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [token]);

  useEffect(() => {
    document.title = view ? `${view.title} - ${view.number}` : "Crew form";
  }, [view]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const batch = pending.current;
    pending.current = {};
    if (!Object.keys(batch).length) return true;
    setSaveState("saving");
    try {
      await saveCrewFormSections(token, batch);
      setSaveState("saved");
      setError("");
      return true;
    } catch (err) {
      // Keep it to send with the next change (a newer change to the same field wins).
      for (const [key, patch] of Object.entries(batch)) pending.current[key] = { ...patch, ...pending.current[key], ...(patch.checked ? { checked: { ...patch.checked, ...pending.current[key]?.checked } } : {}) };
      setSaveState("failed");
      setError(getErrorMessage(err, "Your last change was not saved. Check your signal and try again."));
      return false;
    }
  }, [token]);

  // Saves when the crew leave the page for the camera or another app, so nothing is lost.
  useEffect(() => {
    const onHide = () => document.hidden && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  // `patch` is what changes on screen; `wire` (when it differs) is what goes to the server.
  const change = (key, patch, wire = patch) => {
    setEntries((prev) => ({ ...prev, [key]: { ...prev[key], ...patch, ...(patch.checked ? { checked: { ...prev[key]?.checked, ...patch.checked } } : {}) } }));
    const cur = pending.current[key] || {};
    pending.current[key] = { ...cur, ...wire, ...(wire.checked ? { checked: { ...cur.checked, ...wire.checked } } : {}) };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };

  const submit = async () => {
    setSubmitting(true);
    setError("");
    try {
      if (!(await flush())) return;
      setView(await submitCrewForm(token, { name: name.trim() }));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(getErrorMessage(err, "The form could not be submitted. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const sections = view?.sections || [];
  const closed = view?.state === "submitted";
  const allPhotos = Object.values(photos).flat();
  const todo = sections.filter((s) => !s.locked).flatMap((s) => needsOf(s, entries[s.key] || {}, photos[s.key] || [], bills[s.key] || []).map((m) => `${s.label}: ${m}`));

  return (
    <div className="proposal-public">
      <header className="proposal-public-head">
        <div className="proposal-public-inner">
          <img {...unitLogo(view?.business)} className="unit-logo" style={{ height: 48 }} />
        </div>
      </header>

      <main className="proposal-public-inner proposal-public-main">
        {loadError ? (
          <Alert tone="danger">{loadError} If this link is old, ask the office to send you a new one.</Alert>
        ) : !view ? (
          <LoadingState label="Loading your form…" />
        ) : (
          <>
            <section className="proposal-public-card">
              <div className="proposal-public-title">
                <HardHat size={20} />
                <div>
                  <h1>
                    {view.title} - {view.number}
                  </h1>
                  <div className="row-meta">
                    {view.site ? `${view.site} · ` : ""}
                    from {view.business?.name || "the office"}
                    {view.sentAt ? ` · sent ${formatDate(view.sentAt)}` : ""}
                  </div>
                </div>
              </div>
              {closed ? (
                <Alert tone="success">
                  <CheckCircle2 size={16} style={{ verticalAlign: "-3px" }} /> <strong>Submitted{view.submittedBy ? ` by ${view.submittedBy}` : ""}</strong>
                  {view.submittedAt ? ` on ${formatDate(view.submittedAt, { withTime: true })}` : ""}. Thank you - {view.business?.name || "the office"} has been told and will check it.
                </Alert>
              ) : (
                <p className="lede">
                  Fill in each part below and press Submit at the bottom. Your answers save as you go
                  {saveState === "saving" ? " - saving…" : saveState === "saved" ? " - saved" : ""}.
                </p>
              )}
              {error ? (
                <Alert tone="danger" style={{ marginTop: 12 }}>
                  {error}
                </Alert>
              ) : null}
            </section>

            {sections.map((s, i) => {
              const entry = entries[s.key] || {};
              const myPhotos = photos[s.key] || [];
              const myBills = bills[s.key] || [];
              const left = s.locked ? [] : needsOf(s, entry, myPhotos, myBills);
              const off = closed || s.locked;
              const noExtras = s.extras && entry.none;
              return (
                <section key={s.key} className="proposal-public-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0 }}>
                      {sections.length > 1 ? `${i + 1}. ` : ""}
                      {s.label}
                    </h2>
                    <Badge tone={s.locked || !left.length ? "success" : "neutral"}>{s.locked ? "Completed by the office" : left.length ? "To do" : "Ready"}</Badge>
                  </div>
                  <p className="lede" style={{ margin: "6px 0 0" }}>{s.description}</p>

                  {s.dates ? (
                    <div className="stack-fields" style={{ marginTop: 12 }}>
                      <div className="field-row">
                        <Field label="Started" htmlFor={`${s.key}-start`}>
                          <input id={`${s.key}-start`} type="date" disabled={off} value={entry.startedOn || ""} onChange={(e) => change(s.key, { startedOn: e.target.value })} />
                        </Field>
                        <Field label="Finished" htmlFor={`${s.key}-end`}>
                          <input id={`${s.key}-end`} type="date" disabled={off} min={entry.startedOn || undefined} value={entry.finishedOn || ""} onChange={(e) => change(s.key, { finishedOn: e.target.value })} />
                        </Field>
                      </div>
                      <Field label="Install notes" hint="anything that differed from the plan" htmlFor={`${s.key}-notes`}>
                        <textarea id={`${s.key}-notes`} rows={4} maxLength={2000} disabled={off} value={entry.notes || ""} onChange={(e) => change(s.key, { notes: e.target.value })} />
                      </Field>
                    </div>
                  ) : null}

                  {s.items ? (
                    <div style={{ marginTop: 12, display: "grid", gap: 4 }}>
                      {s.items.map((item) => (
                        <Tick key={item.key} label={item.label} checked={entry.checked?.[item.key]} disabled={off} onChange={(on) => change(s.key, { checked: { [item.key]: on } })} />
                      ))}
                    </div>
                  ) : null}

                  {s.extras ? <ExtrasFields section={s} entry={entry} off={off} change={change} /> : null}
                  {s.serials ? <SerialsFields section={s} entry={entry} off={off} change={change} /> : null}
                  {s.handover ? <HandoverFields section={s} entry={entry} off={off} change={change} /> : null}

                  {s.photoRule && !noExtras ? <PhotoBox token={token} section={s} photos={myPhotos} taken={allPhotos} disabled={off || Boolean(s.photosLocked)} previews={previews} onList={(list) => setPhotos((prev) => ({ ...prev, [s.key]: list }))} /> : null}
                  {s.billRule && !noExtras ? <BillsBox token={token} section={s} bills={myBills} disabled={off} onList={(list) => setBills((prev) => ({ ...prev, [s.key]: list }))} /> : null}
                  {!off && left.length ? <p className="row-meta" style={{ marginTop: 10 }}>Still to do: {left.join(" ")}</p> : null}
                </section>
              );
            })}

            {!closed ? (
              <section className="proposal-public-card">
                <h2 style={{ marginTop: 0 }}>Submit to the office</h2>
                {todo.length ? (
                  <Alert tone="info">
                    Before you submit:
                    <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                      {todo.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}
                <Field label="Your name" required htmlFor="crew-form-name">
                  <input id="crew-form-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </Field>
                <div style={{ marginTop: 12 }}>
                  <button type="button" className="btn btn-primary" disabled={submitting || !name.trim() || todo.length > 0} onClick={submit}>
                    <Check size={14} /> {submitting ? "Submitting…" : "Submit"}
                  </button>
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
