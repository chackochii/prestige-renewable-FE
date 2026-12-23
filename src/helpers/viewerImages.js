// Turns a stored file record into what the ImageViewer shows. A file with its
// own address in the Space (`url`) is shown straight from there; one recorded
// without an address is fetched through the API with the person's sign-in.

import { fetchDocumentBlob } from "@/services/api/leadsApi";

/** file: { id, url?, filename | name } on the job `oppId` → { name, src } or { name, load } */
export function viewerImageOf(file, oppId) {
  const name = file.filename || file.name || "Image";
  return file.url ? { name, src: file.url } : { name, load: () => fetchDocumentBlob(oppId, file.id) };
}
