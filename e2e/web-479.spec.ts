// web#479: four things an S23 showed on the item's page after web#432 (read by KE local tester, asked by KE v2 用户体验).
//
// 1. The way back at the top ("‹ 今天", 22.40 px high) and the address in "Original" (25.60 px) are pressed in less
//    than 44 px. Now what is pressed is 44 high at the least, and nothing around them has moved.
// 2. The address in "Original" leaves for another site and had no arrow saying so. It has the arrow of "View
//    original" after its words, drawn as the other three pictures are.
// 3. The list a select opens was the system's own, which on an Android phone is dark when the phone is, whatever
//    the page is. Where the browser lets the page draw that list (`appearance: base-select`) the page draws it, in
//    a card's colours; and where the page names its theme, `color-scheme` follows it.
// 4. The actions at the foot of a phone's page float over what is read. What the page brings into view by itself
//    (the keyboard's next stop, `scrollIntoView`) now comes to rest above them; at the end of the page everything
//    is clear of them, as it was. What is scrolled by hand still passes under them: that is what floating is.
//
// Everything here is the fake's own made-up seed.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

/** A size measured on the page is compared within 0.01 px (web#470). */
const SUB = 0.01;
const ITEM = "/item/it_worth";

const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement("i");
    probe.style.color = `var(${n})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, name);

const openOriginalBox = async (page: Page) => {
  const box = page.locator("details.original");
  if ((await box.getAttribute("open")) === null) await box.locator("summary").click();
  await expect(page.getByTestId("original-link")).toBeVisible();
};

/** What is pressed: the element's own box, and whether a press at its upper and lower edge lands on it. */
const pressed = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    const hit = (y: number) => { const at = document.elementFromPoint(r.left + Math.min(10, r.width / 2), y); return !!at && (at === el || el.contains(at)); };
    const words = document.createRange();
    words.selectNodeContents(el);
    return { height: r.height, top: hit(r.top + 1), foot: hit(r.bottom - 1), wordsHeight: words.getBoundingClientRect().height };
  });

test("1: the way back at the top of an item's page and the address in “Original” are pressed in 44 px at the least, and nothing has moved", async ({ page }) => {
  test.skip(wide(page), "the item's own page, as a phone has it");
  await signIn(page, ITEM);
  const back = await pressed(page, ".item-top a.back");
  expect(back.height).toBeGreaterThanOrEqual(44 - SUB);
  expect([back.top, back.foot]).toEqual([true, true]);
  await openOriginalBox(page);
  const address = await pressed(page, '[data-testid="original-link"]');
  expect(address.height).toBeGreaterThanOrEqual(44 - SUB);
  expect([address.top, address.foot]).toEqual([true, true]);
  // The room is taken back around them: the row of the way back is as high as its words, and the address takes
  // no more of the column than a line of its words and what stood between it and its neighbours.
  const room = await page.evaluate(() => {
    const top = document.querySelector(".item-top")!.getBoundingClientRect().height;
    const link = document.querySelector('[data-testid="original-link"]')!;
    const cs = getComputedStyle(link);
    const r = link.getBoundingClientRect();
    return { top, taken: r.height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom) };
  });
  expect(room.top).toBeLessThan(28);
  expect(room.taken).toBeLessThan(28);
});

test("2: the address in “Original” has the arrow that leaves, after its words, drawn as the other pictures are, and is read out as its words alone", async ({ page }) => {
  await signIn(page, ITEM);
  await openOriginalBox(page);
  const drawn = await page.getByTestId("original-link").evaluate((el) => {
    const svg = el.querySelector(":scope > svg.icon");
    if (!svg) return null;
    const words = document.createRange();
    words.selectNode([...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!);
    const a = svg.getBoundingClientRect(), w = words.getBoundingClientRect();
    const other = document.querySelector('.btn svg.icon[data-icon="trash"], .btn svg.icon[data-icon="chat"]')!;
    return { name: svg.getAttribute("data-icon"), hidden: svg.getAttribute("aria-hidden"), size: a.width, after: a.left >= w.right, gap: Math.round((a.left - w.right) * 100) / 100, line: getComputedStyle(svg).strokeWidth, lineOther: getComputedStyle(other).strokeWidth, cap: getComputedStyle(svg).strokeLinecap };
  });
  expect(drawn).toEqual({ name: "out", hidden: "true", size: 16, after: true, gap: 8, line: "1.5px", lineOther: "1.5px", cap: "round" });
  await expect(page.getByTestId("original-link")).toHaveAccessibleName("blog.example.dev");
  await expect(page.getByTestId("original-link")).toHaveAttribute("target", "_blank");
});

// The system's own list cannot be seen from here (a headless browser draws none, and on a phone it is not a part
// of the page at all). What is held is that the page draws the list itself wherever the browser lets it, and in
// which colours; and that the page's theme, where it is named, is the theme of what the browser draws.
for (const system of ["dark", "light"] as const) {
  test(`3: with the system ${system} and the page light, the list a select opens is the page's own, a card's ground and the main colour's words`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await signIn(page, ITEM);
    // The page names its theme: light, whatever the system is.
    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
    expect(await page.evaluate(() => CSS.supports("appearance: base-select"))).toBe(true);
    const select = page.getByTestId("kept-for");
    await select.scrollIntoViewIfNeeded();
    await select.click();
    const list = await select.evaluate((s) => {
      const picker = getComputedStyle(s, "::picker(select)");
      const chosen = s.querySelector("option:checked")!;
      const o = getComputedStyle(chosen), r = chosen.getBoundingClientRect();
      return { own: getComputedStyle(s).appearance, open: s.matches(":open"), ground: picker.backgroundColor, line: picker.borderTopColor, radius: picker.borderTopLeftRadius, words: o.color, row: r.height, shown: r.width > 0, inPage: r.left >= 0 && r.right <= innerWidth };
    });
    expect(list.own).toBe("base-select");
    expect(list.open).toBe(true);
    expect(list.ground).toBe("rgb(255, 255, 255)");
    expect(list.ground).toBe(await token(page, "--ke-card"));
    expect(list.line).toBe(await token(page, "--ke-card-line"));
    expect(list.radius).toBe("14px");
    expect(list.words).toBe("rgb(37, 35, 33)");
    expect(list.row).toBeGreaterThanOrEqual(44 - SUB);
    expect([list.shown, list.inPage]).toEqual([true, true]);
    // A row of it is pressed, and the select has that value.
    await select.locator('option[value="never"]').click();
    await expect(select).toHaveValue("never");
    expect(await select.evaluate((s) => s.matches(":open"))).toBe(false);
  });
}

test("3: with the system dark and the page not naming a theme, the list is dark as the page is; named dark under a light system, the browser's own parts are dark too", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page, ITEM);
  const select = page.getByTestId("kept-for");
  await select.scrollIntoViewIfNeeded();
  await select.click();
  const ground = await select.evaluate((s) => getComputedStyle(s, "::picker(select)").backgroundColor);
  expect(ground).toBe("rgb(41, 39, 37)");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
});

// Drawn by the page, a select lays its words out itself; set to `block` they stood at the top of the box (seen in the
// pictures of PR web#480). A twin of the select, a box of its size with the same words in the middle of its height,
// is drawn over it for a moment, and the rows of the picture the words' ink is in are read from both: the same rows.
test("3: a shut select's words are in the middle of its height", async ({ page }) => {
  await signIn(page, ITEM);
  const select = page.getByTestId("kept-for");
  await select.scrollIntoViewIfNeeded();
  const box = (await select.boundingBox())!;
  // The left part of the box, inside its line: its words, without its arrow or its rounded ends.
  const clip = { x: Math.round(box.x) + 12, y: Math.round(box.y) + 2, width: 60, height: Math.round(box.height) - 4 };
  /** The first and the last row of a picture in which something is much darker or lighter than its first dot, in CSS px. */
  const ink = (png: Buffer) =>
    page.evaluate(async ({ data, high }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, img.width, img.height).data;
      const rows: number[] = [];
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4; if (Math.abs(d[i] - d[0]) > 90) { rows.push(y); break; } }
      const per = img.height / high;
      return rows.length ? { first: rows[0] / per, last: rows[rows.length - 1] / per } : null;
    }, { data: png.toString("base64"), high: clip.height });
  const real = await ink(await page.screenshot({ clip }));
  await select.evaluate((s: HTMLSelectElement) => {
    const cs = getComputedStyle(s), r = s.getBoundingClientRect();
    const twin = document.createElement("div");
    twin.textContent = s.selectedOptions[0].textContent;
    twin.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;box-sizing:border-box;display:flex;align-items:center;white-space:nowrap;z-index:99;padding:0 36px 0 14px;border:1px solid ${cs.borderTopColor};border-radius:${cs.borderTopLeftRadius};background:${cs.backgroundColor};color:${cs.color};font:${cs.font};line-height:${cs.lineHeight}`;
    document.body.append(twin);
  });
  const twin = await ink(await page.screenshot({ clip }));
  expect(real).not.toBeNull();
  expect(twin).not.toBeNull();
  expect(Math.abs(real!.first - twin!.first), `the words begin at row ${real!.first}, a twin's at ${twin!.first}`).toBeLessThanOrEqual(1);
  expect(Math.abs(real!.last - twin!.last), `the words end at row ${real!.last}, a twin's at ${twin!.last}`).toBeLessThanOrEqual(1);
});

test.describe("4: the actions at the foot of a phone's page", () => {
  // The tester's phone: 360 wide, 732 of the page showing.
  test.use({ viewport: { width: 360, height: 732 } });

  /** How far the foot of `selector` is under the top of the actions (0 or less: clear of them), and under the row at the foot. */
  const under = (page: Page, selector: string) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel)!.getBoundingClientRect();
      const bar = document.querySelector(".actionbar")!.getBoundingClientRect();
      const row = document.querySelector("nav.nav")!.getBoundingClientRect();
      return { bar: el.bottom - bar.top, row: el.bottom - row.top, top: el.top, scrolled: scrollY, end: document.documentElement.scrollHeight - innerHeight };
    }, selector);
  const CHAT = '[data-testid="chat-open"]';
  // The last thing on the page over the actions: the row with "Delete".
  const LAST = ".btn.quiet.danger";

  test("4: brought into view by the page (scrollIntoView, the keyboard), “聊聊这一条” and the last row come to rest whole above the actions", async ({ page }) => {
    test.skip(wide(page), "the actions float on a phone's page only");
    await signIn(page, ITEM);
    await expect(page.locator(".actionbar")).toBeVisible();
    for (const selector of [CHAT, LAST]) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: "end" }));
      const at = await under(page, selector);
      expect(at.top, selector).toBeGreaterThanOrEqual(0);
      expect(at.bar, `${selector} under the actions`).toBeLessThanOrEqual(SUB);
      expect(at.row, `${selector} under the row at the foot`).toBeLessThanOrEqual(SUB);
    }
    // The keyboard: from the top, focus goes to the way into the conversation, and the page brings it clear.
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(CHAT).focus();
    const focused = await under(page, CHAT);
    expect(focused.bar).toBeLessThanOrEqual(SUB);
    // The page knows how high the actions are, with the 12 px over them.
    const told = await page.evaluate(() => [parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")), document.querySelector(".actionbar")!.getBoundingClientRect().height]);
    expect(Math.abs(told[0] - (told[1] + 12))).toBeLessThanOrEqual(SUB);
  });

  test("4: at the end of the page the last row and, once it is in view, “聊聊这一条” are whole and clear of the actions", async ({ page }) => {
    test.skip(wide(page), "the actions float on a phone's page only");
    await signIn(page, ITEM);
    await expect(page.locator(".actionbar")).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const last = await under(page, LAST);
    expect(last.scrolled).toBeGreaterThan(0);
    expect(Math.abs(last.scrolled - last.end)).toBeLessThanOrEqual(1);
    expect(last.bar).toBeLessThanOrEqual(SUB);
    // A press in the middle of "Delete" lands on it.
    expect(await page.locator(LAST).evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })).toBe(true);
  });

  test("4: off the item's page nothing is left of the room the actions asked for", async ({ page }) => {
    test.skip(wide(page), "the actions float on a phone's page only");
    await signIn(page, ITEM);
    await expect(page.locator(".actionbar")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--bar-h"))).not.toBe("");
    await page.locator(".item-top a.back").click();
    await expect(page.locator('[data-part="list"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--bar-h"))).toBe("");
  });
});
