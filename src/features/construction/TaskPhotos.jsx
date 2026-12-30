// The photos of one construction task: at least `min`, up to `max` (10 to 20 on
// the four Green Deal tasks), uploaded to the job's documents and listed on the
// task. Each is checked as it is added - an image, not too big, not one already
// on the job - and shown as a thumbnail. Green Deal's task then approves them.
// Removing a photo deletes it from the job and from storage (the server does
// that when the task saves without it). `locked` (the Green Deal check is
// complete) leaves the photos as they are: nothing added or removed.

import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Modal from "@/components/Modal";
import { useImageViewer } from "@/hooks/useImageViewer";
import { MAX_PHOTOS_PER_TASK, MIN_PHOTOS_PER_TASK } from "@/constants/constructionTasks";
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

export default function TaskPhotos({ opp, t, setT, canEdit, taken = [], min = MIN_PHOTOS_PER_TASK, max = MAX_PHOTOS_PER_TASK, title = "Photos", locked = false }) {
  const dispatch = useAppDispatch();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState([]);
  const [removing, setRemoving] = useState(null); // the photo asked about before it is deleted
  const photos = t.photos || [];
  const room = max - photos.length;
  const editable = canEdit && !locked;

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
          {min > 1 ? ` (at least ${min})` : ""}
        </div>
        {editable && room > 0 ? (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Camera size={14} /> {busy ? "Uploading…" : "Add photos"}
          </button>
        ) : null}
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      {locked ? (
        <p className="row-meta" style={{ marginTop: 6 }}>
          These photos have been checked for Green Deal, so they can&apos;t be changed. Reopen the Green Deal photo check to change them.
        </p>
      ) : null}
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
            {editable ? (
              <button type="button" className="btn btn-sm btn-ghost thumb-remove" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}>
                <Trash2 size={12} />
              </button>
            ) : null}
          </div>
        ))}
        {/* An empty box for each photo still needed. */}
        {Array.from({ length: Math.max(0, min - photos.length) }).map((_, i) => (
          <div key={`e${i}`} style={{ width: "100%", aspectRatio: "1", borderRadius: 8, border: "1px dashed var(--line)" }} aria-hidden />
        ))}
      </div>
      {removing ? (
        <Modal
          title="Delete this photo?"
          body={`${removing.name} is deleted from this job and from storage. This can't be undone.`}
          confirmClose={false}
          onClose={() => setRemoving(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setT({ photos: photos.filter((x) => x.id !== removing.id) });
                  setRemoving(null);
                }}
              >
                <Trash2 size={14} /> Delete photo
              </button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
