import { expect, test, type Page } from "@playwright/test";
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
async function share(page: Page, shape: { text?: string; file?: FilePart }) {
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
        canvas.width = 900;
        canvas.height = 600;
        canvas.getContext("2d")!.fillRect(60, 60, 400, 300);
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
