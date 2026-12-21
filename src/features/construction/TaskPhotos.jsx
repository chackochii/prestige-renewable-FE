// The photos of one construction task: up to PHOTOS_PER_TASK, uploaded to the
// job's documents and listed on the task. Each is checked as it is added - an
// image, not too big, not one already on the job - and shown as a thumbnail.
// Green Deal's task then approves each one.

import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import { PHOTOS_PER_TASK } from "@/constants/constructionTasks";
import { fetchDocumentBlob } from "@/services/api/leadsApi";
import { uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // the server's limit

// A thumbnail, fetched with the user's sign-in (the file route is not public).
export function PhotoThumb({ oppId, photo, size = 84 }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    let made = "";
    fetchDocumentBlob(oppId, photo.id)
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
  }, [oppId, photo.id]);
  return url ? (
    <img src={url} alt={photo.name} style={{ width: size, height: size, objectFit: "cover", borderRadius: 8, display: "block" }} />
  ) : (
    <div style={{ width: size, height: size, borderRadius: 8, background: "var(--surface-2)" }} aria-label="Loading photo" />
  );
}

/** Why a picked file is not accepted, or "". `taken` are the photos already on the job's construction tasks. */
function photoProblem(file, taken) {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|gif|bmp)$/i.test(file.name)) return `${file.name} is not a photo.`;
  if (file.size > MAX_PHOTO_BYTES) return `${file.name} is over 10 MB.`;
  if (taken.some((p) => p.name === file.name && p.size === file.size)) return `${file.name} is already on this job.`;
  return "";
}

export default function TaskPhotos({ opp, t, setT, canEdit, taken = [], max = PHOTOS_PER_TASK, title = "Photos" }) {
  const dispatch = useAppDispatch();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState([]);
  const photos = t.photos || [];
  const room = max - photos.length;

  const add = async (picked) => {
    const files = [...picked];
    if (!files.length) return;
    const notes = [];
    const accepted = [];
    for (const file of files) {
      const why = photoProblem(file, [...taken, ...accepted.map((f) => ({ name: f.name, size: f.size }))]);
      if (why) notes.push(why);
      else if (accepted.length >= room) notes.push(`${file.name}: only ${max} photos fit here.`);
      else accepted.push(file);
    }
    setBusy(true);
    const added = [];
    for (const file of accepted) {
      try {
        const saved = await dispatch(uploadOpportunityAttachment({ id: opp.id, category: "construction_photo", file })).unwrap();
        added.push({ id: saved.id, name: file.name, size: file.size, valid: false });
      } catch (err) {
        notes.push(`${file.name}: ${typeof err === "string" ? err : err?.message || "could not be uploaded."}`);
      }
    }
    // One save for the batch, so each upload does not overwrite the last.
    if (added.length) setT({ photos: [...photos, ...added] });
    setProblems(notes);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="row-meta">
          {title}: {photos.length} of {max}
        </div>
        {canEdit && room > 0 ? (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Camera size={14} /> {busy ? "Uploading…" : "Add photos"}
          </button>
        ) : null}
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      {problems.length ? (
        <Alert tone="warning" style={{ marginTop: 8 }}>
          {problems.map((p) => (
            <div key={p}>{p}</div>
          ))}
        </Alert>
      ) : null}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))", gap: 10, marginTop: 10 }}>
        {photos.map((p) => (
          <div key={p.id} style={{ position: "relative" }}>
            <PhotoThumb oppId={opp.id} photo={p} />
            {p.source === "crew" ? (
              <span title={`Uploaded by the crew${p.by ? ` (${p.by})` : ""}`} style={{ position: "absolute", left: 4, bottom: 4, padding: "1px 6px", borderRadius: 6, background: "var(--surface)", fontSize: "calc(11px * var(--text-scale))" }}>
                Crew
              </span>
            ) : null}
            {canEdit ? (
              <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${p.name}`} style={{ position: "absolute", top: 2, right: 2, padding: 4, background: "var(--surface)" }} onClick={() => setT({ photos: photos.filter((x) => x.id !== p.id) })}>
                <Trash2 size={12} />
              </button>
            ) : null}
          </div>
        ))}
        {Array.from({ length: Math.max(0, room) }).map((_, i) => (
          <div key={`e${i}`} style={{ width: "100%", aspectRatio: "1", borderRadius: 8, border: "1px dashed var(--line)" }} aria-hidden />
        ))}
      </div>
    </div>
  );
}
