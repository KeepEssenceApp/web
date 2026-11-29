// The files of a share wait in a cache the service worker fills (public/sw.js); the page takes them out to save them.

export const SHARE_CACHE = "ke-share";

/** A cache that refused to be read is looked into again after these waits (ms), and then no more. */
const WAITS = [150, 450];

type Caches = Pick<CacheStorage, "open" | "delete">;

/**
 * Takes the shared files out of the cache: each one once, in the order the worker kept them. It never throws.
 *
 * A cache can refuse any step (open, list, read, delete). A refusal does not mean the file is gone, so the page looks
 * again, a moment later. A file already taken is not taken a second time, whatever the cache says after that. When the
 * cache keeps refusing, what was taken is returned and the rest is given up: the caller has fewer files than the worker
 * kept, and says so. Whatever is then still in the cache is deleted with the cache itself; if that is refused too it
 * stays until the next share that carries a file, where the worker empties the cache before it keeps anything (and keeps
 * nothing when it cannot).
 */
export async function takeSharedFiles(storage: Caches | undefined, waits: readonly number[] = WAITS): Promise<File[]> {
  if (!storage) return [];
  const taken = new Map<string, File>();
  let left = false;
  for (let attempt = 0; ; attempt++) {
    const look = await takeOnce(storage, taken);
    left = look.refused || look.left;
    if (!look.refused || attempt >= waits.length) break;
    await new Promise((done) => setTimeout(done, waits[attempt]));
  }
  if (left) {
    try {
      await storage.delete(SHARE_CACHE);
    } catch {
      /* the worker empties it before the next share's files */
    }
  }
  return [...taken.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([, file]) => file);
}

/** One look. `refused`: a file may still be there to take. `left`: something taken could not be deleted. */
async function takeOnce(storage: Caches, taken: Map<string, File>): Promise<{ refused: boolean; left: boolean }> {
  let cache: Cache;
  let keys: readonly Request[];
  try {
    cache = await storage.open(SHARE_CACHE);
    keys = await cache.keys();
  } catch {
    return { refused: true, left: false };
  }
  let refused = false;
  let left = false;
  for (const req of keys) {
    try {
      if (!taken.has(req.url)) {
        const res = await cache.match(req);
        if (res) {
          const blob = await res.blob();
          taken.set(req.url, new File([blob], decodeURIComponent(res.headers.get("X-Name") ?? ""), { type: blob.type }));
        }
      }
    } catch {
      refused = true;
      continue;
    }
    try {
      await cache.delete(req);
    } catch {
      left = true;
    }
  }
  return { refused, left };
}
