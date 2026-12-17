// web#283: a phone has one floating row at the foot of every page: the entries in a capsule, each with its word, and
// a round "+" beside it. The "+" saves what is on the clipboard and says at the top what it read (a link by its host,
// a text by its length, a picture as a picture; never the words themselves), with "Undo" and "Write something". An
// undo deletes the items that press made and nothing else, and which of its two sentences is said goes by ten seconds
// counted from before the save left to the delete's answer. An empty or unreadable clipboard is one quiet sentence
// with the way to the box in it. A wide screen was as it was until web#285, which gave every width this row.
//
// Every case here puts a stand-in in the clipboard's place before the page loads (`board`), so the clipboard of the
// machine this runs on is never read and never written. The file names the clipboard all the same, and so is left
// out on a Mac unless it is asked for (playwright.config.ts).
import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import { credentialOf, EMAIL, FAKE, loginCode, pressCard, reset, signIn, state } from "./helpers";
import { emptyTodayList, noSavesToday } from "./today-empty";

test.skip(!FAKE, "these rely on the fake's seed and its hooks");
test.skip(({ isMobile }) => !isMobile, "a phone's bottom row");

type Board = { text?: string; image?: boolean; refuse?: boolean; pending?: boolean };
/** A stand-in for the browser's clipboard, in every document of the page: what a read gives is `window.__board`, which a case may change. */
const board = (page: Page, what: Board = {}) =>
  page.addInitScript((first: Board) => {
    const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const w = window as unknown as { __board: Board & { reads: number; readTexts: number; release?: () => void } };
    w.__board = { ...first, reads: 0, readTexts: 0 };
    const items = () => {
      const b = w.__board;
      const out: { types: string[]; getType: (type: string) => Promise<Blob> }[] = [];
      if (b.image) out.push({ types: ["image/png"], getType: async (type) => new Blob([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], { type }) });
      if (b.text) out.push({ types: ["text/plain"], getType: async (type) => new Blob([b.text!], { type }) });
      return out;
    };
    const refused = () => Promise.reject(new DOMException("not allowed", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        standIn: true,
        read: () => {
          w.__board.reads++;
          if (w.__board.refuse) return refused();
          if (w.__board.pending) return new Promise((done, fail) => (w.__board.release = () => (w.__board.refuse ? fail(new DOMException("not allowed", "NotAllowedError")) : done(items()))));
          return Promise.resolve(items());
        },
        readText: () => {
          w.__board.readTexts++;
          return w.__board.refuse ? refused() : Promise.resolve(w.__board.text ?? "");
        },
      },
    });
  }, what);
const onBoard = (page: Page, change: Board) => page.evaluate((c) => Object.assign((window as unknown as { __board: Board }).__board, c), change);
const reads = (page: Page) => page.evaluate(() => (window as unknown as { __board: { reads: number; readTexts: number } }).__board);

const plus = (page: Page) => page.getByTestId("dock-plus");
const said = (page: Page) => page.getByTestId("said");
const undo = (page: Page) => page.getByTestId("said-undo");
const write = (page: Page) => page.getByTestId("said-write");
const sheet = (page: Page) => page.getByTestId("inbox-sheet");
/** How high it is on the screen, to the whole pixel: a phone's scale leaves 43.999996 where the style sheet says 44. */
const high = async (l: Locator) => Math.round((await l.boundingBox())!.height);
const isSave = (r: Request) => r.method() === "POST" && new URL(r.url()).pathname === "/v1/items";
const isDelete = (r: Request) => r.method() === "DELETE" && /^\/v1\/items\/[^/]+$/.test(new URL(r.url()).pathname);

/** Presses the "+" and gives the id of the item the core made for it. */
async function saveByPlus(page: Page): Promise<string> {
  const answered = page.waitForResponse((r) => isSave(r.request()));
  await plus(page).click();
  return (await (await answered).json()).item_id;
}
/** Whether the core still has the item, asked the way the page would. */
async function coreHas(page: Page, id: string) {
  const res = await page.request.get(`/v1/items/${id}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  return res.status() !== 404;
}
async function start(page: Page, request: Parameters<typeof reset>[0], what: Board = {}, seed: Record<string, unknown> = {}) {
  await reset(request, seed);
  await board(page, what);
  await signIn(page);
  await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
}

const LINK = "https://mp.example.org/s/MMAOkaBWHBrWBwxGsF4GXQ?from=share#top";
const TEXT = "明天上午十点开会，带上合同。";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
/** An iPod touch: it has the system's Paste too, and is neither of the two the sentence can name. */
const IPOD = "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1";

// ---------------------------------------------------------------- the row

test.describe("the row on the smallest screen (360 × 600)", () => {
  test.use({ viewport: { width: 360, height: 600 } });

  /** How many cards of Today's list are whole on the first screen: below the head, above the row. */
  const wholeCards = (page: Page) =>
    page.evaluate(() => {
      const foot = Math.min(innerHeight, ...[...document.querySelectorAll("nav.nav, .dock-plus")].map((el) => el.getBoundingClientRect().top));
      return [...document.querySelectorAll(".page.today li.today-row")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= 0 && r.bottom <= foot;
      }).length;
    });

  test("one row: a capsule of four words and a round +, 56 high, 12 clear of the bottom; the two layers are gone", async ({ page, request }) => {
    await start(page, request);
    await expect(page.locator(".savebar")).toHaveCount(0);
    await expect(page.getByTestId("inbox-paste")).toHaveCount(0);
    await expect(page.getByTestId("inbox-open")).toHaveCount(0);
    await expect(page.locator("nav.nav .nav-entry")).toHaveText(["今天", "摘要", "笔记", "设置"]);
    const nav = (await page.locator("nav.nav").boundingBox())!;
    const add = (await plus(page).boundingBox())!;
    expect(nav.height).toBe(56);
    expect(600 - (nav.y + nav.height)).toBe(12);
    expect(nav.x).toBe(12);
    expect([add.width, add.height]).toEqual([56, 56]);
    expect(add.y).toBe(nav.y);
    expect(360 - (add.x + add.width)).toBe(12);
    expect(add.x - (nav.x + nav.width)).toBe(8);
    // What the row takes of the screen's height: its own 56 and the 12 under it.
    expect((600 - nav.y) / 600).toBeLessThanOrEqual(0.114);
    // Each cell is at least 44 high to press, and the "+" has a name.
    for (const cell of await page.locator("nav.nav .nav-entry").all()) expect(await high(cell)).toBeGreaterThanOrEqual(44);
    await expect(plus(page)).toHaveAccessibleName("从剪贴板存入。想自己写，按住。");
    // The page itself is no wider than the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("the cell of the open page: a bolder word and a short dark line above the icon, not gold", async ({ page, request }) => {
    await start(page, request);
    const cell = page.locator('nav.nav .nav-entry[aria-current="page"]');
    await expect(cell).toHaveText("今天");
    const look = await cell.evaluate((el) => {
      const line = getComputedStyle(el, "::before");
      const root = getComputedStyle(document.documentElement);
      return { weight: getComputedStyle(el).fontWeight, w: line.width, h: line.height, bg: line.backgroundColor, text: getComputedStyle(el).color, gold: root.getPropertyValue("--ke-gold").trim() };
    });
    expect(look.weight).toBe("600");
    expect([look.w, look.h]).toEqual(["16px", "2px"]);
    expect(look.bg).toBe(look.text);
    const other = page.locator('nav.nav .nav-entry:not([aria-current="page"])').first();
    expect(await other.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("400");
  });

  // The qualifying line of web#282 and web#283, on the smallest screen: at least three whole cards with nothing under
  // the title, at least two with a line there. Measured with the row in place (it begins at 532): the third card ends
  // at 473 with nothing under the title, at 509 under the quiet sentence, and at 537 and 579 under the two rows.
  const under = (page: Page) => page.locator('[data-testid="today-line"], [data-testid="today-no-digest"]');
  const today = async (page: Page, request: Parameters<typeof reset>[0], seed: Record<string, unknown>, unread: "none" | "newest") => {
    await reset(request, seed);
    expect((await request.post("/__test/digest-history", { data: { total: 3, unread } })).ok()).toBe(true);
    await board(page);
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
  };

  test("three whole cards on the first screen of an ordinary day, with nothing under the title", async ({ page, request }) => {
    await today(page, request, { no_digest_reason: "not_yet_time" }, "none");
    await expect(page.getByTestId("today-list-head")).toBeVisible();
    await expect(under(page)).toHaveCount(0);
    expect(await wholeCards(page)).toBeGreaterThanOrEqual(3);
  });

  for (const [name, seed, unread, which] of [
    // The reason is given outright: left to the fake, it is only there after nine in the evening, the account's time.
    ["the quiet sentence that says why there is no digest", { no_digest_reason: "waiting_for_assistant" }, "none", "today-no-digest"],
    ["the row of an unread digest", { no_digest_reason: "not_yet_time" }, "newest", "today-line"],
    ["the row of assistants in trouble", { all_quiet: true }, "none", "today-line"],
  ] as [string, Record<string, unknown>, "none" | "newest", string][]) {
    test(`two whole cards or more under ${name}`, async ({ page, request }) => {
      await today(page, request, seed, unread);
      await expect(page.getByTestId(which)).toBeVisible();
      expect(await wholeCards(page)).toBeGreaterThanOrEqual(2);
    });
  }

  test("scrolled to its end, the last card ends 24 or more above the row", async ({ page, request }) => {
    await start(page, request);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const gap = await page.evaluate(() => {
      const last = [...document.querySelectorAll(".page.today li.today-row")].pop()!.getBoundingClientRect();
      return document.querySelector("nav.nav")!.getBoundingClientRect().top - last.bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(24);
  });

  test("the row is on every page of the shell, and the + with it", async ({ page, request }) => {
    await start(page, request);
    for (const path of ["/digest", "/notes", "/assistants", "/assistants/devices", "/start", "/feedback"]) {
      await page.goto(path);
      await expect(page.locator("nav.nav")).toBeVisible();
      await expect(plus(page)).toBeVisible();
    }
    // The item's own page, reached the way a phone reaches it: a card brings the item's sheet up (web#284), and the
    // sheet's last row leads on to the whole page.
    await page.goto("/");
    await pressCard(page, page.locator(".page.today li.today-row a.tcard").first());
    await expect(page).toHaveURL(/\/item\//);
    await expect(page.locator("nav.nav")).toBeVisible();
    await expect(plus(page)).toBeVisible();
  });

  test("the item's sheet lies over the row: nothing of the row can be pressed through it, and the row is as it was once the sheet is shut", async ({ page, request }) => {
    await start(page, request);
    await page.locator(".page.today li.today-row a.tcard").first().click();
    const sheetUp = page.getByTestId("item-sheet");
    await expect(sheetUp).toBeVisible();
    // What is on top at the middle of the "+", and at the middle of each cell of the capsule: not the row.
    const onTop = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".dock-plus, nav.nav .nav-entry")].map((el) => {
          const r = el.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !!top && (el === top || el.contains(top));
        }),
      );
    // The sheet comes up over 240 ms: it is looked at, and a key is pressed, once it stands.
    await expect.poll(() => sheetUp.evaluate((el) => el.getAnimations().length)).toBe(0);
    expect((await onTop()).some(Boolean)).toBe(false);
    expect((await onTop()).length).toBe(5);
    await page.keyboard.press("Escape");
    await expect(sheetUp).toHaveCount(0);
    expect(await onTop()).toEqual([true, true, true, true, true]);
  });

  test.describe("in English", () => {
    test.use({ locale: "en-US" });
    test("the four words are whole: Today, Digest, Notes, Settings", async ({ page, request }) => {
      await start(page, request);
      await expect(page.locator("nav.nav .nav-entry")).toHaveText(["Today", "Digest", "Notes", "Settings"]);
      for (const word of await page.locator("nav.nav .nav-text").all()) expect(await word.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(plus(page)).toHaveAccessibleName("Save from clipboard. To write your own, press and hold.");
    });
  });
});

test("a wide screen's row has the digest's own name: only a phone's row has the short one (the row and its + are there at every width, web#285)", async ({ page, request }) => {
  await start(page, request);
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(["今天", "每日摘要", "笔记", "设置"]);
  await expect(plus(page)).toBeVisible();
  await expect(page.locator(".savebar")).toHaveCount(0);
  // And there its "+" is named for what a press does from 1024 px: it opens the box.
  await expect(plus(page)).toHaveAccessibleName("存入链接、文字或文件");
});

// ---------------------------------------------------------------- the foot

test("with the manage tier the account, Getting started and Feedback are three rows at the foot of the settings, not on Today", async ({ page, request }) => {
  await start(page, request);
  await expect(page.locator(".today-foot")).toHaveCount(0);
  await page.goto("/assistants");
  const foot = page.getByTestId("settings-foot");
  await expect(foot.locator("a")).toHaveText(["reader@example.com", "开始用", "反馈"]);
  for (const row of await foot.locator("a").all()) expect(await high(row)).toBeGreaterThanOrEqual(48);
  // On every section of the settings, and each row leads where it says.
  await page.goto("/assistants/rules");
  await page.getByTestId("settings-start").click();
  await expect(page).toHaveURL(/\/start$/);
  await page.goto("/assistants/devices");
  await page.getByTestId("settings-feedback").click();
  await expect(page).toHaveURL(/\/feedback$/);
  await page.goto("/assistants");
  await page.getByTestId("settings-account").click();
  await expect(page).toHaveURL(/\/assistants\/account$/);
});

test("a device that may read and not manage has no settings: three cells, and the line stays at the foot of Today", async ({ page, request }) => {
  await start(page, request);
  const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(["今天", "摘要", "笔记"]);
  await expect(page.getByTestId("today-account")).toBeVisible();
  await expect(page.getByTestId("today-help").getByRole("link")).toHaveText(["开始用", "反馈"]);
  await expect(plus(page)).toBeVisible();
});

// ---------------------------------------------------------------- the +

test("a link on the clipboard: saved, and the notice names it by its host alone, with Undo and Write something", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  const sent = page.waitForRequest(isSave);
  const id = await saveByPlus(page);
  // Nothing of a copied text goes as a fingerprint: the "+" saves what is there, as what it is.
  expect((await sent).postDataJSON()).toEqual({ kind: "link", url: LINK, entry: "web-inbox" });
  await expect(said(page)).toContainText("已存入：链接 mp.example.org");
  await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
  await expect(said(page)).not.toHaveClass(/bad/);
  await expect(said(page).locator(".said-act")).toHaveText(["撤销", "写一段"]);
  for (const b of await said(page).locator(".said-act").all()) expect(await high(b)).toBeGreaterThanOrEqual(44);
  // The card is in the list, and the notice does not lie over the row.
  await expect(page.locator(`[data-item="${id}"]`)).toBeVisible();
  const note = (await said(page).boundingBox())!;
  expect(note.y + note.height).toBeLessThan((await page.locator("nav.nav").boundingBox())!.y);
  expect(await coreHas(page, id)).toBe(true);
});

test("a text: the notice gives its length and none of its words", async ({ page, request }) => {
  await start(page, request, { text: `  ${TEXT}\n` });
  const sent = page.waitForRequest(isSave);
  await saveByPlus(page);
  expect((await sent).postDataJSON()).toEqual({ kind: "text", text: TEXT, entry: "web-inbox" });
  await expect(said(page).locator("> span").first()).toHaveText(`已存入：一段文字（${[...TEXT].length} 字）`);
  await expect(said(page)).not.toContainText("开会");
});

test("a picture: 已存入：一张图片", async ({ page, request }) => {
  await start(page, request, { image: true });
  await saveByPlus(page);
  await expect(said(page).locator("> span").first()).toHaveText("已存入：一张图片");
  await expect(undo(page)).toBeVisible();
});

test("what was saved before: said so, with no Undo; the item that was there is not touched", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  const first = await saveByPlus(page);
  await expect(undo(page)).toBeVisible();
  const again = page.waitForResponse((r) => isSave(r.request()));
  await plus(page).click();
  expect((await (await again).json()).status).toBe("duplicate");
  await expect(said(page).locator("> span").first()).toHaveText("这个之前已经存过了。");
  await expect(undo(page)).toHaveCount(0);
  await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
  expect(await coreHas(page, first)).toBe(true);
});

for (const [name, what] of [
  ["nothing on the clipboard", {}],
  ["a clipboard the page may not read", { refuse: true }],
] as [string, Board][]) {
  test(`${name}: one quiet sentence with the way to write; nothing red, nothing opened, nothing saved`, async ({ page, request }) => {
    await start(page, request, what);
    const before = (await state(request)).counts.items;
    await plus(page).click();
    await expect(said(page).locator("> span").first()).toHaveText("剪贴板里没有能存的东西。");
    await expect(said(page)).not.toHaveClass(/bad/);
    await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('[role="alert"], .bad')).toHaveCount(0);
    expect((await state(request)).counts.items).toBe(before);
    // The layer is opened by the press, and the notice makes way for it.
    await write(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(said(page)).toHaveCount(0);
  });
}

test("Write something opens the layer; what is typed there and saved is named the same way", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  await saveByPlus(page);
  await write(page).click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).locator("textarea").fill("两个字");
  await page.getByTestId("inbox-save").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(said(page).locator("> span").first()).toHaveText("已存入：一段文字（3 字）");
  await expect(undo(page)).toBeVisible();
});

test("what looks like a password is asked about before anything is sent", async ({ page, request }) => {
  await start(page, request, { text: "sk-live-9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c" });
  const before = (await state(request)).counts.items;
  await plus(page).click();
  await expect(page.locator(".inbox-ask")).toContainText("这段内容看起来像密码或凭据，还要存入吗？");
  expect((await state(request)).counts.items).toBe(before);
  await expect(said(page)).toHaveCount(0);
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });
  test("the sentences of a save, of nothing to save and of an undo", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await expect(said(page).locator("> span").first()).toHaveText("Saved: link mp.example.org");
    await expect(said(page).locator(".said-act")).toHaveText(["Undo", "Write something"]);
    await undo(page).click();
    await expect(said(page).locator("> span").first()).toHaveText("Undone. It’s deleted, and nothing had read it yet.");
    await onBoard(page, { text: "twelve chars" });
    await saveByPlus(page);
    await expect(said(page).locator("> span").first()).toHaveText("Saved: text (12 characters)");
    await onBoard(page, { text: "" });
    await plus(page).click();
    await expect(said(page).locator("> span").first()).toHaveText("Nothing to save on the clipboard.");
    await expect(said(page).locator(".said-act")).toHaveText(["Write something"]);
  });
});

// ---------------------------------------------------------------- undo

test("Undo within ten seconds: the item is deleted at the core, its card goes at once, and the sentence says nothing had read it", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  const id = await saveByPlus(page);
  await expect(page.locator(`[data-item="${id}"]`)).toBeVisible();
  // The list is not read again in this case: the card has to go without that.
  await page.route(/\/v1\/items\?/, () => undefined);
  const deleted = page.waitForRequest(isDelete);
  await undo(page).click();
  expect(new URL((await deleted).url()).pathname).toBe(`/v1/items/${id}`);
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了，还没被读过。");
  // The way to write is on this sentence too (web#335), and nothing else is.
  await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
  await expect(page.locator(`[data-item="${id}"]`)).toHaveCount(0);
  expect(await coreHas(page, id)).toBe(false);
});

test("Undo after ten seconds deletes all the same, and the sentence says it may have been read; the notice does not go while the focus is in it", async ({ page, request }) => {
  await page.clock.install();
  await start(page, request, { text: LINK });
  const id = await saveByPlus(page);
  await undo(page).focus();
  await page.clock.fastForward(10500);
  await expect(undo(page)).toBeVisible();
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了。它存进来超过 10 秒，可能已经被读过。");
  expect(await coreHas(page, id)).toBe(false);
});

test("the ten seconds run to the delete's answer: pressed in time and answered late is the second sentence", async ({ page, request }) => {
  await page.clock.install();
  await start(page, request, { text: LINK });
  const id = await saveByPlus(page);
  await undo(page).focus();
  await page.clock.fastForward(8500);
  // The answer to the delete is two seconds on its way.
  await page.route(/\/v1\/items\/[^/?]+$/, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await page.clock.fastForward(2000);
    await route.fallback();
  });
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了。它存进来超过 10 秒，可能已经被读过。");
  expect(await coreHas(page, id)).toBe(false);
});

// Found in review (web#318): counted from when the notice came up instead, every case here still passed. The save's own
// answer is what stands between the two moments, so it is made slow.
test("the ten seconds are counted from before the save left, not from its notice: a save answered after six seconds and undone five seconds later is the second sentence", async ({ page, request }) => {
  await page.clock.install();
  await start(page, request, { text: LINK });
  await page.route(/\/v1\/items$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await page.clock.fastForward(6000);
    await route.fallback();
  });
  const id = await saveByPlus(page);
  await undo(page).focus();
  await page.clock.fastForward(5000);
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了。它存进来超过 10 秒，可能已经被读过。");
  expect(await coreHas(page, id)).toBe(false);
});

test("pressed at eight and a half seconds and answered at once is still the first sentence", async ({ page, request }) => {
  await page.clock.install();
  await start(page, request, { text: LINK });
  await saveByPlus(page);
  await undo(page).focus();
  await page.clock.fastForward(8500);
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了，还没被读过。");
});

test("an undo that did not go through says the item is still there and keeps Undo; pressed again it deletes", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  const id = await saveByPlus(page);
  await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/" } });
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("没撤销成，这一条还在。再点一次，或到「今天」里删掉它。");
  await expect(said(page)).toHaveClass(/bad/);
  await expect(said(page).locator(".said-act")).toHaveText(["撤销"]);
  expect(await coreHas(page, id)).toBe(true);
  await expect(page.locator(`[data-item="${id}"]`)).toBeVisible();
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了，还没被读过。");
  expect(await coreHas(page, id)).toBe(false);
});

test("a delete answered 404 is an undo that went through: the item is gone, which is what was asked", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  const id = await saveByPlus(page);
  await page.route(/\/v1\/items\/[^/?]+$/, (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "" } }) }) : route.fallback(),
  );
  await undo(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了，还没被读过。");
  await expect(page.locator(`[data-item="${id}"]`)).toHaveCount(0);
});

test("a device that may not delete is not offered Undo: only Write something", async ({ page, request }) => {
  await start(page, request, { text: LINK });
  expect((await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).ok()).toBe(true);
  await page.reload();
  await expect(plus(page)).toBeVisible();
  await saveByPlus(page);
  await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
  await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
});

// ---------------------------------------------------------------- a save that failed

test("no connection: said at the top in red with Try again, which sends the same save under the same key", async ({ page, request, context }) => {
  await start(page, request, { text: LINK });
  const before = (await state(request)).counts.items;
  const keys: string[] = [];
  page.on("request", (r) => isSave(r) && keys.push(r.headers()["idempotency-key"] ?? ""));
  await context.setOffline(true);
  await plus(page).click();
  await expect(said(page).locator("> span").first()).toHaveText("这次没存上，网络没连上。你复制的内容还在。");
  await expect(said(page)).toHaveClass(/bad/);
  await expect(said(page).locator(".said-act")).toHaveText(["再试一次"]);
  await expect(sheet(page)).toHaveCount(0);
  await context.setOffline(false);
  // The clipboard is not read again for it: what was read is what is sent.
  const readsBefore = (await reads(page)).reads;
  await page.getByTestId("said-retry").click();
  await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
  expect((await reads(page)).reads).toBe(readsBefore);
  expect(keys.length).toBe(2);
  expect(keys[0]).not.toBe("");
  expect(keys[1]).toBe(keys[0]);
  expect((await state(request)).counts.items).toBe(before + 1);
});

// ---------------------------------------------------------------- how long a notice stays

test("the notice of a save stays six seconds and more, stays while it is held, and counts six seconds again when let go", async ({ page, request }) => {
  await page.clock.install();
  await start(page, request, { text: LINK });
  await saveByPlus(page);
  await expect(said(page)).toBeVisible();
  await page.clock.fastForward(6000);
  await expect(said(page)).toBeVisible();
  // A finger is on it: it stays, however long.
  await said(page).dispatchEvent("pointerdown");
  await page.clock.fastForward(30000);
  await expect(said(page)).toBeVisible();
  await said(page).dispatchEvent("pointerup");
  await page.clock.fastForward(5900);
  await expect(said(page)).toBeVisible();
  await page.clock.fastForward(200);
  await expect(said(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- a notice taken away by hand
// web#283 c7679248461 (from a Galaxy S23, web#282 c7679209469): at the top of a phone the notice lay over Today's
// title, search and calendar for its five or eight seconds, and a tap on it did nothing. Now a tap on it, or a finger
// moved up on it, takes it away; with "Undo" in it, a tap anywhere but on what is pressed in it. What it says and how
// long it stays by itself are as they were. Since web#328 it stands under that row (the cases after these), so what
// lies under it is the top of the list: a tap on the notice must not reach the card under it.

type Point = { x: number; y: number };
const middle = async (l: Locator): Promise<Point> => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** Whether what is at that point of the screen is the notice. */
const noticeAt = (page: Page, p: Point) => page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-testid="said"]'), p);
/**
 * The notice went with the press, not by its own clock: let go, it would go by itself six seconds later, and a case
 * that waited that long for it would pass with nothing taking it away.
 */
const gone = (page: Page) => expect(said(page)).toHaveCount(0, { timeout: 1500 });
/** The notice has come down: nothing of it is measured or pressed while it slides. */
const settled = (page: Page) => expect.poll(() => said(page).evaluate((el) => el.getAnimations().length)).toBe(0);
/** A finger put down at a point and moved, through the browser's touch input; `holdMs`: how long it rests before it lifts. */
async function finger(page: Page, from: Point, dx: number, dy: number, holdMs = 0) {
  const cdp = await page.context().newCDPSession(page);
  const point = (i: number) => [{ x: from.x + (dx * i) / 8, y: from.y + (dy * i) / 8, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(0) });
  if (dx || dy) for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(i) });
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.describe("a notice is taken away by hand (360 wide, a Galaxy S23's width)", () => {
  test.use({ viewport: { width: 360, height: 780 } });
  const sentence = (page: Page) => said(page).locator("> span").first();
  /** A point of the notice on the line of its buttons, left of them: in the notice, on nothing that is pressed. */
  const besideButtons = async (page: Page): Promise<Point> => {
    const box = (await said(page).boundingBox())!;
    const first = (await said(page).locator(".said-act").first().boundingBox())!;
    return { x: box.x + (first.x - box.x) / 2, y: first.y + first.height / 2 };
  };

  test("a tap on the notice of a save takes it away and undoes nothing; the card it lay over is not opened by that tap, and is by the next", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const id = await saveByPlus(page);
    await expect(sentence(page)).toHaveText("已存入：链接 mp.example.org");
    await settled(page);
    // The list is moved up until its second card begins at the top of the screen: the notice, at the top now that the
    // page's first row is gone from the screen, lies over that card.
    const card = page.locator(".page.today li.today-row").nth(1);
    await page.evaluate((y) => scrollTo(0, y), (await card.boundingBox())!.y + (await page.evaluate(() => scrollY)) - 4);
    await expect.poll(async () => Math.round((await said(page).boundingBox())!.y)).toBe(8);
    // The tap is on the notice's sentence: on the notice, over the card, and on nothing the notice has to press.
    const on = await middle(sentence(page));
    expect(await noticeAt(page, on)).toBe(true);
    const under = (await card.boundingBox())!;
    expect(on.y).toBeGreaterThan(under.y);
    expect(on.y).toBeLessThan(under.y + under.height);
    expect(on.x).toBeGreaterThan(under.x);
    expect(on.x).toBeLessThan(under.x + under.width);
    let deletes = 0;
    page.on("request", (r) => void (isDelete(r) && deletes++));
    await page.touchscreen.tap(on.x, on.y);
    await gone(page);
    // That tap was the notice's: the card under it was not pressed by it, and no layer opened.
    await page.waitForTimeout(300);
    await expect(page.getByTestId("item-sheet-full")).toHaveCount(0);
    await expect(sheet(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
    expect(await noticeAt(page, on)).toBe(false);
    // The next tap, at once and at the same place, is the card's: its item comes up.
    await page.touchscreen.tap(on.x, on.y);
    await expect(page.getByTestId("item-sheet-full")).toBeVisible();
    expect(deletes).toBe(0);
    expect(await coreHas(page, id)).toBe(true);
    await expect(page.locator(`[data-item="${id}"]`)).toHaveCount(1);
  });

  test("a tap on Undo is Undo's: the notice stands while the delete is on its way, also under a tap on the waiting Undo; a tap beside the buttons takes it away, and the answer is said all the same", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const id = await saveByPlus(page);
    await settled(page);
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    let deletes = 0;
    await page.route(/\/v1\/items\/[^/?]+$/, async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      deletes++;
      await held;
      await route.fallback();
    });
    const onUndo = await middle(undo(page));
    await page.touchscreen.tap(onUndo.x, onUndo.y);
    await expect(undo(page)).toHaveAttribute("aria-busy", "true");
    await expect(sentence(page)).toHaveText("已存入：链接 mp.example.org");
    await page.touchscreen.tap(onUndo.x, onUndo.y);
    await page.waitForTimeout(300);
    await expect(undo(page)).toHaveAttribute("aria-busy", "true");
    expect(deletes).toBe(1);
    const beside = await besideButtons(page);
    expect(await noticeAt(page, beside)).toBe(true);
    await page.touchscreen.tap(beside.x, beside.y);
    await gone(page);
    release();
    await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了，还没被读过。");
    expect(await coreHas(page, id)).toBe(false);
    // A notice with nothing to press: a tap on it takes it away too.
    await settled(page);
    const plain = await middle(said(page));
    await page.touchscreen.tap(plain.x, plain.y);
    await gone(page);
  });

  test("a tap on Write something is that button's: the layer opens", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await settled(page);
    const onWrite = await middle(write(page));
    await page.touchscreen.tap(onWrite.x, onWrite.y);
    await expect(sheet(page)).toBeVisible();
  });

  test("a finger moved up on it takes it away, also from where Undo is, and undoes nothing; moved down or across it stays", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const id = await saveByPlus(page);
    await settled(page);
    let deletes = 0;
    page.on("request", (r) => void (isDelete(r) && deletes++));
    const on = await middle(sentence(page));
    await finger(page, on, 0, 60);
    await finger(page, on, 90, -30);
    await finger(page, on, -90, 0);
    await page.waitForTimeout(200);
    await expect(said(page)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await finger(page, on, 0, -40);
    await gone(page);
    // The page under it has more below and did not move with the finger.
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeGreaterThan(40);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // Once more, with the finger put down on Undo.
    await plus(page).click();
    await expect(sentence(page)).toHaveText("这个之前已经存过了。");
    await onBoard(page, { text: TEXT });
    await plus(page).click();
    await expect(undo(page)).toBeVisible();
    await settled(page);
    await finger(page, await middle(undo(page)), 0, -40);
    await gone(page);
    await page.waitForTimeout(200);
    expect(deletes).toBe(0);
    expect(await coreHas(page, id)).toBe(true);
  });

  test("a finger held on it and let go is not a tap: it stays; so does a mouse button held, and a short click takes it away", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await settled(page);
    const on = await middle(sentence(page));
    await finger(page, on, 0, 0, 700);
    await page.waitForTimeout(200);
    await expect(said(page)).toBeVisible();
    await page.mouse.move(on.x, on.y);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForTimeout(200);
    await expect(said(page)).toBeVisible();
    await page.mouse.click(on.x, on.y);
    await gone(page);
  });

  // web#338 (a Galaxy S23, internal-qa#200 c7684200699): a finger held on the notice selected a word of it; the
  // phone's browser took the finger from the page at that moment (`pointercancel`, 50 ms after `contextmenu`) and told
  // nothing when it lifted. Let go as far as the page could see, the notice counted six seconds under the finger and
  // went. The browser of these cases makes no long press of a touch that is held (no `contextmenu`, no word selected:
  // read on main, Chromium 159), so a held touch passes here with or without the cause. What is held is the cause:
  // nothing of the notice is selected, and the system's menu for a long press is not shown on it. The hold itself,
  // by Android's own touch input, was read in Chrome on an emulator (the pull request has the readings).
  /** What the system makes of a long press, sent to a part of the notice; false: its menu was not shown. */
  const longPress = (l: Locator, pointerType: string) =>
    l.evaluate((el, type) => el.dispatchEvent(new PointerEvent("contextmenu", { bubbles: true, cancelable: true, pointerType: type })), pointerType);

  test("held, nothing of the notice is selected and the system's menu for a long press is not shown; the mouse's other button keeps its menu (web#338)", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await settled(page);
    expect(await said(page).evaluate((el) => getComputedStyle(el).userSelect)).toBe("none");
    // A press moved along the sentence from end to end, the way words are selected; it lasts over half a second,
    // so it is no tap.
    const words = (await sentence(page).boundingBox())!;
    await page.mouse.move(words.x + 2, words.y + words.height / 2);
    await page.mouse.down();
    await page.mouse.move(words.x + words.width - 2, words.y + words.height / 2, { steps: 8 });
    await page.waitForTimeout(600);
    await page.mouse.up();
    expect(await page.evaluate(() => ({ type: getSelection()!.type, text: String(getSelection()) }))).not.toMatchObject({ type: "Range" });
    expect(await page.evaluate(() => String(getSelection()))).toBe("");
    // The same on what is pressed in it: a word of "Undo" is as good to a long press as one of the sentence.
    await keep(page);
    await undo(page).evaluate((el) => getSelection()!.selectAllChildren(el));
    expect(await page.evaluate(() => String(getSelection()))).toBe("");
    // A long press by a finger or a pen, on the sentence and on a button: the system's menu is not shown.
    expect(await longPress(sentence(page), "touch")).toBe(false);
    expect(await longPress(undo(page), "touch")).toBe(false);
    expect(await longPress(sentence(page), "pen")).toBe(false);
    // A browser whose event does not say what pressed is taken for a phone's.
    expect(await sentence(page).evaluate((el) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })))).toBe(false);
    // The mouse's other button keeps its menu.
    expect(await longPress(sentence(page), "mouse")).toBe(true);
    await expect(said(page)).toBeVisible();
  });

  test("a finger held on it through the browser's touch input: it stays however long, the lift is no tap, and it counts six seconds again from the lift (web#338)", async ({ page, request }) => {
    await page.clock.install();
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await settled(page);
    const on = await middle(sentence(page));
    await said(page).evaluate((el) => el.addEventListener("click", () => ((window as unknown as { __lifted?: boolean }).__lifted = true), true));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...on, id: 1 }] });
    // A press is timed by the browser's own clock, which is not put forward: this much of the hold is waited out.
    await page.waitForTimeout(700);
    await page.clock.fastForward(30000);
    await expect(said(page)).toBeVisible();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    // This browser makes a click of the lift (a phone's makes none after a long press): it has come, and was no tap.
    await expect.poll(() => page.evaluate(() => (window as unknown as { __lifted?: boolean }).__lifted)).toBe(true);
    await page.clock.fastForward(4500);
    await expect(said(page)).toBeVisible();
    await page.clock.fastForward(2000);
    await expect(said(page)).toHaveCount(0);
  });

  // NOT FOR MERGE (web#451). KE_451_SLOW_MEDIA=1: the page is told of a new width 400 ms late, all listeners at once,
  // as a slow machine's late frame would tell it.
  const slowMedia = (page: Page) =>
    process.env.KE_451_SLOW_MEDIA === "1"
      ? page.addInitScript(() => {
          const add = MediaQueryList.prototype.addEventListener;
          let waiting: (() => void)[] = [];
          MediaQueryList.prototype.addEventListener = function (this: MediaQueryList, type: string, fn: unknown, o?: unknown) {
            if (type !== "change" || typeof fn !== "function") return (add as (...a: unknown[]) => void).call(this, type, fn, o);
            return (add as (...a: unknown[]) => void).call(
              this,
              type,
              (ev: Event) => {
                waiting.push(() => (fn as (e: Event) => void).call(this, ev));
                if (waiting.length === 1)
                  setTimeout(() => {
                    const all = waiting;
                    waiting = [];
                    for (const f of all) f();
                  }, 400);
              },
              o,
            );
          } as typeof add;
        })
      : Promise.resolve();

  // NOT FOR MERGE (web#451): the case as it was on main at e6f18a9.
  test("web#451 control: the case as it was", async ({ page, request }) => {
    await slowMedia(page);
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await settled(page);
    await page.setViewportSize({ width: 915, height: 412 });
    await expect(plus(page)).toBeVisible();
    const on = await middle(sentence(page));
    await page.mouse.click(on.x, on.y);
    await page.waitForTimeout(300);
    await expect(said(page)).toBeVisible();
    // web#338 is a phone's.
    expect(await said(page).evaluate((el) => getComputedStyle(el).userSelect)).not.toBe("none");
    expect(await longPress(sentence(page), "touch")).toBe(true);
  });

  test("wider than a phone a click on the notice leaves it; its words are selected and a long press is the system's, as they were", async ({ page, request }) => {
    await slowMedia(page);
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await settled(page);
    await page.setViewportSize({ width: 915, height: 412 });
    await expect(plus(page)).toBeVisible();
    // The page learns that it is no phone's from the browser, with the next frame, and draws again: until then the
    // notice is still a phone's, and a click that came sooner was a phone's tap and took it away (web#451: the click
    // was sent 9 ms after the new width and the notice was gone with it). The row's entry is drawn again with the
    // notice, by the same word of the browser: a phone's "摘要" is "每日摘要" from then on.
    await expect(page.locator('nav.nav [data-entry="digest"] .nav-text')).toHaveText("每日摘要");
    const on = await middle(sentence(page));
    await page.mouse.click(on.x, on.y);
    await page.waitForTimeout(300);
    await expect(said(page)).toBeVisible();
    // web#338 is a phone's.
    expect(await said(page).evaluate((el) => getComputedStyle(el).userSelect)).not.toBe("none");
    expect(await longPress(sentence(page), "touch")).toBe(true);
  });

  test.describe("an iPhone", () => {
    test.use({ userAgent: IPHONE });

    test("the sentence about the system's Paste is taken away by a tap; the read goes on, and what it brings is saved and said", async ({ page, request }) => {
      await start(page, request, { text: LINK, pending: true });
      await plus(page).click();
      await expect(page.locator(".said.waiting")).toBeVisible();
      await settled(page);
      const on = await middle(sentence(page));
      await page.touchscreen.tap(on.x, on.y);
      await gone(page);
      await expect(plus(page)).toHaveAttribute("aria-busy", "true");
      await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
      await expect(sentence(page)).toHaveText("已存入：链接 mp.example.org");
      await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
    });
  });
});

// ---------------------------------------------------------------- where a notice stands (web#328)
// internal-qa#200 (a Galaxy S23) and web#318 c7679879453: the notice of a save lay over Today's title, search and
// calendar, and at 360 wide a tap on the middle of the search opened "Write something". A notice at the top of the
// screen now stands under the page's first row and never over it: on Today under the title, the search and the
// calendar; on a page that has no such row, under its way back; from 761 to 1023 wide under the "Close" of the item
// that slid in as well. What it says, what is pressed in it and how long it stays are as they were.

/** The edges of something on the screen. */
const edges = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { top: b.y, bottom: b.y + b.height, left: b.x, right: b.x + b.width };
};
/** What stands in the page's first row, by what a finger at its middle meets: itself, and not the notice. */
async function clear(page: Page, l: Locator) {
  const at = await middle(l);
  expect(await noticeAt(page, at)).toBe(false);
  expect(await l.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), at)).toBe(true);
}
/** The notice is kept where it stands, as under a finger held on it, so that a slow machine cannot let its eight seconds run out under a case. */
const keep = (page: Page) => said(page).dispatchEvent("pointerdown");

for (const size of [{ width: 360, height: 780 }, { width: 390, height: 844 }])
  test.describe(`a notice stands under the page's first row (${size.width} wide)`, () => {
    test.use({ viewport: size });
    const row = (page: Page) => page.locator(".page-head-today .page-title");
    const title = (page: Page) => page.locator(".page-head-today h1");
    const search = (page: Page) => page.getByTestId("today-search-open");
    const calendar = (page: Page) => page.locator(".today-cal-icon");

    test("Today: the notice of a save begins 8 under the title, the search and the calendar, from its first frame on; it is clear of the bottom row, and the search is pressed with the notice up", async ({ page, request }) => {
      await start(page, request, { text: LINK });
      const head = await edges(row(page));
      await saveByPlus(page);
      await expect(undo(page)).toBeVisible();
      // While it comes down: at each of these moments of its 240 ms the three are what a finger meets.
      for (const ms of [0, 60, 120, 180, 239]) {
        await said(page).evaluate((el, at) => el.getAnimations().forEach((a) => (a.pause(), (a.currentTime = at))), ms);
        for (const l of [title(page), search(page), calendar(page)]) await clear(page, l);
      }
      await said(page).evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
      await settled(page);
      const note = await edges(said(page));
      expect(note.top).toBeGreaterThan(head.bottom);
      expect(Math.round(note.top - head.bottom)).toBe(8);
      for (const l of [title(page), search(page), calendar(page)]) {
        expect(note.top).toBeGreaterThan((await edges(l)).bottom);
        await clear(page, l);
      }
      expect(note.bottom).toBeLessThan((await edges(page.locator("nav.nav"))).top);
      expect(note.bottom).toBeLessThan((await edges(plus(page))).top);
      // The search is pressed at its middle with the notice up: it opens, the notice stays, and no layer opens.
      const onSearch = await middle(search(page));
      await page.touchscreen.tap(onSearch.x, onSearch.y);
      await expect(search(page)).toHaveAttribute("aria-expanded", "true");
      await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
      await expect(sheet(page)).toHaveCount(0);
    });

    test("Today: the calendar is pressed with the notice up; on the month, which has no such row, a notice is under the way back", async ({ page, request }) => {
      await start(page, request, { text: LINK });
      await saveByPlus(page);
      await expect(undo(page)).toBeVisible();
      await settled(page);
      await keep(page);
      const onCalendar = await middle(calendar(page));
      await page.touchscreen.tap(onCalendar.x, onCalendar.y);
      const back = page.getByTestId("calendar-back");
      await expect(back).toBeVisible();
      // The notice of a save goes when the page is left, as it always did (QA #76). The "+" is on this page too.
      await expect(said(page)).toHaveCount(0);
      await plus(page).click();
      await expect(said(page).locator("> span").first()).toHaveText("这个之前已经存过了。");
      await settled(page);
      await keep(page);
      await expect.poll(async () => Math.round((await edges(said(page))).top - (await edges(back)).bottom)).toBe(8);
      await clear(page, back);
    });

    test("the page moved up: the notice follows the row to the top of the screen, and comes back down with it", async ({ page, request }) => {
      await start(page, request, { text: LINK });
      const head = await edges(row(page));
      await saveByPlus(page);
      await expect(undo(page)).toBeVisible();
      await settled(page);
      await keep(page);
      const top = async () => Math.round((await edges(said(page))).top);
      expect(await top()).toBe(Math.round(head.bottom) + 8);
      // Moved up by 30: the row has 30 less of the screen, and the notice is 8 under it still.
      await page.evaluate(() => scrollTo(0, 30));
      await expect.poll(top).toBe(Math.round(head.bottom) - 30 + 8);
      // The row is off the screen: the notice is at the top, where it always was.
      await page.evaluate(() => scrollTo(0, 300));
      await expect.poll(top).toBe(8);
      await page.evaluate(() => scrollTo(0, 0));
      await expect.poll(top).toBe(Math.round(head.bottom) + 8);
      // Something comes in above the row (the strip that says notifications stopped comes in like that, late): the
      // row is lower by its height, and so is the notice. Here nothing is scrolled, the window keeps its size, the
      // page keeps its height and nothing of the app is drawn again: no event tells of it, the notice has to look.
      const high = () => page.evaluate(() => document.documentElement.scrollHeight);
      const before = await high();
      await page.evaluate(() => {
        const main = document.querySelector<HTMLElement>("main.main")!;
        // The page is held at the height it has, so that what comes in does not make it higher.
        main.style.height = `${main.getBoundingClientRect().height}px`;
        main.style.overflow = "hidden";
        const strip = document.createElement("div");
        strip.style.height = "40px";
        main.prepend(strip);
      });
      expect(await high()).toBe(before);
      await expect.poll(top).toBe(Math.round(head.bottom) + 40 + 8);
    });

    test("a notice carried on to a conversation's page is under that page's head, which gets its height after the page is drawn", async ({ page, request }) => {
      await reset(request);
      expect((await request.post("/__test/today-items", { data: { items: [{ id: "w328_talk", title: "要聊的这一条", url: "https://talk.example/p", age_ms: 3_600_000, analysis: { verdict: "worth_deep_dive", summary: "一句概述。" } }] } })).ok()).toBe(true);
      await board(page);
      await signIn(page);
      await page.goto("/item/w328_talk");
      await page.getByRole("button", { name: "看过了" }).click();
      await expect(said(page)).toContainText("标了看过了。");
      await keep(page);
      await page.getByTestId("chat-open").click();
      const headOf = page.locator(".chat-header");
      await expect(headOf).toBeVisible();
      await expect(said(page)).toBeVisible();
      // The page draws its head once while the conversation is read and once more, as another element, when it has
      // been read: a head found a moment before that is no longer on the page when it is measured, and has no box.
      // That is not the gap being wrong, so it is looked at again (it was a TypeError, in 11 runs of 60 on main).
      await expect
        .poll(async () => {
          const [notice, head] = [await said(page).boundingBox(), await headOf.boundingBox()];
          return notice && head ? Math.round(notice.y - (head.y + head.height)) : null;
        })
        .toBe(8);
      await expect(async () => clear(page, page.getByTestId("ask-back"))).toPass();
    });

    test("a page with a name: the notice is under the name; an item's page, which has none: under the way back, which is pressed with the notice up", async ({ page, request }) => {
      await start(page, request, { text: LINK });
      const item = await page.locator(".page.today li.today-row").first().getAttribute("data-item");
      for (const path of ["/digest", "/notes", "/notes/queue", "/assistants"]) {
        await page.goto(path);
        const name = page.locator(".page-title h1");
        await expect(name).toBeVisible();
        await plus(page).click();
        await expect(said(page)).toBeVisible();
        await settled(page);
        await keep(page);
        // What the page shows above its name comes a moment after the name (the status asked of the core): the notice follows.
        await expect.poll(async () => Math.round((await edges(said(page))).top - (await edges(page.locator(".page-title"))).bottom), { message: path }).toBe(8);
        await clear(page, name);
      }
      await page.goto(`/item/${item}`);
      const back = page.locator(".item-top .back");
      await expect(back).toBeVisible();
      await plus(page).click();
      await expect(said(page)).toBeVisible();
      await settled(page);
      await keep(page);
      await expect.poll(async () => Math.round((await edges(said(page))).top - (await edges(page.locator(".item-top"))).bottom)).toBe(8);
      await clear(page, back);
      const onBack = await middle(back);
      await page.touchscreen.tap(onBack.x, onBack.y);
      await expect(page.locator(".page.today")).toBeVisible();
    });
  });

for (const size of [{ width: 768, height: 1024 }, { width: 1023, height: 768 }])
  test(`${size.width} wide, an item slid in from the right with a notice up: the notice is under its "Close", with Today at its top and with Today moved up, and "Close" is pressed`, async ({ page, request }) => {
    // Since web#285 the row with its "+" is at these widths too, so a save's notice is this width's own and goes when
    // an item is opened (QA #76), and with an item slid in the row is under the dimming and cannot be pressed. The
    // notice that can stand beside a slid-in item is one said from the item itself: it is set to be kept. It stays
    // when the item is shut. A list long enough to be moved up at these sizes.
    await page.setViewportSize(size);
    await reset(request);
    const many = Array.from({ length: 14 }, (_, n) => ({ id: `w328_${n}`, title: `第 ${n + 1} 条`, url: `https://more${n}.example/p`, age_ms: (n + 1) * 3_600_000, analysis: { verdict: "good_to_know", summary: "一句概述。" } }));
    expect((await request.post("/__test/today-items", { data: { items: many } })).ok()).toBe(true);
    await board(page, { text: LINK });
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    const slide = page.getByTestId("slide");
    const close = slide.getByTestId("panel-close");
    const row = page.locator(".page-head-today .page-title");
    /** The words of "Close" themselves, where a finger would aim. */
    const words = () =>
      close.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      });
    /** A card pressed, its item has slid in; `press`: it is set to be kept for good, which says a sentence. The notice is up. */
    const slideIn = async (id: string, press = false) => {
      await page.locator(`li.today-row[data-item="${id}"] a.tcard`).click();
      await expect(slide).toBeVisible();
      await expect.poll(() => slide.evaluate((el) => el.getAnimations().length)).toBe(0);
      if (press) await slide.getByTestId("kept-for").selectOption("never");
      await expect(said(page)).toBeVisible();
      await settled(page);
      await keep(page);
    };
    /** What is at the middle of the words of "Close" is "Close", not the notice; pressed there, the item is shut and the notice stays. */
    const pressClose = async () => {
      const at = await words();
      expect(await noticeAt(page, at)).toBe(false);
      expect(await close.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), at)).toBe(true);
      await page.mouse.click(at.x, at.y);
      await expect(slide).toHaveCount(0);
      await expect(page.locator(".page.today")).toBeVisible();
      await expect(said(page)).toBeVisible();
    };

    // Today at its top: the notice is under Today's first row, which is lower than "Close", and so under both.
    await slideIn("w328_1", true);
    let note = await edges(said(page));
    expect(Math.round(note.top - (await edges(row)).bottom)).toBe(8);
    expect(note.top).toBeGreaterThan((await edges(close)).bottom);
    await pressClose();

    // Today moved up until its first row is off the screen: the notice would be at the top of the screen, where the
    // words of "Close" are; with the item slid in it is 8 under "Close".
    await page.evaluate(() => scrollTo(0, 240));
    await expect.poll(async () => (await edges(row)).bottom).toBeLessThan(0);
    await expect.poll(async () => Math.round((await edges(said(page))).top)).toBe(8);
    await slideIn("w328_5");
    await expect.poll(async () => Math.round((await edges(said(page))).top - (await edges(close)).bottom)).toBe(8);
    // (This sentence is shorter than a save's and ends just left of the words of "Close"; a longer one would have
    // been over them, which is why it stands under "Close" and not at the top.)
    await pressClose();
    // The item shut, nothing is left on the screen to stand under: the notice is at the top again.
    await expect.poll(async () => Math.round((await edges(said(page))).top)).toBe(8);
  });

// ---------------------------------------------------------------- waiting for the clipboard

test("while the clipboard is awaited the + says so; pressed again it lets the read go and opens the layer, and what the read brings later is not saved", async ({ page, request }) => {
  await start(page, request, { text: LINK, pending: true });
  const before = (await state(request)).counts.items;
  await plus(page).click();
  await expect(plus(page)).toHaveAttribute("aria-busy", "true");
  // Not an iPhone: no system "Paste" is waited for, so nothing is said of one.
  await page.waitForTimeout(400);
  await expect(page.locator(".said.waiting")).toHaveCount(0);
  await plus(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
  await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
  await page.waitForTimeout(300);
  expect((await state(request)).counts.items).toBe(before);
  await expect(sheet(page).locator("textarea")).toHaveValue("");
});

test.describe("an iPhone", () => {
  test.use({ userAgent: IPHONE });

  test("the sentence about the system's Paste stands while the read waits, with a gold ring on the +; Paste pressed, it is the notice of the save", async ({ page, request }) => {
    await start(page, request, { text: LINK, pending: true });
    await plus(page).click();
    const waiting = page.locator(".said.waiting");
    await expect(waiting).toHaveText("再点一下旁边的「粘贴」，就存进来了。iPhone 每次都要你点这一下。");
    await expect(waiting.locator(".said-act")).toHaveCount(0);
    await expect(plus(page)).toHaveAttribute("aria-busy", "true");
    const ring = await plus(page).evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, color: getComputedStyle(el).outlineColor, opacity: getComputedStyle(el).opacity }));
    expect(ring.style).toBe("solid");
    expect(ring.opacity).toBe("1");
    // It does not go by itself while the read waits.
    await page.waitForTimeout(600);
    await expect(waiting).toBeVisible();
    await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
    await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
    await expect(page.locator(".said.waiting")).toHaveCount(0);
    await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
  });

  test("Paste not pressed: nothing is saved, the clipboard is not asked a second time, and the quiet sentence offers the layer", async ({ page, request }) => {
    await start(page, request, { text: LINK, pending: true });
    const before = (await state(request)).counts.items;
    await plus(page).click();
    await expect(page.locator(".said.waiting")).toBeVisible();
    // The user pressed somewhere else: the system takes its "Paste" away and the read is refused.
    await onBoard(page, { refuse: true });
    await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
    await expect(said(page).locator("> span").first()).toHaveText("剪贴板里没有能存的东西。");
    await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
    expect(await reads(page)).toMatchObject({ reads: 1, readTexts: 0 });
    expect((await state(request)).counts.items).toBe(before);
  });

  test("a read answered at once shows no sentence about Paste", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
    await expect(page.locator(".said.waiting")).toHaveCount(0);
  });

  test.describe("in English", () => {
    test.use({ locale: "en-US" });
    test("the sentence about Paste", async ({ page, request }) => {
      await start(page, request, { text: LINK, pending: true });
      await plus(page).click();
      await expect(page.locator(".said.waiting")).toHaveText("Tap “Paste” next to it and it’s saved. iPhone asks for this tap every time.");
    });
  });
});

// KE v2 用户体验 (web#318 c7677262456): on an iPad the sentence says iPad; where it cannot be told which of the two it
// is, neither is named and the half that names one is left out.
for (const [device, userAgent, inChinese, inEnglish] of [
  ["an iPad", IPAD, "再点一下旁边的「粘贴」，就存进来了。iPad 每次都要你点这一下。", "Tap “Paste” next to it and it’s saved. iPad asks for this tap every time."],
  ["an iPod touch, which is neither", IPOD, "再点一下旁边的「粘贴」，就存进来了。", "Tap “Paste” next to it and it’s saved."],
] as const) {
  test.describe(device, () => {
    test.use({ userAgent });
    test("the sentence about the system's Paste", async ({ page, request }) => {
      await start(page, request, { text: LINK, pending: true });
      await plus(page).click();
      await expect(page.locator(".said.waiting")).toHaveText(inChinese);
      await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
      await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
    });
    test.describe("in English", () => {
      test.use({ locale: "en-US" });
      test("the sentence about the system's Paste", async ({ page, request }) => {
        await start(page, request, { text: LINK, pending: true });
        await plus(page).click();
        await expect(page.locator(".said.waiting")).toHaveText(inEnglish);
      });
    });
  });
}

// ---------------------------------------------------------------- a phone turned on its side

// Until web#285 a screen wider than a phone had a bar at the foot of Today in the row's place, another component, and
// what was being typed had to be carried from the one to the other. The row is one and the same at every width now:
// turned on its side the phone still has its row and its "+", and the box that was open stays open, on every page.
test.describe("a phone turned on its side crosses the width of a phone: the row stays, and the box with what is in it", () => {
  const TYPED = "写到一半的一段话";
  const SIDEWAYS = { width: 915, height: 412 };
  const typing = async (page: Page) => {
    await plus(page).click();
    await page.getByTestId("said-write").click();
    await sheet(page).locator("textarea").fill(TYPED);
  };

  test("on Today what was being typed stays in the box when the phone is turned, and when it is upright again; saved from there", async ({ page, request }) => {
    await start(page, request);
    const upright = page.viewportSize()!;
    await typing(page);
    await page.setViewportSize(SIDEWAYS);
    await expect(plus(page)).toBeVisible();
    await expect(page.locator(".savebar")).toHaveCount(0);
    await expect(sheet(page).locator("textarea")).toHaveValue(TYPED);
    // The box is whole on the lower screen: nothing of it is off the screen's edges.
    await expect
      .poll(() => sheet(page).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }))
      .toBe(true);
    await page.setViewportSize(upright);
    await expect(plus(page)).toBeVisible();
    await expect(sheet(page).locator("textarea")).toHaveValue(TYPED);
    await page.getByTestId("inbox-save").click();
    await expect(said(page).locator("> span").first()).toHaveText(`已存入：一段文字（${[...TYPED].length} 字）`);
    await expect(sheet(page)).toHaveCount(0);
    // Saved, it is nobody's any more: another turn brings no box.
    await page.setViewportSize(SIDEWAYS);
    await expect(plus(page)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
  });

  test("on another page too it stays where it is, turned and upright again", async ({ page, request }) => {
    await start(page, request);
    const upright = page.viewportSize()!;
    await page.goto("/notes");
    await typing(page);
    await page.setViewportSize(SIDEWAYS);
    await expect(plus(page)).toBeVisible();
    await expect(sheet(page).locator("textarea")).toHaveValue(TYPED);
    await page.setViewportSize(upright);
    await expect(sheet(page).locator("textarea")).toHaveValue(TYPED);
  });

  test("a box that is open and empty stays open through the turn, and one that was shut is not opened by it", async ({ page, request }) => {
    await start(page, request);
    const upright = page.viewportSize()!;
    await plus(page).click();
    await page.getByTestId("said-write").click();
    await expect(sheet(page)).toBeVisible();
    await page.setViewportSize(SIDEWAYS);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator("textarea")).toHaveValue("");
    await page.setViewportSize(upright);
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await page.setViewportSize(SIDEWAYS);
    await expect(plus(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(sheet(page)).toHaveCount(0);
    await page.setViewportSize(upright);
    await page.waitForTimeout(300);
    await expect(sheet(page)).toHaveCount(0);
  });

  test("it is one sign-in's: after a sign-out nothing of it comes back", async ({ page, request }) => {
    await start(page, request);
    const upright = page.viewportSize()!;
    await page.goto("/assistants/account");
    await typing(page);
    await page.setViewportSize(SIDEWAYS);
    await expect(sheet(page).locator("textarea")).toHaveValue(TYPED);
    // The box is shut by hand with its words still in it (they are kept for the next opening), then the page signs out.
    await sheet(page).getByRole("button", { name: "关闭" }).click();
    await expect(sheet(page)).toHaveCount(0);
    await page.getByTestId("account").locator('[data-part="session"] button').click();
    // Signed in again on the same page, with no load in between.
    await page.locator('input[type="email"]').fill(EMAIL);
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await page.locator('input[name="code"]').fill(await loginCode(page.request));
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toHaveCount(0);
    await page.setViewportSize(upright);
    await expect(plus(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(sheet(page)).toHaveCount(0);
    // And the box the next sign-in opens has none of those words.
    await plus(page).click();
    await page.getByTestId("said-write").click();
    await expect(sheet(page).locator("textarea")).toHaveValue("");
  });
});

// ---------------------------------------------------------------- Getting started
// KE v2 用户体验 (web#318 c7677262456, then c7679009817): the first step spoke of the two buttons at the foot of Today,
// which a phone no longer has. On a phone it speaks of the "+", and of "选择文件" in the layer "写一段" opens; a wide
// screen's sentence is as it was. Of the ways to save, the one on this page names what this width has and then what
// the other has, and the iPhone's speaks of the "+" at either width.
const START_STEP = (page: Page) => page.getByTestId("start").locator(".start-steps > li").first().locator("p");
/** The sentence of a way to save, by its place: 0 on this page, 2 the iPhone. */
const START_WAY = (page: Page, n: number) => page.getByTestId("start").locator(".start-ways dd").nth(n);

test("Getting started's first step speaks of the + at every width (no screen has the two buttons, web#285), in the phone's words below 1024 px and the desktop's from there", async ({ page, request }) => {
  await start(page, request);
  await page.goto("/start");
  await expect(START_STEP(page)).toHaveText("复制一个链接或一段文字，回到这里点下面的「+」，就存进来了。想自己写，按住「+」。");
  // The same page made wide: the row with its "+" is what is there too. From 1024 px a press on it opens the box and
  // reads nothing, so the sentence there is the desktop's (no copying first, no holding).
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(plus(page)).toBeVisible();
  await expect(START_STEP(page)).toHaveText("点左下角的「+」，把链接或文字贴进去，或者直接写。");
  // Between the two (761 to 1023 px) the "+" is the phone's, and so is the sentence.
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(START_STEP(page)).toHaveText("复制一个链接或一段文字，回到这里点下面的「+」，就存进来了。想自己写，按住「+」。");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(START_STEP(page)).not.toContainText("从剪贴板存入");
  // Back at a phone's width, what the sentence says is so: the + held opens the layer (web#335), and "选择文件" in
  // it asks the system for files.
  await page.setViewportSize({ width: 390, height: 844 });
  await holdPlus(page);
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByTestId("inbox-pick")).toHaveText("选择文件");
  const asked = page.waitForEvent("filechooser");
  await sheet(page).getByTestId("inbox-pick").click();
  expect((await asked).isMultiple()).toBe(true);
});

test("of the ways to save, the one on this page is the + at the foot of every page, in the desktop's words from 1024 px; the iPhone's speaks of the +", async ({ page, request }) => {
  await start(page, request);
  await page.goto("/start");
  await expect(START_WAY(page, 0)).toHaveText("每一页底部的「+」。");
  await expect(START_WAY(page, 2)).toHaveText("在 iPhone 上用 Safari 打开 keepessence.app，点右下角的「+」。带分享菜单的 iPhone App 还不能下载。");
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(START_WAY(page, 0)).toHaveText("每一页底部的「+」。");
  // From 1024 px the way on this page is said in the desktop's words.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(START_WAY(page, 0)).toHaveText("点左下角的「+」，把链接或文字贴进去，或者直接写。");
  await expect(START_WAY(page, 2)).toHaveText("在 iPhone 上用 Safari 打开 keepessence.app，点右下角的「+」。带分享菜单的 iPhone App 还不能下载。");
});

test("on an account that has saved nothing, Today shows that step with the same words", async ({ page, request }) => {
  await reset(request, { empty: true });
  await board(page);
  await signIn(page);
  await expect(page.getByTestId("start")).toBeVisible();
  await expect(START_STEP(page)).toHaveText("复制一个链接或一段文字，回到这里点下面的「+」，就存进来了。想自己写，按住「+」。");
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });
  test("Getting started's first step on a phone", async ({ page, request }) => {
    await start(page, request);
    await page.goto("/start");
    await expect(START_STEP(page)).toHaveText("Copy a link or some text, come back here and tap “+” below, and it’s saved. To write your own, press and hold “+”.");
    await expect(START_WAY(page, 0)).toHaveText("The “+” at the bottom of every page.");
    await expect(START_WAY(page, 2)).toHaveText("On your iPhone, open keepessence.app in Safari and tap “+” at the bottom right. The iPhone app with its Share menu entry is not available for download yet.");
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(START_STEP(page)).toHaveText("Click “+” at the bottom left, then paste a link or some text, or just write.");
    await expect(START_WAY(page, 0)).toHaveText("Click “+” at the bottom left, then paste a link or some text, or just write.");
    await expect(START_WAY(page, 2)).toHaveText("On your iPhone, open keepessence.app in Safari and tap “+” at the bottom right. The iPhone app with its Share menu entry is not available for download yet.");
    // What the sentence says is so: the + held opens the layer.
    await page.setViewportSize({ width: 390, height: 844 });
    await holdPlus(page);
    await expect(sheet(page).locator("h2")).toHaveText("Write something");
    await expect(sheet(page).getByTestId("inbox-pick")).toHaveText("Choose files");
  });
});

// ---------------------------------------------------------------- the + held (web#335)
// On a phone something is nearly always on the clipboard, and whoever pressed the "+" to write had that saved first
// (a Galaxy S23, web#318 c7683449468). Held for half a second the "+" opens the layer and reads nothing; a press is
// as it was. The four lines these hold are 用户体验's (web#318 c7683488356).

/** A finger put on the "+" and kept there, through the browser's touch input; lifted after `ms`. */
async function holdPlus(page: Page, ms = 700) {
  await finger(page, await middle(plus(page)), 0, 0, ms);
}
const cards = (page: Page) => page.locator(".page.today li.today-row");

test.describe("the + held for half a second (360 wide, a Galaxy S23's width)", () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test("with something on the clipboard: the layer opens with the box focused; the clipboard is not read, nothing is saved, nothing is said, and letting go is not a press as well", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const before = await cards(page).count();
    let saves = 0;
    page.on("request", (r) => void (isSave(r) && saves++));
    const on = await middle(plus(page));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...on, id: 1 }] });
    // Not before the half second is over.
    await page.waitForTimeout(300);
    await expect(sheet(page)).toHaveCount(0);
    // The finger still down: the layer is there, which is how the user knows to let go.
    await expect(sheet(page)).toBeVisible();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect(sheet(page).locator("textarea")).toBeFocused();
    // Long enough for a press to have been read, saved and said.
    await page.waitForTimeout(500);
    expect(await reads(page)).toMatchObject({ reads: 0, readTexts: 0 });
    expect(saves).toBe(0);
    await expect(said(page)).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator("textarea")).toHaveValue("");
    await expect(cards(page)).toHaveCount(before);
  });

  test("a press is as it was: what is on the clipboard is saved, also right after a hold", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const answered = page.waitForResponse((r) => isSave(r.request()));
    const on = await middle(plus(page));
    await page.touchscreen.tap(on.x, on.y);
    await answered;
    await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
    await expect(sheet(page)).toHaveCount(0);
    // Held, shut, pressed: the press after a hold is a press.
    await holdPlus(page);
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await onBoard(page, { text: TEXT });
    const second = page.waitForResponse((r) => isSave(r.request()));
    await page.touchscreen.tap(on.x, on.y);
    await second;
    await expect(said(page).locator("> span").first()).toHaveText(`已存入：一段文字（${TEXT.length} 字）`);
  });

  test("a finger down for less than half a second is a press; one that slides off the + is neither", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const on = await middle(plus(page));
    const answered = page.waitForResponse((r) => isSave(r.request()));
    await finger(page, on, 0, 0, 250);
    await answered;
    await expect(sheet(page)).toHaveCount(0);
    await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
    const readsBefore = (await reads(page)).reads;
    await finger(page, on, -80, 0, 700);
    await page.waitForTimeout(300);
    await expect(sheet(page)).toHaveCount(0);
    expect((await reads(page)).reads).toBe(readsBefore);
  });

  test("held, the system's own long-press menu is not shown and nothing is selected; what the system makes of a long press opens the layer too, and reads nothing", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    // What a long press, a screen reader's long press or the menu key gives the page.
    const shown = await plus(page).evaluate((el) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
    expect(shown).toBe(false);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator("textarea")).toBeFocused();
    expect(await reads(page)).toMatchObject({ reads: 0, readTexts: 0 });
    expect(await page.evaluate(() => String(getSelection()))).toBe("");
    expect(await plus(page).evaluate((el) => getComputedStyle(el).userSelect)).toBe("none");
  });

  // web#341 (a Galaxy S23, internal-qa#200 c7685863688): held for 750 ms or longer, the layer was open under the
  // finger when the phone's own long press came (about 595 ms after the finger went down). It came on the layer, not
  // on the "+": its menu was not stopped there, "写" of the layer's title was selected, and the keyboard went down.
  // The browser of these cases makes no long press of a held touch (see web#338 above), so what is held is the cause:
  // under the held finger is the layer; nothing of the layer but the box is selected; the long press's menu is not
  // shown on it. The hold itself is a real phone's to say.
  test("held on past the half second: the finger is on the layer that opened; nothing of it but the box is selected and the system's menu for a long press is not shown there; the box keeps the focus (web#341)", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const scrim = page.locator(".compose-scrim");
    const title = sheet(page).locator("h2");
    const box = sheet(page).locator("textarea");
    const longPress = (l: Locator, pointerType: string) =>
      l.evaluate((el, type) => el.dispatchEvent(new PointerEvent("contextmenu", { bubbles: true, cancelable: true, pointerType: type })), pointerType);
    const on = await middle(plus(page));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...on, id: 1 }] });
    await expect(sheet(page)).toBeVisible();
    // The finger has not moved, and what is under it now is the layer, not the "+".
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className, on)).toBe("compose-scrim");
    for (const part of [scrim, title, sheet(page).getByRole("button").first()]) expect(await part.evaluate((el) => getComputedStyle(el).userSelect)).toBe("none");
    expect(await box.evaluate((el) => getComputedStyle(el).userSelect)).toBe("text");
    // The long press of the finger that holds: no menu, whatever the browser says pressed, and wherever it falls.
    expect(await longPress(scrim, "touch")).toBe(false);
    expect(await scrim.evaluate((el) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })))).toBe(false);
    expect(await longPress(box, "touch")).toBe(false);
    await title.evaluate((el) => getSelection()!.selectAllChildren(el));
    expect(await page.evaluate(() => String(getSelection()))).toBe("");
    await expect(box).toBeFocused();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect(box).toBeFocused();
    await expect(sheet(page)).toBeVisible();
    // The finger off, a long press on the layer still has no menu and selects no word of it; in the box it has the
    // system's menu, which is how one pastes, and the mouse's other button keeps its own.
    await page.waitForTimeout(450);
    expect(await longPress(scrim, "touch")).toBe(false);
    expect(await longPress(title, "touch")).toBe(false);
    expect(await longPress(title, "pen")).toBe(false);
    expect(await longPress(box, "touch")).toBe(true);
    expect(await longPress(scrim, "mouse")).toBe(true);
    await box.fill("一二三");
    await box.evaluate((el: HTMLTextAreaElement) => el.select());
    expect(await box.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe("一二三");
  });

  test("held while a read still waits: that read is let go, and what it brings later is not saved", async ({ page, request }) => {
    await start(page, request, { text: LINK, pending: true });
    let saves = 0;
    page.on("request", (r) => void (isSave(r) && saves++));
    await plus(page).click();
    await expect(plus(page)).toHaveAttribute("aria-busy", "true");
    await holdPlus(page);
    await expect(sheet(page)).toBeVisible();
    await page.evaluate(() => (window as unknown as { __board: { release?: () => void } }).__board.release?.());
    await page.waitForTimeout(400);
    expect(saves).toBe(0);
    await expect(sheet(page).locator("textarea")).toHaveValue("");
  });

  test("after Undo the sentence has Write something: pressed, the layer opens and the item that press made is not in the list", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    const before = await cards(page).count();
    const id = await saveByPlus(page);
    await expect(page.locator(`[data-item="${id}"]`)).toBeVisible();
    await undo(page).click();
    await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了，还没被读过。");
    await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
    await settled(page);
    const onWrite = await middle(write(page));
    await page.touchscreen.tap(onWrite.x, onWrite.y);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator("textarea")).toBeFocused();
    await expect(page.locator(`[data-item="${id}"]`)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(before);
    expect(await coreHas(page, id)).toBe(false);
    expect((await reads(page)).reads).toBe(1);
  });

  test("the same after an undo past ten seconds", async ({ page, request }) => {
    await page.clock.install();
    await start(page, request, { text: LINK });
    await saveByPlus(page);
    await undo(page).focus();
    await page.clock.fastForward(10500);
    await undo(page).click();
    await expect(said(page).locator("> span").first()).toHaveText("已撤销，这一条删掉了。它存进来超过 10 秒，可能已经被读过。");
    await expect(said(page).locator(".said-act")).toHaveText(["写一段"]);
  });
});

// ---------------------------------------------------------------- one sign-in's
// Found in review (web#318, Ke 复核): the notice of a save, and a read or a save still on its way, outlived the sign-in
// they belonged to. The notice stood on the sign-in page with "Undo", and before whoever signed in next, where a
// delete answered "not there" was said to be an undo; a read answered after the next sign-in saved what was on the
// clipboard into that account. Each of them now ends with the sign-in: nothing is said, nothing more is sent.

test.describe("the notice, and a read or a save still on its way, are the sign-in's that asked", () => {
  const signedOut = (page: Page) => page.locator('input[type="email"]');
  /** Signs out on the account page, where the row and its "+" are too. No load: the page that was open is the page that goes on. */
  const signOut = async (page: Page) => {
    await page.getByTestId("account").locator('[data-part="session"] button').click();
    await expect(signedOut(page)).toBeVisible();
  };
  const signInAgain = async (page: Page) => {
    await signedOut(page).fill(EMAIL);
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await page.locator('input[name="code"]').fill(await loginCode(page.request));
    await page.locator('button[type="submit"]').click();
    await expect(plus(page)).toBeVisible();
  };
  const onAccount = async (page: Page, request: Parameters<typeof reset>[0], what: Board) => {
    await start(page, request, what);
    await page.goto("/assistants/account");
    await expect(page.getByTestId("account")).toBeVisible();
    await expect(plus(page)).toBeVisible();
  };
  /** Requests of one kind are held back until `release` is called, then go on to the core as they are. */
  const hold = async (page: Page, path: RegExp, method: string) => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await page.route(path, async (route) => {
      if (route.request().method() !== method) return route.fallback();
      await held;
      await route.fallback();
    });
    return release;
  };

  test("signed out, the notice of a save and what it had to press are not on the sign-in page, nor there after the next sign-in; the item is where it was saved", async ({ page, request }) => {
    await onAccount(page, request, { text: LINK });
    const id = await saveByPlus(page);
    await expect(undo(page)).toBeVisible();
    await signOut(page);
    // At once, not once its eight seconds are over.
    expect(await said(page).count()).toBe(0);
    await signInAgain(page);
    expect(await said(page).count()).toBe(0);
    expect(await coreHas(page, id)).toBe(true);
  });

  test("a session the core has ended takes the notice with it as well", async ({ page, request }) => {
    await start(page, request, { text: LINK });
    // The list is read again after a save, and that read is told the credential no longer holds.
    await page.route(/\/v1\/items\?/, (route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: { code: "unauthorized", message: "" } }) }));
    await saveByPlus(page);
    await expect(signedOut(page)).toBeVisible();
    expect(await said(page).count()).toBe(0);
  });

  test("Undo pressed, and its delete unanswered when the page signs out: nothing is said on the sign-in page when the answer comes", async ({ page, request }) => {
    await onAccount(page, request, { text: LINK });
    await saveByPlus(page);
    const release = await hold(page, /\/v1\/items\/[^/?]+$/, "DELETE");
    const asked = page.waitForRequest(isDelete);
    await undo(page).click();
    await asked;
    await signOut(page);
    const answer = page.waitForResponse((r) => isDelete(r.request()));
    release();
    await answer;
    await page.waitForTimeout(300);
    expect(await said(page).count()).toBe(0);
  });

  test("a read that still waits when the page signs out saves nothing when it answers, and says nothing on the sign-in page", async ({ page, request }) => {
    await onAccount(page, request, { text: LINK, pending: true });
    const before = (await state(request)).counts.items;
    const saves: string[] = [];
    page.on("request", (r) => isSave(r) && saves.push(r.url()));
    await plus(page).click();
    await expect(plus(page)).toHaveAttribute("aria-busy", "true");
    await signOut(page);
    await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
    await page.waitForTimeout(400);
    expect(saves).toEqual([]);
    expect(await said(page).count()).toBe(0);
    expect((await state(request)).counts.items).toBe(before);
  });

  test("answered after the next sign-in, that read saves nothing into it: no request, no notice, and the + is at rest", async ({ page, request }) => {
    await onAccount(page, request, { text: LINK, pending: true });
    const before = (await state(request)).counts.items;
    const saves: string[] = [];
    page.on("request", (r) => isSave(r) && saves.push(r.url()));
    await plus(page).click();
    await expect(plus(page)).toHaveAttribute("aria-busy", "true");
    await signOut(page);
    await signInAgain(page);
    await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
    await page.evaluate(() => (window as unknown as { __board: { release: () => void } }).__board.release());
    await page.waitForTimeout(400);
    expect(saves).toEqual([]);
    expect(await said(page).count()).toBe(0);
    expect((await state(request)).counts.items).toBe(before);
    // The "+" of this sign-in is its own: pressed, it reads and saves as ever.
    await onBoard(page, { pending: false });
    await saveByPlus(page);
    await expect(said(page).locator("> span").first()).toHaveText("已存入：链接 mp.example.org");
  });

  // One thing to save, and two (a text and a picture go one after the other): the first is held back on its way.
  for (const [what, name] of [
    [{ text: LINK }, "a save unanswered when the page signs out: nothing is said on the sign-in page when the answer comes, and there is no Try again"],
    [{ text: LINK, image: true }, "of two things to save, the one not yet sent when the page signs out is not sent, and nothing is said of the other"],
  ] as const) {
    test(name, async ({ page, request }) => {
      await onAccount(page, request, what);
      const release = await hold(page, /\/v1\/items$/, "POST");
      const asked = page.waitForRequest(isSave);
      await plus(page).click();
      await asked;
      await signOut(page);
      // From here on: whatever the page sends to the core that is not a read and not the sign-in's own.
      const sent: string[] = [];
      page.on("request", (r) => {
        const path = new URL(r.url()).pathname;
        if (r.method() !== "GET" && path.startsWith("/v1/") && !path.startsWith("/v1/auth/")) sent.push(`${r.method()} ${path}`);
      });
      const answer = page.waitForResponse((r) => isSave(r.request()));
      release();
      await answer;
      await page.waitForTimeout(400);
      expect(sent).toEqual([]);
      expect(await said(page).count()).toBe(0);
      await expect(page.getByTestId("said-retry")).toHaveCount(0);
    });
  }
});

// ---------------------------------------------------------------- Today with nothing in it

test("Today on a day with nothing saved says to copy something and press the + below", async ({ page, request }) => {
  await reset(request);
  await board(page);
  await signIn(page);
  await emptyTodayList(page, request);
  await noSavesToday(page, request, { calendar: true });
  await page.goto("/");
  await expect(page.getByTestId("today-empty")).toHaveText("今天还没存东西。复制一个链接或一段话，再点下面的「+」，就存进来了。");
  // The sentence points down at something that is there.
  await expect(plus(page)).toBeVisible();
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });
  test("Today on a day with nothing saved", async ({ page, request }) => {
    await reset(request);
    await board(page);
    await signIn(page);
    await emptyTodayList(page, request);
    await noSavesToday(page, request, { calendar: true });
    await page.goto("/");
    await expect(page.getByTestId("today-empty")).toHaveText("Nothing saved today yet. Copy a link or some text, then tap “+” below, and it’s saved.");
  });
});
