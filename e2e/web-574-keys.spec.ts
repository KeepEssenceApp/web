// "Settings › Devices", the keys (web#574): a request that changes something and gets no answer is given ten seconds,
// then taken back, and the list is read once to learn what became of it. What is held here, for each such request of
// the block and of the list "Your keys" (making a key, "Get a new one", revoking, renaming, clearing a line of the
// record, clearing the record): what the page says when the list shows the change, when it shows that there was none,
// and when the list cannot be read either; that nothing is sent a second time by itself; and, where pressing again
// could make a second key, that nothing asks for that.
//
// No case sits the ten seconds out: the request is held by the case (`page.route`, gone with the page), and the
// page's clock is the case's to move. Nothing is asked of the fake core that outlasts a case. Every name is made up.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const RECORD = [
  { action: "delete", client: "Claude Code", ago_ms: 8 * MIN, title: "为什么慢就是快" },
  { action: "edit", client: "Claude Code", ago_ms: 19 * MIN, title: "把笔记写给一年后的自己" },
  { action: "save", client: "Claude Code", ago_ms: 30 * MIN, title: "长期主义的三个误会" },
];
/** Five keys: two devices connected earlier, three keys made here. The fifth, used last, has a record of three lines. */
const FIVE = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "iPhone 上的快捷指令", kind: "writer", source: "shortcut", used_ms: 6 * HOUR, by: "快捷指令", action: "save", made_ms: 12 * DAY },
  { name: "给新助手留的", kind: "analyzer", made_ms: 3 * HOUR },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "delete", made_ms: 2 * HOUR, activity: RECORD },
];
type Switches = Partial<Record<"key_copy" | "analyzer_key_delete" | "key_delete_keeps_title", boolean>>;
async function keys(request: APIRequestContext, switches: Switches = {}) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, key_delete_keeps_title: true, ...switches }, keys: FIVE } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}

const list = (page: Page) => page.getByTestId("keys-list");
const row = (page: Page, id: string) => list(page).locator(`.key-row[data-key="${id}"]`);
const lines = (page: Page, id: string) => row(page, id).locator(".key-line");
const pick = (page: Page) => page.getByTestId("key-pick");
const said = (page: Page) => page.getByTestId("said");
const BEFORE = "what was on the clipboard before";
const clip = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await page.evaluate((text) => navigator.clipboard.writeText(text), BEFORE);
}
/** A key's row opened. */
async function openRow(page: Page, id: string) {
  await row(page, id).locator(".key-row-head").click();
  await expect(row(page, id).getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
}

// The addresses: one key, the list of keys (read with GET, a key made with POST), a key's record, a line of it.
const KEY = /\/v1\/keys\/[^/]+$/;
const KEYS = /\/v1\/keys$/;
const LOG = /\/v1\/keys\/[^/]+\/activity(\?.*)?$/;
const LINE = /\/v1\/keys\/[^/]+\/activity\/[^/?]+$/;
/** A request of `method` to `at` gets no answer, ever. `reaches`: the core gets it and does what it asks all the same. `n`: how many the page sent. */
async function hold(page: Page, method: string, at: RegExp, reaches = false) {
  const seen = { n: 0 };
  await page.route(at, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    seen.n++;
    if (reaches) await route.fetch().catch(() => null);
  });
  return seen;
}
/** A request of `method` to `at` is answered by a gateway's page, a 404 that is not the core's. `reaches`: the core gets it and does it all the same. */
async function gateway404(page: Page, method: string, at: RegExp, reaches = false) {
  const seen = { n: 0 };
  await page.route(at, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    seen.n++;
    if (reaches) await route.fetch().catch(() => null);
    await route.fulfill({ status: 404, contentType: "text/html", body: "<html><body><h1>404 Not Found</h1></body></html>" });
  });
  return seen;
}
/** What is read at `at` cannot be read: no answer at once (`cut`), none ever (`held`), or a 200 that is not a list (`not a list`). */
const unread = (page: Page, at: RegExp, how: "cut" | "held" | "not a list" = "cut") =>
  page.route(at, (route) => (route.request().method() !== "GET" ? route.fallback() : how === "cut" ? route.abort() : how === "held" ? undefined : route.fulfill({ status: 200, contentType: "application/json", body: "{}" })));
/** How often `at` was read from here on. */
function reads(page: Page, at: RegExp) {
  const seen = { n: 0 };
  page.on("request", (r) => void (r.method() === "GET" && at.test(r.url()) && seen.n++));
  return seen;
}
/** The colour of an element and of the words that explain beside it: one that is not said as what went wrong has the same. */
const sameColourAs = (page: Page, testid: string, plain: string) =>
  page.getByTestId(testid).evaluate((el, sel) => getComputedStyle(el).color === getComputedStyle(el.closest("[role=dialog], form, section")!.querySelector(sel)!).color, plain);

/**
 * The page's clock stopped before something is pressed, so that the press is at a moment that is known to the
 * millisecond: `at(ms)` puts the clock that long after it and leaves it stopped there. Between the two nothing
 * passes on that clock but what the case says, however long the machine takes (web#583).
 */
async function stopped(page: Page) {
  const pressed = (await page.evaluate(() => Date.now())) + 1_000;
  await page.clock.pauseAt(pressed);
  return { at: (ms: number) => page.clock.pauseAt(pressed + ms) };
}
/**
 * What the page had to send by now has been sent: a request of the case's own went out after it and came back, so a
 * count of the page's requests read after this is not one a request is still on its way to.
 */
const settled = (page: Page) => page.evaluate(() => fetch("/v1/meta").then((r) => r.status));

const UNSURE = "没拿到确切的回音，不确定刚才那一步做成了没有。点「再看一次」，看列表现在是什么样。";
const UNSURE_EN = "We didn’t get a clear answer, so we can’t tell whether that went through. Press “Check again” to see what the list shows now.";
const NOT_REVOKED = "没撤成，这把钥匙现在还能用。再点一次「撤掉」。";
const RECORD_LEFT = "没清掉，记录都还在。再点一次。";
const LINE_LEFT = "没清掉，这一条还在。再点一次。";

test.beforeEach(async ({ request }) => reset(request));

// ---------------------------------------------------------------------------------------------------------------
// Making a key. Pressing again could make a second key of the same name, so when it is not known whether the key
// was made nothing is left to press but "Close", and the sentence sends the user to the list.
// ---------------------------------------------------------------------------------------------------------------
const sheet = (page: Page) => page.getByTestId("key-new");
async function fillNew(page: Page, kind: "writer" | "analyzer", name: string) {
  await page.getByTestId("key-new-open").click();
  await sheet(page).locator(`.key-kind[data-kind="${kind}"]`).click();
  await page.getByTestId("key-new-name").fill(name);
  await page.clock.install();
}
const NEW_UNSURE = "没拿到确切的回音，不确定「阳台那台的助手」建好了没有。先关掉，到「你的钥匙」里看一眼：有它，就是建好了；没有，再建一次。";

test("making a key got no answer and the key was made all the same: after ten seconds the list is read, the card closes and the key is picked, said as a key that was made", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await fillNew(page, "writer", "阳台那台的助手");
  const sent = await hold(page, "POST", KEYS, true);
  const read = reads(page, KEYS);
  await page.getByTestId("key-new-create").click();
  await expect.poll(async () => (await state(request)).keys).toBe(4);
  // Short of the ten seconds it waits and says nothing.
  await page.clock.fastForward(9_000);
  await expect(page.getByTestId("key-new-create")).toHaveAttribute("aria-busy", "true");
  expect(await said(page).count()).toBe(0);
  expect(read.n).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，已经选上。接下来把下面这段话交给你的助手。");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  await expect(list(page).locator(".key-row")).toHaveCount(6);
  expect(sent.n).toBe(1);
  expect((await state(request)).keys).toBe(4);
});

test("making a key got no answer and the list has no such key: it is not known, said so with what was typed still there and nothing to press but \"Close\"; closed, the list is read again and nothing was sent twice", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await fillNew(page, "writer", "阳台那台的助手");
  const sent = await hold(page, "POST", KEYS);
  const read = reads(page, KEYS);
  await page.getByTestId("key-new-create").click();
  await page.clock.fastForward(10_500);
  const unsure = page.getByTestId("key-new-unsure");
  await expect(unsure).toHaveText(NEW_UNSURE);
  expect(read.n).toBe(1);
  // Words that explain: not red, no "!", not an alert, and the card is not shaken.
  await expect(unsure).not.toHaveAttribute("role", "alert");
  await expect(unsure).not.toHaveClass(/\bbad\b/);
  expect(await unsure.evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
  await expect(sheet(page)).not.toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  // One button, and it is not one that makes a key; what was filled in is there and cannot be sent again.
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  await expect(page.getByTestId("key-new-create")).toHaveCount(0);
  await expect(page.getByTestId("key-new-name")).toHaveValue("阳台那台的助手");
  await expect(page.getByTestId("key-new-name")).toBeDisabled();
  await expect(sheet(page).locator('.key-kind[data-kind="writer"] input')).toBeChecked();
  await page.getByTestId("key-new-name").press("Enter").catch(() => null);
  expect(sent.n).toBe(1);
  // "Close": the card goes, nothing is said, and the list is read once more.
  await page.getByTestId("key-new-close").click();
  await expect(sheet(page)).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect.poll(() => read.n).toBe(2);
  await expect(list(page).locator(".key-row")).toHaveCount(5);
  expect(sent.n).toBe(1);
  expect((await state(request)).keys).toBe(3);
});

test("making a key got no answer and the list cannot be read either, or is not a list: the same \"not known\", with \"Close\" alone", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await fillNew(page, "analyzer", "阳台那台的助手");
  await hold(page, "POST", KEYS, true);
  await unread(page, KEYS, "held");
  await page.getByTestId("key-new-create").click();
  await page.clock.fastForward(10_500);
  // The list is given ten seconds too.
  await expect(page.getByTestId("key-new-create")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByTestId("key-new-unsure")).toHaveCount(0);
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-new-unsure")).toHaveText(NEW_UNSURE);
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  // Closed with a list that answers again: the key the core made is there.
  await page.unroute(KEYS);
  await page.getByTestId("key-new-close").click();
  await expect(list(page).locator(".key-row")).toHaveCount(6);
  await expect(list(page).locator(".key-row-name > b").first()).toHaveText("阳台那台的助手");
});

test("making a key was answered by a gateway's 404: the list is read at once, and with no such key in it the card says it is not known", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await fillNew(page, "writer", "阳台那台的助手");
  const sent = await gateway404(page, "POST", KEYS);
  const read = reads(page, KEYS);
  await page.getByTestId("key-new-create").click();
  await expect(page.getByTestId("key-new-unsure")).toHaveText(NEW_UNSURE);
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
});

const LOST = "「阳台那台的助手」建好了，但钥匙没送到这里，这一把复制不出来了。把它撤掉，再建一把。";

test("where no copy of a key is kept, a key that got no answer and is in the list was made and can never be copied: said so as what went wrong, with nothing to press but \"Close\", and nothing says it was copied", async ({ page, request }) => {
  await keys(request, { key_copy: false });
  await open(page);
  await fillNew(page, "writer", "阳台那台的助手");
  const sent = await hold(page, "POST", KEYS, true);
  await page.getByTestId("key-new-create").click();
  await expect.poll(async () => (await state(request)).keys).toBe(4);
  await page.clock.fastForward(10_500);
  const lost = page.getByTestId("key-new-lost");
  await expect(lost).toHaveText(LOST);
  // Said as what went wrong: an alert, red, with the "!", and the card shakes its head.
  await expect(lost).toHaveAttribute("role", "alert");
  await expect(lost).toHaveClass(/\bbad\b/);
  expect(await lost.evaluate((el) => getComputedStyle(el, "::before").content)).not.toBe("none");
  await expect(sheet(page)).toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-new-unsure")).toHaveCount(0);
  await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  await expect(page.getByTestId("key-new-create")).toHaveCount(0);
  await expect(page.getByTestId("key-new-name")).toBeDisabled();
  expect(await said(page).count()).toBe(0);
  expect(await clip(page)).toBe(BEFORE);
  // Closed: the key is in the list, to be revoked there, and nothing is said.
  await page.getByTestId("key-new-close").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(list(page).locator(".key-row")).toHaveCount(6);
  await expect(list(page).locator(".key-row-name > b").first()).toHaveText("阳台那台的助手");
  expect(await said(page).count()).toBe(0);
  expect(sent.n).toBe(1);
});

test("where no copy of a key is kept and the list has no such key, or cannot be read: not known, as anywhere; in English the key that can never be copied is said in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await keys(request, { key_copy: false });
  await open(page, "en");
  await fillNew(page, "writer", "阳台那台的助手");
  await hold(page, "POST", KEYS);
  await page.getByTestId("key-new-create").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-new-unsure")).toContainText("we can’t tell whether “阳台那台的助手” was made");
  await expect(page.getByTestId("key-new-lost")).toHaveCount(0);
  await page.getByTestId("key-new-close").click();
  // Once more, and this time the core makes it.
  await page.getByTestId("key-new-open").click();
  await sheet(page).locator('.key-kind[data-kind="writer"]').click();
  await page.getByTestId("key-new-name").fill("阳台那台的助手");
  await page.unroute(KEYS);
  await gateway404(page, "POST", KEYS, true);
  await page.getByTestId("key-new-create").click();
  await expect(page.getByTestId("key-new-lost")).toHaveText("“阳台那台的助手” was made, but its key never reached this page, so it can’t be copied. Revoke it and create a new one.");
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["Close"]);
});

test("in English: not known whether the key was made", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await keys(request);
  await open(page, "en");
  await fillNew(page, "writer", "阳台那台的助手");
  await hold(page, "POST", KEYS);
  await page.getByTestId("key-new-create").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-new-unsure")).toHaveText("We didn’t get a clear answer, so we can’t tell whether “阳台那台的助手” was made. Close this and look under “Your keys”. If it is there, it was made. If not, create it again.");
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["Close"]);
});

for (const [what, answer] of [
  ["a gateway's 502", { status: 502, contentType: "text/html", body: "<h1>Bad Gateway</h1>" }],
  ["a gateway's 503", { status: 503, contentType: "text/html", body: "<h1>Service Unavailable</h1>" }],
  ["a connection that is cut", null],
] as const) {
  test(`making a key was answered by ${what}: that says nothing of the key either; the list is read at once, and the key the core did make is picked and said to be made`, async ({ page, request }) => {
    await keys(request);
    await open(page);
    await fillNew(page, "writer", "阳台那台的助手");
    let sent = 0;
    await page.route(KEYS, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      sent++;
      await route.fetch();
      await (answer ? route.fulfill(answer) : route.abort());
    });
    const read = reads(page, KEYS);
    await page.getByTestId("key-new-create").click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，已经选上。接下来把下面这段话交给你的助手。");
    await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
    // Read to learn that the key was made (and once more by the block, as after any key that is made).
    expect(read.n).toBeGreaterThanOrEqual(1);
    expect(sent).toBe(1);
  });

  test(`making a key was answered by ${what} and the list has no such key: not known, with "Close" alone and no "Create" to press again`, async ({ page, request }) => {
    await keys(request);
    await open(page);
    await fillNew(page, "writer", "阳台那台的助手");
    await page.route(KEYS, (route) => (route.request().method() !== "POST" ? route.fallback() : answer ? route.fulfill(answer) : route.abort()));
    const read = reads(page, KEYS);
    await page.getByTestId("key-new-create").click();
    await expect(page.getByTestId("key-new-unsure")).toHaveText(NEW_UNSURE);
    await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
    await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
    await expect(sheet(page)).not.toHaveAttribute("data-shaken", "1");
    expect(read.n).toBe(1);
  });
}

// web#585: only the core's own JSON 4xx is the core refusing. A 500, the core's or not, is no longer that: it says
// nothing of the key and the list is read (held in web-585.spec.ts).
test("a key the core itself refuses to make, in its own JSON 4xx, is said in the card with the button still there, and the list is not read for it", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await fillNew(page, "writer", "阳台那台的助手");
  const read = reads(page, KEYS);
  await page.route(KEYS, (route) => (route.request().method() === "POST" ? route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "conflict", message: "钥匙已经到上限了，先撤掉不用的。" } }) }) : route.fallback()));
  await page.getByTestId("key-new-create").click();
  await expect(sheet(page)).toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-new-failed")).toHaveText("钥匙已经到上限了，先撤掉不用的。");
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先不建", "建好"]);
  // Another refusal of the core's, with no sentence in it: the system's sentence, and the list is not read either.
  await page.unroute(KEYS);
  await page.route(KEYS, (route) => (route.request().method() === "POST" ? route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited" } }) }) : route.fallback()));
  await page.getByTestId("key-new-create").click();
  await expect(sheet(page)).toHaveAttribute("data-shaken", "2");
  await expect(page.getByTestId("key-new-failed")).toHaveText("出错了，请稍后再试。");
  expect(read.n).toBe(0);
});

// ---------------------------------------------------------------------------------------------------------------
// "Get a new one", for a device connected earlier: the same as making a key.
// ---------------------------------------------------------------------------------------------------------------
const swap = (page: Page) => page.getByTestId("key-swap");
async function askSwap(page: Page, id: string) {
  await pick(page).selectOption(id);
  await page.getByTestId("key-swap-open").click();
  await page.clock.install();
}
const SWAP_UNSURE = "没拿到确切的回音，不确定新钥匙建好了没有。先关掉，到「你的钥匙」里看一眼：多了一把，就是建好了；没有，再来换一次。";

test("\"Get a new one\" got no answer and the new key was made all the same: after ten seconds the list is read, the card closes and the new key is picked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askSwap(page, ids[1]);
  const sent = await hold(page, "POST", KEYS, true);
  await page.getByTestId("key-swap-do").click();
  await expect.poll(async () => (await state(request)).keys).toBe(4);
  await page.clock.fastForward(9_000);
  await expect(page.getByTestId("key-swap-do")).toHaveAttribute("aria-busy", "true");
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(swap(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「iPhone 上的快捷指令」建好了，已经选上。接下来把下面这段话交给你的助手。");
  await expect(pick(page).locator("option:checked")).toHaveText("iPhone 上的快捷指令 · 存入");
  await expect(page.getByTestId("key-copy-key")).toHaveText("复制钥匙");
  expect(sent.n).toBe(1);
  expect((await state(request)).keys).toBe(4);
});

test("\"Get a new one\" got no answer and the list has no new key: it is not known, said so with nothing to press but \"Close\", no \"Get a new one\" and no \"Check again\"; closed, the list is read again", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askSwap(page, ids[1]);
  const sent = await hold(page, "POST", KEYS);
  const read = reads(page, KEYS);
  await page.getByTestId("key-swap-do").click();
  await page.clock.fastForward(10_500);
  const unsure = page.getByTestId("key-swap-unsure");
  await expect(unsure).toHaveText(SWAP_UNSURE);
  await expect(unsure).not.toHaveAttribute("role", "alert");
  expect(await sameColourAs(page, "key-swap-unsure", ".key-sheet-words")).toBe(true);
  await expect(swap(page)).not.toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-swap-failed")).toHaveCount(0);
  await expect(swap(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  await expect(page.getByTestId("key-swap-do")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  expect(read.n).toBe(1);
  await page.getByTestId("key-swap-close").click();
  await expect(swap(page)).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect.poll(() => read.n).toBe(2);
  await expect(pick(page).locator("option")).toHaveCount(5);
  expect(sent.n).toBe(1);
});

test("\"Get a new one\" was answered by a gateway's 404, or the list cannot be read: the same \"not known\"; in English too", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await askSwap(page, ids[1]);
  await gateway404(page, "POST", KEYS, true);
  await unread(page, KEYS);
  await page.getByTestId("key-swap-do").click();
  await expect(page.getByTestId("key-swap-unsure")).toHaveText("We didn’t get a clear answer, so we can’t tell whether the new key was made. Close this and look under “Your keys”. If there is one more, it was made. If not, come back and try again.");
  await expect(swap(page).locator(".key-acts .btn")).toHaveText(["Close"]);
  // Closed with a list that answers: the one more is there.
  await page.unroute(KEYS);
  await page.getByTestId("key-swap-close").click();
  await expect(pick(page).locator("option")).toHaveCount(6);
});

// ---------------------------------------------------------------------------------------------------------------
// Revoking a key: the button beside "Revoke", what is told after the card was closed, and which answers say
// nothing of the key.
// ---------------------------------------------------------------------------------------------------------------
const card = (page: Page) => page.getByTestId("key-revoke");
const beside = (page: Page) => page.getByTestId("key-revoke-keep");
async function askRevoke(page: Page, id: string) {
  await row(page, id).locator(".key-row-head").click();
  await row(page, id).getByTestId("key-revoke-open").click();
  await page.clock.install();
}

test("before \"Revoke\" is pressed the button beside it says \"Keep it\" and sends nothing; once it is pressed it says \"Close\" until there is an outcome, then \"Keep it\" again", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const sent = await hold(page, "DELETE", KEY);
  const read = reads(page, KEYS);
  await expect(card(page).locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
  await beside(page).click();
  await expect(card(page)).toHaveCount(0);
  await page.clock.fastForward(21_000);
  expect(sent.n).toBe(0);
  expect(read.n).toBe(0);
  expect(await said(page).count()).toBe(0);
  // Pressed: "Close", in the first ten seconds and while the list is read.
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  await page.getByTestId("key-revoke-do").click();
  await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "撤掉"]);
  await page.clock.fastForward(5_000);
  await expect(beside(page)).toHaveText("先关掉");
  await expect(beside(page)).toBeEnabled();
  await unread(page, KEYS, "held");
  await page.clock.fastForward(5_500);
  await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "在看撤掉了没有…"]);
  // The outcome is there (the list could be read and has the key): "Keep it" again.
  await page.unroute(KEYS);
  await page.clock.fastForward(10_500);
  await page.getByTestId("key-revoke-look").click();
  await expect(page.getByTestId("key-revoke-failed")).toHaveText(NOT_REVOKED);
  await expect(card(page).locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
  expect(sent.n).toBe(1);
});

test("in English the button beside \"Revoke\" says \"Close\" once \"Revoke\" is pressed", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await askRevoke(page, ids[4]);
  await hold(page, "DELETE", KEY);
  await expect(card(page).locator(".key-acts .btn")).toHaveText(["Keep it", "Revoke"]);
  await page.getByTestId("key-revoke-do").click();
  await expect(card(page).locator(".key-acts .btn")).toHaveText(["Close", "Revoke"]);
});

test("the card closed while the request was out, and the key was revoked: it is still said, as always, and the row is a revoked key's", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const sent = await hold(page, "DELETE", KEY, true);
  await page.getByTestId("key-revoke-do").click();
  await expect.poll(async () => (await state(request)).keys_revoked).toBe(1);
  await page.clock.fastForward(3_000);
  await beside(page).click();
  await expect(card(page)).toHaveCount(0);
  // Nothing yet: the request is out, and it is not taken back by closing the card.
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  await page.clock.fastForward(7_500);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
  await expect(card(page)).toHaveCount(0);
  expect(sent.n).toBe(1);
});

test("the card closed while the request was out, and the key was not revoked: said in the notice as what went wrong, in the card's own words, and the card does not come back", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const sent = await hold(page, "DELETE", KEY);
  const read = reads(page, KEYS);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(3_000);
  await beside(page).click();
  await expect(card(page)).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(7_500);
  await expect(saidSentence(page)).toHaveText(NOT_REVOKED);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(card(page)).toHaveCount(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("the card closed while the request was out, and the list cannot be read: nothing is said, and the row is as it was", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const sent = await hold(page, "DELETE", KEY);
  await unread(page, KEYS);
  const read = reads(page, KEYS);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(3_000);
  await beside(page).click();
  await page.clock.fastForward(7_500);
  await expect.poll(() => read.n).toBe(1);
  await page.clock.fastForward(12_000);
  expect(await said(page).count()).toBe(0);
  await expect(card(page)).toHaveCount(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
});

test("the card closed while the list was being read, and the key was not revoked: said in the notice too", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  await hold(page, "DELETE", KEY);
  // The list answers only when the case lets it.
  let answer = () => {};
  await page.route(KEYS, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await new Promise<void>((go) => (answer = go));
    await route.fallback();
  });
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-do")).toHaveText("在看撤掉了没有…");
  await beside(page).click();
  await expect(card(page)).toHaveCount(0);
  answer();
  await expect(saidSentence(page)).toHaveText(NOT_REVOKED);
  await expect(said(page)).toHaveClass(/\bbad\b/);
});

for (const [what, answer] of [
  ["a gateway's 502", { status: 502, contentType: "text/html", body: "<h1>Bad Gateway</h1>" }],
  ["a gateway's 503", { status: 503, contentType: "text/html", body: "<h1>Service Unavailable</h1>" }],
  ["a 502 in the core's own form", { status: 502, contentType: "application/json", body: JSON.stringify({ error: { code: "bad_gateway", message: "上游没有回音。" } }) }],
  ["a 503 in the core's own form", { status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "unavailable", message: "服务暂时不可用。" } }) }],
  ["a connection that is cut", null],
] as const) {
  test(`revoking was answered by ${what}: that says nothing of the key, the list is read at once, and the key the core did revoke is said to be revoked`, async ({ page, request }) => {
    const ids = await keys(request);
    await open(page);
    await openRow(page, ids[4]);
    await row(page, ids[4]).getByTestId("key-revoke-open").click();
    await page.route(KEY, async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      expect((await route.fetch()).status()).toBe(204);
      await (answer ? route.fulfill(answer) : route.abort());
    });
    const read = reads(page, KEYS);
    await page.getByTestId("key-revoke-do").click();
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
    await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
    expect(read.n).toBe(1);
  });

  test(`revoking was answered by ${what} and the list cannot be read: it is not known, and neither "revoked" nor "not revoked" is said`, async ({ page, request }) => {
    const ids = await keys(request);
    await open(page);
    await openRow(page, ids[4]);
    await row(page, ids[4]).getByTestId("key-revoke-open").click();
    await page.route(KEY, (route) => (route.request().method() !== "DELETE" ? route.fallback() : answer ? route.fulfill(answer) : route.abort()));
    await unread(page, KEYS);
    await page.getByTestId("key-revoke-do").click();
    await expect(page.getByTestId("key-revoke-unsure")).toHaveText("没拿到确切的回音，不确定「书房电脑上的助手」撤掉了没有。点「再看一次」，看它还在不在列表里。");
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
    await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
    expect(await said(page).count()).toBe(0);
  });
}

// web#585: a 500 in the core's form is no longer the core refusing (the list is read for it: web-585.spec.ts).
test("the core's own refusal says the key was not revoked, and the list is not read for it: a 403 and a 409 in the core's form", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await openRow(page, ids[4]);
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  const read = reads(page, KEYS);
  for (const [n, status, code] of [[1, 403, "forbidden"], [2, 409, "conflict"]] as const) {
    await page.unroute(KEY);
    await page.route(KEY, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { code, message: "这个凭据的权限不允许这样做。" } }) }) : route.fallback()));
    await page.getByTestId("key-revoke-do").click();
    await expect(card(page)).toHaveAttribute("data-shaken", String(n));
    await expect(page.getByTestId("key-revoke-failed")).toHaveText(NOT_REVOKED);
  }
  expect(read.n).toBe(0);
});

for (const how of ["a gateway's 404", "no answer in ten seconds"] as const) {
  test(`revoking: ${how}, and what the list answers is a 200 that is not a list: it is not known, said with "Check again" and "Close", and the card does not wait for ever`, async ({ page, request }) => {
    const ids = await keys(request);
    await open(page);
    await askRevoke(page, ids[4]);
    if (how === "a gateway's 404") await gateway404(page, "DELETE", KEY, true);
    else await hold(page, "DELETE", KEY, true);
    await unread(page, KEYS, "not a list");
    await page.getByTestId("key-revoke-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("key-revoke-unsure")).toHaveText("没拿到确切的回音，不确定「书房电脑上的助手」撤掉了没有。点「再看一次」，看它还在不在列表里。");
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
    await expect(page.getByTestId("key-revoke-look")).toBeEnabled();
    // The list is a list again: by it the key was revoked.
    await page.unroute(KEYS);
    await page.getByTestId("key-revoke-look").click();
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  });
}

// ---------------------------------------------------------------------------------------------------------------
// A key's name.
// ---------------------------------------------------------------------------------------------------------------
const NOT_SAVED = "名字没存上，还是原来那个。再点一次「存好」。";
async function renameTo(page: Page, id: string, to: string) {
  await openRow(page, id);
  await row(page, id).getByTestId("key-rename-open").click();
  const field = row(page, id).locator(".key-rename input");
  await field.fill(to);
  await page.clock.install();
  return field;
}

test("renaming a key got no answer and the name was saved all the same: after ten seconds the list is read, the field closes, the key has its new name and nothing is said", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await renameTo(page, ids[4], "书房的电脑");
  const sent = await hold(page, "PATCH", KEY, true);
  const read = reads(page, KEYS);
  const clock = await stopped(page);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  // A tenth of a second short of the ten, and the clock stays there: the request is still out, the list was not
  // read, nothing is said. A time limit shorter than that has run out by now, and the list was asked for (web#583).
  await clock.at(9_900);
  expect(await settled(page)).toBe(200);
  expect(read.n).toBe(0);
  expect(sent.n).toBe(1);
  await expect(row(page, ids[4]).getByTestId("key-rename-save")).toHaveAttribute("aria-busy", "true");
  await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(1);
  expect(await said(page).count()).toBe(0);
  // Ten and a half seconds after the press, and the clock stays there: by then the request is taken back and the
  // list is read. A time limit longer than that would never run out here.
  await clock.at(10_500);
  await expect.poll(() => read.n).toBe(1);
  await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房的电脑");
  await expect(pick(page).locator("option:checked")).toHaveText("书房的电脑 · 解读");
  expect(await said(page).count()).toBe(0);
  expect(sent.n).toBe(1);
});

test("renaming a key got no answer and the name is the old one: said as a name that was not saved, the field stays with what was typed, and nothing is sent again by itself", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const field = await renameTo(page, ids[4], "书房的电脑");
  const sent = await hold(page, "PATCH", KEY);
  const read = reads(page, KEYS);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await page.clock.fastForward(10_500);
  await expect(saidSentence(page)).toHaveText(NOT_SAVED);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(field).toHaveValue("书房的电脑");
  await expect(row(page, ids[4]).getByTestId("key-rename-save")).toBeEnabled();
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
});

test("renaming a key got no answer and the list cannot be read: it is not known, said in the notice as words that explain, with \"Check again\", which reads the list and sends nothing; the field keeps what was typed", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const field = await renameTo(page, ids[4], "书房的电脑");
  const sent = await hold(page, "PATCH", KEY, true);
  await unread(page, KEYS);
  const read = reads(page, KEYS);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await page.clock.fastForward(10_500);
  await expect(saidSentence(page)).toHaveText(UNSURE);
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
  await expect(field).toHaveValue("书房的电脑");
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  expect(read.n).toBe(1);
  // Checked again while the list still cannot be read: said again.
  await said(page).locator(".said-act").click();
  await expect.poll(() => read.n).toBe(2);
  await expect(saidSentence(page)).toHaveText(UNSURE);
  await expect(said(page).locator(".said-act")).toBeEnabled();
  // The list can be read: the name was saved. The field closes and the notice goes.
  await page.unroute(KEYS);
  await said(page).locator(".said-act").click();
  await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房的电脑");
  await expect(said(page)).toHaveCount(0);
  expect(sent.n).toBe(1);
});

test("renaming a key was answered by a gateway's 404: the list is read at once; in English, not known is said in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await renameTo(page, ids[4], "study laptop");
  await gateway404(page, "PATCH", KEY);
  await unread(page, KEYS);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(UNSURE_EN);
  await expect(said(page).locator(".said-act")).toHaveText(["Check again"]);
  // The list can be read, and the name is the old one.
  await page.unroute(KEYS);
  await said(page).locator(".said-act").click();
  await expect(saidSentence(page)).toHaveText("The name wasn’t saved and is unchanged. Press Save again.");
  await expect(said(page)).toHaveClass(/\bbad\b/);
});

// ---------------------------------------------------------------------------------------------------------------
// A key's record: one line cleared, and all of it.
// ---------------------------------------------------------------------------------------------------------------
const clearLine = (page: Page, id: string, nth: number) => lines(page, id).nth(nth).getByRole("button", { name: "清掉这一条" }).click();

test("clearing a line got no answer and the line went all the same: after ten seconds the record is read, the line is gone and nothing is said", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await openRow(page, ids[4]);
  await expect(lines(page, ids[4])).toHaveCount(3);
  await page.clock.install();
  const sent = await hold(page, "DELETE", LINE, true);
  const read = reads(page, LOG);
  await clearLine(page, ids[4], 1);
  await page.clock.fastForward(9_000);
  expect(read.n).toBe(0);
  await page.clock.fastForward(1_500);
  await expect.poll(() => read.n).toBe(1);
  await expect(lines(page, ids[4])).toHaveCount(2);
  await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["为什么慢就是快", "长期主义的三个误会"]);
  expect(await said(page).count()).toBe(0);
  expect(sent.n).toBe(1);
});

test("clearing a line got no answer and the line is still in the record: it is back where it was, and that is said as what went wrong", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await openRow(page, ids[4]);
  await page.clock.install();
  const sent = await hold(page, "DELETE", LINE);
  await clearLine(page, ids[4], 1);
  await expect(lines(page, ids[4])).toHaveCount(2);
  await page.clock.fastForward(10_500);
  await expect(lines(page, ids[4])).toHaveCount(3);
  await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["为什么慢就是快", "把笔记写给一年后的自己", "长期主义的三个误会"]);
  await expect(saidSentence(page)).toHaveText(LINE_LEFT);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(sent.n).toBe(1);
});

test("clearing a line got no answer and the record cannot be read: the line is back, and it is said in the notice that it is not known, with \"Check again\", which reads the record and sends nothing", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await openRow(page, ids[4]);
  await page.clock.install();
  const sent = await hold(page, "DELETE", LINE, true);
  await unread(page, LOG);
  await clearLine(page, ids[4], 1);
  await page.clock.fastForward(10_500);
  await expect(saidSentence(page)).toHaveText(UNSURE);
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
  await expect(lines(page, ids[4])).toHaveCount(3);
  // The record can be read: the line went.
  await page.unroute(LOG);
  await said(page).locator(".said-act").click();
  await expect(lines(page, ids[4])).toHaveCount(2);
  await expect(said(page)).toHaveCount(0);
  expect(sent.n).toBe(1);
});

const clearCard = (page: Page) => page.getByTestId("key-clear");
async function askClear(page: Page, id: string) {
  await openRow(page, id);
  await row(page, id).getByTestId("key-clear-open").click();
  await page.clock.install();
}

test("clearing the record got no answer and it was cleared all the same: after ten seconds the record is read, the card closes and it is said as always", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askClear(page, ids[4]);
  const sent = await hold(page, "DELETE", LOG, true);
  await page.getByTestId("key-clear-do").click();
  await page.clock.fastForward(9_000);
  await expect(page.getByTestId("key-clear-do")).toHaveAttribute("aria-busy", "true");
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(clearCard(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("记录已清掉");
  await expect(lines(page, ids[4])).toHaveCount(0);
  expect(sent.n).toBe(1);
});

test("clearing the record got no answer and the lines are still there: the card stays and says so as what went wrong; pressed again with a core that answers, it is cleared", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askClear(page, ids[4]);
  const sent = await hold(page, "DELETE", LOG);
  await page.getByTestId("key-clear-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-clear-failed")).toHaveText(RECORD_LEFT);
  await expect(page.getByTestId("key-clear-failed")).toHaveAttribute("role", "alert");
  await expect(clearCard(page)).toHaveAttribute("data-shaken", "1");
  await expect(clearCard(page).locator(".key-acts .btn")).toHaveText(["先留着", "清掉"]);
  await expect(page.getByTestId("key-clear-unsure")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(lines(page, ids[4])).toHaveCount(3);
  expect(sent.n).toBe(1);
  await page.unroute(LOG);
  await page.getByTestId("key-clear-do").click();
  await expect(clearCard(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("记录已清掉");
});

test("clearing the record got no answer and the record cannot be read: the card says it is not known, as words that explain, with \"Close\" and \"Check again\"; checked again it goes by what the record has", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askClear(page, ids[4]);
  const sent = await hold(page, "DELETE", LOG, true);
  await unread(page, LOG);
  await page.getByTestId("key-clear-do").click();
  await page.clock.fastForward(10_500);
  const unsure = page.getByTestId("key-clear-unsure");
  await expect(unsure).toHaveText(UNSURE);
  await expect(unsure).not.toHaveAttribute("role", "alert");
  expect(await sameColourAs(page, "key-clear-unsure", ".key-sheet-words")).toBe(true);
  await expect(clearCard(page)).not.toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-clear-failed")).toHaveCount(0);
  await expect(clearCard(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
  await expect(page.getByTestId("key-clear-do")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  // Checked again, still unreadable: the same; then readable: cleared.
  await page.getByTestId("key-clear-look").click();
  await expect(unsure).toHaveText(UNSURE);
  await expect(page.getByTestId("key-clear-look")).toBeEnabled();
  await page.unroute(LOG);
  await page.getByTestId("key-clear-look").click();
  await expect(clearCard(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("记录已清掉");
  expect(sent.n).toBe(1);
});

test("clearing the record was answered by a gateway's 404 and the record cannot be read: not known, in English; \"Close\" closes the card and nothing is said", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await askClear(page, ids[4]);
  await gateway404(page, "DELETE", LOG);
  await unread(page, LOG);
  await page.getByTestId("key-clear-do").click();
  await expect(page.getByTestId("key-clear-unsure")).toHaveText(UNSURE_EN);
  await expect(clearCard(page).locator(".key-acts .btn")).toHaveText(["Close", "Check again"]);
  await page.getByTestId("key-clear-close").click();
  await expect(clearCard(page)).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
});

// ---------------------------------------------------------------------------------------------------------------
// A 502, a 503 and a cut connection say nothing of what the core did, on every one of these paths: the list is read.
// And in English, the two sentences for a record that was not cleared.
// ---------------------------------------------------------------------------------------------------------------
const GATEWAY_502 = { status: 502, contentType: "text/html", body: "<h1>Bad Gateway</h1>" };
const CORE_503 = { status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "unavailable", message: "服务暂时不可用。" } }) };
/** A request of `method` to `at` is answered with `answer`, or cut when there is none. `reaches`: the core gets it and does it first. */
const answered = (page: Page, method: string, at: RegExp, answer: typeof GATEWAY_502 | null, reaches: boolean) =>
  page.route(at, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    if (reaches) await route.fetch().catch(() => null);
    await (answer ? route.fulfill(answer) : route.abort());
  });

test("renaming a key was answered by a gateway's 502 though the name was saved: the list is read, the field closes and the key has its new name; a cut connection with the old name still there is said as a name that was not saved", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await renameTo(page, ids[4], "书房的电脑");
  await answered(page, "PATCH", KEY, GATEWAY_502, true);
  const read = reads(page, KEYS);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房的电脑");
  expect(await said(page).count()).toBe(0);
  expect(read.n).toBe(1);
  await page.unroute(KEY);
  await answered(page, "PATCH", KEY, null, false);
  await row(page, ids[4]).getByTestId("key-rename-open").click();
  await row(page, ids[4]).locator(".key-rename input").fill("另一个名字");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(NOT_SAVED);
  await expect(row(page, ids[4]).locator(".key-rename input")).toHaveValue("另一个名字");
  expect(read.n).toBe(2);
});

test("renaming a key was answered by a 503 and the list cannot be read: not known, said in the notice with \"Check again\"", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await renameTo(page, ids[4], "书房的电脑");
  await answered(page, "PATCH", KEY, CORE_503, false);
  await unread(page, KEYS);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(UNSURE);
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
});

test("clearing the record was answered by a gateway's 502 and the lines are still there: said in the card; then a 503 though it was cleared, with a record that cannot be read: not known, and by the record read again it was cleared", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askClear(page, ids[4]);
  await answered(page, "DELETE", LOG, GATEWAY_502, false);
  await page.getByTestId("key-clear-do").click();
  await expect(page.getByTestId("key-clear-failed")).toHaveText(RECORD_LEFT);
  await expect(clearCard(page).locator(".key-acts .btn")).toHaveText(["先留着", "清掉"]);
  await page.unroute(LOG);
  await answered(page, "DELETE", LOG, CORE_503, true);
  await unread(page, LOG);
  await page.getByTestId("key-clear-do").click();
  await expect(page.getByTestId("key-clear-unsure")).toHaveText(UNSURE);
  await page.unroute(LOG);
  await page.getByTestId("key-clear-look").click();
  await expect(clearCard(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("记录已清掉");
});

test("clearing a line was cut off though the line went: the record is read and the line is gone; a 502 with the line still there puts it back and says so", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await openRow(page, ids[4]);
  await answered(page, "DELETE", LINE, null, true);
  await clearLine(page, ids[4], 1);
  await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["为什么慢就是快", "长期主义的三个误会"]);
  expect(await said(page).count()).toBe(0);
  await page.unroute(LINE);
  await answered(page, "DELETE", LINE, GATEWAY_502, false);
  await clearLine(page, ids[4], 0);
  await expect(saidSentence(page)).toHaveText(LINE_LEFT);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["为什么慢就是快", "长期主义的三个误会"]);
});

test("in English: a record that was not cleared, and a line that was not", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await openRow(page, ids[4]);
  await page.clock.install();
  await hold(page, "DELETE", LINE);
  await lines(page, ids[4]).nth(1).locator("button").last().click();
  await page.clock.fastForward(10_500);
  await expect(saidSentence(page)).toHaveText("That didn’t go through. This entry is still here. Try again.");
  await hold(page, "DELETE", LOG);
  await row(page, ids[4]).getByTestId("key-clear-open").click();
  await page.getByTestId("key-clear-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-clear-failed")).toHaveText("That didn’t go through. The activity is still here. Try again.");
});

test("\"Get a new one\" where no copy of a key is kept: the new key that got no answer and is in the list can never be copied, said so as what went wrong with \"Close\" alone; a cut connection with no new key in the list is not known", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askSwap(page, ids[1]);
  // The list that is read afterwards says that no copy is kept.
  await page.route(KEYS, async (route) => {
    if (route.request().method() === "POST") return void (await route.fetch().catch(() => null));
    const answer = await route.fetch();
    const body = await answer.json();
    await route.fulfill({ response: answer, json: { ...body, switches: { ...body.switches, key_copy: false } } });
  });
  await page.getByTestId("key-swap-do").click();
  await page.clock.fastForward(10_500);
  const lost = page.getByTestId("key-swap-lost");
  await expect(lost).toHaveText("「iPhone 上的快捷指令」建好了，但钥匙没送到这里，这一把复制不出来了。把它撤掉，再建一把。");
  await expect(lost).toHaveAttribute("role", "alert");
  await expect(lost).toHaveClass(/\bbad\b/);
  await expect(swap(page)).toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-swap-unsure")).toHaveCount(0);
  await expect(swap(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  expect(await said(page).count()).toBe(0);
  await page.unroute(KEYS);
  await page.getByTestId("key-swap-close").click();
  await expect(swap(page)).toHaveCount(0);
  // Asked again with a connection that is cut, and no new key comes of it.
  await page.getByTestId("key-swap-open").click();
  await answered(page, "POST", KEYS, null, false);
  await page.getByTestId("key-swap-do").click();
  await expect(page.getByTestId("key-swap-unsure")).toHaveText(SWAP_UNSURE);
  await expect(swap(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
});

// ---------------------------------------------------------------------------------------------------------------
// web#583. What the cases above did not hold: each of these was green with the app broken in that one place.
// ---------------------------------------------------------------------------------------------------------------
test("clearing the record got no answer, and the record that is then read gets none either: the read is given its ten seconds too, and then the card says it is not known", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askClear(page, ids[4]);
  const sent = await hold(page, "DELETE", LOG, true);
  await unread(page, LOG, "held");
  const read = reads(page, LOG);
  const clock = await stopped(page);
  await page.getByTestId("key-clear-do").click();
  // The request is taken back and the record is asked for, once.
  await clock.at(10_500);
  await expect.poll(() => read.n).toBe(1);
  // Nine and a half seconds into the read's own ten: the card still waits.
  await clock.at(20_000);
  expect(await settled(page)).toBe(200);
  await expect(page.getByTestId("key-clear-unsure")).toHaveCount(0);
  await expect(page.getByTestId("key-clear-failed")).toHaveCount(0);
  await expect(clearCard(page)).toHaveCount(1);
  // Past them: the read is taken back too, and the card does not wait for ever.
  await clock.at(21_000);
  await expect(page.getByTestId("key-clear-unsure")).toHaveText(UNSURE);
  await expect(clearCard(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
  await expect(page.getByTestId("key-clear-look")).toBeEnabled();
  expect(await said(page).count()).toBe(0);
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
});

test("clearing a line got no answer, and the record that is then read gets none either: the read is given its ten seconds too, then the line is back and it is said that it is not known", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await openRow(page, ids[4]);
  await expect(lines(page, ids[4])).toHaveCount(3);
  await page.clock.install();
  const sent = await hold(page, "DELETE", LINE);
  await unread(page, LOG, "held");
  const read = reads(page, LOG);
  const clock = await stopped(page);
  await clearLine(page, ids[4], 1);
  await clock.at(10_500);
  await expect.poll(() => read.n).toBe(1);
  // Nine and a half seconds into the read's own ten: nothing is said yet, and the line is still out of the list.
  await clock.at(20_000);
  expect(await settled(page)).toBe(200);
  expect(await said(page).count()).toBe(0);
  await expect(lines(page, ids[4])).toHaveCount(2);
  // Past them: the read is taken back too.
  await clock.at(21_000);
  await expect(saidSentence(page)).toHaveText(UNSURE);
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
  await expect(lines(page, ids[4])).toHaveCount(3);
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
});

test("clearing the record got no answer and lines are still there, though not the ones the page had: the record that was read is what the page shows, under the card that says it was not cleared", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askClear(page, ids[4]);
  await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["为什么慢就是快", "把笔记写给一年后的自己", "长期主义的三个误会"]);
  const sent = await hold(page, "DELETE", LOG);
  // The record as it is read after the ten seconds: its newest line is no longer in it.
  const read = { n: 0 };
  await page.route(LOG, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    read.n++;
    const response = await route.fetch();
    const record = await response.json();
    expect(record.entries).toHaveLength(3);
    await route.fulfill({ response, json: { ...record, entries: record.entries.slice(1) } });
  });
  const clock = await stopped(page);
  await page.getByTestId("key-clear-do").click();
  await clock.at(10_500);
  await expect(page.getByTestId("key-clear-failed")).toHaveText(RECORD_LEFT);
  await expect(clearCard(page)).toHaveAttribute("data-shaken", "1");
  await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["把笔记写给一年后的自己", "长期主义的三个误会"]);
  expect(read.n).toBe(1);
  expect(sent.n).toBe(1);
});

test("making a key got no answer and the key was made, and the list that says so has a key more that was made elsewhere: the page goes on with the list it has just read, before it reads again", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await expect(list(page).locator(".key-row")).toHaveCount(5);
  await fillNew(page, "writer", "阳台那台的助手");
  // Made from another device, after this page read its list.
  expect((await request.post("/__test/keys", { data: { keys: [{ name: "别处刚建的", kind: "writer", made_ms: 5 * MIN }] } })).ok()).toBe(true);
  const sent = await hold(page, "POST", KEYS, true);
  // The list is read once, to learn whether the key was made. Whatever reads it after that gets no answer.
  const read = { n: 0 };
  await page.route(KEYS, (route) => (route.request().method() !== "GET" ? route.fallback() : ++read.n === 1 ? route.fallback() : undefined));
  const clock = await stopped(page);
  await page.getByTestId("key-new-create").click();
  await clock.at(10_500);
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，已经选上。接下来把下面这段话交给你的助手。");
  await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  // Both are there: the key that was made here, and the one the list had that this page had not seen.
  await expect(pick(page).locator("option", { hasText: "别处刚建的 · 存入" })).toHaveCount(1);
  await expect(list(page).locator(".key-row")).toHaveCount(7);
  expect(sent.n).toBe(1);
});

// web#587: two small things of how this page says what went wrong.
for (const lang of ["zh", "en"] as const) {
  test(`a key that was made and never reached this page, in ${lang}: the card no longer says that the key will be copied once, which it said before the key was made (web#587)`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    await keys(request, { key_copy: false });
    await open(page, lang);
    await fillNew(page, "writer", "阳台那台的助手");
    await expect(page.getByTestId("key-new-once")).toBeVisible();
    await gateway404(page, "POST", KEYS, true);
    await page.getByTestId("key-new-create").click();
    await expect(page.getByTestId("key-new-lost")).toBeVisible();
    await expect(page.getByTestId("key-new-once")).toHaveCount(0);
    await expect(sheet(page).locator(".key-never")).toHaveCount(0);
  });

  test(`a line that was not cleared, in ${lang}: the red notice says its sentence whole, with its "!" close before the first words and on their line, on a phone and beside the list alike (web#587)`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request);
    await open(page, lang);
    await openRow(page, ids[4]);
    /** Where the sentence stands in the notice, and whose the "!" is. */
    // With what moves moving the notice is still coming down when it is measured the second time: the two boxes
    // have fractions, their difference is off by the last bit of a float, and a rounded -0.0000005 is -0, which
    // `toEqual` does not take for 0. `+ 0` makes it 0: where the words are is rounded as before (web#780).
    const drawn = () =>
      said(page).evaluate((el) => {
        const words = el.querySelector("span")!, box = el.getBoundingClientRect(), at = words.getBoundingClientRect(), style = getComputedStyle(el);
        return {
          own: getComputedStyle(el, "::before").content,
          mark: getComputedStyle(words, "::before").content,
          room: getComputedStyle(words).paddingLeft,
          fromLeft: Math.round(at.left - box.left - parseFloat(style.paddingLeft) - parseFloat(style.borderLeftWidth)) + 0,
          fromTop: Math.round(at.top - box.top - parseFloat(style.paddingTop) - parseFloat(style.borderTopWidth)) + 0,
        };
      });
    const close = { own: "none", mark: '"!"', room: "30px", fromLeft: 0, fromTop: 0 };
    // The record is read and still has the line.
    await page.clock.install();
    await hold(page, "DELETE", LINE);
    await lines(page, ids[4]).nth(1).locator("button").last().click();
    await page.clock.fastForward(10_500);
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? LINE_LEFT : "That didn’t go through. This entry is still here. Try again.");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(said(page)).toHaveClass(/\bwhole\b/);
    expect(await drawn()).toEqual(close);
    // The core refuses it itself: its sentence stands the same way.
    await page.unroute(LINE);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "/v1/keys/[^/]+/activity/[^/]+$", refused: true } })).ok()).toBe(true);
    await lines(page, ids[4]).nth(1).locator("button").last().click();
    // The page is a device: the core refuses it in the sentence it has for a device (core#220; the fake core's `DEVICE_MAY_NOT`).
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? "这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。" : "This device isn’t allowed to do that. Try again on a device with Manage permission.");
    await expect(said(page)).toHaveClass(/\bwhole\b/);
    expect(await drawn()).toEqual(close);
  });
}
