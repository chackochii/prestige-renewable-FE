// Files fetched through the API with the person's sign-in (photos, receipts)
// are shared for a short while: the same photo can be on screen in two places
// at once — a task's strip and the job's gallery — and each used to download
// its own copy. A request already on its way is joined, not repeated, and a
// finished one is kept for a minute so a tab switch does not fetch it again.
//
// Memory only, never storage; signing out empties it (tokenStore.clearBrowserData).

const KEEP_MS = 60_000;
const MAX_FILES = 24;

const files = new Map(); // key → { promise, at }

export function sharedBlob(key, load) {
  const found = files.get(key);
  if (found && Date.now() - found.at < KEEP_MS) return found.promise;

  const promise = load();
  files.set(key, { promise, at: Date.now() });
  // A failed download is not kept: the next ask tries again.
  promise.catch(() => {
    if (files.get(key)?.promise === promise) files.delete(key);
  });
  while (files.size > MAX_FILES) files.delete(files.keys().next().value); // oldest first
  return promise;
}

export function clearBlobCache() {
  files.clear();
}
