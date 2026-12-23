// Shows an uploaded image on the page itself instead of sending the person to a
// new browser tab: a dark overlay, the picture at full size, the file name, and
// Previous / Next (or the arrow keys) through the other images beside it. Escape,
// the close button or a click on the dark area closes it.
//
// Use it through the hook in hooks/useImageViewer.jsx, so a screen only says which
// images it has:
//
//   const { show, viewer } = useImageViewer();
//   <button onClick={() => show(images, index)}>…</button>
//   {viewer}
//
// An image is { name, src } for a picture the browser can load by address (the
// stored file's public URL), or { name, load } for one that needs the person's
// sign-in: `load` returns the file as a Blob, and the viewer makes (and later
// frees) the address itself. `href` (optional) adds an "Open in a new tab" link.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, ExternalLink, X } from "lucide-react";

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
        made = URL.createObjectURL(blob);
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
  const link = image.href || image.src || "";

  return createPortal(
    // "modal-back" keeps any dialog underneath from treating Escape as its own.
    <div className="modal-back image-viewer" role="dialog" aria-modal="true" aria-label={image.name || "Image"} onClick={(e) => (e.stopPropagation(), onClose())}>
      <div className="image-viewer-bar" onClick={(e) => e.stopPropagation()}>
        <div className="image-viewer-title">
          <span className="image-viewer-name" title={image.name}>
            {image.name || "Image"}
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
            <a className="image-viewer-btn" href={src} download={image.name || "image"} title="Download" aria-label="Download">
              <Download size={16} />
            </a>
          ) : null}
          <button type="button" ref={closeRef} className="image-viewer-btn" onClick={onClose} title="Close" aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </div>
      {many ? (
        <button type="button" className="image-viewer-nav prev" onClick={(e) => (e.stopPropagation(), step(-1))} aria-label="Previous image">
          <ChevronLeft size={26} />
        </button>
      ) : null}
      <div className="image-viewer-stage">
        {failedToShow ? (
          <p className="image-viewer-msg" onClick={(e) => e.stopPropagation()}>This image could not be shown{link ? " here. Use Open in a new tab above." : "."}</p>
        ) : src ? (
          <img src={src} alt={image.name || "Uploaded image"} onClick={(e) => e.stopPropagation()} onError={() => setBroken(true)} />
        ) : (
          <p className="image-viewer-msg">Loading the image…</p>
        )}
      </div>
      {many ? (
        <button type="button" className="image-viewer-nav next" onClick={(e) => (e.stopPropagation(), step(1))} aria-label="Next image">
          <ChevronRight size={26} />
        </button>
      ) : null}
    </div>,
    document.body,
  );
}
