// Turns a stored file record into what the ImageViewer shows. A picture with its
// own address in the Space (`url`) is shown straight from there; one recorded
// without an address is fetched through the API with the person's sign-in. A PDF
// is fetched through the API whenever it has an id: a browser frame only draws a
// PDF from the Space if the object was stored as "show in the browser" (older
// files may be "download") and the Space lets this site read it, and the API
// copy does not depend on either.

import { viewKind } from "@/helpers/imageFile";
import { fetchDocumentBlob } from "@/services/api/leadsApi";

/** file: { id, url?, mime?, filename | name } on the job `oppId` → { name, kind, src } or { name, kind, load } (kind: "image" | "pdf") */
export function viewerImageOf(file, oppId) {
  const name = file.filename || file.name || "Image";
  const kind = viewKind({ mime: file.mime || file.contentType, type: file.type, filename: file.filename, name: file.name }) || "image";
  const viaApi = { name, kind, load: () => fetchDocumentBlob(oppId, file.id) };
  if (kind === "pdf" && file.id != null && oppId != null) return viaApi;
  return file.url ? { name, kind, src: file.url } : viaApi;
}
