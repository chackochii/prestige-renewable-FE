// The image viewer (components/ImageViewer) for a screen: render `viewer` once,
// and call `show(images, index)` to open it. See ImageViewer for the image shape.

import { useCallback, useState } from "react";
import ImageViewer from "@/components/ImageViewer";

/** → { show(images, index = 0), viewer } */
export function useImageViewer() {
  const [open, setOpen] = useState(null);
  const close = useCallback(() => setOpen(null), []);
  const show = useCallback((images, index = 0) => {
    const list = (images || []).filter(Boolean);
    if (list.length) setOpen({ images: list, index });
  }, []);
  return { show, viewer: open ? <ImageViewer images={open.images} index={open.index} onClose={close} /> : null };
}
