// The photos of one construction task: up to PHOTOS_PER_TASK, uploaded to the
// job's documents and listed on the task. Each is checked as it is added - an
// image, not too big, not one already on the job - and shown as a thumbnail.
// Green Deal's task then approves each one.

import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import { useImageViewer } from "@/hooks/useImageViewer";
import { PHOTOS_PER_TASK } from "@/constants/constructionTasks";
import { compressImage } from "@/helpers/compressImage";
import { fetchDocumentBlob } from "@/services/api/leadsApi";
import { uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch } from "@/store";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // the server's limit

// A thumbnail, fetched with the user's sign-in (the file route is not public).
// Pressing it shows the photo full size on the page, in the image viewer, with
// Previous / Next through `gallery` (the photos beside it, when given). `open`
// false leaves it a plain picture, for a thumbnail that sits inside a button.
export function PhotoThumb({ oppId, photo, size = 84, gallery, open = true }) {
  const [url, setUrl] = useState("");
  const { show, viewer } = useImageViewer();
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

  const view = () => {
    const list = gallery?.length ? gallery : [photo];
    const at = Math.max(list.findIndex((p) => p.id === photo.id), 0);
    // This one is already loaded; the others are fetched when they are paged to.
    show(
      list.map((p) => (p.id === photo.id ? { name: p.name, src: url } : { name: p.name, load: () => fetchDocumentBlob(oppId, p.id) })),
      at,
    );
  };

  const box = { width: size, height: size, borderRadius: 8, display: "block" };
  if (!url) return <div style={{ ...box, background: "var(--surface-2)" }} aria-label="Loading photo" />;
  const img = <img src={url} alt={photo.name} style={{ ...box, objectFit: "cover" }} />;
  if (!open) return img;
  return (
    <>
      <button type="button" onClick={view} title={`View ${photo.name}`} aria-label={`View ${photo.name}`} style={{ ...box, padding: 0, border: 0, background: "none", cursor: "zoom-in" }}>
        {img}
      </button>
      {viewer}
    </>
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
    const picks = [...picked];
    if (!picks.length) return;
    setBusy(true);
    // Each photo is made a smaller file first (one at a time: a big photo is held in memory while it is redrawn).
    const files = [];
    for (const pick of picks) files.push(await compressImage(pick));
    const notes = [];
    const accepted = [];
    for (const file of files) {
      const why = photoProblem(file, [...taken, ...accepted.map((f) => ({ name: f.name, size: f.size }))]);
      if (why) notes.push(why);
      else if (accepted.length >= room) notes.push(`${file.name}: only ${max} photos fit here.`);
      else accepted.push(file);
    }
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
            <PhotoThumb oppId={opp.id} photo={p} gallery={photos} />
            {p.source === "crew" ? (
              <span title={`Uploaded by the crew${p.by ? ` (${p.by})` : ""}`} style={{ position: "absolute", left: 4, bottom: 4, padding: "1px 6px", borderRadius: 6, background: "var(--surface)", fontSize: "calc(11px * var(--text-scale))" }}>
                Crew
              </span>
            ) : null}
            {canEdit ? (
              <button type="button" className="btn btn-sm btn-ghost thumb-remove" aria-label={`Remove ${p.name}`} onClick={() => setT({ photos: photos.filter((x) => x.id !== p.id) })}>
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
