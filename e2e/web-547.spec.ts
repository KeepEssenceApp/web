// web#547: "Settings › Devices", a key on its way to the clipboard, and a browser whose clipboard never answers the
// write. A request to the core was given ten seconds (web#574); the write to the clipboard was given for ever, and
// while it was out the list to pick a key from, "Copy key", "New key" and "Copy" in every row could not be pressed.
// The write is given ten seconds from the moment the key is there. After them it is what a browser that refuses is:
// "not copied", in the words that are there for it, and everything can be pressed again.
//
// The clipboard here is the case's own stand-in, put in the page before anything is pressed: no clipboard of any
// machine is written or read, and the stand-in keeps no text. No case sits the ten seconds out: the page's clock is
// the case's to move. Every name is made up; a key's text is the fake core's ("ka_FAKE-…", "kw_FAKE-…") and is never looked for
// on the clipboard, only that it is nowhere in the page.
//
// A file of its own with a step in `e2e-install-keys`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");
// The cases answer the request for the key in the core's place. In WebKit a request that the app's service worker
// stands before cannot be answered so (web#586): these pages are opened without it, in every browser alike (web#940).
test.use({ serviceWorkers: "block" });

const HOUR = 3600e3, DAY = 86400e3;
const THREE = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * 60e3, by: "Claude Code", action: "delete", made_ms: 2 * HOUR },
];
async function keys(request: APIRequestContext, switches: Record<string, boolean> = {}) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, ...switches }, keys: THREE } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}

const pick = (page: Page) => page.getByTestId("key-pick");
const copyKey = (page: Page) => page.getByTestId("key-copy-key");
const newKey = (page: Page) => page.getByTestId("key-new-open");
const said = (page: Page) => page.getByTestId("said");
const sheet = (page: Page) => page.getByTestId("key-new");
const row = (page: Page, id: string) => page.getByTestId("keys-list").locator(`.key-row[data-key="${id}"]`);
const rowCopy = (page: Page, id: string) => row(page, id).getByTestId("key-row-copy");
/** A key's row opened: "Copy" is in it. */
async function openRow(page: Page, id: string) {
  await row(page, id).locator(".key-row-head").click();
  await expect(row(page, id).getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  await expect(rowCopy(page, id)).toBeEnabled();
}

const NOT_COPIED = "这个浏览器没让我们复制。这段话可以按住选中、自己复制；钥匙请换个浏览器再点。";
const NOT_COPIED_EN = "This browser didn’t let us copy.";
const ONCE_REVOKED = "这个浏览器没让我们复制，而钥匙只能复制一次，所以刚建的这把我们已经撤掉了。请换个浏览器再建。";

/**
 * The clipboard of the page is a stand-in from before the page's first script. `never`: a write is taken and never
 * answered. `whole`: a write is answered once what it was given is there (the text may be a promise), as a browser
 * does. `slow`: it is answered five seconds, of the page's clock, after what it was given is there. `first`: the
 * first write is never answered, and every one after it as `whole` (ticket 993). It counts the
 * writes, and the writes whose text has come to it (`__clipGiven`), and keeps nothing of what was written.
 * `ways`: `plain` is a clipboard that has only the plain way of writing (`writeText`), as an older browser's.
 */
type How = "never" | "whole" | "slow" | "first";
async function standIn(page: Page, how: How, ways: "both" | "plain" = "both") {
  await page.addInitScript(
    ({ how, ways }) => {
      const seen = { write: 0, writeText: 0 };
      const w = window as unknown as { __clip: typeof seen; __clipGiven: number };
      w.__clip = seen;
      w.__clipGiven = 0;
      const answer = async (given: () => Promise<unknown>) => {
        await given();
        w.__clipGiven++;
        if (how === "never" || (how === "first" && seen.write + seen.writeText === 1)) await new Promise(() => {});
        if (how === "slow") await new Promise((done) => setTimeout(done, 5_000));
      };
      const clipboard = {
        ...(ways === "both" ? { write: (items: ClipboardItem[]) => (seen.write++, answer(() => Promise.all(items.map((item) => item.getType("text/plain"))))) } : {}),
        writeText: (_text: string) => (seen.writeText++, answer(() => Promise.resolve())),
        readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")),
      };
      Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    },
    { how, ways },
  );
}
const writes = (page: Page) => page.evaluate(() => (window as unknown as { __clip: { write: number; writeText: number } }).__clip);
/** How many writes have had their text come to the clipboard. */
const given = (page: Page) => page.evaluate(() => (window as unknown as { __clipGiven: number }).__clipGiven);

async function open(page: Page, how: How, lang: "zh" | "en" = "zh", ways: "both" | "plain" = "both") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await standIn(page, how, ways);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}
/** A key's text is nowhere in the page: not drawn, not in a field, not in a store of the browser, not in the address. */
async function nowhereInThePage(page: Page, text: string) {
  expect(text).toMatch(/^k[aw]_FAKE-/);
  const held = await page.evaluate(() => ({ html: document.documentElement.outerHTML, fields: [...document.querySelectorAll("input, textarea")].map((el) => (el as HTMLInputElement).value).join("\n"), local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage), at: location.href }));
  for (const [where, has] of Object.entries(held)) expect(has.includes(text), where).toBe(false);
}
/** Everything that a copy on its way holds back can be pressed, or cannot. */
async function pressable(page: Page, yes: boolean, rowOf?: string) {
  for (const el of [pick(page), copyKey(page), newKey(page), ...(rowOf ? [rowCopy(page, rowOf)] : [])]) {
    if (yes) await expect(el).toBeEnabled();
    else await expect(el).toBeDisabled();
  }
}

test.beforeEach(async ({ request }) => reset(request));

test("\"Copy key\" and a clipboard that never answers the write: for ten seconds from the key's coming nothing can be pressed, then it is said as not copied, with the words there are for that, and everything can be pressed again", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page, "never");
  await openRow(page, ids[1]);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await page.clock.install();
  await copyKey(page).click();
  const key = (await (await answer).json()).key as string;
  // The key is here and the clipboard has been asked, in the press: one write, the one that takes a promise.
  await expect.poll(() => writes(page)).toEqual({ write: 1, writeText: 0 });
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "true");
  await pressable(page, false, ids[1]);
  // Nine seconds after the key came: still out, nothing said.
  await page.clock.fastForward(9_000);
  await pressable(page, false, ids[1]);
  expect(await said(page).count()).toBe(0);
  // Ten seconds and a half: given up.
  await page.clock.fastForward(1_500);
  await expect(saidSentence(page)).toHaveText(NOT_COPIED, { timeout: 1_500 });
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(said(page).locator("button")).toHaveCount(0);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "false");
  await pressable(page, true, ids[1]);
  // The write that got no answer is not followed by another of the page's own: the clipboard is asked once.
  expect(await writes(page)).toEqual({ write: 1, writeText: 0 });
  await nowhereInThePage(page, key);
  expect(await page.getByText("钥匙已复制").count()).toBe(0);

  // What can be pressed again does what it did: another key is picked, and the card for a new key opens.
  const was = await pick(page).locator("option:checked").textContent();
  const other = await pick(page).locator("option").evaluateAll((all, was) => (all.find((o) => o.textContent !== was) as HTMLOptionElement).value, was);
  await pick(page).selectOption(other);
  await expect(pick(page).locator("option:checked")).not.toHaveText(was!);
  await newKey(page).click();
  await expect(sheet(page)).toBeVisible();
});

test("\"Copy\" in a row of \"Your keys\" and a clipboard that never answers: the same, and in English", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page, "never", "en");
  await openRow(page, ids[1]);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await page.clock.install();
  await rowCopy(page, ids[1]).click();
  const key = (await (await answer).json()).key as string;
  await expect.poll(() => writes(page)).toEqual({ write: 1, writeText: 0 });
  await pressable(page, false, ids[1]);
  await page.clock.fastForward(10_500);
  await expect(saidSentence(page)).toContainText(NOT_COPIED_EN);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await pressable(page, true, ids[1]);
  await nowhereInThePage(page, key);
});

test("the ten seconds are the clipboard's, counted from the key's coming: a key that comes after nine seconds and a clipboard that then takes it is copied, and nothing says it was not", async ({ page, request }) => {
  await keys(request);
  await open(page, "whole");
  // The core's answer is held by the case until it lets it go.
  let letGo = () => {};
  const held = new Promise<void>((r) => (letGo = r));
  await page.route(/\/v1\/keys\/[^/]+\/copy$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.clock.install();
  await copyKey(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 1, writeText: 0 });
  await page.clock.fastForward(9_000);
  await pressable(page, false);
  expect(await said(page).count()).toBe(0);
  letGo();
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await pressable(page, true);
  // Long after the press, and after the key came: nothing is taken back.
  await page.clock.fastForward(11_000);
  expect(await page.getByText("没让我们复制").count()).toBe(0);
});

test("a key made where no copy is kept, and a clipboard that never answers: after ten seconds from its making the key is revoked for the user and the notice says so, as for a browser that refuses; the card is closed and everything can be pressed", async ({ page, request }) => {
  await keys(request, { key_copy: false });
  await open(page, "never");
  const before = (await state(request)).keys_working;
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  const revoked = page.waitForRequest((r) => r.method() === "DELETE" && /^\/v1\/keys\/[^/]+$/.test(new URL(r.url()).pathname));
  await newKey(page).click();
  await sheet(page).locator('.key-kind[data-kind="writer"]').click();
  await page.getByTestId("key-new-name").fill("阳台那台的助手");
  await page.clock.install();
  await page.getByTestId("key-new-create").click();
  const made = await (await answer).json();
  await expect.poll(() => writes(page)).toEqual({ write: 1, writeText: 0 });
  await page.clock.fastForward(9_000);
  await expect(sheet(page)).toBeVisible();
  expect(await said(page).count()).toBe(0);
  expect((await state(request)).keys_revoked).toBe(0);
  await page.clock.fastForward(1_500);
  expect(new URL((await revoked).url()).pathname).toBe(`/v1/keys/${made.id}`);
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText(ONCE_REVOKED, { timeout: 1_500 });
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(pick(page).locator("option", { hasText: "阳台那台的助手" })).toHaveCount(0);
  const now = await state(request);
  expect([now.keys_working, now.keys_revoked]).toEqual([before, 1]);
  await expect(pick(page)).toBeEnabled();
  await expect(newKey(page)).toBeEnabled();
  await nowhereInThePage(page, made.key);
  expect(await writes(page)).toEqual({ write: 1, writeText: 0 });
});

// Ticket 957, from the look after ticket 547 (c8248348357, follow-ups 1 and 2). The four cases above all have a
// clipboard with both ways of writing that never says no, so the plain way's own ten seconds (src/key-copy.ts, the
// `writeText` line) were never come to; and the clipboard there answers at once or never, so ten seconds counted
// from the press were as good as ten from the key's coming.
test("a clipboard that has only the plain way of writing, and never answers it: the same ten seconds from the key's coming, then it is said as not copied and everything can be pressed again", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page, "never", "zh", "plain");
  await openRow(page, ids[1]);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await page.clock.install();
  await copyKey(page).click();
  const key = (await (await answer).json()).key as string;
  // There is one way to write here, and it is asked once the key is there.
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "true");
  await pressable(page, false, ids[1]);
  await page.clock.fastForward(9_000);
  await pressable(page, false, ids[1]);
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(saidSentence(page)).toHaveText(NOT_COPIED, { timeout: 1_500 });
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "false");
  await pressable(page, true, ids[1]);
  expect(await writes(page)).toEqual({ write: 0, writeText: 1 });
  await nowhereInThePage(page, key);
  expect(await page.getByText("钥匙已复制").count()).toBe(0);
});

test("a key that comes nine seconds after the press and a clipboard that takes five seconds more over it: fourteen seconds after the press it is copied, and at eleven nothing has been given up", async ({ page, request }) => {
  await keys(request);
  await open(page, "slow");
  let letGo = () => {};
  const held = new Promise<void>((r) => (letGo = r));
  await page.route(/\/v1\/keys\/[^/]+\/copy$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.clock.install();
  await copyKey(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 1, writeText: 0 });
  await page.clock.fastForward(9_000);
  await pressable(page, false);
  expect(await said(page).count()).toBe(0);
  expect(await given(page)).toBe(0);
  letGo();
  // The key is with the clipboard, which has not answered yet.
  await expect.poll(() => given(page)).toBe(1);
  // Eleven seconds after the press, two after the key came: the clipboard's ten seconds have only begun.
  await page.clock.fastForward(2_000);
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "true");
  await pressable(page, false);
  expect(await said(page).count()).toBe(0);
  // Five and a half seconds after the key came the clipboard has answered.
  await page.clock.fastForward(3_500);
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await pressable(page, true);
  await page.clock.fastForward(11_000);
  expect(await page.getByText("没让我们复制").count()).toBe(0);
  expect(await writes(page)).toEqual({ write: 1, writeText: 0 });
});

// Ticket 965 (user experience, ticket 547 c8247896256, the third place): "Copy this note" writes to the same
// clipboard and had no limit: a browser that never answered left the press with nothing said, for ever. The same ten
// seconds, then the sentence there is for a browser that does not let the page copy. No key is in the note.
const NOTE_COPIED = "这段话已复制（里面没有钥匙）。贴给你的助手，它会告诉你钥匙怎么给它。";
const copyNote = (page: Page) => page.getByTestId("key-copy-note");
/** How often the page went the old way of copying (a field and the browser's own "copy"), which is for a clipboard that said no. */
async function oldWay(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __oldWay: number };
    w.__oldWay = 0;
    document.execCommand = () => (w.__oldWay++, false);
  });
  return () => page.evaluate(() => (window as unknown as { __oldWay: number }).__oldWay);
}
for (const lang of ["zh", "en"] as const) {
  test(`${lang}: "Copy this note" and a clipboard that never answers the write: at nine seconds nothing is said, after ten it is said as not copied, with the words there are for that, and the clipboard is asked once`, async ({ page, request }) => {
    await keys(request);
    const old = await oldWay(page);
    await open(page, "never", lang);
    await page.clock.install();
    await copyNote(page).click();
    await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
    await page.clock.fastForward(9_000);
    expect(await said(page).count()).toBe(0);
    await expect(copyNote(page)).toHaveText(lang === "zh" ? "复制这段话" : "Copy this note");
    // Said within a second and a half of that step, not within the seven seconds an expectation waits by itself: the
    // page's clock goes on with the machine's, and a limit of up to seventeen seconds passed (ticket 972; kept note 2
    // of the looks at pull requests 966 and 969 afterwards).
    await page.clock.fastForward(1_500);
    if (lang === "zh") await expect(saidSentence(page)).toHaveText(NOT_COPIED, { timeout: 1_500 });
    else await expect(saidSentence(page)).toContainText(NOT_COPIED_EN, { timeout: 1_500 });
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(said(page).locator("button")).toHaveCount(0);
    await expect(copyNote(page)).toHaveText(lang === "zh" ? "复制这段话" : "Copy this note");
    // The write that got no answer is not followed by another way of copying.
    expect(await writes(page)).toEqual({ write: 0, writeText: 1 });
    expect(await old()).toBe(0);
    expect(await page.getByText(lang === "zh" ? "这段话已复制" : "Note copied").count()).toBe(0);
    // Everything can be pressed as before.
    await pressable(page, true);
  });
}

test("\"Copy this note\" and a clipboard that takes five seconds over it: it is copied and said so, and after the ten seconds nothing says it was not", async ({ page, request }) => {
  await keys(request);
  const old = await oldWay(page);
  await open(page, "slow");
  await page.clock.install();
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
  await page.clock.fastForward(4_000);
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(saidSentence(page)).toHaveText(NOTE_COPIED);
  await expect(copyNote(page)).toHaveText("已复制");
  await page.clock.fastForward(6_000);
  expect(await page.getByText("没让我们复制").count()).toBe(0);
  expect(await old()).toBe(0);
});

test("\"Copy this note\" and a clipboard that says no at once: as before, the old way of copying is tried, once, and when that fails too it is said as not copied", async ({ page, request }) => {
  await keys(request);
  const old = await oldWay(page);
  await page.addInitScript(() => {
    const clipboard = { writeText: () => Promise.reject(new DOMException("not here", "NotAllowedError")), readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  });
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await copyNote(page).click();
  await expect(saidSentence(page)).toHaveText(NOT_COPIED);
  expect(await old()).toBe(1);
});

// Ticket 968 (user experience, ticket 965 c8278830150, place 4): "Copy this note" is pressed and the person leaves
// "Devices" before it is known that nothing was copied. On the other page the sentence for "Devices" was said (it
// speaks of selecting the note, which is not there) and stayed for ever. There is a sentence for it now, with
// nothing to press, and it goes by itself; the same whether the browser said no or never answered.
const NOTE_LEFT = "那段话没复制上。回「设备」页再按一次复制。";
const NOTE_LEFT_EN = "That text wasn’t copied. Go back to Devices and copy it again.";
/** The person goes to Today by the app's own way there, without the page being loaded again. */
async function leave(page: Page) {
  await page.locator('a[href="/"]:visible').first().click();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/");
  await expect(page.getByTestId("keys-block")).toHaveCount(0);
}
for (const lang of ["zh", "en"] as const) {
  test(`${lang}: "Copy this note", the person leaves "Devices", and the clipboard never answers: after the ten seconds it is said where they are that the note was not copied and where to copy it again, with nothing to press, and it goes by itself`, async ({ page, request }) => {
    await keys(request);
    const old = await oldWay(page);
    await open(page, "never", lang);
    await page.clock.install();
    await copyNote(page).click();
    await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
    await leave(page);
    await page.clock.fastForward(9_000);
    expect(await said(page).count()).toBe(0);
    await page.clock.fastForward(1_500);
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? NOTE_LEFT : NOTE_LEFT_EN, { timeout: 1_500 });
    await expect(said(page)).toHaveClass(/\bbad\b/);
    expect(await said(page).locator("button").count()).toBe(0);
    expect(await page.getByText(lang === "zh" ? "按住选中" : "select the note").count()).toBe(0);
    expect(await old()).toBe(0);
    // It goes by itself, eight seconds on.
    await page.clock.fastForward(7_000);
    await expect(said(page)).toHaveCount(1);
    await page.clock.fastForward(2_000);
    await expect(said(page)).toHaveCount(0, { timeout: 1_500 });
    expect(await page.evaluate(() => location.pathname)).toBe("/");
  });
}

test("\"Copy this note\", the person leaves \"Devices\", and then the browser says no: the same sentence where they are, with nothing to press, and it goes by itself", async ({ page, request }) => {
  await keys(request);
  const old = await oldWay(page);
  // A clipboard that says no five seconds, of the page's clock, after it was asked.
  await page.addInitScript(() => {
    const clipboard = { writeText: () => new Promise((_, no) => setTimeout(() => no(new DOMException("not here", "NotAllowedError")), 5_000)), readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  });
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await page.clock.install();
  await copyNote(page).click();
  await leave(page);
  await page.clock.fastForward(5_500);
  await expect(saidSentence(page)).toHaveText(NOTE_LEFT);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await old()).toBe(1);
  await page.clock.fastForward(9_000);
  await expect(said(page)).toHaveCount(0);
});

test("\"Copy this note\", the person leaves \"Devices\" and is back there when the clipboard has not answered in ten seconds: it is said as on \"Devices\", in the sentence there was for it, which stays", async ({ page, request }) => {
  await keys(request);
  await open(page, "never");
  await page.clock.install();
  await copyNote(page).click();
  await leave(page);
  await page.goBack();
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
  await page.clock.fastForward(10_500);
  await expect(saidSentence(page)).toHaveText(NOT_COPIED);
  await page.clock.fastForward(30_000);
  await expect(said(page)).toHaveCount(1);
});

// Kept from the look at pull request 969 afterwards (ticket 968 c8280023124, kept note 4): the note is copied
// after the person left "Devices". It is said where they are, as a copy made is said.
test("\"Copy this note\", the person leaves \"Devices\", and then the clipboard takes it: where they are it is said that the note was copied, and nothing says it was not", async ({ page, request }) => {
  await keys(request);
  const old = await oldWay(page);
  await open(page, "slow");
  await page.clock.install();
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
  await leave(page);
  await page.clock.fastForward(4_000);
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(saidSentence(page)).toHaveText(NOTE_COPIED);
  expect(await said(page).evaluate((el) => el.classList.contains("bad"))).toBe(false);
  expect(await said(page).locator("button").count()).toBe(0);
  await page.clock.fastForward(6_000);
  expect(await page.getByText("没复制上").count()).toBe(0);
  expect(await page.getByText("没让我们复制").count()).toBe(0);
  expect(await old()).toBe(0);
  expect(await page.evaluate(() => location.pathname)).toBe("/");
});

// Ticket 984 (user experience, ticket 980 c8283432070): "Copy this note" pressed again within the ten seconds. The
// later press takes the place of the earlier one: only its ten seconds count, and what comes of it is said once.
// Both limits ran: away from "Devices" the sentence came at ten seconds and was said again at thirteen, and stood
// ten and a half seconds for its eight. The page's clock stands still here and is moved by the case alone.
test("\"Copy this note\" pressed at 0 s and at 3 s, the person leaves \"Devices\" at 3.5 s, and the clipboard never answers: nothing is said at ten seconds, it is said once at thirteen, and it goes eight seconds on", async ({ page, request }) => {
  await keys(request);
  await open(page, "never");
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1_000);
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
  await page.clock.runFor(3_000);
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 2 });
  await page.clock.runFor(500);
  await leave(page);
  // 10.6 s after the first press, its ten seconds over: nothing is said of it.
  await page.clock.runFor(7_100);
  await page.waitForTimeout(300);
  expect(await said(page).count()).toBe(0);
  // 12.9 s: the second press's ten seconds are not over.
  await page.clock.runFor(2_300);
  await page.waitForTimeout(300);
  expect(await said(page).count()).toBe(0);
  // 13.1 s: said, where the person is, with nothing to press.
  await page.clock.runFor(200);
  await expect(saidSentence(page)).toHaveText(NOTE_LEFT, { timeout: 1_500 });
  expect(await said(page).locator("button").count()).toBe(0);
  // It came at 13 s and has eight: there at 20.9 s, gone at 21.1 s.
  await page.clock.runFor(7_800);
  await expect(said(page)).toHaveCount(1);
  await page.clock.runFor(200);
  await expect(said(page)).toHaveCount(0, { timeout: 1_500 });
  expect(await writes(page)).toEqual({ write: 0, writeText: 2 });
  expect(await page.evaluate(() => location.pathname)).toBe("/");
});

// Ticket 993 (kept from the look at pull request 986 afterwards, ticket 984 c8287211523, kept note 1): two more of
// the second press, each with a case of its own. They were held by the same line as the case above and by nothing
// that looks at them. The page's clock stands still and is moved by the case alone.
test("\"Copy this note\" pressed at 0 s and at 3 s, ticket 993, the first write is never answered and the second is taken at once: it is said copied at three seconds, and at ten and a half nothing says it was not", async ({ page, request }) => {
  await keys(request);
  const old = await oldWay(page);
  await open(page, "first");
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1_000);
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
  await page.clock.runFor(3_000);
  expect(await said(page).count()).toBe(0);
  await copyNote(page).click();
  await expect(saidSentence(page)).toHaveText(NOTE_COPIED, { timeout: 1_500 });
  expect(await said(page).evaluate((el) => el.classList.contains("bad"))).toBe(false);
  expect(await writes(page)).toEqual({ write: 0, writeText: 2 });
  // 10.5 s after the first press, its ten seconds over: what is said is still that it was copied.
  await page.clock.runFor(7_500);
  await page.waitForTimeout(300);
  expect(await saidSentence(page).textContent()).toBe(NOTE_COPIED);
  expect(await page.getByText("没让我们复制").count()).toBe(0);
  expect(await page.getByText("没复制上").count()).toBe(0);
  // 13.5 s, the second press's ten seconds over as well: nothing was said of either.
  await page.clock.runFor(3_000);
  await page.waitForTimeout(300);
  expect(await page.getByText("没让我们复制").count()).toBe(0);
  expect(await page.getByText("没复制上").count()).toBe(0);
  expect(await old()).toBe(0);
  expect(await writes(page)).toEqual({ write: 0, writeText: 2 });
});

test("\"Copy this note\" pressed at 0 s and at 3 s, ticket 993, the person stays on \"Devices\" and the clipboard never answers: nothing is said at ten seconds, it is said once at thirteen, in the sentence there was for it, which stays", async ({ page, request }) => {
  await keys(request);
  await open(page, "never");
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1_000);
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 1 });
  await page.clock.runFor(3_000);
  await copyNote(page).click();
  await expect.poll(() => writes(page)).toEqual({ write: 0, writeText: 2 });
  // 10.6 s after the first press, its ten seconds over: nothing is said of it.
  await page.clock.runFor(7_600);
  await page.waitForTimeout(300);
  expect(await said(page).count()).toBe(0);
  // 12.9 s: the second press's ten seconds are not over.
  await page.clock.runFor(2_300);
  await page.waitForTimeout(300);
  expect(await said(page).count()).toBe(0);
  // 13.1 s: said, as on "Devices", with nothing to press.
  await page.clock.runFor(200);
  await expect(saidSentence(page)).toHaveText(NOT_COPIED, { timeout: 1_500 });
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(await said(page).locator("button").count()).toBe(0);
  // It stays: there still half a minute on, and it was said the once.
  await page.clock.runFor(30_000);
  await page.waitForTimeout(300);
  expect(await said(page).count()).toBe(1);
  expect(await saidSentence(page).textContent()).toBe(NOT_COPIED);
  expect(await writes(page)).toEqual({ write: 0, writeText: 2 });
  expect(await page.evaluate(() => location.pathname)).toBe("/assistants/devices");
});
