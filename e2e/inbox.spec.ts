import { expect, test } from "@playwright/test";
import { FAKE, credentialOf, reset, saidSentence, saveControl, signIn, state, openInbox, wide } from "./helpers";

test.beforeEach(async ({ request }) => reset(request));

test("W6: paste a link or text, one action saves, one sentence back: what was saved, and none of its words (web#283, at every width since web#285)", async ({ page, request }) => {
  await signIn(page);
  const box = page.locator(".inbox-box");
  const url = `https://example.com/articles/leases-${Date.now()}`;
  await openInbox(page);
  await box.fill(url);
  await page.getByTestId("inbox-save").click();
  // The notice says what was saved and none of its words: a link by its host alone (web#283).
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  // The box shuts when what was in it is saved, and is empty when it is opened again.
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await openInbox(page);
  await expect(box).toHaveValue("");
  if (FAKE) expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });

  // The same link again is swallowed, and said so.
  await openInbox(page);
  await box.fill(url);
  await page.getByTestId("inbox-save").click();
  await expect(saidSentence(page)).toHaveText("这个之前已经存过了。");

  await openInbox(page);
  await box.fill("今天读到一句话：一份活同时只归一个人。");
  await box.press("ControlOrMeta+Enter");
  // A text is named by its length: these are 19 characters.
  await expect(saidSentence(page)).toHaveText("已存入：一段文字（19 字）");
  if (FAKE) expect((await state(request)).last_saved).toMatchObject({ kind: "text", text: "今天读到一句话：一份活同时只归一个人。" });
});

test("W6: content that looks like a password asks first", async ({ page, request }) => {
  test.skip(!FAKE, "counts items through the fake");
  await signIn(page);
  const before = (await state(request)).counts.items;
  const box = page.locator(".inbox-box");
  await openInbox(page);
  await box.fill("pass" + "word = " + "made-up-Example-1"); // a made-up look-alike
  await page.getByTestId("inbox-save").click();
  const ask = page.locator(".inbox-ask");
  await expect(ask).toContainText("这段内容看起来像密码或凭据，还要存入吗？");
  expect((await state(request)).counts.items).toBe(before);
  await ask.getByRole("button", { name: "不存入" }).click();
  await expect(page.locator(".said")).toHaveText("没存入。");
  expect((await state(request)).counts.items).toBe(before);

  await openInbox(page);
  await box.fill("sk-" + "abcdefghij".repeat(3)); // a made-up look-alike
  await page.getByTestId("inbox-save").click();
  await openInbox(page);
  await page.locator(".inbox-ask").getByRole("button", { name: "存入", exact: true }).click();
  // The notice names the text by its length, 33 characters, and shows none of it (web#283).
  await expect(saidSentence(page)).toHaveText("已存入：一段文字（33 字）");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("W6: a dropped image is compressed to WebP at 1600 px, hashed and uploaded", async ({ page, request }) => {
  await signIn(page);
  // What takes a drop is on the page with the control that saves (on a phone it is the bottom row's, web#283).
  await expect(saveControl(page)).toBeVisible();
  // A made-up 3000 x 2000 picture, dropped on the inbox as a PNG file.
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 2000;
    const g = canvas.getContext("2d")!;
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `hsl(${i * 6}, 60%, ${30 + (i % 5) * 10}%)`;
      g.fillRect((i % 10) * 300, Math.floor(i / 10) * 334, 300, 334);
    }
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "diagram.png", { type: "image/png" }));
    document.querySelector(".inbox")!.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await openInbox(page);
  await expect(page.locator(".inbox-files li")).toContainText("diagram.png");
  await page.getByTestId("inbox-save").click();
  await expect(saidSentence(page)).toHaveText("已存入：一张图片");

  if (FAKE) {
    const s = await state(request);
    expect(s.last_saved).toMatchObject({ kind: "image", asset_content_type: "image/webp" });
    expect(s.last_saved.asset_bytes).toBeGreaterThan(100);
    expect(s.last_saved.asset_bytes).toBeLessThan(3145728);
  }
  // Read it back through the contract and measure it.
  const cred = await credentialOf(page);
  const auth = { Authorization: `Bearer ${cred}` };
  const items = (await (await request.get("/v1/items?state=today&limit=100", { headers: auth })).json()).items as { id: string; kind: string; created_at: string }[];
  const image = items.filter((i) => i.kind === "image").sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
  const detail = await (await request.get(`/v1/items/${image.id}`, { headers: auth })).json();
  const asset = await (await request.get(`/v1/assets/${detail.asset_id}`, { headers: auth })).json();
  expect(asset.content_type).toBe("image/webp");
  const size = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, asset.download_url);
  expect(size).toEqual([1600, 1067]);

  // The same bytes again: nothing is uploaded twice.
  if (FAKE) expect((await state(request)).counts.assets).toBe(1);
});

test("W6: an image pasted from the clipboard is taken too", async ({ page }) => {
  await signIn(page);
  await openInbox(page);
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 30;
    canvas.getContext("2d")!.fillRect(0, 0, 20, 20);
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "image.png", { type: "image/png" }));
    document.querySelector(".inbox-box")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator(".inbox-files li")).toHaveCount(1);
  await page.getByTestId("inbox-save").click();
  await expect(saidSentence(page)).toHaveText("已存入：一张图片");
});

// ---------------------------------------------------------------- the "+" of the row at the foot, on a wide screen
// Every width has the one row at its foot since web#285, and its "+" is the phone's (web#283): what that "+" does is
// held case by case in e2e/web-283.spec.ts, on the phone project. These two hold it where the row stands at the foot
// of the list's column: the same press, the same sentences, and the notice at the foot of the column beside the list.
const CLIPBOARD = ["clipboard-read", "clipboard-write"];
const clip = (page: import("@playwright/test").Page, text: string) => page.evaluate((v) => navigator.clipboard.writeText(v), text);

test("the + of the row saves what is on the clipboard in one press; beside a list the notice is at the foot of the column, with Undo and Write something, and the box stays shut", async ({ page, request, context, isMobile }) => {
  test.skip(isMobile, "a phone's + is held in e2e/web-283.spec.ts");
  await context.grantPermissions(CLIPBOARD);
  await signIn(page);
  await expect(page.locator(".savebar")).toHaveCount(0);
  await expect(page.getByTestId("inbox-paste")).toHaveCount(0);
  const url = `https://example.com/from-clipboard-${Date.now()}`;
  await clip(page, url);
  await page.getByTestId("dock-plus").click();
  const said = page.locator(".said");
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  await expect(page.getByTestId("said-undo")).toBeVisible();
  await expect(page.getByTestId("said-write")).toBeVisible();
  if (FAKE) expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  // Beside a list the notice is not at the top: it stands at the foot of the column beside the list, above that
  // column's row of buttons. The column goes over to the item that was just saved, and the notice is taken off the
  // page and drawn again with it, more than once within a fraction of a second. Asked where it is in between, there
  // is no notice to measure. So it is asked until there is one (web#326).
  const vh = page.viewportSize()!.height;
  const top = async () => (await said.boundingBox())?.y ?? NaN;
  expect(wide(page)).toBe(true);
  await expect(said).toHaveAttribute("data-at", "panel");
  await expect(page.getByTestId("panel").locator(".said")).toHaveCount(1);
  await expect.poll(top).toBeGreaterThan(vh / 2);
  // The "+" is in the lower half of the screen, inside the list's column, and a finger's size.
  const plus = (await page.getByTestId("dock-plus").boundingBox())!;
  const list = (await page.getByTestId("split-list").boundingBox())!;
  expect(plus.y).toBeGreaterThan(vh / 2);
  expect(plus.x + plus.width).toBeLessThanOrEqual(list.x + list.width);
  expect(plus.height).toBeGreaterThanOrEqual(44);
});

test("the + of the row asks before it saves what looks like a password, and says so when the clipboard holds nothing, with the way to write", async ({ page, context, isMobile }) => {
  test.skip(!FAKE, "counts items through the fake");
  test.skip(isMobile, "a phone's + is held in e2e/web-283.spec.ts");
  await context.grantPermissions(CLIPBOARD);
  await signIn(page);
  await clip(page, "sk-" + "abcdefghij".repeat(3)); // a made-up look-alike
  await page.getByTestId("dock-plus").click();
  // Nothing was sent: the box opened with the question and the text still there.
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(page.locator(".inbox-ask")).toContainText("这段内容看起来像密码或凭据，还要存入吗？");
  await expect(page.locator(".inbox-box")).toHaveValue("sk-" + "abcdefghij".repeat(3));
  await page.locator(".inbox-ask").getByRole("button", { name: "不存入" }).click();
  await expect(page.locator(".said")).toHaveText("没存入。");

  // Nothing on the clipboard: one sentence, not red, and the box is not opened unasked; "Write something" opens it.
  await clip(page, "");
  await page.getByTestId("dock-plus").click();
  await expect(saidSentence(page)).toHaveText("剪贴板里没有能存的东西。");
  await expect(page.locator(".said.bad")).toHaveCount(0);
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await page.getByTestId("said-write").click();
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(page.locator(".inbox-box")).toBeFocused();
});

test("the box opens from the row's +: a popover beside it on a wide screen, a layer that comes down from the top on a phone (web#280); Escape shuts it and the + has the focus again", async ({ page, isMobile }) => {
  await signIn(page);
  // The box is reached from the row's "+", the way `openInbox` goes (web#283; every width since web#285), and that
  // button is the one the focus comes back to.
  const opener = saveControl(page);
  const open = () => openInbox(page);
  await open();
  const sheet = page.getByTestId("inbox-sheet");
  await expect(sheet).toBeVisible();
  // It was opened by the press, and only then does it take the keyboard (B5).
  await expect(page.locator(".inbox-box")).toBeFocused();
  // It slides or grows into place: measure it when it has stopped.
  let box = (await sheet.boundingBox())!;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(60);
    const next = (await sheet.boundingBox())!;
    const still = next.x === box.x && next.y === box.y && next.width === box.width && next.height === box.height;
    box = next;
    if (still) break;
  }
  const vp = page.viewportSize()!;
  if (isMobile) {
    // 8px clear of the screen's left, right and top; in the upper part of the screen, the foot of the page free.
    expect(Math.round(box.x)).toBe(8);
    expect(Math.round(box.width)).toBe(vp.width - 16);
    expect(Math.round(box.y)).toBe(8);
    expect(box.y + box.height).toBeLessThan(vp.height / 2);
  } else {
    const o = (await opener.boundingBox())!;
    // Beside the button: just above it, and its middle over the button's middle (as far as the window lets it).
    expect(box.y + box.height).toBeLessThanOrEqual(o.y);
    expect(box.y + box.height).toBeGreaterThan(o.y - 40);
    expect(Math.abs(box.x + box.width / 2 - (o.x + o.width / 2))).toBeLessThan(box.width / 2);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();
  // Pressing outside shuts it as well.
  await open();
  await expect(sheet).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(sheet).toHaveCount(0);
});

test("Escape pressed the moment the box is on the page shuts it (web#330)", async ({ page }) => {
  await signIn(page);
  // The box is opened by "Write something" on the notice that the row's "+" raises over an empty clipboard (a
  // stand-in, as in `openInbox`), and the "+" is the one the focus comes back to (web#283; every width since web#285).
  const opener = saveControl(page);
  const sheet = page.getByTestId("inbox-sheet");
  await expect(opener).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { standIn: true, read: async () => [], readText: async () => "" } }));
  expect(await page.evaluate(() => (navigator.clipboard as unknown as { standIn?: boolean }).standIn)).toBe(true);
  await opener.click();
  const press = page.getByTestId("said-write");
  await expect(press).toBeVisible();
  // One Escape, from inside the page, as soon as the box is there: sooner than a frame, sooner than any hand.
  await page.evaluate(() => {
    new MutationObserver((_, watch) => {
      if (!document.querySelector('[data-testid="inbox-sheet"]')) return;
      watch.disconnect();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      (window as unknown as { web330: boolean }).web330 = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await press.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { web330?: boolean }).web330 === true)).toBe(true);
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();
  // The same way in opens it again, and it takes the keyboard.
  await openInbox(page);
  await expect(sheet).toBeVisible();
  await expect(page.locator(".inbox-box")).toBeFocused();
});

test("nothing opens by itself: Today loads with the box shut and the keyboard not taken", async ({ page }) => {
  await signIn(page);
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await expect(page.locator("textarea:focus")).toHaveCount(0);
});
