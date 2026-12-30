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

// ---------------------------------------------------------------- the "+" of the row at the foot, wider than a phone
// Every width has the one row at its foot since web#285. What its "+" does on a phone is held case by case in
// e2e/web-283.spec.ts, on the phone project. From 761 to 1023 px it does the same (the first case below). From
// 1024 px, told by the width alone, a press opens the box and reads nothing: whoever is at a keyboard pastes with it,
// and only the box's first button, "Save from clipboard", reads the clipboard.
const CLIPBOARD = ["clipboard-read", "clipboard-write"];
type P = import("@playwright/test").Page;
const clip = (page: P, text: string) => page.evaluate((v) => navigator.clipboard.writeText(v), text);
/** Counts every time the page asks the browser for the clipboard, from now on. */
const countReads = (page: P) =>
  page.evaluate(() => {
    const w = window as unknown as { reads: number };
    w.reads = 0;
    const c = navigator.clipboard;
    const read = c.read.bind(c), readText = c.readText.bind(c);
    Object.defineProperty(c, "read", { configurable: true, value: () => (w.reads++, read()) });
    Object.defineProperty(c, "readText", { configurable: true, value: () => (w.reads++, readText()) });
  });
const reads = (page: P) => page.evaluate(() => (window as unknown as { reads: number }).reads);

test("761 to 1023 px: the + of the row saves what is on the clipboard in one press, as on a phone, and the box stays shut", async ({ page, request, context, isMobile }) => {
  test.skip(isMobile, "a phone's + is held in e2e/web-283.spec.ts");
  await context.grantPermissions(CLIPBOARD);
  await page.setViewportSize({ width: 1000, height: 800 });
  await signIn(page);
  await expect(page.getByTestId("dock-plus")).toHaveAccessibleName("从剪贴板存入。想自己写，按住。");
  const url = `https://example.com/from-clipboard-${Date.now()}`;
  await clip(page, url);
  await page.getByTestId("dock-plus").click();
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  await expect(page.getByTestId("said-undo")).toBeVisible();
  await expect(page.getByTestId("said-write")).toBeVisible();
  if (FAKE) expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  // The box, when it is asked for, has no "Save from clipboard" here: the "+" is that.
  await page.getByTestId("said-write").click();
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(page.getByTestId("inbox-clipboard")).toHaveCount(0);
});

for (const [width, height] of [[1024, 768], [1280, 860]] as const) {
  test(`${width} px: a press on the + opens the box beside it with the keyboard in it and reads nothing; what is pasted with the keyboard is saved by Save`, async ({ page, request, context, isMobile }) => {
    test.skip(isMobile, "a desktop, told by its width");
    await context.grantPermissions(CLIPBOARD);
    await page.setViewportSize({ width, height });
    await signIn(page);
    const plus = page.getByTestId("dock-plus");
    await expect(plus).toHaveAccessibleName("存入链接、文字或文件");
    await expect(plus).toHaveAttribute("title", "存入链接、文字或文件");
    const before = FAKE ? (await state(request)).counts.items : 0;
    const url = `https://example.com/pasted-${Date.now()}`;
    await clip(page, url);
    await countReads(page);
    await plus.click();
    const sheet = page.getByTestId("inbox-sheet");
    await expect(sheet).toBeVisible();
    await expect(page.locator(".inbox-box")).toBeFocused();
    await expect(page.locator(".inbox-box")).toHaveValue("");
    // The box's buttons, in their order: the one that reads the clipboard first.
    await expect(sheet.locator(".inbox-actions button")).toHaveText(["从剪贴板存入", "选择文件", "存入"]);
    // Nothing was read, nothing was said and nothing was saved.
    await page.waitForTimeout(400);
    expect(await reads(page)).toBe(0);
    expect(await page.locator(".said").count()).toBe(0);
    if (FAKE) expect((await state(request)).counts.items).toBe(before);
    // Beside the "+": just above it.
    const o = (await plus.boundingBox())!;
    await expect.poll(async () => { const b = (await sheet.boundingBox())!; return b.y + b.height <= o.y && b.y + b.height > o.y - 40; }).toBe(true);
    // The keyboard's paste goes into the box, and still the page has asked for nothing.
    await page.keyboard.press("ControlOrMeta+V");
    await expect(page.locator(".inbox-box")).toHaveValue(url);
    expect(await reads(page)).toBe(0);
    // With something in the box, Save is what sends it: "Save from clipboard" is not offered.
    await expect(page.getByTestId("inbox-clipboard")).toBeDisabled();
    await page.getByTestId("inbox-save").click();
    await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
    await expect(page.getByTestId("said-undo")).toBeVisible();
    await expect(page.getByTestId("said-write")).toBeVisible();
    await expect(sheet).toHaveCount(0);
    if (FAKE) expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });
  });
}

test("1024 px, in English: the box's three buttons are whole inside the box, none cut by its edge", async ({ page, request, isMobile }) => {
  test.skip(!FAKE, "the account's language is set through the fake");
  test.skip(isMobile, "a desktop, told by its width");
  await reset(request, { account_lang: "en" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await signIn(page);
  await expect(page.getByTestId("dock-plus")).toHaveAccessibleName("Save a link, text or a file");
  await page.getByTestId("dock-plus").click();
  const sheet = page.getByTestId("inbox-sheet");
  await expect(sheet.locator(".inbox-actions button")).toHaveText(["Save from clipboard", "Choose files", "Save"]);
  const edges = await sheet.evaluate((el) => {
    const s = el.getBoundingClientRect();
    return [...el.querySelectorAll(".inbox-actions button")].map((b) => {
      const r = b.getBoundingClientRect();
      return { inside: r.left >= s.left && r.right <= s.right && r.bottom <= s.bottom, cut: b.scrollWidth > b.clientWidth };
    });
  });
  expect(edges).toEqual([{ inside: true, cut: false }, { inside: true, cut: false }, { inside: true, cut: false }]);
});

test("1280 px: the mouse's other button on the + and a held press open the same box, and read nothing", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "a desktop, told by its width");
  await context.grantPermissions(CLIPBOARD);
  await signIn(page);
  const plus = page.getByTestId("dock-plus");
  const sheet = page.getByTestId("inbox-sheet");
  await clip(page, "https://example.com/not-read");
  await countReads(page);
  await plus.click({ button: "right" });
  await expect(sheet).toBeVisible();
  await expect(page.locator(".inbox-box")).toBeFocused();
  await expect(page.getByTestId("inbox-clipboard")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  // Held for longer than half a second.
  const o = (await plus.boundingBox())!;
  await page.mouse.move(o.x + o.width / 2, o.y + o.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(sheet).toBeVisible();
  await expect(page.locator(".inbox-box")).toBeFocused();
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();
  expect(await reads(page)).toBe(0);
  expect(await page.locator(".said").count()).toBe(0);
});

test("1280 px: Save from clipboard, in the box, reads the clipboard and saves it; beside a list the notice is at the foot of the column, with Undo and Write something", async ({ page, request, context, isMobile }) => {
  test.skip(isMobile, "a desktop, told by its width");
  await context.grantPermissions(CLIPBOARD);
  await signIn(page);
  await expect(page.locator(".savebar")).toHaveCount(0);
  await expect(page.getByTestId("inbox-paste")).toHaveCount(0);
  const url = `https://example.com/from-clipboard-${Date.now()}`;
  await clip(page, url);
  await page.getByTestId("dock-plus").click();
  await page.getByTestId("inbox-clipboard").click();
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
  // The "+" pressed for the next save: the sentence about this one goes, and the box says nothing yet.
  await page.getByTestId("dock-plus").click();
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(said).toHaveCount(0);
  await expect(page.locator(".inbox-result")).toHaveText("");
});

test("1280 px: Undo on the notice of a save from the box's Save from clipboard deletes what it saved", async ({ page, request, context, isMobile }) => {
  test.skip(!FAKE, "counts items through the fake");
  test.skip(isMobile, "a desktop, told by its width");
  await context.grantPermissions(CLIPBOARD);
  await signIn(page);
  await clip(page, `https://example.com/undone-${Date.now()}`);
  const before = (await state(request)).counts.items;
  await page.getByTestId("dock-plus").click();
  await page.getByTestId("inbox-clipboard").click();
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  expect((await state(request)).counts.items).toBe(before + 1);
  await page.getByTestId("said-undo").click();
  await expect.poll(async () => (await state(request)).counts.items).toBe(before);
});

test("1280 px: Save from clipboard asks before it saves what looks like a password, and says in the box when the clipboard holds nothing", async ({ page, request, context, isMobile }) => {
  test.skip(!FAKE, "counts items through the fake");
  test.skip(isMobile, "a desktop, told by its width");
  await context.grantPermissions(CLIPBOARD);
  await signIn(page);
  const before = (await state(request)).counts.items;
  await clip(page, "sk-" + "abcdefghij".repeat(3)); // a made-up look-alike
  await page.getByTestId("dock-plus").click();
  await page.getByTestId("inbox-clipboard").click();
  // Nothing was sent: the box has the question and the text.
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(page.locator(".inbox-ask")).toContainText("这段内容看起来像密码或凭据，还要存入吗？");
  await expect(page.locator(".inbox-box")).toHaveValue("sk-" + "abcdefghij".repeat(3));
  await page.locator(".inbox-ask").getByRole("button", { name: "不存入" }).click();
  await expect(page.locator(".said")).toHaveText("没存入。");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);

  // Nothing on the clipboard: one sentence in the box, where the way to write already is; no notice, and the box stays.
  await clip(page, "");
  await page.getByTestId("dock-plus").click();
  await expect(page.locator(".said")).toHaveCount(0);
  await page.getByTestId("inbox-clipboard").click();
  await expect(page.locator(".inbox-result")).toHaveText("剪贴板里没有文字，也没有图片。");
  // Not red: nothing was done wrong. The colour of the box's other explanations.
  await expect(page.locator(".inbox-result")).toHaveClass("inbox-result quiet");
  expect(await page.locator(".said").count()).toBe(0);
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(page.locator(".inbox-box")).toBeFocused();
  // Typing takes the sentence away, and what is typed is saved by Save.
  await page.locator(".inbox-box").fill("自己写的一句。");
  await expect(page.locator(".inbox-result")).toHaveText("");
  await page.getByTestId("inbox-save").click();
  await expect(saidSentence(page)).toHaveText("已存入：一段文字（7 字）");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("1280 px: a read asked for in the box that has not answered is let go when the box is shut or written in: nothing is saved later", async ({ page, request, isMobile }) => {
  test.skip(!FAKE, "counts items through the fake");
  test.skip(isMobile, "a desktop, told by its width");
  // The clipboard answers only when the case says so (a browser's own question about the clipboard may wait for ever).
  await page.addInitScript(() => {
    const w = window as unknown as { answer: ((text: string) => void)[] };
    w.answer = [];
    const give = (text: string) => [{ types: ["text/plain"], getType: async () => new Blob([text], { type: "text/plain" }) }];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: () => new Promise((done) => w.answer.push((text) => done(give(text)))), readText: async () => "" } });
  });
  await signIn(page);
  const before = (await state(request)).counts.items;
  const sheet = page.getByTestId("inbox-sheet");
  const fromClipboard = page.getByTestId("inbox-clipboard");
  // Shut while it waits.
  await page.getByTestId("dock-plus").click();
  await fromClipboard.click();
  await expect(fromClipboard).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { answer: ((text: string) => void)[] }).answer[0]("https://example.com/late-one"));
  // Written in while it waits.
  await page.getByTestId("dock-plus").click();
  await fromClipboard.click();
  await expect(fromClipboard).toHaveAttribute("aria-busy", "true");
  await page.locator(".inbox-box").fill("我自己写的");
  await expect(fromClipboard).not.toHaveAttribute("aria-busy", "true");
  await page.evaluate(() => (window as unknown as { answer: ((text: string) => void)[] }).answer[1]("https://example.com/late-two"));
  await page.waitForTimeout(500);
  await expect(page.locator(".inbox-box")).toHaveValue("我自己写的");
  expect(await page.locator(".said").count()).toBe(0);
  expect((await state(request)).counts.items).toBe(before);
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
  // From 1024 px the press on the "+" is what opens the box; below, "Write something" on the notice is.
  const byPlus = wide(page);
  await signIn(page);
  // The box is opened by "Write something" on the notice that the row's "+" raises over an empty clipboard (a
  // stand-in, as in `openInbox`), and the "+" is the one the focus comes back to (web#283; every width since web#285).
  const opener = saveControl(page);
  const sheet = page.getByTestId("inbox-sheet");
  await expect(opener).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { standIn: true, read: async () => [], readText: async () => "" } }));
  expect(await page.evaluate(() => (navigator.clipboard as unknown as { standIn?: boolean }).standIn)).toBe(true);
  if (!byPlus) await opener.click();
  const press = byPlus ? opener : page.getByTestId("said-write");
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
