// A link to an uploaded file. A picture or a PDF opens in the page's file viewer
// (with Previous / Next through the viewable files in `files`, the list it sits in);
// any other file opens in a new tab as before. The link keeps its address, so opening it in
// a new tab from the right-click menu still works.
//
//   <FileLink file={file} files={allFilesInThisList} className="row-title">{file.filename}</FileLink>
//   <FileLink file={file} download>…</FileLink>   a save link: never opens the viewer

import { viewKind } from "@/helpers/imageFile";
import { useImageViewer } from "@/hooks/useImageViewer";

const nameOf = (f) => f.filename || f.name || "Image";
const kindOf = (f) => viewKind({ mime: f.mime || f.contentType, type: f.type, filename: f.filename, name: f.name });
const imageOf = (f) => ({ name: nameOf(f), src: f.url, kind: kindOf(f) });
const viewable = (f) => Boolean(f?.url) && kindOf(f) !== null;

export default function FileLink({ file, files, children, onClick, download, ...rest }) {
  const { show, viewer } = useImageViewer();
  // `download` marks a link that is there to save the file, so it is never taken into the viewer.
  if (!file?.url || download || !viewable(file)) {
    return (
      <a href={file?.url} target="_blank" rel="noreferrer" onClick={onClick} {...(download ? { download: true } : {})} {...rest}>
        {children}
      </a>
    );
  }
  const open = (e) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    const list = (files?.length ? files : [file]).filter(viewable);
    show(list.map(imageOf), Math.max(list.findIndex((f) => (f.id ?? f.url) === (file.id ?? file.url)), 0));
  };
  return (
    <>
      <a href={file.url} target="_blank" rel="noreferrer" onClick={open} title={rest.title ?? `View ${nameOf(file)}`} {...rest}>
        {children}
      </a>
      {viewer}
    </>
  );
}
