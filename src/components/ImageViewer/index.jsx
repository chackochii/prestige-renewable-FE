// Shows an uploaded picture or PDF on the page itself instead of sending the person
// to a new browser tab: a dark overlay, the file at full size (a PDF in a frame you
// can scroll), the file name, and Previous / Next (or the arrow keys) through the
// other files beside it. Escape, the close button or a click on the dark area closes it.
//
// Use it through the hook in hooks/useImageViewer.jsx, so a screen only says which
// images it has:
//
//   const { show, viewer } = useImageViewer();
//   <button onClick={() => show(images, index)}>…</button>
//   {viewer}
//
// A file is { name, src } for one the browser can load by address (the stored
// file's public URL), or { name, load } for one that needs the person's sign-in:
// `load` returns the file as a Blob, and the viewer makes (and later frees) the
// address itself. `kind` is "image" (the default) or "pdf" (see helpers/imageFile
// viewKind). `href` (optional) adds an "Open in a new tab" link.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, ExternalLink, X } from "lucide-react";
import { viewKind } from "@/helpers/imageFile";

/** "pdf" or "image": what this file is drawn as. */
const kindOf = (image) => image?.kind ?? viewKind({ name: image?.name, type: image?.type }) ?? "image";

function useImageSource(image) {
  const [state, setState] = useState({ src: "", failed: false });
  useEffect(() => {
    if (!image) return undefined;
    if (image.src) {
      setState({ src: image.src, failed: false });
      return undefined;
    }
    let live = true;
    let made = "";
    setState({ src: "", failed: false });
    Promise.resolve(image.load?.())
      .then((blob) => {
        if (!live) return;
        if (!blob) throw new Error("no file");
        // A PDF that came back without its type would be downloaded by the frame instead of shown.
        const typed = kindOf(image) === "pdf" && blob.type !== "application/pdf" ? new Blob([blob], { type: "application/pdf" }) : blob;
        made = URL.createObjectURL(typed);
        setState({ src: made, failed: false });
      })
      .catch(() => live && setState({ src: "", failed: true }));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [image]);
  return state;
}

export default function ImageViewer({ images, index = 0, onClose }) {
  const [at, setAt] = useState(Math.min(Math.max(index, 0), images.length - 1));
  const image = images[at];
  const { src, failed } = useImageSource(image);
  const [broken, setBroken] = useState(false);
  const closeRef = useRef(null);
  const many = images.length > 1;
  const step = useCallback((by) => setAt((i) => (i + by + images.length) % images.length), [images.length]);

  useEffect(() => setBroken(false), [src]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && many) step(1);
      else if (e.key === "ArrowLeft" && many) step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, many, step]);

  if (!image) return null;
  const failedToShow = failed || broken;
  const isPdf = kindOf(image) === "pdf";
  const noun = isPdf ? "PDF" : "image";
  const link = image.href || image.src || "";

  return createPortal(
    // "modal-back" keeps any dialog underneath from treating Escape as its own.
    <div className="modal-back image-viewer" role="dialog" aria-modal="true" aria-label={image.name || (isPdf ? "PDF" : "Image")} onClick={(e) => (e.stopPropagation(), onClose())}>
      <div className="image-viewer-bar" onClick={(e) => e.stopPropagation()}>
        <div className="image-viewer-title">
          <span className="image-viewer-name" title={image.name}>
            {image.name || (isPdf ? "PDF" : "Image")}
          </span>
          {many ? (
            <span className="image-viewer-count">
              {at + 1} of {images.length}
            </span>
          ) : null}
        </div>
        <div className="image-viewer-tools">
          {link ? (
            <>
              <a className="image-viewer-btn" href={link} target="_blank" rel="noreferrer" title="Open in a new tab" aria-label="Open in a new tab">
                <ExternalLink size={16} />
              </a>
              <a className="image-viewer-btn" href={link} download={image.name || true} target="_blank" rel="noreferrer" title="Download" aria-label="Download">
                <Download size={16} />
              </a>
            </>
          ) : src ? (
            <>
              {isPdf ? (
                <a className="image-viewer-btn" href={src} target="_blank" rel="noreferrer" title="Open in a new tab" aria-label="Open in a new tab">
                  <ExternalLink size={16} />
                </a>
              ) : null}
              <a className="image-viewer-btn" href={src} download={image.name || (isPdf ? "document.pdf" : "image")} title="Download" aria-label="Download">
                <Download size={16} />
              </a>
            </>
          ) : null}
          <button type="button" ref={closeRef} className="image-viewer-btn" onClick={onClose} title="Close" aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </div>
      {many ? (
        <button type="button" className="image-viewer-nav prev" onClick={(e) => (e.stopPropagation(), step(-1))} aria-label={`Previous ${isPdf ? "file" : "image"}`}>
          <ChevronLeft size={26} />
        </button>
      ) : null}
      <div className={`image-viewer-stage${isPdf ? " pdf" : ""}`}>
        {failedToShow ? (
          <p className="image-viewer-msg" onClick={(e) => e.stopPropagation()}>This {noun} could not be shown{link || src ? " here. Use Open in a new tab above." : "."}</p>
        ) : src ? (
          isPdf ? (
            <>
              <iframe className="image-viewer-pdf" title={image.name || "PDF"} src={src} onClick={(e) => e.stopPropagation()} />
              <p className="image-viewer-hint" onClick={(e) => e.stopPropagation()}>
                On some phones only the first page shows here. Use Open in a new tab (top right) to read the whole PDF.
              </p>
            </>
          ) : (
            <img src={src} alt={image.name || "Uploaded image"} onClick={(e) => e.stopPropagation()} onError={() => setBroken(true)} />
          )
        ) : (
          <p className="image-viewer-msg">Loading the {noun}…</p>
        )}
      </div>
      {many ? (
        <button type="button" className="image-viewer-nav next" onClick={(e) => (e.stopPropagation(), step(1))} aria-label="Next file">
          <ChevronRight size={26} />
        </button>
      ) : null}
    </div>,
    document.body,
  );
}
