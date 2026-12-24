// web#427, the second step: what is pressed (2026-12-19; the numbers are KE v2 用户体验's table on web#427,
// c7859085195, part B, and its ruling c7859993149).
//
// 1. A button is 36 high on a desktop and 44 on a phone as it was, its words 14 px, medium, 16 from its two ends
//    (it was 44 everywhere, 15 px and 16 on a phone, semibold, 20). A small one is 32 high on a desktop, 13 px,
//    medium, 12 from its ends (36, 16); on a phone it is what every button is there.
// 2. The three actions of an item are buttons of the first kind, and the two ways out beside them are their height:
//    the row at the foot of the column beside a list is 36 high.
// 3. What is pressed in a notice ("Undo") is medium.
// 4. On the dark ground the faint fill is the ink at 12 %, not 8; on the light one it is 8 as it was.
// 5. Each of the three actions has its picture before its words: a tick, a circle with a stroke across, and the
//    arrow that digs down which the label "worth a deep dive" has. From 641 px wide only: on a phone 360 wide the
//    three with their pictures need 334 px and have 328, and went to two rows (measured), so there they have none.
// 6. The line "Handled · N" opens where it stands: its arrow points down, and up once it is open.
// 7. A box that is typed into has the card's line, as a select has.
import { expect, test, type Page } from "@playwright/test";
import { actionBar, cameIn, FAKE, reset, signIn, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

// A size measured on the page is compared within 0.01 px, not for equality and not after rounding (web#470).
const SUB = 0.01;
const near = (got: number, want: number, what: string) => expect(Math.abs(got - want), `${what}: ${got}, not ${want}`).toBeLessThanOrEqual(SUB);

/** How the first `selector` is drawn. */
const look = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const c = getComputedStyle(el);
    return { height: el.getBoundingClientRect().height, size: c.fontSize, weight: c.fontWeight, left: c.paddingLeft, right: c.paddingRight, border: c.borderTopColor, background: c.backgroundColor, rotate: c.rotate };
  });
/** How a thing of these classes would be drawn, with one letter in it: its own numbers, whatever page it is on. */
const made = (page: Page, tag: string, classes: string) =>
  page.evaluate(
    ([t, k]) => {
      const probe = document.createElement(t);
      probe.className = k;
      probe.textContent = "x";
      document.body.append(probe);
      const c = getComputedStyle(probe);
      const got = { height: probe.getBoundingClientRect().height, size: c.fontSize, weight: c.fontWeight, left: c.paddingLeft, right: c.paddingRight };
      probe.remove();
      return got;
    },
    [tag, classes],
  );
/** A colour as three numbers of 0 to 255 and how much of it there is, whichever way the browser writes it. */
const colour = (page: Page, value: string) =>
  page.evaluate((v) => {
    const probe = document.createElement("i");
    probe.style.backgroundColor = v;
    document.body.append(probe);
    const said = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const n = (said.match(/[\d.]+/g) ?? []).map(Number);
    // `color(srgb r g b / a)` has its three numbers from 0 to 1; `rgb()` and `rgba()` from 0 to 255.
    const [r, g, b] = said.startsWith("color(") ? n.slice(0, 3).map((x) => Math.round(x * 255)) : n.slice(0, 3);
    return { rgb: [r, g, b], alpha: n.length > 3 ? Math.round(n[3] * 100) / 100 : 1 };
  }, value);

test("a button is 36 high on a desktop and 44 on a phone, 14 px, medium, 16 from its ends; a small one 32 on a desktop, 13 px, 12 from its ends", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  await cameIn(page);
  const desk = wide(page);
  for (const classes of ["btn", "btn quiet", "btn danger", "btn quiet danger"]) {
    const b = await made(page, "button", classes);
    expect({ classes, size: b.size, weight: b.weight, left: b.left, right: b.right }).toEqual({ classes, size: "14px", weight: "500", left: "16px", right: "16px" });
    near(b.height, desk ? 36 : 44, `${classes}: its height`);
  }
  for (const classes of ["btn small", "btn quiet small", "btn danger small"]) {
    const b = await made(page, "button", classes);
    expect({ classes, size: b.size, weight: b.weight, left: b.left, right: b.right }).toEqual(desk ? { classes, size: "13px", weight: "500", left: "12px", right: "12px" } : { classes, size: "14px", weight: "500", left: "16px", right: "16px" });
    near(b.height, desk ? 32 : 44, `${classes}: its height`);
  }
  // On the page: the three actions, and "Delete".
  for (const act of ["not_interested", "seen", "deep_dive"]) {
    const b = await look(page, `[data-act="${act}"]`);
    expect({ act, size: b.size, weight: b.weight, left: b.left, right: b.right }).toEqual({ act, size: "14px", weight: "500", left: "16px", right: "16px" });
    near(b.height, desk ? 36 : 44, `${act}: its height`);
  }
  near((await look(page, ".btn.quiet.danger")).height, desk ? 36 : 44, "“Delete”: its height");
});

// A wide screen that is pressed with a finger (a tablet lying wide, a laptop with a touch screen as its first way in):
// `(pointer: coarse)` holds there and the width does not make it a phone, so the finger's half of the rule is what
// gives the 44. With that half taken out every case of this file was green (web#507, c7873827929; web#510).
test.describe("a wide screen pressed with a finger", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true, isMobile: false });
  test("a button is 44 high there, a small one too, and so are the three actions and the row at the column's foot; its words are a desktop's", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one wide screen with a finger is enough: the desktop's browser, given a touch screen");
    await signIn(page, "/item/it_worth");
    await cameIn(page);
    // The screen is what the case says it is: wide, and a finger is its first way of pressing.
    expect(await page.evaluate(() => ({ width: innerWidth, coarse: matchMedia("(pointer: coarse)").matches, phone: matchMedia("(max-width: 640px)").matches }))).toEqual({ width: 1440, coarse: true, phone: false });
    for (const classes of ["btn", "btn quiet", "btn danger", "btn quiet danger"]) {
      const b = await made(page, "button", classes);
      expect({ classes, size: b.size, weight: b.weight, left: b.left, right: b.right }).toEqual({ classes, size: "14px", weight: "500", left: "16px", right: "16px" });
      near(b.height, 44, `${classes}: its height`);
    }
    // A small one keeps a desktop's words (13 px, 12 from its ends: only a phone's width changes those) and is 44 high.
    for (const classes of ["btn small", "btn quiet small", "btn danger small"]) {
      const b = await made(page, "button", classes);
      expect({ classes, size: b.size, weight: b.weight, left: b.left, right: b.right }).toEqual({ classes, size: "13px", weight: "500", left: "12px", right: "12px" });
      near(b.height, 44, `${classes}: its height`);
    }
    // On the page: the three actions in the row at the column's foot, with their pictures as on any wide screen.
    for (const act of ["not_interested", "seen", "deep_dive"]) near((await look(page, `.panel-row [data-act="${act}"]`)).height, 44, `${act}: its height`);
    near((await look(page, ".panel-row")).height, 44, "the row's height");
    expect(await page.locator(".panel-row .actions > .btn").evaluateAll((els) => els.map((el) => [...el.querySelectorAll("svg.icon")].filter((i) => i.getBoundingClientRect().width > 0).length))).toEqual([1, 1, 1]);
  });
});

test("the row at the foot of the column beside a list is 36 high: the two ways out are words of 14 px, medium, as high as the actions beside them", async ({ page }) => {
  test.skip(!wide(page), "the column's foot is on a desktop only");
  await signIn(page, "/item/it_worth");
  await cameIn(page);
  for (const way of ['[data-testid="open-page"]', '[data-testid="chat-open"]']) {
    const b = await look(page, `.panel-row ${way}`);
    expect({ way, size: b.size, weight: b.weight, left: b.left, right: b.right }).toEqual({ way, size: "14px", weight: "500", left: "8px", right: "8px" });
    near(b.height, 36, `${way}: its height`);
  }
  near((await look(page, ".panel-row")).height, 36, "the row's height");
  // An item that was dealt with says how at the right of the row, in words: the row is as high with them.
  await page.locator('.panel-row [data-act="seen"]').click();
  await page.goto("/item/it_worth");
  await expect(page.locator('.panel-row [data-act="seen"]')).toHaveCount(0);
  await cameIn(page);
  near((await look(page, ".panel-row")).height, 36, "the row's height, the item dealt with");
});

test("the daily digest's foot beside its rows is as high once it was read: the sentence stands as high as the button did, 36", async ({ page }) => {
  test.skip(!wide(page), "the column's foot is on a desktop only");
  await signIn(page, "/digest");
  const read = page.getByTestId("panel").getByRole("button", { name: "读了，晚安" });
  await expect(read).toBeVisible();
  await cameIn(page);
  near((await look(page, '[data-testid="panel"] .panel-row')).height, 36, "the row's height, with the button");
  await read.click();
  await expect(page.getByTestId("panel").getByTestId("digest-read-done")).toBeVisible();
  await expect(read).toHaveCount(0);
  near((await look(page, '[data-testid="panel"] .panel-row .actions > .state')).height, 36, "the sentence's height");
  near((await look(page, '[data-testid="panel"] .panel-row')).height, 36, "the row's height, with the sentence");
});

test("what is pressed in a notice is medium, and as high as a finger needs", async ({ page }) => {
  await signIn(page);
  const act = await made(page, "button", "said-act");
  expect(act.weight).toBe("500");
  near(act.height, 44, "its height");
});

test("on the dark ground the faint fill is the ink at 12 %, on the light one at 8 %; a button that is not the main one has it", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  await cameIn(page);
  // The light ground, whichever way it is asked for.
  await page.emulateMedia({ colorScheme: "light" });
  expect(await colour(page, "var(--ke-fill)")).toEqual({ rgb: [37, 35, 33], alpha: 0.08 });
  // The dark one, asked for by the system.
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await colour(page, "var(--ke-fill)")).toEqual({ rgb: [246, 243, 240], alpha: 0.12 });
  expect(await colour(page, await page.locator('[data-act="seen"]').first().evaluate((el) => getComputedStyle(el).backgroundColor))).toEqual({ rgb: [246, 243, 240], alpha: 0.12 });
  // The system dark and the app set to light: the light one's.
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  expect(await colour(page, "var(--ke-fill)")).toEqual({ rgb: [37, 35, 33], alpha: 0.08 });
  // The system light and the app set to dark: the dark one's.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  expect(await colour(page, "var(--ke-fill)")).toEqual({ rgb: [246, 243, 240], alpha: 0.12 });
});

test("each of the three actions has its picture before its words: 16 px, 8 from the words, not read out, the words as they were; on a phone they have none and are on one row", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  await cameIn(page);
  if (!wide(page)) {
    // A phone: with their pictures the three do not fit one row at 360 wide, so there they are words alone.
    for (const size of [{ width: 360, height: 780 }, { width: 390, height: 844 }, page.viewportSize()!]) {
      await page.setViewportSize(size);
      const row = await actionBar(page).locator(".actions > .btn").evaluateAll((els) => els.map((el) => ({ top: Math.round(el.getBoundingClientRect().top), drawn: [...el.querySelectorAll("svg.icon")].filter((i) => i.getBoundingClientRect().width > 0).length, words: el.textContent })));
      expect(row.map((b) => b.words)).toEqual(["不感兴趣", "看过了", "深挖"]);
      expect(row.map((b) => b.drawn)).toEqual([0, 0, 0]);
      expect(new Set(row.map((b) => b.top)).size).toBe(1);
    }
    return;
  }
  const beside = (selector: string) =>
    actionBar(page).locator(selector).first().evaluate((el) => {
      const svg = el.querySelector(":scope > svg.icon");
      if (!svg) return null;
      const range = document.createRange();
      const words = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      range.selectNode(words[0]);
      const a = svg.getBoundingClientRect();
      return { name: svg.getAttribute("data-icon"), hidden: svg.getAttribute("aria-hidden"), size: a.width, high: a.height, gap: range.getBoundingClientRect().left - a.right, words: el.textContent, colour: getComputedStyle(svg).color, of: getComputedStyle(el).color, path: svg.querySelector("path")?.getAttribute("d") };
    });
  const paths = new Set<string>();
  for (const [act, name, words] of [["not_interested", "no", "不感兴趣"], ["seen", "tick", "看过了"], ["deep_dive", "dig", "深挖"]] as const) {
    const { size, high, gap, colour: drawn, of, path, ...rest } = (await beside(`[data-act="${act}"]`))!;
    expect(rest).toEqual({ name, hidden: "true", words });
    near(size, 16, `${name}: the picture's width`);
    near(high, 16, `${name}: the picture's height`);
    near(gap, 8, `${name}: from the picture to the words`);
    // In the colour of the words it stands before.
    expect(drawn).toBe(of);
    paths.add(path ?? "");
  }
  // Three different pictures.
  expect(paths.size).toBe(3);
  // Read out, each is its words alone; the three are on one line.
  for (const words of ["不感兴趣", "看过了", "深挖"]) await expect(actionBar(page).getByRole("button", { name: words, exact: true })).toBeVisible();
  const tops = await actionBar(page).locator(".actions > .btn").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops.length).toBe(3);
  expect(new Set(tops).size).toBe(1);
});

// Where the row does not hold the three with their pictures on one line, they have none (measured, web#427): the
// item slid in over Today. Beside a list they are there at every width, on one line: in English the way to the
// conversation says "Chat" up to 1439 and its long words from 1440 (web#510). The row is as wide as what is read:
// the long words and the pictures need 677 px, which it has from 1323 on (765 at 1440, 1072 from 1680).
test("beside a list the three have their pictures at every width and the row is one line, in English with the short “Chat” up to 1439; the item slid in over Today has none", async ({ page, request }) => {
  test.skip(!wide(page), "a desktop's layouts");
  const drawn = () => page.locator(".panel-row .actions > .btn").evaluateAll((els) => els.map((el) => [...el.querySelectorAll("svg.icon")].filter((i) => i.getBoundingClientRect().width > 0).length));
  const lines = () => page.locator(".panel-row").locator("a, button").evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2))).size);
  const fits = () => page.locator(".panel-row").evaluate((row) => { const all = [...row.querySelectorAll("a, button")].map((el) => el.getBoundingClientRect()); return Math.max(...all.map((r) => r.right)) <= row.getBoundingClientRect().right + 0.01 && Math.min(...all.map((r) => r.left)) >= row.getBoundingClientRect().left - 0.01; });
  await signIn(page, "/item/it_worth");
  for (const width of [1024, 1180, 1280, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.panel-row [data-act="deep_dive"]')).toBeVisible();
    await expect(page.locator('.panel-row [data-testid="chat-open"]')).toHaveText("聊聊这一条");
    expect({ width, drawn: await drawn(), lines: await lines(), fits: await fits() }).toEqual({ width, drawn: [1, 1, 1], lines: 1, fits: true });
  }
  // The item slid in over Today: none.
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/");
  await cameIn(page);
  await page.locator('li.today-row[data-item="it_worth"] a.tcard').click();
  await expect(page.getByTestId("slide").locator('[data-act="deep_dive"]')).toBeVisible();
  expect(await drawn()).toEqual([0, 0, 0]);
  // English.
  await reset(request, { account_lang: "en" });
  await page.evaluate(() => localStorage.clear());
  await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await page.setViewportSize({ width: 1280, height: 860 });
  // The page that is open has just lost its credential. The next time it asks the core for anything it loads itself
  // again, once (`pageStands`, internal-qa#228): here at the wider screen, which puts the item beside the list and
  // reads it again. A `goto` that starts while that load is being put in place is told it was interrupted by another
  // navigation to the same address (web#619). So the page is let finish first: it stands at the door, signed out.
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await signIn(page, "/item/it_worth");
  for (const width of [1024, 1179, 1180, 1280, 1439, 1440, 1679, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.panel-row [data-act="deep_dive"]')).toBeVisible();
    await expect(page.locator('.panel-row [data-testid="chat-open"]')).toHaveText(width < 1440 ? "Chat" : "Chat about this item");
    expect({ width, drawn: await drawn(), lines: await lines(), fits: await fits() }).toEqual({ width, drawn: [1, 1, 1], lines: 1, fits: true });
  }
  // Once there is a conversation the word is the one for going on with it: short up to 1439 as well, long from 1440.
  await page.locator('.panel-row [data-testid="chat-open"]').click();
  await page.getByTestId("ask-box").fill("What is this about?");
  await page.getByTestId("ask-send").click();
  await expect(page.getByTestId("ask-answer")).toHaveCount(1);
  await page.getByTestId("ask-back").click();
  for (const width of [1024, 1180, 1439, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.panel-row [data-act="deep_dive"]')).toBeVisible();
    await expect(page.locator('.panel-row [data-testid="chat-open"]')).toHaveText(width < 1440 ? "Chat" : "Continue chatting");
    expect({ width, drawn: await drawn(), lines: await lines(), fits: await fits() }).toEqual({ width, drawn: [1, 1, 1], lines: 1, fits: true });
  }
});

test("the line “Handled” has an arrow that points down, and up once it is open; no “›”", async ({ page, request }) => {
  // Two items to decide on and one that was dealt with, so that the line is there.
  const H = 3600e3;
  const about = { verdict: "good_to_know", summary: "几段话讲完这套做法是怎么来的。" };
  const items = [
    { id: "c_one", title: "把评审意见写成可以执行的句子", url: "https://read.example.com/review", age_ms: 1 * H, analysis: about },
    { id: "c_two", title: "十分钟看懂向量检索", url: "https://video.example.com/watch/vec", age_ms: 2 * H, analysis: about },
    { id: "c_done", title: "某数据库发布了新的小版本", url: "https://db.example.com/release", age_ms: 3 * H, analysis: about, signal: "seen" },
  ];
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
  await signIn(page);
  const line = page.locator('[data-testid="today-handled"] .tfold-line');
  await expect(line).toBeVisible();
  await cameIn(page);
  await expect(line).not.toContainText("›");
  await expect(line.locator("svg.icon")).toHaveAttribute("data-icon", "down");
  await expect(line.locator("svg.icon")).toHaveAttribute("aria-hidden", "true");
  await expect(line).toHaveAttribute("aria-expanded", "false");
  expect((await look(page, '[data-testid="today-handled"] .tfold-line > svg.icon')).rotate).toBe("none");
  near((await look(page, '[data-testid="today-handled"] .tfold-line > svg.icon')).height, 16, "the arrow's height");
  await line.click();
  await expect(line).toHaveAttribute("aria-expanded", "true");
  expect((await look(page, '[data-testid="today-handled"] .tfold-line > svg.icon')).rotate).toBe("180deg");
});

test("a box that is typed into has the card's line, as a select has: the address at the door, Today's search, the box of Feedback", async ({ page }) => {
  const line = async () => (await colour(page, "var(--ke-card-line)")).rgb;
  await page.goto("/");
  const mail = page.locator('input[type="email"]');
  await expect(mail).toBeVisible();
  expect((await colour(page, (await look(page, 'input[type="email"]')).border)).rgb).toEqual(await line());
  await signIn(page);
  await cameIn(page);
  await page.locator(".today-search-open").click();
  await expect(page.locator(".today-search input")).toBeVisible();
  expect((await colour(page, (await look(page, ".today-search input")).border)).rgb).toEqual(await line());
  await page.goto("/feedback");
  await expect(page.locator("textarea").first()).toBeVisible();
  expect((await colour(page, (await look(page, "textarea")).border)).rgb).toEqual(await line());
  expect((await colour(page, (await look(page, "select")).border)).rgb).toEqual(await line());
  // The card's line is not the stronger one: the two are told apart.
  expect(await line()).not.toEqual((await colour(page, "var(--ke-line)")).rgb);
});
