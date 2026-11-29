import { expect, test, type Page, type Worker } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

// internal-qa #120: a share that was meant to carry a file and ends on "已存入。" alone.
//
// What was measured on the phone (Galaxy S23, Android 17, Chrome 158.0.8127.93, the installed app, 2026-11-29): Chrome's own
// "Share image" of a picture in a web page reaches /share as ONE form part, `text`, holding the page's address. There is no
// `files` part: Chrome takes the picture out before the share is posted, because the picture's address belongs to Chrome's
// own file provider (its log says `Invalid launch URI`). So that share is a link, and the page cannot know a picture was
// meant. Nothing here can change that; see docs/pitfalls.md.
//
// What the page can know is a file that did come with the share and was lost between the form and the save: a named part
// with nothing in it, a cache that refused it, a cache that no longer has it. Those used to end on "已存入。" alone (the
// address was saved, the file silently dropped), and a cache that refused the file lost the address too.

const ADDRESS = "https://example.com/pictures/120.png";
const SAVED = "已存入。";
const SAVED_FILE_LOST = "已存入。 没存入：文件没有传过来";

type FilePart = "png" | "named-empty" | "blank-field";

/** Posts the multipart form a share sheet sends to /share, through the service worker. */
async function share(page: Page, shape: { text?: string; file?: FilePart; width?: number }) {
  await page.evaluate(async (shape) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/share";
    form.enctype = "multipart/form-data";
    if (shape.text) {
      const text = document.createElement("input");
      text.type = "hidden";
      text.name = "text";
      text.value = shape.text;
      form.append(text);
    }
    if (shape.file) {
      const input = document.createElement("input");
      input.type = "file";
      input.name = "files";
      if (shape.file !== "blank-field") {
        const canvas = document.createElement("canvas");
        canvas.width = shape.width ?? 900;
        canvas.height = (canvas.width * 2) / 3;
        canvas.getContext("2d")!.fillRect(60, 60, canvas.width / 2, canvas.height / 2);
        const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/png"));
        const data = new DataTransfer();
        data.items.add(new File(shape.file === "png" ? [blob] : [], "picture.png", { type: "image/png" }));
        input.files = data.files;
      }
      form.append(input);
    }
    document.body.append(form);
    form.submit();
  }, shape);
}

async function ready(page: Page) {
  await signIn(page);
  await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller)).toBe(true);
  return page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent("serviceworker"));
}

test.beforeEach(async ({ request }) => {
  await reset(request);
});

test("QA #120: an address that comes without a file part is one link, and no picture is spoken of", async ({ page, request }) => {
  test.skip(!FAKE, "counts what the fake holds");
  await ready(page);
  const before = (await state(request)).counts.items;
  await share(page, { text: ADDRESS });
  await expect(page.getByTestId("share-result")).toHaveText(SAVED);
  await expect(page.getByTestId("share-image-note")).toHaveCount(0);
  const s = await state(request);
  expect(s.counts.items - before).toBe(1);
  expect(s.last_saved).toMatchObject({ kind: "link", url: ADDRESS, entry: "share" });
});

test("QA #120: a file part that has a name and nothing in it: the address is saved and the sentence says the file did not arrive", async ({ page, request }) => {
  test.skip(!FAKE, "counts what the fake holds");
  await ready(page);
  const before = (await state(request)).counts.items;
  await share(page, { text: ADDRESS, file: "named-empty" });
  await expect(page.getByTestId("share-result")).toHaveText(SAVED_FILE_LOST);
  await expect(page.getByTestId("share-result")).toHaveClass(/bad/);
  const s = await state(request);
  expect(s.counts.items - before).toBe(1);
  expect(s.last_saved).toMatchObject({ kind: "link", url: ADDRESS });
});

test("QA #120: a file the worker kept and the page cannot find is not passed over in silence", async ({ page, request }) => {
  test.skip(!FAKE, "counts what the fake holds");
  const worker = await ready(page);
  // The worker believes it kept the file; nothing is there when the page looks.
  await worker.evaluate(() => {
    Cache.prototype.put = async () => {};
  });
  const before = (await state(request)).counts.items;
  await share(page, { text: ADDRESS, file: "png" });
  await expect(page.getByTestId("share-result")).toHaveText(SAVED_FILE_LOST);
  await expect(page.getByTestId("share-result")).toHaveClass(/bad/);
  expect((await state(request)).counts.items - before).toBe(1);
});

test("QA #120: a cache that refuses the file does not take the address down with it", async ({ page, request }) => {
  test.skip(!FAKE, "counts what the fake holds");
  const worker = await ready(page);
  await worker.evaluate(() => {
    Cache.prototype.put = async () => {
      throw new DOMException("no room", "QuotaExceededError");
    };
  });
  const before = (await state(request)).counts.items;
  await share(page, { text: ADDRESS, file: "png" });
  await expect(page.getByTestId("share-result")).toHaveText(SAVED_FILE_LOST);
  const s = await state(request);
  expect(s.counts.items - before).toBe(1);
  expect(s.last_saved).toMatchObject({ kind: "link", url: ADDRESS });
});

test("QA #120: a form's empty file field is not a file that was lost", async ({ page, request }) => {
  test.skip(!FAKE, "counts what the fake holds");
  await ready(page);
  const before = (await state(request)).counts.items;
  await share(page, { text: ADDRESS, file: "blank-field" });
  await expect(page.getByTestId("share-result")).toHaveText(SAVED);
  await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
  expect((await state(request)).counts.items - before).toBe(1);
});

test("QA #120: an address with its picture is still two saves under one sentence, and the picture opens after a reload", async ({ page, request }) => {
  test.skip(!FAKE, "counts what the fake holds");
  await ready(page);
  const before = (await state(request)).counts.items;
  await share(page, { text: ADDRESS, file: "png" });
  await expect(page.getByTestId("share-result")).toHaveText(SAVED);
  await expect(page.getByTestId("share-image-note")).toBeVisible();
  const s = await state(request);
  expect(s.counts.items - before).toBe(2);
  expect(s.last_saved).toMatchObject({ kind: "image", asset_content_type: "image/webp", entry: "share" });
  // Found from Today after a reload, and the picture itself loads.
  await page.goto("/");
  await page.reload();
  const id = await page.evaluate(async () => {
    const r = await fetch("/v1/items?state=today&limit=200", { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } });
    return ((await r.json()).items as { id: string; kind: string }[]).find((i) => i.kind === "image")!.id;
  });
  await page.goto(`/item/${id}`);
  const picture = page.locator("img.original-image");
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(900);
});

// The page's own look into the cache, refused (found by the tester on 90e9a797, PR comment 7248327701): the worker kept the
// picture, the page's first `cache.keys()` was refused once, the address was already saved, and the page stayed on
// "正在存入…" for good with one unhandled rejection. A refusal is not the file's absence: the page looks again (twice, a
// moment apart), takes each file once, and when the cache keeps refusing it ends on the sentence that says the file did
// not arrive. What is then still in the cache is never given to a later share.

type Step = "open" | "keys" | "match" | "blob" | "delete";
type Fault = `${Step} ${"once" | "always"}` | `${Step} always, and the cache cannot be deleted`;

/**
 * Arms the share page: before its code runs, the step named in localStorage (`qa120.fault`) is refused in the page, once or
 * every time. Only the page is touched, never the service worker. What happened is left in `window.__qa120`.
 */
async function arm(page: Page) {
  const errors: string[] = [];
  const saves: number[] = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("response", (res) => {
    if (res.request().method() === "POST" && new URL(res.url()).pathname === "/v1/items") saves.push(res.status());
  });
  await page.addInitScript(() => {
    if (location.pathname !== "/share") return;
    const seen = { refused: 0, unhandled: [] as string[] };
    (window as unknown as { __qa120: typeof seen }).__qa120 = seen;
    addEventListener("unhandledrejection", (e) => seen.unhandled.push(String(e.reason)));
    const fault = localStorage.getItem("qa120.fault") ?? "";
    const [step, times] = fault.split(/[ ,]/);
    if (!step) return;
    const refuse = (at: string) => at === step && (times === "always" || !seen.refused) && ++seen.refused > 0;
    const no = () => Promise.reject(new DOMException("refused by the test", "UnknownError"));
    const open = CacheStorage.prototype.open;
    CacheStorage.prototype.open = function (name) {
      return refuse("open") ? no() : open.call(this, name);
    };
    const keys = Cache.prototype.keys;
    Cache.prototype.keys = function (...args) {
      return refuse("keys") ? no() : keys.apply(this, args);
    };
    const remove = Cache.prototype.delete;
    Cache.prototype.delete = function (...args) {
      return refuse("delete") ? no() : remove.apply(this, args);
    };
    const match = Cache.prototype.match;
    Cache.prototype.match = function (...args) {
      if (refuse("match")) return no();
      return match.apply(this, args).then((res) => {
        if (res) {
          const blob = res.blob.bind(res);
          res.blob = () => (refuse("blob") ? no() : blob());
        }
        return res;
      });
    };
    if (fault.endsWith("the cache cannot be deleted")) CacheStorage.prototype.delete = () => no();
  });
  return {
    errors,
    saves,
    set: (fault: Fault | null) => page.evaluate((f) => (f ? localStorage.setItem("qa120.fault", f) : localStorage.removeItem("qa120.fault")), fault),
    seen: () => page.evaluate(() => (window as unknown as { __qa120: { refused: number; unhandled: string[] } }).__qa120),
  };
}

/** How many files wait in the share cache, counted from the worker (the page's own look may be the one refused). */
const waiting = (worker: Worker) => worker.evaluate(async () => ((await caches.has("ke-share")) ? (await (await caches.open("ke-share")).keys()).length : 0));

/** The pictures in Today, newest first, each with the width its stored picture really has. */
async function pictures(page: Page) {
  const ids = await page.evaluate(async () => {
    const r = await fetch("/v1/items?state=today&limit=200", { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } });
    return ((await r.json()).items as { id: string; kind: string }[]).filter((i) => i.kind === "image").map((i) => i.id);
  });
  const widths: number[] = [];
  for (const id of ids) {
    await page.goto(`/item/${id}`);
    const picture = page.locator("img.original-image");
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    widths.push(await picture.evaluate((el: HTMLImageElement) => el.naturalWidth));
  }
  return widths;
}

const SAID = {
  zh: { saved: "已存入。", lost: "已存入。 没存入：文件没有传过来" },
  en: { saved: "Saved.", lost: "Saved. Not saved: The file did not arrive" },
} as const;

for (const lang of ["zh", "en"] as const) {
  test.describe(`QA #120: the page's look into the share cache is refused, in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    const said = SAID[lang];

    /** The share ended: a sentence is there, nothing is still "saving", and no rejection went unhandled. */
    async function ended(page: Page, probe: Awaited<ReturnType<typeof arm>>, sentence: string, refused: number) {
      await expect(page.getByTestId("share-result")).toHaveText(sentence);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      expect(await probe.seen()).toEqual({ refused, unhandled: [] });
      expect(probe.errors).toEqual([]);
    }

    test("the control: nothing is refused, and the share is one link and one picture", async ({ page, request }) => {
      test.skip(!FAKE, "counts what the fake holds");
      const worker = await ready(page);
      const probe = await arm(page);
      const before = (await state(request)).counts.items;
      await share(page, { text: ADDRESS, file: "png" });
      await ended(page, probe, said.saved, 0);
      await expect(page.getByTestId("share-image-note")).toBeVisible();
      const s = await state(request);
      expect(s.counts.items - before).toBe(2);
      expect(s.last_saved).toMatchObject({ kind: "image", asset_content_type: "image/webp", entry: "share" });
      expect(probe.saves).toEqual([201, 201]);
      expect(await waiting(worker)).toBe(0);
    });

    // `delete always`: the file was read before its deletion was refused, so it is one file like any other.
    for (const fault of ["keys once", "open once", "match once", "blob once", "delete once", "delete always"] as const) {
      test(`${fault}: the picture is still saved, once, under the same sentence`, async ({ page, request }) => {
        test.skip(!FAKE, "counts what the fake holds");
        const worker = await ready(page);
        const probe = await arm(page);
        await probe.set(fault);
        const before = (await state(request)).counts.items;
        await share(page, { text: ADDRESS, file: "png" });
        await ended(page, probe, said.saved, 1);
        await expect(page.getByTestId("share-image-note")).toBeVisible();
        const s = await state(request);
        expect(s.counts.items - before).toBe(2);
        expect(s.last_saved).toMatchObject({ kind: "image", asset_content_type: "image/webp", entry: "share" });
        // One link and one picture, each asked for once.
        expect(probe.saves).toEqual([201, 201]);
        expect(await waiting(worker)).toBe(0);
        expect(await pictures(page)).toEqual([900]);
      });
    }

    for (const fault of ["keys always", "open always", "match always", "blob always"] as const) {
      test(`${fault}: the link is saved, the sentence says the file did not arrive, and the page is not left saving`, async ({ page, request }) => {
        test.skip(!FAKE, "counts what the fake holds");
        const worker = await ready(page);
        const probe = await arm(page);
        await probe.set(fault);
        const before = (await state(request)).counts.items;
        await share(page, { text: ADDRESS, file: "png" });
        // Three looks, each refused.
        await ended(page, probe, said.lost, 3);
        await expect(page.getByTestId("share-result")).toHaveClass(/bad/);
        await expect(page.getByTestId("share-image-note")).toHaveCount(0);
        const s = await state(request);
        expect(s.counts.items - before).toBe(1);
        expect(s.last_saved).toMatchObject({ kind: "link", url: ADDRESS, entry: "share" });
        expect(probe.saves).toEqual([201]);
        // The page deleted what it could not take.
        expect(await waiting(worker)).toBe(0);
      });
    }

    test("a picture the page could neither take nor delete is not given to the next share", async ({ page, request }) => {
      test.skip(!FAKE, "counts what the fake holds");
      const worker = await ready(page);
      const probe = await arm(page);
      await probe.set("keys always, and the cache cannot be deleted");
      const before = (await state(request)).counts.items;
      await share(page, { text: ADDRESS, file: "png" });
      await ended(page, probe, said.lost, 3);
      expect((await state(request)).counts.items - before).toBe(1);
      // The first share's picture (900 wide) is still in the cache.
      expect(await waiting(worker)).toBe(1);

      // The next share carries another picture (300 wide), and nothing is refused any more.
      await probe.set(null);
      await share(page, { text: `${ADDRESS}?next`, file: "png", width: 300 });
      await ended(page, probe, said.saved, 0);
      await expect(page.getByTestId("share-image-note")).toBeVisible();
      expect((await state(request)).counts.items - before).toBe(3);
      expect(probe.saves).toEqual([201, 201, 201]);
      expect(await waiting(worker)).toBe(0);
      // One picture in all, and it is the second share's.
      expect(await pictures(page)).toEqual([300]);
    });

    test("nor when the worker cannot empty the cache: the next share then says its own file did not arrive", async ({ page, request }) => {
      test.skip(!FAKE, "counts what the fake holds");
      const worker = await ready(page);
      const probe = await arm(page);
      await probe.set("keys always, and the cache cannot be deleted");
      const before = (await state(request)).counts.items;
      await share(page, { text: ADDRESS, file: "png" });
      await ended(page, probe, said.lost, 3);
      expect(await waiting(worker)).toBe(1);

      // The page is itself again; now the worker's cache refuses to give anything up.
      await probe.set(null);
      await worker.evaluate(() => {
        Cache.prototype.delete = async () => {
          throw new DOMException("refused by the test", "UnknownError");
        };
      });
      await share(page, { text: `${ADDRESS}?next`, file: "png", width: 300 });
      await ended(page, probe, said.lost, 0);
      await expect(page.getByTestId("share-image-note")).toHaveCount(0);
      const s = await state(request);
      expect(s.counts.items - before).toBe(2);
      expect(s.last_saved).toMatchObject({ kind: "link", url: `${ADDRESS}?next`, entry: "share" });
      expect(probe.saves).toEqual([201, 201]);
      // Two links, no picture: the one left in the cache was not taken for the second share's.
      expect(await pictures(page)).toEqual([]);
    });
  });
}
