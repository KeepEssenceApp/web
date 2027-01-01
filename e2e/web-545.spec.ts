// web#545 (user experience, c8245937019): "Copy key" on "Settings › Devices" is pressed and the person leaves the
// page while the key is on its way, most likely to paste it somewhere. When the key then cannot be had, the page they
// are on said "We couldn't get the key, so nothing was copied." with "Try again", which sent nothing. Now it says so
// with where to copy it again, and with nothing to press. What is held:
//   1. left, then failed: the new sentence on the other page, no button in the notice, and it goes by itself;
//   2. still on "Devices" and failed: as before, and "Try again" does send the request once more;
//   3. left, then copied: as before, "Key copied" is said where the person is;
//   4. nowhere is a key's text in the page.
//
// The core's answer is held by the case and let go, or cut, when the case says. The clipboard is the case's own
// stand-in, put in the page before its first script: it answers a write once what it was given is there and keeps
// nothing. No clipboard of any machine is written or read. Every name is made up.
//
// A file of its own with a step in `e2e-install-keys`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn } from "./helpers";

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
async function keys(request: APIRequestContext) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true }, keys: THREE } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}

const copyKey = (page: Page) => page.getByTestId("key-copy-key");
const said = (page: Page) => page.getByTestId("said");
const COPY = /\/v1\/keys\/[^/]+\/copy$/;

const LEFT = "这次没取到钥匙，什么都没复制。回「设备」页再按一次复制。";
const LEFT_EN = "We couldn’t get the key, so nothing was copied. Go back to Devices and copy it again.";
const HERE = "这次没取到钥匙，什么都没复制。";
const COPIED = "钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。";

async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await page.addInitScript(() => {
    const seen = { write: 0 };
    (window as unknown as { __clip: typeof seen }).__clip = seen;
    const clipboard = {
      write: async (items: ClipboardItem[]) => {
        seen.write++;
        await Promise.all(items.map((item) => item.getType("text/plain")));
      },
      writeText: async (_text: string) => void seen.write++,
      readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")),
    };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  });
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}
/** The request for a key's text is held by the case: `cut()` ends it with no answer, `go()` lets the core answer. `n`: how many were sent. */
async function held(page: Page) {
  const seen = { n: 0 };
  let end: (how: "cut" | "go") => void = () => {};
  const until = new Promise<"cut" | "go">((r) => (end = r));
  let first = true;
  await page.route(COPY, async (route) => {
    seen.n++;
    if (!first) return route.continue();
    first = false;
    if ((await until) === "cut") await route.abort();
    else await route.continue();
  });
  return { seen, cut: () => end("cut"), go: () => end("go") };
}
/** The person goes to Today by the app's own way there, without the page being loaded again. */
async function leave(page: Page) {
  await page.locator('a[href="/"]:visible').first().click();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/");
  await expect(page.getByTestId("keys-block")).toHaveCount(0);
}
const nowhere = async (page: Page) => expect(await page.evaluate(() => /k[aw]_FAKE-/.test(document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href))).toBe(false);

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: "Copy key", the person leaves "Devices", and then the key cannot be had: where they are it is said that nothing was copied and where to copy it again, with nothing to press, and it goes by itself`, async ({ page, request }) => {
    await keys(request);
    await open(page, lang);
    const copy = await held(page);
    await page.clock.install();
    await copyKey(page).click();
    await expect.poll(() => copy.seen.n).toBe(1);
    await leave(page);
    expect(await said(page).count()).toBe(0);
    copy.cut();
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? LEFT : LEFT_EN);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    // Nothing to press in it: no "Try again", which would have nothing to try.
    expect(await said(page).locator("button").count()).toBe(0);
    expect(await page.getByText(lang === "zh" ? "再试一次" : "Try again").count()).toBe(0);
    await nowhere(page);
    // It goes by itself, as a notice does, and nothing was sent a second time.
    await page.clock.fastForward(9_000);
    await expect(said(page)).toHaveCount(0);
    expect(copy.seen.n).toBe(1);
    expect(await page.evaluate(() => location.pathname)).toBe("/");
  });
}

test("still on \"Devices\" when the key cannot be had: as before, the sentence with \"Try again\", which stays, and \"Try again\" sends the request once more and the key is copied", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await page.clock.install();
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(await page.getByText("回「设备」页").count()).toBe(0);
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  // It stays until it is pressed.
  await page.clock.fastForward(30_000);
  await expect(said(page)).toHaveCount(1);
  await page.getByTestId("said-retry").click();
  await expect.poll(() => copy.seen.n).toBe(2);
  await expect(saidSentence(page)).toHaveText(COPIED);
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  expect(await page.evaluate(() => (window as unknown as { __clip: { write: number } }).__clip.write)).toBe(2);
  await nowhere(page);
});

test("\"Copy key\", the person leaves \"Devices\", and the key comes: as before, it is said where they are that the key was copied", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await page.clock.install();
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  copy.go();
  await expect(saidSentence(page)).toHaveText(COPIED);
  expect(await said(page).evaluate((el) => el.classList.contains("bad"))).toBe(false);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("没取到钥匙").count()).toBe(0);
  await nowhere(page);
});

// Ticket 957, from the look after ticket 545 (c8248348775, follow-up 1): the cases above all press the block's own
// "Copy key". "Copy" in a row of "Your keys" goes the same way and was held by no case.
test("\"Copy\" in a row of \"Your keys\", the person leaves \"Devices\", and then the key cannot be had: the same sentence where they are, with nothing to press, and it goes by itself", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[1]}"]`);
  await row.locator(".key-row-head").click();
  await expect(row.getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  const copy = await held(page);
  await page.clock.install();
  await row.getByTestId("key-row-copy").click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  expect(await said(page).count()).toBe(0);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(LEFT);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("再试一次").count()).toBe(0);
  await nowhere(page);
  await page.clock.fastForward(9_000);
  await expect(said(page)).toHaveCount(0);
  expect(copy.seen.n).toBe(1);
  expect(await page.evaluate(() => location.pathname)).toBe("/");
});
