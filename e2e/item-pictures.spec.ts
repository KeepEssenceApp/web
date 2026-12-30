// web#268: a link or a text can carry pictures (`attachment_ids`). A text's are shown inside "Original", after its words,
// in the order the core gives; each is pressed to open the file itself. None is asked for while "Original" is shut, and
// one that cannot be had takes nothing else with it. Today's row draws none.
//
// These cases were written with a link. Since web#415 a link's pictures stand above its reading, out of "Original"
// (e2e/web-415.spec.ts), so they are held here with a text that has a reading ("Original" starts shut): the layout
// inside "Original" is the same one. The two cases about a link that has no pictures are still a link's.
import crypto from "node:crypto";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, openOriginal } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
// A made-up link that has a reading and no pictures, and a made-up text that has a reading ("Original" starts shut).
const LINK = "l_plain";
const TEXT = "t_words";
test.beforeEach(async ({ request }) => {
  await reset(request);
  const items = [
    { id: TEXT, kind: "text", title: "编的一段带图的文字", body: "编的一段带图的文字。\n只为这几条用例。", age_ms: 3600e3, analysis: { summary: "编的一句概述。" } },
    { id: LINK, title: "编的一条没有图的链接", url: "https://blog.example.dev/made-up", age_ms: 2 * 3600e3, analysis: { summary: "编的另一句概述。" } },
  ];
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
});
const original = (page: Page, id: string) => page.locator(`[data-open-item="${id}"] details.original`);
const pictures = (page: Page, id: string) => original(page, id).getByTestId("item-picture");
const gone = (page: Page, id: string) => original(page, id).getByTestId("item-picture-gone");
const give = async (request: APIRequestContext, item_id: string, count: number, missing: number[] = [], sizes?: [number, number][]) =>
  expect((await request.post("/__test/attachments", { data: { item_id, count, missing, sizes } })).ok()).toBe(true);
/** The width of each picture as the browser decoded it, in the order of the page: 0 would be one that did not arrive. */
const widths = (shown: Locator) => shown.locator("img").evaluateAll((imgs) => Promise.all(imgs.map((img) => (img as HTMLImageElement).decode().then(() => (img as HTMLImageElement).naturalWidth))));
/** Which stored file each picture on the page is, in the order of the page. */
const ids = (shown: Locator) => shown.locator("img").evaluateAll((imgs) => imgs.map((img) => new URL((img as HTMLImageElement).src).pathname.split("/")[3]));
const made = (n: number) => Array.from({ length: n }, (_, i) => `as_made_up_${i + 1}`);

/** Uploads a made-up picture the way a client does, and returns its id. */
async function upload(page: Page, request: APIRequestContext, seed: string): Promise<string> {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  // A one-pixel PNG, with words after its end so that each is a file of its own.
  const bytes = Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"), Buffer.from(seed)]);
  const asset = await (await request.post("/v1/assets", { headers, data: { sha256: crypto.createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, content_type: "image/png" } })).json();
  expect((await request.put(asset.upload_url, { headers: { "Content-Type": "image/png" }, data: bytes })).ok()).toBe(true);
  expect((await request.post(`/v1/assets/${asset.asset_id}/complete`, { headers })).ok()).toBe(true);
  return asset.asset_id;
}

test.describe("web#268: the pictures of a text on the item's page, inside Original", () => {
  test("a text with one picture: nothing is asked for while Original is shut; opened, the picture is there after the words, and a press opens the file in a new tab", async ({ page, request, context }) => {
    await give(request, TEXT, 1);
    const asked: string[] = [];
    page.on("request", (r) => void (/\/v1\/assets\//.test(r.url()) && asked.push(new URL(r.url()).pathname)));
    await signIn(page, `/item/${TEXT}`);
    const box = original(page, TEXT);
    await expect(box).not.toHaveAttribute("open", "");
    await expect(box.getByTestId("item-pictures")).toHaveCount(1);
    await page.waitForTimeout(500);
    expect(asked).toEqual([]);

    await openOriginal(page);
    await expect(pictures(page, TEXT)).toHaveCount(1);
    expect(await widths(pictures(page, TEXT))).toEqual([480]);
    expect(await ids(pictures(page, TEXT))).toEqual(made(1));
    // After the words, inside Original.
    expect(await box.locator("> .stack > *").evaluateAll((els) => els.map((el) => el.className))).toEqual(["original-body", "item-pictures one"]);
    // The whole picture, not a cut of it: it keeps its shape (480 by 320).
    const shape = await pictures(page, TEXT).locator("img").evaluate((img) => img.clientWidth / img.clientHeight);
    expect(shape).toBeCloseTo(1.5, 1);

    const control = pictures(page, TEXT);
    await expect(control).toHaveAccessibleName("打开图片");
    await request.post("/__test/delay", { data: { ms: 500 } });
    const [tab] = await Promise.all([context.waitForEvent("page"), control.click()]);
    await expect(control).toHaveAttribute("aria-busy", "true");
    await request.post("/__test/delay", { data: { ms: 0 } });
    await expect.poll(() => tab.url()).toMatch(/^blob:/);
    expect(await tab.evaluate(() => document.contentType)).toBe("image/png");
    expect(await tab.evaluate(() => (document.images[0] as HTMLImageElement).decode().then(() => document.images[0].naturalWidth))).toBe(480);
    await expect(control).toBeEnabled();
    await expect(page).toHaveURL(new RegExp(`/item/${TEXT}$`));
  });

  test("a text with nine pictures: all nine, in the core's order, three to a row and inside the page's width; each opens its own file; Today's row draws none", async ({ page, request, context }) => {
    await give(request, TEXT, 9);
    await signIn(page, "/");
    await expect(page.locator(`[data-item-id="${TEXT}"], [href="/item/${TEXT}"]`).first()).toBeVisible();
    await expect(page.locator("main img")).toHaveCount(0);

    await page.goto(`/item/${TEXT}`);
    await openOriginal(page);
    const shown = pictures(page, TEXT);
    await expect(shown).toHaveCount(9);
    expect(await ids(shown)).toEqual(made(9));
    expect(await widths(shown)).toEqual([480, 300, 360, 480, 300, 360, 480, 300, 360]);
    // Three to a row, each a square of the same size, none wider than Original.
    const boxes = await shown.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }));
    expect(new Set(boxes.map((b) => b.y)).size).toBe(3);
    expect(new Set(boxes.map((b) => b.x)).size).toBe(3);
    for (const b of boxes) { expect(b.w).toBe(boxes[0].w); expect(Math.abs(b.h - b.w)).toBeLessThanOrEqual(1); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const n of [1, 9]) await expect(shown.nth(n - 1)).toHaveAccessibleName(`打开图片 ${n}`);

    // The fifth is the tall one (300 wide): the tab holds that file, not the first.
    const [tab] = await Promise.all([context.waitForEvent("page"), shown.nth(4).click()]);
    await expect.poll(() => tab.url()).toMatch(/^blob:/);
    expect(await tab.evaluate(() => (document.images[0] as HTMLImageElement).decode().then(() => document.images[0].naturalWidth))).toBe(300);
  });

  test("a link without pictures has no place for them", async ({ page }) => {
    await signIn(page, `/item/${LINK}`);
    await openOriginal(page);
    await expect(original(page, LINK).locator("a.link.break")).toBeVisible();
    await expect(original(page, LINK).getByTestId("item-pictures")).toHaveCount(0);
    await expect(original(page, LINK).locator("img")).toHaveCount(0);
    await expect(page.getByTestId("item-pictures")).toHaveCount(0);
  });

  test("a text saved with two pictures shows both under its words, in the order they were sent", async ({ page, request }) => {
    await signIn(page);
    const first = await upload(page, request, "first"), second = await upload(page, request, "second");
    const saved = await (await request.post("/v1/items", { headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": crypto.randomUUID() }, data: { kind: "text", text: "一段带着两张图存入的文字。", attachment_ids: [second, first], entry: "box" } })).json();
    await page.goto(`/item/${saved.item_id}`);
    // No reading yet: Original is open by itself, and the pictures come without a press.
    const box = original(page, saved.item_id);
    await expect(box).toHaveAttribute("open", "");
    await expect(pictures(page, saved.item_id)).toHaveCount(2);
    expect(await ids(pictures(page, saved.item_id))).toEqual([second, first]);
    expect(await widths(pictures(page, saved.item_id))).toEqual([1, 1]);
    expect(await box.locator("> .stack > *").evaluateAll((els) => els.map((el) => el.className))).toEqual(["original-body", "item-pictures"]);
    // A text has no file of its own: no control below that would open one.
    await expect(box.getByTestId("saved-file")).toHaveCount(0);
  });

  test("one picture whose file is gone leaves its frame empty; the others, the words and the rest of the page are as they were", async ({ page, request }) => {
    await give(request, TEXT, 3, [2]);
    await signIn(page, `/item/${TEXT}`);
    await openOriginal(page);
    await expect(pictures(page, TEXT)).toHaveCount(2);
    await expect(gone(page, TEXT)).toHaveCount(1);
    expect(await ids(pictures(page, TEXT))).toEqual(["as_made_up_1", "as_made_up_3"]);
    expect(await widths(pictures(page, TEXT))).toEqual([480, 360]);
    // The empty frame is where the second was: between the two.
    expect(await original(page, TEXT).locator(".item-pictures > li > *").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.testid))).toEqual(["item-picture", "item-picture-gone", "item-picture"]);
    await expect(original(page, TEXT).locator(".original-body")).toBeVisible();
    await expect(page.getByTestId("kept-for")).toBeVisible();
    expect(await page.locator(".said.bad").count()).toBe(0);
    await expect(page.locator(`[data-open-item="${TEXT}"] h1`)).toBeVisible();
  });

  test("one picture whose address no longer answers leaves its frame empty, and the others stay", async ({ page, request }) => {
    await give(request, TEXT, 3);
    await page.route(/\/v1\/assets\/as_made_up_3\/download/, (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await signIn(page, `/item/${TEXT}`);
    await openOriginal(page);
    await expect(gone(page, TEXT)).toHaveCount(1);
    await expect(pictures(page, TEXT)).toHaveCount(2);
    expect(await ids(pictures(page, TEXT))).toEqual(["as_made_up_1", "as_made_up_2"]);
    expect(await widths(pictures(page, TEXT))).toEqual([480, 300]);
    expect(await page.locator(".said.bad").count()).toBe(0);
  });

  test("a core from before the field (no attachment_ids at all) draws the page as before", async ({ page }) => {
    await page.route(new RegExp(`/v1/items/${LINK}$`), async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      delete body.attachment_ids;
      await route.fulfill({ response: res, json: body });
    });
    await signIn(page, `/item/${LINK}`);
    await openOriginal(page);
    await expect(original(page, LINK).locator("a.link.break")).toBeVisible();
    await expect(original(page, LINK).getByTestId("item-pictures")).toHaveCount(0);
    await expect(page.getByTestId("item-pictures")).toHaveCount(0);
  });
});

// web#276: an only picture's frame is the picture's own outline. One that reaches the limit of its height (70vh) is drawn
// narrower than the line, and its frame was the whole line: a band of the frame's colour on either side of the picture.
test.describe("web#276: the frame of an only picture is as wide as the picture is drawn", () => {
  // A phone the width of the one it was seen on (360 by 780), whichever project runs it.
  test.use({ viewport: { width: 360, height: 780 } });
  const LIMIT = 780 * 0.7;
  /** The frame, the picture inside it and the words above, as the page draws them; the picture's own size; what is beside it in the frame. */
  const drawn = (page: Page) =>
    original(page, TEXT).evaluate(async (box) => {
      const frame = box.querySelector(".item-picture") as HTMLElement, img = frame.querySelector("img"), words = box.querySelector(".original-body") as HTMLElement;
      if (img) await img.decode();
      // The frame's width is cut after the picture has arrived: wait for that drawing.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const at = (el: Element) => (({ left, width, height }) => ({ left, width, height }))(el.getBoundingClientRect());
      return { frame: at(frame), img: img && at(img), words: at(words), file: img && [img.naturalWidth, img.naturalHeight], edge: parseFloat(getComputedStyle(frame).borderLeftWidth) };
    });
  const open = async (page: Page) => {
    await signIn(page, `/item/${TEXT}`);
    await openOriginal(page);
  };

  test("a tall one (a phone's screenshot, 1080 by 2250): the frame is the picture's width and no wider, starts where the words above start, is no higher than 70vh, and the whole picture is in it", async ({ page, request }) => {
    await give(request, TEXT, 1, [], [[1080, 2250]]);
    await open(page);
    await expect(pictures(page, TEXT)).toHaveCount(1);
    const d = await drawn(page);
    expect(d.file).toEqual([1080, 2250]);
    // Nothing of the frame beside the picture: the frame is the picture and its own line on either side.
    expect(Math.abs(d.frame.width - (d.img!.width + 2 * d.edge))).toBeLessThanOrEqual(1);
    expect(Math.abs(d.img!.left - (d.frame.left + d.edge))).toBeLessThanOrEqual(1);
    // Narrower than the line, and from the left: where the words above start, not in the middle.
    expect(d.frame.width).toBeLessThan(d.words.width - 10);
    expect(Math.abs(d.frame.left - d.words.left)).toBeLessThanOrEqual(1);
    // The limit of the height holds, and is reached: the picture is as large as it may be.
    expect(d.frame.height).toBeLessThanOrEqual(LIMIT + 0.5);
    expect(d.frame.height).toBeGreaterThan(LIMIT - 4);
    // Not cut: the box the picture is drawn in has the picture's own shape, so `contain` leaves nothing out and nothing over.
    expect(Math.abs(d.img!.width / d.img!.height - 1080 / 2250)).toBeLessThan(0.005);
    // With three, the first square starts at the same left edge.
    await give(request, TEXT, 3, [], [[1080, 2250]]);
    await page.reload();
    await openOriginal(page);
    await expect(pictures(page, TEXT)).toHaveCount(3);
    expect(Math.abs((await drawn(page)).frame.left - d.frame.left)).toBeLessThanOrEqual(1);
  });

  for (const [name, w, h] of [["a wide one (1600 by 900)", 1600, 900], ["a square one (1080 by 1080)", 1080, 1080], ["a small wide one (200 by 120), drawn larger than it is, as before", 200, 120]] as const) {
    test(`${name}: the frame is the whole line, as before, and the whole picture is in it`, async ({ page, request }) => {
      await give(request, TEXT, 1, [], [[w, h]]);
      await open(page);
      await expect(pictures(page, TEXT)).toHaveCount(1);
      const d = await drawn(page);
      expect(d.file).toEqual([w, h]);
      expect(Math.abs(d.frame.width - d.words.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(d.frame.left - d.words.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(d.frame.width - (d.img!.width + 2 * d.edge))).toBeLessThanOrEqual(1);
      expect(d.frame.height).toBeLessThan(LIMIT);
      expect(Math.abs(d.img!.width / d.img!.height - w / h)).toBeLessThan(0.005);
    });
  }

  test("an only picture that cannot be had is the empty frame it was: the whole line, four by three", async ({ page, request }) => {
    await give(request, TEXT, 1, [1]);
    await open(page);
    await expect(gone(page, TEXT)).toHaveCount(1);
    const d = await drawn(page);
    expect(d.img).toBeNull();
    expect(Math.abs(d.frame.width - d.words.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(d.frame.left - d.words.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(d.frame.height - (d.frame.width * 3) / 4)).toBeLessThanOrEqual(1);
  });
});
