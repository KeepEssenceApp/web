// web#268: a link or a text can carry pictures (`attachment_ids`), and the item's page shows each of them inside
// "Original", after the link and the words, in the order the core gives; each is pressed to open the file itself. None is
// asked for while "Original" is shut, and one that cannot be had takes nothing else with it. Today's row draws none.
import crypto from "node:crypto";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, openOriginal } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

// A link that has a reading ("Original" starts shut), and a text that has none yet (it starts open).
const LINK = "it_worth";
const original = (page: Page, id: string) => page.locator(`[data-open-item="${id}"] details.original`);
const pictures = (page: Page, id: string) => original(page, id).getByTestId("item-picture");
const gone = (page: Page, id: string) => original(page, id).getByTestId("item-picture-gone");
const give = async (request: APIRequestContext, item_id: string, count: number, missing: number[] = []) =>
  expect((await request.post("/__test/attachments", { data: { item_id, count, missing } })).ok()).toBe(true);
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

test.describe("web#268: the pictures of a link or a text on the item's page", () => {
  test("a link with one picture: nothing is asked for while Original is shut; opened, the picture is there after the link and the words, and a press opens the file in a new tab", async ({ page, request, context }) => {
    await give(request, LINK, 1);
    const asked: string[] = [];
    page.on("request", (r) => void (/\/v1\/assets\//.test(r.url()) && asked.push(new URL(r.url()).pathname)));
    await signIn(page, `/item/${LINK}`);
    const box = original(page, LINK);
    await expect(box).not.toHaveAttribute("open", "");
    await expect(box.getByTestId("item-pictures")).toHaveCount(1);
    await page.waitForTimeout(500);
    expect(asked).toEqual([]);

    await openOriginal(page);
    await expect(pictures(page, LINK)).toHaveCount(1);
    expect(await widths(pictures(page, LINK))).toEqual([480]);
    expect(await ids(pictures(page, LINK))).toEqual(made(1));
    // After the link and the page's words, inside Original.
    expect(await box.locator("> .stack > *").evaluateAll((els) => els.map((el) => el.className))).toEqual(["link break", "original-body", "item-pictures one"]);
    // The whole picture, not a cut of it: it keeps its shape (480 by 320).
    const shape = await pictures(page, LINK).locator("img").evaluate((img) => img.clientWidth / img.clientHeight);
    expect(shape).toBeCloseTo(1.5, 1);

    const control = pictures(page, LINK);
    await expect(control).toHaveAccessibleName("打开图片");
    await request.post("/__test/delay", { data: { ms: 500 } });
    const [tab] = await Promise.all([context.waitForEvent("page"), control.click()]);
    await expect(control).toHaveAttribute("aria-busy", "true");
    await request.post("/__test/delay", { data: { ms: 0 } });
    await expect.poll(() => tab.url()).toMatch(/^blob:/);
    expect(await tab.evaluate(() => document.contentType)).toBe("image/png");
    expect(await tab.evaluate(() => (document.images[0] as HTMLImageElement).decode().then(() => document.images[0].naturalWidth))).toBe(480);
    await expect(control).toBeEnabled();
    await expect(page).toHaveURL(new RegExp(`/item/${LINK}$`));
  });

  test("a link with nine pictures: all nine, in the core's order, three to a row and inside the page's width; each opens its own file; Today's row draws none", async ({ page, request, context }) => {
    await give(request, LINK, 9);
    await signIn(page, "/");
    await expect(page.locator(`[data-item-id="${LINK}"], [href="/item/${LINK}"]`).first()).toBeVisible();
    await expect(page.locator("main img")).toHaveCount(0);

    await page.goto(`/item/${LINK}`);
    await openOriginal(page);
    const shown = pictures(page, LINK);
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
    await expect(original(page, LINK).locator(".original-body")).toBeVisible();
    await expect(original(page, LINK).getByTestId("item-pictures")).toHaveCount(0);
    await expect(original(page, LINK).locator("img")).toHaveCount(0);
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

  test("one picture whose file is gone leaves its frame empty; the others, the link, the words and the rest of the page are as they were", async ({ page, request }) => {
    await give(request, LINK, 3, [2]);
    await signIn(page, `/item/${LINK}`);
    await openOriginal(page);
    await expect(pictures(page, LINK)).toHaveCount(2);
    await expect(gone(page, LINK)).toHaveCount(1);
    expect(await ids(pictures(page, LINK))).toEqual(["as_made_up_1", "as_made_up_3"]);
    expect(await widths(pictures(page, LINK))).toEqual([480, 360]);
    // The empty frame is where the second was: between the two.
    expect(await original(page, LINK).locator(".item-pictures > li > *").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.testid))).toEqual(["item-picture", "item-picture-gone", "item-picture"]);
    await expect(original(page, LINK).locator("a.link.break")).toBeVisible();
    await expect(original(page, LINK).locator(".original-body")).toBeVisible();
    await expect(page.getByTestId("kept-for")).toBeVisible();
    await expect(page.locator(".said.bad")).toHaveCount(0);
    await expect(page.locator(`[data-open-item="${LINK}"] h1`)).toBeVisible();
  });

  test("one picture whose address no longer answers leaves its frame empty, and the others stay", async ({ page, request }) => {
    await give(request, LINK, 3);
    await page.route(/\/v1\/assets\/as_made_up_3\/download/, (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await signIn(page, `/item/${LINK}`);
    await openOriginal(page);
    await expect(gone(page, LINK)).toHaveCount(1);
    await expect(pictures(page, LINK)).toHaveCount(2);
    expect(await ids(pictures(page, LINK))).toEqual(["as_made_up_1", "as_made_up_2"]);
    expect(await widths(pictures(page, LINK))).toEqual([480, 300]);
    await expect(page.locator(".said.bad")).toHaveCount(0);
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
    await expect(original(page, LINK).locator(".original-body")).toBeVisible();
    await expect(original(page, LINK).getByTestId("item-pictures")).toHaveCount(0);
  });
});
