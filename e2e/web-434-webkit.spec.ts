// "Settings › Devices", the block that connects an assistant with a key, in WebKit on a phone 390 wide (project
// `webkit-phone`, only with KE_E2E_WEBKIT=1: playwright.config.ts). Against the fake core's keys; every key here is
// made up by the fake and says so.
//
// What is held: "Copy key", and a key made where the deployment keeps no copy, hand the clipboard the key within the
// press itself (`navigator.clipboard.write` with a `ClipboardItem` whose text is still on its way), WebKit takes it,
// and what is on the clipboard afterwards is the key the core answered with; what happens to a key whose answer holds
// its text where the page had read that copies are kept, which is written once the answer is here; and the key
// picked standing on one line that ends in "…".
//
// How it is seen. Each case puts a recorder round `navigator.clipboard.write` before the page's own script runs: it
// notes whether the call came within the press, hands the call on to the browser unchanged, and notes what the
// browser answered. This WebKit lets no page read the clipboard (`readText` is refused even within a press), so what
// is on it is read by pasting it, with the keyboard, into a field the case adds to the page for that and takes away.
//
// What this does not hold: Playwright's WebKit on Linux is not Safari on an iPhone. That the call is made within the
// press is the page's doing and holds anywhere. Whether a browser then lets the page write is that browser's
// decision: this WebKit also took a write made after the press was over (the third case), which Safari may not.
// And this WebKit draws a select's own list (`appearance: base-select`), which the Safari of today's iPhones may
// not: the last case therefore also takes that part of the style sheet away and looks at the select left to the
// system. No iPhone was tried.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const FIVE = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "iPhone 上的快捷指令", kind: "writer", source: "shortcut", used_ms: 6 * HOUR, by: "快捷指令", action: "save", made_ms: 12 * DAY },
  { name: "给新助手留的", kind: "analyzer", made_ms: 3 * HOUR },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "edit", made_ms: 2 * HOUR },
];
async function keys(request: APIRequestContext, switches: Record<string, boolean> = {}, list: object[] = FIVE) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, ...switches }, keys: list } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}

type Write = { inPress: boolean; outcome: string };
/** The recorder (see the top of the file). Before the page's own script. */
const record = (page: Page) =>
  page.addInitScript(() => {
    const writes: { inPress: boolean; outcome: string }[] = [];
    (window as unknown as { __writes: unknown }).__writes = writes;
    // Within a press: from the press's own event until the browser is done with it. An answer of the core comes later.
    let inPress = false;
    for (const type of ["click", "submit"])
      window.addEventListener(
        type,
        () => {
          inPress = true;
          setTimeout(() => (inPress = false), 0);
        },
        true,
      );
    const clip = navigator.clipboard;
    const write = clip.write.bind(clip);
    clip.write = (items: ClipboardItems) => {
      const at = writes.push({ inPress, outcome: "pending" }) - 1;
      const done = write(items);
      done.then(
        () => (writes[at].outcome = "taken"),
        (err) => (writes[at].outcome = `refused: ${err?.name}`),
      );
      return done;
    };
  });
const writes = (page: Page) => page.evaluate(() => (window as unknown as { __writes: Write[] }).__writes);
const said = (page: Page) => page.getByTestId("said");
/** What is on the clipboard, pasted into a field of the case's own. After everything that looks for the key in the page. */
async function pasted(page: Page) {
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "pasted-here";
    document.body.append(field);
  });
  const field = page.locator("#pasted-here");
  await field.focus();
  await page.keyboard.press("Control+v");
  await expect(field).not.toHaveValue("");
  const text = await field.inputValue();
  await field.evaluate((el) => el.remove());
  return text;
}

async function open(page: Page) {
  await record(page);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}
async function makeKey(page: Page, name: string) {
  await page.getByTestId("key-new-open").click();
  await page.getByTestId("key-new").locator('.key-kind[data-kind="writer"]').click();
  await page.getByTestId("key-new-name").fill(name);
  await page.getByTestId("key-new-create").click();
}
/** Nothing the page draws or keeps has this text in it. */
async function nowhereInThePage(page: Page, text: string) {
  expect(text.length).toBeGreaterThan(20);
  const held = await page.evaluate(() => [document.documentElement.outerHTML, JSON.stringify(Object.entries(localStorage)), JSON.stringify(Object.entries(sessionStorage)), location.href].join("\n"));
  expect(held).not.toContain(text);
}

test.beforeEach(async ({ request, browserName }) => {
  expect(browserName).toBe("webkit");
  await reset(request);
});

test("\"Copy key\" hands the clipboard the key within the press, WebKit takes it, and it is the key the core answered with", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/keys/${ids[4]}/copy`);
  await page.getByTestId("key-copy-key").click();
  const key = (await (await answer).json()).key as string;
  expect(key).toMatch(/^ka_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(page.getByTestId("key-copy-key")).toHaveText("钥匙已复制");
  expect(await writes(page)).toEqual([{ inPress: true, outcome: "taken" }]);
  await nowhereInThePage(page, key);
  expect(await pasted(page)).toBe(key);
});

test("where the deployment keeps no copy, a new key is handed to the clipboard within the press that makes it; WebKit takes it, it is the key the core answered with, and it is not revoked", async ({ page, request }) => {
  await keys(request, { key_copy: false });
  await open(page);
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "阳台那台的助手");
  const made = await (await answer).json();
  expect(made.key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，钥匙已经复制，没有显示在屏幕上。它只复制这一次，现在就交给你的助手。");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  expect(await writes(page)).toEqual([{ inPress: true, outcome: "taken" }]);
  expect((await state(request)).keys_revoked).toBe(0);
  await expect(page.getByTestId("key-pick").locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  await nowhereInThePage(page, made.key);
  expect(await pasted(page)).toBe(made.key);
});

// The page read that copies are kept, so nothing is handed to the clipboard within the press; the answer holds the
// key's text all the same, and it is written then, after the press. This WebKit takes that write: the key is copied
// and said so. A browser that refuses it is the case in e2e/web-434.spec.ts: the key is revoked for the user and the
// notice says so.
test("the deployment stopped keeping copies after the page read that it keeps them: the key is written once the answer is here, after the press, and this WebKit takes it", async ({ page, request }) => {
  await keys(request);
  await open(page);
  expect((await request.post("/__test/keys", { data: { switches: { key_copy: false } } })).ok()).toBe(true);
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "阳台那台的助手");
  const made = await (await answer).json();
  expect(made.key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(page.getByTestId("key-new")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，钥匙已经复制，没有显示在屏幕上。它只复制这一次，现在就交给你的助手。");
  expect(await writes(page)).toEqual([{ inPress: false, outcome: "taken" }]);
  expect((await state(request)).keys_revoked).toBe(0);
  await nowhereInThePage(page, made.key);
  expect(await pasted(page)).toBe(made.key);
});

test("the key picked stands on one line that ends in \"…\" before the arrow, and the field is as high as with a short name: as this WebKit draws the select, and as a select left to the system is drawn", async ({ page, request }) => {
  const long = "书房那台旧电脑上专门替我读长文章和做摘要的那只助手";
  const ids = await keys(request, {}, [...FIVE.slice(0, 4), { ...FIVE[4], name: long }]);
  await open(page);
  const pick = page.getByTestId("key-pick");
  const box = () =>
    pick.evaluate((el) => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect(), words = el.querySelector("selectedcontent"), w = words?.getBoundingClientRect();
      const arrow = el.parentElement!.querySelector(".icon")!.getBoundingClientRect();
      return { base: CSS.supports("appearance: base-select"), appearance: s.appearance, display: s.display, height: r.height, width: r.width, wraps: s.whiteSpace, cut: s.textOverflow, lineHeight: parseFloat(s.lineHeight), line: w?.height ?? null, fits: words ? words.scrollWidth <= words.clientWidth : null, wordsRight: w?.right ?? null, arrowLeft: arrow.left, screen: innerWidth };
    });
  await expect(pick.locator("option:checked")).toHaveText(`${long} · 解读`);
  // The block from its top to the line under the field.
  const shot = async (name: string) => {
    const top = await page.getByTestId("keys-block").boundingBox(), low = await page.locator(".key-meta").boundingBox();
    await page.screenshot({ path: test.info().outputPath(name), clip: { x: 0, y: top!.y - 8, width: 390, height: low!.y + low!.height - top!.y + 20 } });
  };
  await shot("webkit-390-long-name.png");
  const own = await box();
  await pick.selectOption(ids[3]);
  const short = await box();
  await pick.selectOption(ids[4]);
  // As this WebKit draws it, with a list of its own: the words are one line that is cut before the arrow.
  expect(own.screen).toBe(390);
  expect([own.base, own.appearance]).toEqual([true, "base-select"]);
  expect(short.fits).toBe(true);
  expect(own.fits).toBe(false);
  expect(own.line, "one line").toBeLessThan(own.lineHeight * 1.5);
  expect([own.wraps, own.cut]).toEqual(["nowrap", "ellipsis"]);
  expect(own.wordsRight, "the words end before the arrow").toBeLessThanOrEqual(own.arrowLeft);
  expect(own.height, "as high as with a short name").toBe(short.height);
  // The select left to the system: the style sheet's part for a select that draws its own list is taken away. What
  // the system then draws inside the field cannot be measured from the page: the picture shows the "…"; held here
  // are what the style sheet asks for and the field's height.
  await page.addStyleTag({ content: "select, select::picker(select) { appearance: none !important; -webkit-appearance: none !important; } select { display: block !important; } .key-pick select > button { display: none !important; }" });
  const system = await box();
  await shot("webkit-390-long-name-system-select.png");
  await pick.selectOption(ids[3]);
  const systemShort = await box();
  expect([system.appearance, system.display, system.wraps, system.cut]).toEqual(["none", "block", "nowrap", "ellipsis"]);
  expect(system.height, "as high as with a short name").toBe(systemShort.height);
  expect(system.height).toBe(own.height);
});
