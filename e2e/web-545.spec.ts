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
// Ticket 965: what is said when the browser did not let the page copy. On "Devices", the sentence there was; after
// the person left, the one user experience wrote for it (ticket 545, c8247895817), with nothing to press.
const REFUSED = "这个浏览器没让我们复制。这段话可以按住选中、自己复制；钥匙请换个浏览器再点。";
const REFUSED_LEFT = "这个浏览器没让我们复制钥匙，什么都没复制。换个浏览器，到「设备」页再复制。";
const REFUSED_LEFT_EN = "This browser didn’t let us copy the key, so nothing was copied. Try another browser and copy it again from Devices.";

/** `clip`: `refuses` is a browser that does not let the page copy: every write is refused once what it was given is there. */
async function open(page: Page, lang: "zh" | "en" = "zh", clip: "takes" | "refuses" = "takes") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await page.addInitScript((clip) => {
    const seen = { write: 0 };
    (window as unknown as { __clip: typeof seen }).__clip = seen;
    const no = () => {
      if (clip === "refuses") throw new DOMException("not here", "NotAllowedError");
    };
    const clipboard = {
      write: async (items: ClipboardItem[]) => {
        seen.write++;
        await Promise.all(items.map((item) => item.getType("text/plain")));
        no();
      },
      writeText: async (_text: string) => {
        seen.write++;
        no();
      },
      readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")),
    };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  }, clip);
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
/** The person comes back to "Devices" by the browser's way back: the page is not loaded again, and the block there is a new one. */
async function back(page: Page) {
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/assistants/devices");
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
}
/** Back on "Devices" as `back`, with the list of keys not read yet: `go()` lets the core answer it. */
async function backUnread(page: Page) {
  let go: () => void = () => {};
  const until = new Promise<void>((done) => (go = done));
  await page.route("**/v1/keys", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await until;
    await route.fallback();
  });
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/assistants/devices");
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "reading");
  return { go };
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
    await page.clock.fastForward(7_000);
    await expect(said(page)).toHaveCount(1);
    await page.clock.fastForward(2_000);
    await expect(said(page)).toHaveCount(0, { timeout: 1_500 });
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
  await page.clock.fastForward(7_000);
  await expect(said(page)).toHaveCount(1);
  await page.clock.fastForward(2_000);
  await expect(said(page)).toHaveCount(0, { timeout: 1_500 });
  expect(copy.seen.n).toBe(1);
  expect(await page.evaluate(() => location.pathname)).toBe("/");
});

// Ticket 965 (user experience: ticket 545 c8247895817 and c8248700131, with kept notes 1 and 2 of c8248348775).
//   - Left, and then the browser does not let the page copy: the sentence said of that on "Devices" speaks of a note
//     that is not on the other page, had nothing to press and stayed for ever. There is a sentence of its own now,
//     with nothing to press, and it goes by itself.
//   - Where the person is when it fails is what counts, not the block that was pressed: back on "Devices" by then,
//     it is said as on "Devices", with "Try again" that does send once more.
//   - Back on "Devices" while the copy is still on its way, the page shows it on its way, as where it was pressed.
for (const lang of ["zh", "en"] as const) {
  test(`${lang}: "Copy key", the person leaves "Devices", and then the browser does not let the page copy: where they are it is said that nothing was copied, to try another browser and where, with nothing to press, and it goes by itself`, async ({ page, request }) => {
    await keys(request);
    await open(page, lang, "refuses");
    const copy = await held(page);
    await page.clock.install();
    await copyKey(page).click();
    await expect.poll(() => copy.seen.n).toBe(1);
    await leave(page);
    expect(await said(page).count()).toBe(0);
    copy.go();
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? REFUSED_LEFT : REFUSED_LEFT_EN);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    expect(await said(page).locator("button").count()).toBe(0);
    expect(await page.getByText(lang === "zh" ? "再试一次" : "Try again").count()).toBe(0);
    // Nothing of the sentence for "Devices": no note to select is spoken of where there is none.
    expect(await page.getByText(lang === "zh" ? "这段话" : "the note").count()).toBe(0);
    await nowhere(page);
    await page.clock.fastForward(7_000);
    await expect(said(page)).toHaveCount(1);
    await page.clock.fastForward(2_000);
    await expect(said(page)).toHaveCount(0, { timeout: 1_500 });
    expect(copy.seen.n).toBe(1);
    expect(await page.evaluate(() => location.pathname)).toBe("/");
  });
}

test("still on \"Devices\" when the browser does not let the page copy: as before, the sentence there was for it, which stays, with nothing to press", async ({ page, request }) => {
  await keys(request);
  await open(page, "zh", "refuses");
  const copy = await held(page);
  await page.clock.install();
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  copy.go();
  await expect(saidSentence(page)).toHaveText(REFUSED);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("到「设备」页再复制").count()).toBe(0);
  await page.clock.fastForward(30_000);
  await expect(said(page)).toHaveCount(1);
  await expect(saidSentence(page)).toHaveText(REFUSED);
  await nowhere(page);
});

test("\"Copy key\", the person leaves \"Devices\" and is back there when the key cannot be had: it is said as on \"Devices\", with \"Try again\", which stays, and \"Try again\" sends the request once more and the key is copied", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await page.clock.install();
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  await back(page);
  // The copy is still on its way, and the page the person came back to shows it so: nothing asks for a second one.
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "true");
  await expect(copyKey(page)).toBeDisabled();
  await expect(page.getByTestId("key-pick")).toBeDisabled();
  expect(await said(page).count()).toBe(0);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(await page.getByText("回「设备」页").count()).toBe(0);
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  await expect(copyKey(page)).toHaveAttribute("aria-busy", "false");
  await expect(copyKey(page)).toBeEnabled();
  // It stays until it is pressed, and pressed it sends the request again.
  await page.clock.fastForward(30_000);
  await expect(said(page)).toHaveCount(1);
  expect(copy.seen.n).toBe(1);
  await page.getByTestId("said-retry").click();
  await expect.poll(() => copy.seen.n).toBe(2);
  await expect(saidSentence(page)).toHaveText(COPIED);
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await nowhere(page);
});

test("\"Copy\" in a row of \"Your keys\", the person leaves \"Devices\" and is back there when the key cannot be had: \"Try again\" asks for that row's key once more", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[1]}"]`);
  await row.locator(".key-row-head").click();
  await expect(row.getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  const copy = await held(page);
  const asked: string[] = [];
  page.on("request", (r) => void (COPY.test(new URL(r.url()).pathname) && asked.push(new URL(r.url()).pathname)));
  await row.getByTestId("key-row-copy").click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  await back(page);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  await page.getByTestId("said-retry").click();
  await expect.poll(() => copy.seen.n).toBe(2);
  await expect(saidSentence(page)).toHaveText(COPIED);
  expect(asked).toEqual([`/v1/keys/${ids[1]}/copy`, `/v1/keys/${ids[1]}/copy`]);
  // The key picked in the block is another one: "Key copied" does not stand on its button.
  expect(await page.getByTestId("keys-block").getAttribute("data-key")).not.toBe(ids[1]);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  await nowhere(page);
});

test("\"Copy key\", the person leaves \"Devices\" and is back there when the browser does not let the page copy: it is said as on \"Devices\", in the sentence there was for it", async ({ page, request }) => {
  await keys(request);
  await open(page, "zh", "refuses");
  const copy = await held(page);
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  await back(page);
  copy.go();
  await expect(saidSentence(page)).toHaveText(REFUSED);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("到「设备」页再复制").count()).toBe(0);
  await expect(copyKey(page)).toBeEnabled();
  await nowhere(page);
});

test("\"Copy key\", the person leaves \"Devices\", comes back and leaves again, and then the key cannot be had: it is said as where they are, away from \"Devices\", with nothing to press", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  await back(page);
  await leave(page);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(LEFT);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(copy.seen.n).toBe(1);
});

// Ticket 968 (user experience, ticket 965 c8278830150, place 6): back on "Devices" with the list of keys not read
// yet when the key cannot be had. "Try again" was there and, pressed before the list came, only took the notice
// away: there was no key for it to be about. No button on the page does nothing: the sentence is said without
// "Try again" until the list is there, and has it from then on.
test("\"Copy key\", the person leaves \"Devices\" and is back there, the list of keys not read yet, when the key cannot be had: it is said with nothing to press until the list is there, and then \"Try again\" is in it and sends the request once more", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  const list = await backUnread(page);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  // The list is not there: nothing in the notice can be pressed, and nothing on the page says "Try again".
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("再试一次").count()).toBe(0);
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "reading");
  list.go();
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
  // The same notice, now with the way to try again, which does send.
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  await expect(saidSentence(page)).toHaveText(HERE);
  await expect(said(page)).toHaveCount(1);
  expect(copy.seen.n).toBe(1);
  await page.getByTestId("said-retry").click();
  await expect.poll(() => copy.seen.n).toBe(2);
  await expect(saidSentence(page)).toHaveText(COPIED);
  await nowhere(page);
});

// Ticket 972 (user experience, ticket 968 c8280059225): back on "Devices", the list of keys cannot be read, and
// then the key cannot be had. The list's sentence, "this page didn't load" with "Try again", was taken down by the
// key's, which had nothing to press: the block stood unread and nothing on the page read it again. While the block
// stands unread there is always a "Try again" that reads the list: the key's sentence is still said, and in this
// place it has that button.
const UNREAD = "你的钥匙和设备都还在，只是这一页没取到。";
test("\"Copy key\", the person leaves \"Devices\" and is back there, the list of keys cannot be read, and then the key cannot be had: the key's sentence is said with \"Try again\", which reads the list", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  // The core does not answer for the list until the case says so.
  const list = { fails: true, asked: 0 };
  await page.route("**/v1/keys", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    list.asked++;
    return list.fails ? route.abort() : route.fallback();
  });
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/assistants/devices");
  const block = page.getByTestId("keys-block");
  await expect(block).toHaveAttribute("data-state", "unread");
  await expect(saidSentence(page)).toHaveText(UNREAD);
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  // The key cannot be had: that is said, and there is still something to press that reads the list.
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(block).toHaveAttribute("data-state", "unread");
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  await expect(page.getByTestId("said-retry")).toHaveCount(1);
  // Pressed while the list still cannot be read: it is read, once more in vain, and the page says so again, with
  // "Try again". It does not ask for the key again.
  let asked = list.asked;
  await page.getByTestId("said-retry").click();
  await expect(saidSentence(page)).toHaveText(UNREAD);
  expect(list.asked).toBeGreaterThan(asked);
  await expect(block).toHaveAttribute("data-state", "unread");
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  // Pressed again, and the list is there now.
  list.fails = false;
  asked = list.asked;
  await page.getByTestId("said-retry").click();
  await expect(block).toHaveAttribute("data-state", "has");
  expect(list.asked).toBeGreaterThan(asked);
  expect(copy.seen.n).toBe(1);
  expect(await page.getByText("再试一次").count()).toBe(0);
  await nowhere(page);
});

// Kept from the look at pull request 966 afterwards (ticket 965 c8279016736, kept note 3): "Copy" in a row, the
// person leaves, and the browser does not let the page copy. The same as from the block's own button.
test("\"Copy\" in a row of \"Your keys\", the person leaves \"Devices\", and then the browser does not let the page copy: the sentence for that where they are, with nothing to press, and it goes by itself", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page, "zh", "refuses");
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[1]}"]`);
  await row.locator(".key-row-head").click();
  await expect(row.getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  const copy = await held(page);
  await page.clock.install();
  await row.getByTestId("key-row-copy").click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  expect(await said(page).count()).toBe(0);
  copy.go();
  await expect(saidSentence(page)).toHaveText(REFUSED_LEFT);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("再试一次").count()).toBe(0);
  expect(await page.getByText("这段话").count()).toBe(0);
  await nowhere(page);
  // Eight seconds: there at seven, gone within a second and a half of nine.
  await page.clock.fastForward(7_000);
  await expect(said(page)).toHaveCount(1);
  await page.clock.fastForward(2_000);
  await expect(said(page)).toHaveCount(0, { timeout: 1_500 });
  expect(copy.seen.n).toBe(1);
  expect(await page.evaluate(() => location.pathname)).toBe("/");
});

// Ticket 980, kept from ticket 972 (c8281985860, c8282486086 kept notes 1 and 2).
// "Copy" in a row, the person leaves and is back with the list of keys not read yet, and the key cannot be had: as
// from the block's own button (ticket 968), nothing to press until the list is there, and then "Try again", which
// asks for that row's key once more.
test("\"Copy\" in a row of \"Your keys\", the person leaves \"Devices\" and is back there, the list of keys not read yet, when the key cannot be had: nothing to press until the list is there, and then \"Try again\" asks for that row's key once more", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[1]}"]`);
  await row.locator(".key-row-head").click();
  await expect(row.getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  const copy = await held(page);
  const asked: string[] = [];
  page.on("request", (r) => void (COPY.test(new URL(r.url()).pathname) && asked.push(new URL(r.url()).pathname)));
  await row.getByTestId("key-row-copy").click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  const list = await backUnread(page);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  expect(await said(page).locator("button").count()).toBe(0);
  expect(await page.getByText("再试一次").count()).toBe(0);
  list.go();
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  await expect(saidSentence(page)).toHaveText(HERE);
  // The key picked in the block above is another one: "Try again" is about the row's.
  expect(await page.getByTestId("keys-block").getAttribute("data-key")).not.toBe(ids[1]);
  await page.getByTestId("said-retry").click();
  await expect.poll(() => copy.seen.n).toBe(2);
  await expect(saidSentence(page)).toHaveText(COPIED);
  expect(asked).toEqual([`/v1/keys/${ids[1]}/copy`, `/v1/keys/${ids[1]}/copy`]);
  await nowhere(page);
});

// The list of keys answered with a 500, not cut: the same as when it cannot be reached (ticket 972).
test("\"Copy key\", the person leaves \"Devices\" and is back there, the core answers 500 for the list of keys, and then the key cannot be had: the key's sentence is said with \"Try again\", which reads the list", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const copy = await held(page);
  await copyKey(page).click();
  await expect.poll(() => copy.seen.n).toBe(1);
  await leave(page);
  const list = { fails: true, asked: 0 };
  await page.route("**/v1/keys", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    list.asked++;
    return list.fails ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "made up" } }) }) : route.fallback();
  });
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/assistants/devices");
  const block = page.getByTestId("keys-block");
  await expect(block).toHaveAttribute("data-state", "unread");
  await expect(saidSentence(page)).toHaveText(UNREAD);
  copy.cut();
  await expect(saidSentence(page)).toHaveText(HERE);
  await expect(block).toHaveAttribute("data-state", "unread");
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  // Pressed while the core still answers 500: said again, with "Try again".
  let asked = list.asked;
  await page.getByTestId("said-retry").click();
  await expect(saidSentence(page)).toHaveText(UNREAD);
  expect(list.asked).toBeGreaterThan(asked);
  await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
  list.fails = false;
  asked = list.asked;
  await page.getByTestId("said-retry").click();
  await expect(block).toHaveAttribute("data-state", "has");
  expect(list.asked).toBeGreaterThan(asked);
  expect(copy.seen.n).toBe(1);
  await nowhere(page);
});

// Ticket 984 (user experience, ticket 972 c8282523913): the key's sentence stays whatever comes of the list. The
// list could not be read, then the key could not be had, and the read the page itself makes at that moment is
// answered: the sentence went some twenty milliseconds after it came, and the person took the key for copied. It
// stays, and "Try again" in it goes with the list: the list is on the page now, so it asks for the key.
for (const [width, height] of [[1280, 860], [390, 844]] as const) {
  test(`${width} wide: "Copy key", the person leaves "Devices" and is back there, the core answers 500 for the list of keys, the key cannot be had and the page's own read of the list is answered at once: the key's sentence stays, and "Try again" in it asks for the key`, async ({ page, request }) => {
    await page.setViewportSize({ width, height });
    const ids = await keys(request);
    await open(page);
    const copy = await held(page);
    const asked: string[] = [];
    page.on("request", (r) => void (COPY.test(new URL(r.url()).pathname) && asked.push(new URL(r.url()).pathname)));
    // The page's clock is the case's from here, and goes on with the machine's until the case moves it (ticket 993).
    await page.clock.install();
    await copyKey(page).click();
    await expect.poll(() => copy.seen.n).toBe(1);
    await leave(page);
    const list = { fails: true, asked: 0 };
    await page.route("**/v1/keys", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      list.asked++;
      return list.fails ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "made up" } }) }) : route.fallback();
    });
    await page.goBack();
    await expect.poll(() => page.evaluate(() => location.pathname)).toBe("/assistants/devices");
    const block = page.getByTestId("keys-block");
    await expect(block).toHaveAttribute("data-state", "unread");
    await expect(saidSentence(page)).toHaveText(UNREAD);
    // From here the core answers for the list, and the key cannot be had: the page reads the list by itself.
    list.fails = false;
    const before = list.asked;
    copy.cut();
    await expect(block).toHaveAttribute("data-state", "has");
    expect(list.asked).toBe(before + 1);
    // The sentence is there, and is there still half a second on.
    await expect(saidSentence(page)).toHaveText(HERE);
    await page.waitForTimeout(500);
    expect(await saidSentence(page).textContent()).toBe(HERE);
    // And it stays (ticket 993): it is put up with no time of its own (`wrong` in KeysBlock.tsx gives `notice` no
    // time, where a notice that goes by itself has eight seconds), so it is there half a minute on, by the page's
    // clock, as the other sentences of this file that stay are held.
    await page.clock.fastForward(30_000);
    await page.waitForTimeout(300);
    expect(await said(page).count()).toBe(1);
    expect(await saidSentence(page).textContent()).toBe(HERE);
    await expect(page.getByTestId("said-retry")).toHaveText("再试一次");
    // Pressed, it asks for the key that is picked, and does not read the list for it.
    await page.getByTestId("said-retry").click();
    await expect.poll(() => copy.seen.n).toBe(2);
    await expect(saidSentence(page)).toHaveText(COPIED);
    expect(asked).toEqual([asked[0], asked[0]]);
    expect(asked[0]).toMatch(new RegExp(`^/v1/keys/(${ids.join("|")})/copy$`));
    await nowhere(page);
  });
}
