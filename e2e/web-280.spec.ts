// web#280, the rules of what comes over the page on a phone:
// - what is typed into (the box that saves; the form that pastes a result back) is a layer that comes down from the top
//   and stays in the upper part of the screen: the keyboard comes up under it and the page behind does not move;
// - what is not typed into (a confirmation, details, a choice) is a card that comes up from the bottom, its handle on
//   top and its title in the middle;
// - a notice slides down from the top; where it stands is the component's to say (`at`), for the two-column desktop;
// - each comes in over 240ms; with "reduce motion" on each fades in over 160ms and nothing slides.
// The keyboard is stood in for by a visual viewport as short as the screen above it (360×600, the keyboard's top at
// 310, as drawn). Chromium, not a phone in the hand: the line is held to on the test phones by typing.
// Since web#283 a phone has no small button that opens the box: it is reached from the bottom row, the way
// `openInbox` goes (the "+", then "写一段" in the notice it gives when it finds nothing to save).
import { expect, test, type Page } from "@playwright/test";
import { FAKE, allAnswered, openInbox, reset, saveControl, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

/** The visible part of the screen is `height` high from now on, as with a keyboard up: what the page goes by. */
const keyboardUp = (page: Page, height: number) =>
  page.evaluate((h) => {
    const fake = Object.assign(new EventTarget(), { width: window.innerWidth, height: h, offsetLeft: 0, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: fake });
  }, height);
/** How an element came in: the animation's name and how long it takes. */
const cameIn = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const s = getComputedStyle(el);
    return `${s.animationName} ${s.animationDuration}`;
  });
const settled = async (page: Page, selector: string) => {
  await page.locator(selector).first().evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return (await page.locator(selector).first().boundingBox())!;
};

test.describe("on a phone, 360×600", () => {
  test.use({ viewport: { width: 360, height: 600 } });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));

  test("the box that saves comes down from the top: with the keyboard up (its top at 310) the box and the button that saves are whole above it, the layer ends above it, and the page behind has not moved", async ({ page }) => {
    await signIn(page);
    // The page is whole before it is moved and measured: the list is drawn and whatever stands under the title has
    // answered. Measured sooner, it was a page with no list yet, too short to be moved 240 down, and the list that
    // came afterwards made it longer (web#326).
    await expect(page.locator("li.today-row").first()).toBeVisible();
    await allAnswered(page);
    await page.evaluate(() => window.scrollTo(0, 240));
    const before = await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight]);
    expect(before[0]).toBe(240);
    await keyboardUp(page, 310);
    await openInbox(page);
    await expect(page.locator(".inbox-box")).toBeFocused();
    const layer = await settled(page, '[data-testid="inbox-sheet"]');
    // 8px clear of the top and both sides; it ends above the keyboard.
    expect([Math.round(layer.x), Math.round(layer.y), Math.round(layer.width)]).toEqual([8, 8, 344]);
    expect(layer.y + layer.height).toBeLessThanOrEqual(310);
    for (const part of [page.locator(".inbox-box"), page.getByTestId("inbox-save"), page.getByTestId("inbox-pick"), page.getByTestId("inbox-sheet").getByRole("button", { name: "关闭" })]) {
      const b = (await part.boundingBox())!;
      expect(b.y).toBeGreaterThanOrEqual(8);
      expect(b.y + b.height).toBeLessThanOrEqual(310);
    }
    // Something typed: the button that saves is still above the keyboard, and takes a press there.
    await page.locator(".inbox-box").fill("一段要存的话");
    const save = (await page.getByTestId("inbox-save").boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(310);
    expect(save.height).toBeGreaterThanOrEqual(44);
    // The page behind is where it was, and as long as it was.
    expect(await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight])).toEqual(before);
    // Its handle is at its foot, under the buttons; the title is at the left and "close" at the right of its head.
    const handle = (await page.getByTestId("inbox-sheet").locator(".sheet-handle").boundingBox())!;
    expect(handle.y).toBeGreaterThanOrEqual(save.y + save.height);
    // The layer is headed "写一段", and that is its name for a screen reader.
    await expect(page.getByTestId("inbox-sheet").locator("h2")).toHaveText("写一段");
    await expect(page.getByRole("dialog", { name: "写一段" })).toBeVisible();
    const title = (await page.getByTestId("inbox-sheet").locator("h2").boundingBox())!;
    const close = (await page.getByTestId("inbox-sheet").getByRole("button", { name: "关闭" }).boundingBox())!;
    expect(title.x).toBeLessThan(60);
    expect(close.x + close.width).toBeGreaterThan(300);
    expect(close.height).toBeGreaterThanOrEqual(44);
    await page.getByTestId("inbox-save").click();
    await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
    await expect(page.locator(".said")).toBeVisible();
  });

  test("more in the box than the screen above the keyboard holds (files, a refusal): the layer is no higher than that part, what does not fit scrolls inside it, and the button that saves is reached there", async ({ page }) => {
    await signIn(page);
    await keyboardUp(page, 310);
    await openInbox(page);
    await page.getByTestId("inbox-file").setInputFiles(Array.from({ length: 6 }, (_, n) => ({ name: `笔记-${n}.txt`, mimeType: "text/plain", buffer: Buffer.from(`n${n}`) })));
    const layer = await settled(page, '[data-testid="inbox-sheet"]');
    expect(layer.y + layer.height).toBeLessThanOrEqual(310);
    expect(await page.getByTestId("inbox-sheet").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await page.getByTestId("inbox-save").scrollIntoViewIfNeeded();
    const save = (await page.getByTestId("inbox-save").boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(310);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("a notice said before the layer was opened does not lie over its head: it goes when the layer comes down", async ({ page }) => {
    await signIn(page);
    await openInbox(page);
    await page.locator(".inbox-box").fill("先存一条");
    await page.getByTestId("inbox-save").click();
    await expect(page.locator(".said")).toBeVisible();
    await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
    await openInbox(page);
    await expect(page.getByTestId("inbox-sheet")).toBeVisible();
    await expect(page.locator(".said")).toHaveCount(0);
  });

  test("a card that is not typed into comes up from the bottom: 8px clear of the screen's edges, four round corners, its handle on top and its title in the middle; the handle pressed closes it", async ({ page }) => {
    // The card is the one with the opening line for another assistant, opened from a queue entry's own page since
    // web#286 (it was the queue's "Start a deep dive"; a card of the queue has nothing to press).
    await signIn(page, "/notes/queue?read=it_queued");
    const opener = page.getByTestId("entry-elsewhere");
    await opener.click();
    const card = page.getByRole("dialog");
    await expect(card).toBeVisible();
    const box = await settled(page, ".sheet");
    expect([Math.round(box.x), Math.round(box.width)]).toEqual([8, 344]);
    expect(Math.round(600 - (box.y + box.height))).toBe(8);
    expect(await card.evaluate((el) => getComputedStyle(el).borderRadius)).toBe("28px");
    const handle = (await page.getByTestId("sheet-handle").boundingBox())!;
    const title = (await card.locator("h2").boundingBox())!;
    expect(handle.y).toBeLessThan(title.y);
    expect(handle.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(title.x + title.width / 2 - 180)).toBeLessThanOrEqual(1);
    // One way to close is drawn, and it is called "close".
    await expect(card.getByRole("button", { name: "关闭" })).toHaveCount(1);
    await card.getByRole("button", { name: "关闭" }).click();
    await expect(card).toHaveCount(0);
    // Pressed outside, it closes too.
    await opener.click();
    await expect(card).toBeVisible();
    await settled(page, ".sheet");
    await page.mouse.click(180, 4);
    await expect(card).toHaveCount(0);
  });

  test("a form is typed into: it comes down from the top like the box that saves, no higher than the screen above the keyboard, with its handle at its foot", async ({ page }) => {
    // The form is opened from the entry's own page since web#286 (a card of the queue has nothing to press).
    await signIn(page, "/notes/queue?read=d2_q1");
    await keyboardUp(page, 310);
    await page.getByRole("button", { name: "把结果贴回来" }).first().click();
    const form = page.getByRole("dialog");
    await expect(form).toBeVisible();
    const box = await settled(page, ".sheet.toplayer");
    expect([Math.round(box.x), Math.round(box.y), Math.round(box.width)]).toEqual([8, 8, 344]);
    expect(box.y + box.height).toBeLessThanOrEqual(310);
    await expect(page.getByTestId("sheet-handle")).toHaveCount(0);
    await expect(form.getByRole("button", { name: "关闭" })).toBeVisible();
    // The field that is typed into is brought above the keyboard inside the layer, and the page stays.
    const at = await page.evaluate(() => window.scrollY);
    await form.locator("textarea").focus();
    await form.locator("textarea").scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBe(at);
  });

  test("each comes in over 260ms from its own edge: the layer and a notice down, the card up; with “reduce motion” on, each fades in over 120ms", async ({ page }) => {
    await signIn(page);
    for (const reduce of [false, true]) {
      await page.emulateMedia({ reducedMotion: reduce ? "reduce" : "no-preference" });
      await page.goto("/");
      await expect(saveControl(page)).toBeVisible();
      await openInbox(page);
      expect(await cameIn(page, '[data-testid="inbox-sheet"]')).toBe(reduce ? "ke-fade 0.12s" : "ke-drop 0.26s");
      await page.locator(".inbox-box").fill(`动效 ${reduce}`);
      await page.getByTestId("inbox-save").click();
      await expect(page.locator(".said")).toBeVisible();
      // A notice comes down as the layer does, cut where its place begins so that it does not cross the row it stands under (web#328).
      expect(await cameIn(page, ".said")).toBe(reduce ? "ke-fade 0.12s" : "ke-drop-under 0.26s");
      await page.goto("/notes/queue?read=it_queued");
      await page.getByTestId("entry-elsewhere").click();
      expect(await cameIn(page, ".sheet")).toBe(reduce ? "ke-fade 0.12s" : "ke-rise 0.26s");
    }
  });

  test("a notice is at the top, as wide as the screen allows; one that says something went wrong has a red “!” before red words, and the frame every notice has", async ({ page, request }) => {
    await signIn(page, "/assistants/rules");
    await page.locator("textarea").fill("先改一处。");
    await request.post("/__test/fail-next", { data: { method: "PATCH", path: "^/v1/settings$" } });
    await page.getByRole("button", { name: "保存" }).click();
    const notice = page.locator(".said.bad");
    await expect(notice).toBeVisible();
    const box = await settled(page, ".said");
    expect([Math.round(box.x), Math.round(box.y), Math.round(box.width)]).toEqual([8, 8, 344]);
    const look = await notice.evaluate((el) => {
      const s = getComputedStyle(el), b = getComputedStyle(el, "::before"), plain = document.createElement("div");
      plain.className = "said";
      plain.style.animation = "none";
      document.body.appendChild(plain);
      const frame = getComputedStyle(plain).borderTopColor;
      plain.remove();
      return { bang: b.content, bangFill: b.backgroundColor, words: s.color, frame: s.borderTopColor, plainFrame: frame, radius: s.borderRadius };
    });
    expect(look.bang).toBe('"!"');
    expect(look.bangFill).toBe(look.words);
    expect(look.frame).toBe(look.plainFrame);
    expect(look.radius).toBe("14px");
    // The "!" is drawn, not said: the notice's words are the sentence alone.
    await expect(notice).toHaveText("出错了，请稍后再试。");
  });
});

test("where a notice stands is the component's to say: one marked for the panel stands in the page, as wide as what is around it, and fades in over 160ms without sliding", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await signIn(page);
  const look = await page.evaluate(() => {
    const host = document.createElement("div");
    host.style.width = "480px";
    const notice = document.createElement("div");
    notice.className = "said";
    notice.dataset.at = "panel";
    notice.innerHTML = '<span>已存入。</span><button class="link" type="button">撤销</button>';
    host.appendChild(notice);
    document.body.appendChild(host);
    const s = getComputedStyle(notice), words = notice.querySelector("span")!.getBoundingClientRect(), undo = notice.querySelector("button")!.getBoundingClientRect(), all = notice.getBoundingClientRect();
    const out = { position: s.position, width: all.width, came: `${s.animationName} ${s.animationDuration}`, wordsLeft: words.left - all.left < 40, undoRight: all.right - undo.right < 40, oneLine: Math.abs(words.top + words.height / 2 - (undo.top + undo.height / 2)) < 2 };
    host.remove();
    return out;
  });
  expect(look).toEqual({ position: "static", width: 480, came: "ke-fade 0.16s", wordsLeft: true, undoRight: true, oneLine: true });
});

test("on a wide screen a dialog is in the middle with “close” in words at its head, and no handle", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a wide screen");
  await signIn(page, "/notes/queue?item=none");
  await page.goto("/notes/queue?read=d2_q1");
  const paste = page.getByRole("button", { name: "把结果贴回来" }).first();
  await paste.click();
  const form = page.getByRole("dialog");
  await expect(form).toBeVisible();
  const box = (await form.boundingBox())!, vp = page.viewportSize()!;
  expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThanOrEqual(1);
  await expect(form.locator(".sheet-handle")).toBeHidden();
  await form.getByRole("button", { name: "关闭" }).click();
  await expect(form).toHaveCount(0);
});
