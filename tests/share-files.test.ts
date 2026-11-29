import { describe, expect, it } from "vitest";
import { SHARE_CACHE, takeSharedFiles } from "../src/share-files";

// QA #120, the page's side: the worker kept the files of a share in a cache, and the cache refuses the page when it comes
// for them. A cache in memory that can be told which step to refuse, and when.
type Step = "open" | "keys" | "match" | "blob" | "delete" | "wipe";
type Refuse = (step: Step, nth: number, url: string) => boolean;

const ORIGIN = "https://app.example/__share/";

function shareCache(names: string[], refuse: Refuse = () => false, header = (name: string) => encodeURIComponent(`${name}.png`)) {
  const store = new Map(names.map((name, n) => [`${ORIGIN}${n}`, name]));
  const asked: Record<Step, number> = { open: 0, keys: 0, match: 0, blob: 0, delete: 0, wipe: 0 };
  /** Every file the cache handed out, in the order it did: one that is here twice was read twice. */
  const handed: string[] = [];
  const step = (name: Step, url = "") => {
    if (refuse(name, ++asked[name], url)) throw new DOMException("refused", "UnknownError");
  };
  const cache = {
    keys: async () => (step("keys"), [...store.keys()].map((url) => ({ url }))),
    match: async ({ url }: { url: string }) => {
      step("match", url);
      const name = store.get(url);
      if (name === undefined) return undefined;
      return {
        headers: new Headers({ "X-Name": header(name) }),
        blob: async () => (step("blob", url), handed.push(name), new Blob([name], { type: "image/png" })),
      };
    },
    delete: async ({ url }: { url: string }) => (step("delete", url), store.delete(url)),
  };
  const storage = {
    open: async (name: string) => (expect(name).toBe(SHARE_CACHE), step("open"), cache),
    delete: async (name: string) => (expect(name).toBe(SHARE_CACHE), step("wipe"), store.clear(), true),
  } as unknown as CacheStorage;
  return { storage, store, asked, handed };
}

const SOON = [1, 1];
const names = (files: File[]) => files.map((f) => f.name);

describe("QA #120: the page takes the shared files out of the cache", () => {
  it("takes each file once, in the worker's order, and leaves the cache empty", async () => {
    const c = shareCache(["a", "b", "c"]);
    const files = await takeSharedFiles(c.storage, SOON);
    expect(names(files)).toEqual(["a.png", "b.png", "c.png"]);
    expect(files.map((f) => f.type)).toEqual(["image/png", "image/png", "image/png"]);
    expect(await files[1].text()).toBe("b");
    expect(c.handed).toEqual(["a", "b", "c"]);
    expect(c.store.size).toBe(0);
    expect(c.asked).toMatchObject({ open: 1, keys: 1, wipe: 0 });
  });

  for (const refused of ["open", "keys", "match", "blob"] as const) {
    it(`a ${refused} that is refused once: looks again, and every file is still taken once`, async () => {
      const c = shareCache(["a", "b", "c"], (step, nth) => step === refused && nth === 1);
      expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["a.png", "b.png", "c.png"]);
      expect([...c.handed].sort()).toEqual(["a", "b", "c"]);
      expect(c.store.size).toBe(0);
      expect(c.asked).toMatchObject({ open: 2, wipe: 0 });
    });
  }

  it("a read refused in the middle does not change the order, and what was taken before it is not read again", async () => {
    const c = shareCache(["a", "b", "c"], (step, nth, url) => step === "match" && url.endsWith("/1") && nth === 2);
    expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["a.png", "b.png", "c.png"]);
    // The second look finds only "b": the other two were taken and deleted in the first.
    expect(c.handed).toEqual(["a", "c", "b"]);
    expect(c.store.size).toBe(0);
  });

  it("ten files and more come back in the worker's order, not in the order of their text", async () => {
    const twelve = Array.from({ length: 12 }, (_, n) => `f${n}`);
    const c = shareCache(twelve, (step, nth, url) => step === "match" && url.endsWith("/2") && nth === 3);
    expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(twelve.map((n) => `${n}.png`));
  });

  it("a delete that is refused: the file is one file, the page does not wait, and the cache is deleted whole", async () => {
    const c = shareCache(["a", "b"], (step, nth) => step === "delete" && nth === 1);
    expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["a.png", "b.png"]);
    expect(c.handed).toEqual(["a", "b"]);
    expect(c.asked).toMatchObject({ open: 1, wipe: 1 });
    expect(c.store.size).toBe(0);
  });

  it("a file whose delete was refused is not taken again by the look that a later refusal causes", async () => {
    // First look: "a" is taken and stays (delete refused), "b" cannot be read. Second look: both are listed again.
    const c = shareCache(["a", "b"], (step, nth) => (step === "delete" && nth === 1) || (step === "match" && nth === 2));
    expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["a.png", "b.png"]);
    expect(c.handed).toEqual(["a", "b"]);
    expect(c.store.size).toBe(0);
    expect(c.asked).toMatchObject({ open: 2, wipe: 0 });
  });

  for (const refused of ["open", "keys"] as const) {
    it(`a ${refused} that is always refused: three looks, no file, no throw, and the cache is deleted whole`, async () => {
      const c = shareCache(["a"], (step) => step === refused);
      expect(await takeSharedFiles(c.storage, SOON)).toEqual([]);
      expect(c.asked).toMatchObject({ open: 3, wipe: 1 });
      expect(c.handed).toEqual([]);
      expect(c.store.size).toBe(0);
    });
  }

  for (const refused of ["match", "blob"] as const) {
    it(`one file whose ${refused} is always refused: the others are taken, that one is given up and deleted`, async () => {
      const c = shareCache(["a", "b", "c"], (step, _nth, url) => step === refused && url.endsWith("/1"));
      expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["a.png", "c.png"]);
      expect(c.handed).toEqual(["a", "c"]);
      expect(c.asked).toMatchObject({ open: 3, wipe: 1 });
      expect(c.store.size).toBe(0);
    });
  }

  it("a cache that refuses everything, its own deletion too: no file, no throw, and what is in it stays for the worker", async () => {
    const c = shareCache(["a", "b"], () => true);
    await expect(takeSharedFiles(c.storage, SOON)).resolves.toEqual([]);
    expect(c.asked).toMatchObject({ open: 3, wipe: 1 });
    expect(c.store.size).toBe(2);
  });

  it("a file the cache lists and no longer has is not a refusal: one look, and the caller has fewer files than were kept", async () => {
    const c = shareCache(["a", "b"]);
    c.store.delete(`${ORIGIN}0`);
    const d = shareCache([]);
    expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["b.png"]);
    expect(await takeSharedFiles(d.storage, SOON)).toEqual([]);
    expect(c.asked.open + d.asked.open).toBe(2);
    expect(c.asked.wipe + d.asked.wipe).toBe(0);
  });

  it("a name that cannot be read does not throw: that file is given up, the others are taken", async () => {
    const c = shareCache(["a", "b"], undefined, (name) => (name === "a" ? "%E0%A4%A" : `${name}.png`));
    expect(names(await takeSharedFiles(c.storage, SOON))).toEqual(["b.png"]);
    expect(c.store.size).toBe(0);
  });

  it("a browser without caches has no file to give", async () => {
    expect(await takeSharedFiles(undefined)).toEqual([]);
  });

  it("waits between looks, and not after the last one", async () => {
    const c = shareCache(["a"], (step) => step === "keys");
    const started = Date.now();
    await takeSharedFiles(c.storage, [40, 60]);
    const took = Date.now() - started;
    expect(took).toBeGreaterThanOrEqual(95);
    expect(took).toBeLessThan(1000);
  });
});
