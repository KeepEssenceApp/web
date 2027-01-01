// project#8 c7571761863 (user experience's ten points) and cto's ruling after it: the item's page lists the notes that came
// out of the item, between the way into the conversation and the original, and the note leads back to its item.
// The notes are read with `GET /v1/notes?item_id=` (the contract's own way, nothing added to it). What is checked: an answer
// kept as a note is on the item's page on coming back, without a reload; with no note there is no block; more than three
// are behind one line; a read of the notes that fails leaves the rest of the page as it is; the note's last line is a link
// while its item is there and plain words once the item is gone.
import { expect, test, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn, actionBar, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

const ITEM = "it_worth";
const TITLE = "租约与认领：一份活怎么只归一个人";
// User experience's words (project#8 c7571761863, points 2 and 4), as they are.
const HEAD = { zh: "这一条的笔记", en: "Notes on this item" };
const ALL = { zh: (n: number) => `看全部 ${n} 篇`, en: (n: number) => `See all ${n}` };
const FROM = { zh: `出自条目「${TITLE}」`, en: `From the item “${TITLE}”` };
// The moment of a note, to the minute (project#8: notes kept from one item on one day are told apart by it too).
const WHEN = { zh: /^\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/, en: /^\d{1,2} [A-Z][a-z]+ (at )?\d{2}:\d{2}$/ };

const block = (page: Page) => page.getByTestId("item-notes");
const lines = (page: Page) => block(page).locator("a.item-note");
const more = (page: Page) => page.getByTestId("item-notes-all");
const top = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.y;

/** A call to the core as this device, from outside the page (another tab, an assistant handing a note in). */
async function core(page: Page, method: "POST" | "DELETE", path: string, data?: unknown) {
  const res = await page.request.fetch(path, {
    method,
    headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Accept-Language": "zh", "Idempotency-Key": `item-notes-${Math.random().toString(36).slice(2)}-${Date.now()}` },
    data,
  });
  expect(res.ok(), `${method} ${path}`).toBe(true);
  return res.status() === 204 ? null : res.json();
}
/** A note handed in for an item the way a pasted-back deep dive is (`POST /v1/notes` with `item_id`). */
async function paste(page: Page, title: string, itemId = ITEM): Promise<string> {
  const note = await core(page, "POST", "/v1/notes", { title, body: `${title}的正文。`, item_id: itemId });
  // The fake orders notes by the moment they were made: two made in the same millisecond have no order to check.
  await page.waitForTimeout(5);
  return note.id;
}
/** Resolves when the page's next read of this item's notes has been answered, with the answer's status. */
const notesRead = (page: Page, itemId = ITEM) =>
  page.waitForResponse((r) => {
    const u = new URL(r.url());
    return r.request().method() === "GET" && u.pathname === "/v1/notes" && u.searchParams.get("item_id") === itemId;
  }).then((r) => r.status());

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const) {
  test(`a question, its answer kept as a note, back on the item: the note is listed without a reload, opens, and leads back to the item (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, `/item/${ITEM}`);
    await expect(page.getByTestId("chat-open")).toBeVisible();
    // Before anything is kept the item has no note, and so no block.
    await expect(block(page)).toHaveCount(0);

    await page.getByTestId("chat-open").click();
    await page.getByTestId("ask-box").fill("这个结论根据原文哪一段？");
    await page.getByTestId("ask-send").click();
    await expect(page.getByTestId("ask-answer")).toHaveCount(1);
    await page.getByTestId("ask-keep").click();
    // The conversation's own words are as they were (point 10).
    await expect(page.getByTestId("ask-kept")).toContainText(lang === "zh" ? "已存成笔记。" : "Saved as a note.");
    await expect(page.getByTestId("ask-kept").getByRole("link")).toHaveText(lang === "zh" ? "看这份笔记" : "See the note");

    // Back to the item by the page's own way back: no reload anywhere in this case.
    let loads = 0;
    page.on("load", () => loads++);
    await page.getByTestId("ask-back").click();
    await expect(page).toHaveURL(new RegExp(`/item/${ITEM}$`));
    await expect(block(page).getByRole("heading", { level: 2 })).toHaveText(HEAD[lang]);
    // The heading is the same kind as the reading's.
    await expect(block(page).locator("h2")).toHaveClass("label");
    await expect(lines(page)).toHaveCount(1);
    // One line: the question the note was kept from (the item's title says nothing on the item's own page) and its
    // moment, and nothing to press on it but the line itself.
    await expect(lines(page).first().locator(".title-clip")).toHaveText("这个结论根据原文哪一段？");
    await expect(lines(page).first().locator(".title-clip")).toHaveAttribute("data-lead", "question");
    await expect(lines(page).first().locator(".small")).toHaveText(WHEN[lang]);
    await expect(block(page).locator("li button, li a a")).toHaveCount(0);
    await expect(more(page)).toHaveCount(0);
    // Under the way into the conversation, above the original (point 1). Beside a list (a wide screen, web#285) the
    // way into the conversation is in the row at the foot of the column: the block is under the reading there.
    const [open, notes, original] = [await top(page, wide(page) ? ".read" : '[data-testid="chat-open"]'), await top(page, '[data-testid="item-notes"]'), await top(page, ".original")];
    expect(open).toBeLessThan(notes);
    expect(notes).toBeLessThan(original);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // The line opens that note.
    const noteId = await lines(page).first().getAttribute("data-note");
    await lines(page).first().click();
    await expect(page).toHaveURL(new RegExp(`/notes/${noteId}$`));
    await expect(page.locator(`article[data-note="${noteId}"]`)).toBeVisible();
    // And the note leads back to its item (point 8).
    const from = page.getByTestId("note-from-item");
    await expect(from).toHaveText(FROM[lang]);
    await expect(from.getByRole("link")).toHaveAttribute("href", `/item/${ITEM}`);
    await from.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/item/${ITEM}$`));
    await expect(lines(page)).toHaveCount(1);
    expect(loads).toBe(0);
  });
}

test("an item with no note has no block and no sentence in its place, also once the read of its notes has answered", async ({ page }) => {
  const read = notesRead(page);
  await signIn(page, `/item/${ITEM}`);
  expect(await read).toBe(200);
  await expect(page.locator(".read")).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(page.locator(`[data-open-item="${ITEM}"]`)).not.toContainText("笔记");
  // The notes of other items (the seed has three) are not this item's.
  await page.goto("/item/d2_w1");
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toHaveAttribute("data-note", "n1");
});

test("a core that does not know the `item_id` filter answers with every note: the item lists its own notes only", async ({ page, request }) => {
  // cto, web#264 c7574011184: the web and the core go live separately; what is listed is told by each note's own `item_id`.
  await reset(request, { no_item_filter: true });
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(".read")).toBeVisible();
  await paste(page, "这一条自己的第一篇");
  await paste(page, "别的条目的一篇", "d2_w1");
  await paste(page, "这一条自己的第二篇");
  // What the core answers the page with: the whole list (the seed's three notes among them), whatever `item_id` was asked for.
  const answered = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/notes" && new URL(r.url()).searchParams.get("item_id") === ITEM);
  await page.reload();
  const all = (await (await answered).json()).notes as { id: string; item_id: string | null }[];
  expect(all.length).toBeGreaterThanOrEqual(6);
  expect(all.some((n) => n.id === "n1")).toBe(true);
  expect(all.filter((n) => n.item_id === ITEM)).toHaveLength(2);
  await expect(lines(page).locator(".title-clip")).toHaveText(["这一条自己的第二篇", "这一条自己的第一篇"]);
  await expect(more(page)).toHaveCount(0);
  // Another item, same core: its own notes (the seed's `n1` and the one pasted for it), none of this item's.
  const other = notesRead(page, "d2_w1");
  await page.goto("/item/d2_w1");
  expect(await other).toBe(200);
  await expect(lines(page)).toHaveCount(2);
  await expect(lines(page).locator(".title-clip").first()).toHaveText("别的条目的一篇");
  await expect(lines(page).nth(1)).toHaveAttribute("data-note", "n1");
  // An item no note came out of: no block, though the core sent every note.
  const none = notesRead(page, "it_know");
  await page.goto("/item/it_know");
  expect(await none).toBe(200);
  await expect(page.locator(".read")).toBeVisible();
  await expect(block(page)).toHaveCount(0);
});

for (const lang of ["zh", "en"] as const) {
  test(`five notes: the three newest, then one line that shows all five; pasted-back notes count like any other (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, `/item/${ITEM}`);
    await expect(page.locator(".read")).toBeVisible();
    for (const n of [1, 2, 3, 4, 5]) await paste(page, `第 ${n} 篇`);
    await page.reload();
    await expect(lines(page).locator(".title-clip")).toHaveText(["第 5 篇", "第 4 篇", "第 3 篇"]);
    await expect(more(page)).toHaveText(ALL[lang](5));
    await more(page).click();
    await expect(lines(page).locator(".title-clip")).toHaveText(["第 5 篇", "第 4 篇", "第 3 篇", "第 2 篇", "第 1 篇"]);
    // Shown once, the line has nothing left to do.
    await expect(more(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("exactly three notes are all listed, with no line under them", async ({ page }) => {
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(".read")).toBeVisible();
  for (const n of [1, 2, 3]) await paste(page, `第 ${n} 篇`);
  await page.reload();
  await expect(lines(page).locator(".title-clip")).toHaveText(["第 3 篇", "第 2 篇", "第 1 篇"]);
  await expect(more(page)).toHaveCount(0);
});

test("the read of the notes answers with an error: no block, no error said, and the rest of the item's page is as it is", async ({ page, request }) => {
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(".read")).toBeVisible();
  await paste(page, "读不到时不该出现的一篇");
  expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/notes$" } })).ok()).toBe(true);
  const read = notesRead(page);
  await page.reload();
  expect(await read).toBe(500);
  await expect(page.locator("h1.item-title")).toContainText(TITLE);
  await expect(page.locator(".read")).toBeVisible();
  await expect(page.getByTestId("chat-open")).toBeVisible();
  await expect(page.locator("details.original")).toBeVisible();
  await expect(actionBar(page)).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("读不到时不该出现的一篇");
  await expect(page.locator(".bad")).toHaveCount(0);
  // The next time the notes can be read they are there.
  const again = notesRead(page);
  await page.reload();
  expect(await again).toBe(200);
  await expect(lines(page)).toHaveCount(1);
});

test("beside a list on a wide screen: the moment the item is read again, a note made since is listed", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "the item sits beside its list on a wide screen only");
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(`[data-open-item="${ITEM}"] .read`)).toBeVisible();
  await expect(page.getByTestId("panel").locator(`[data-open-item="${ITEM}"]`)).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await paste(page, "别处刚存的一篇");
  // Something done on the page tells the lists to look again, and the item beside them is read again with them.
  const read = notesRead(page);
  await page.getByTestId("kept-for").selectOption("never");
  expect(await read).toBe(200);
  await expect(lines(page).locator(".title-clip")).toHaveText(["别处刚存的一篇"]);
});

test("notes that are listed stay when a later read of them answers with an error, and the next read that answers replaces them", async ({ page, request }) => {
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(".read")).toBeVisible();
  await paste(page, "先读到的第一篇");
  await paste(page, "先读到的第二篇");
  const first = notesRead(page);
  await page.reload();
  expect(await first).toBe(200);
  await expect(lines(page).locator(".title-clip")).toHaveText(["先读到的第二篇", "先读到的第一篇"]);
  // A note made since, which the failed read cannot bring: the lines that stay are the ones from before.
  await paste(page, "重读失败时还读不到的一篇");
  expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/notes$" } })).ok()).toBe(true);
  // Something done on the page tells the lists to look again, and the notes are read again with them.
  const failed = notesRead(page);
  await page.getByTestId("kept-for").selectOption("never");
  expect(await failed).toBe(500);
  await expect(page.getByTestId("kept-for")).toHaveValue("never");
  await expect(block(page).locator("h2")).toHaveText(HEAD.zh);
  await expect(lines(page).locator(".title-clip")).toHaveText(["先读到的第二篇", "先读到的第一篇"]);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator(".bad")).toHaveCount(0);
  // The next read that answers is what is listed.
  const again = notesRead(page);
  await page.getByTestId("kept-for").selectOption("90");
  expect(await again).toBe(200);
  await expect(lines(page).locator(".title-clip")).toHaveText(["重读失败时还读不到的一篇", "先读到的第二篇", "先读到的第一篇"]);
});

test("the note of an item that is gone says where it came from in plain words, with nothing to press", async ({ page }) => {
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(".read")).toBeVisible();
  const noteId = await paste(page, "条目没了之后的一篇");
  // While the item is there, the line is the way back to it.
  await page.goto(`/notes/${noteId}`);
  await expect(page.getByTestId("note-from-item").getByRole("link")).toHaveAttribute("href", `/item/${ITEM}`);

  await core(page, "DELETE", `/v1/items/${ITEM}`);
  const asked = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/items/${ITEM}` && r.request().method() === "GET");
  await page.reload();
  expect((await asked).status()).toBe(404);
  const from = page.getByTestId("note-from-item");
  await expect(from).toHaveText(`出自条目「${TITLE}」`);
  await expect(from.locator("a")).toHaveCount(0);
  // The note itself is all there, and nothing is said about the item that could not be read.
  await expect(page.locator(`article[data-note="${noteId}"] h1`)).toHaveText("条目没了之后的一篇");
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("没有这个东西");
});

test("the note of an item that is in a daily digest leads to the item and to the digest", async ({ page }) => {
  await signIn(page, "/notes/n1");
  const from = page.getByTestId("note-from-item");
  await expect(from.getByRole("link")).toHaveAttribute("href", "/item/d2_w1");
  await expect(page.locator('article[data-note="n1"] a[href^="/digest/"]')).toHaveCount(1);
});

// project#8 c7573349527 (user experience; cto's ruling): the last part of the line at the top of a note the reader
// handed in is "你存的" / "saved by you", whichever way it was handed in; the assistant's name before it says who wrote
// it. c7579057186: in Chinese no spaces around the day in "出自…的每日摘要".
const BY_YOU = { zh: "你存的", en: "saved by you" };
const BUILT_IN = { zh: "内置助手", en: "Built-in assistant" };
const topLine = (page: Page, note: string) => page.locator(`article[data-note="${note}"] header .quiet.small`).first();
for (const lang of ["zh", "en"] as const) {
  test(`${lang}: a note pasted back says '${BY_YOU[lang]}' after the name of the assistant talked to, on one line on a phone 390 wide`, async ({ page }) => {
    await pickLang(page, lang);
    await page.setViewportSize({ width: 390, height: 760 });
    await signIn(page, "/notes/n3");
    const line = topLine(page, "n3");
    await expect(line).toHaveText(new RegExp(`^.+ · 阿深 · ${BY_YOU[lang]}$`));
    await expect(line).not.toContainText(/由用户交回|pasted back/);
    const { height, lineHeight } = await line.evaluate((el) => ({ height: el.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(height).toBeLessThan(lineHeight * 1.5);
  });

  test(`${lang}: an answer kept from the conversation says '${BY_YOU[lang]}' after the name of the assistant that answered, not the name a pasted note carries`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, `/item/${ITEM}/chat`);
    await page.getByTestId("ask-box").fill("这个结论根据原文哪一段？");
    await page.getByTestId("ask-send").click();
    await page.getByTestId("ask-keep").click();
    await page.getByTestId("ask-kept").getByRole("link").click();
    await expect(page).toHaveURL(/\/notes\/[\w-]+$/);
    const line = page.locator("article.note header .quiet.small").first();
    // The fake core's built-in assistant is named in Chinese, as an account made in Chinese is in the real one; the
    // note's line names it in the page's own word, as everywhere else (ticket 985).
    await expect(line).toHaveText(new RegExp(`^.+ · ${BUILT_IN[lang]} · ${BY_YOU[lang]}$`));
    await expect(line).not.toContainText("阿深");
  });
}

const DIGEST_LINE = { zh: /^出自\d{1,2}月\d{1,2}日周[一二三四五六日]的每日摘要$/, en: /^From the daily digest of \S+ \d{1,2} [A-Z][a-z]+$/ };
for (const lang of ["zh", "en"] as const) {
  test(`${lang}: the line that leads to the daily digest${lang === "zh" ? " has no space on either side of the day" : " is as it was"}`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, "/notes/n1");
    await expect(page.locator('article[data-note="n1"] a[href^="/digest/"]')).toHaveText(DIGEST_LINE[lang]);
  });
}
