// "Settings › Devices", the block that connects an assistant with a key, in WebKit on a phone 390 wide (project
// `webkit-phone`, only with KE_E2E_WEBKIT=1: playwright.config.ts). Against the fake core's keys; every key here is
// made up by the fake and says so.
//
// What is held: "Copy key", and a key made where the deployment keeps no copy, hand the clipboard the key within the
// press itself (`navigator.clipboard.write` with a `ClipboardItem` whose text is still on its way), WebKit takes it,
// and what was handed over is the key the core answered with; a key whose answer holds its text where the page had
// read that copies are kept; and the key picked standing on one line that ends in "…" where the select is the
// system's.
//
// How it is seen: each case puts a recorder round `navigator.clipboard.write` and `ClipboardItem` before the page's
// own script runs. It notes whether the call came within the press, hands the call on to the browser unchanged, and
// notes what the browser answered and the text the item resolved to. That text is read by the case alone, to compare.
//
// What this does not hold: Playwright's WebKit on Linux is not Safari on an iPhone. That the call is made within the
// press is the page's doing and holds anywhere; whether a browser then lets the page write is that browser's
// decision, and an iPhone's is not tried here.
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

type Write = { inPress: boolean; active: boolean | null; outcome: string; text: string | null };
/** The recorder (see the top of the file). Before the page's own script. */
const record = (page: Page) =>
  page.addInitScript(() => {
    const writes: { inPress: boolean; active: boolean | null; outcome: string; text: string | null }[] = [];
    const texts: (string | null)[] = [];
    (window as unknown as { __writes: unknown }).__writes = writes;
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
    const Real = window.ClipboardItem;
    if (Real)
      window.ClipboardItem = class extends Real {
        constructor(data: Record<string, string | Blob | PromiseLike<string | Blob>>, options?: ClipboardItemOptions) {
          super(data, options);
          const at = texts.push(null) - 1;
          Promise.resolve(data["text/plain"])
            .then((v) => (typeof v === "string" ? v : v.text()))
            .then(
              (s) => {
                texts[at] = s;
                if (writes[at]) writes[at].text = s;
              },
              () => {},
            );
        }
      };
    const clip = navigator.clipboard;
    if (!clip?.write) return;
    const write = clip.write.bind(clip);
    clip.write = (items: ClipboardItems) => {
      const at = writes.push({ inPress, active: (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? null, outcome: "pending", text: texts[writes.length] ?? null }) - 1;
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
  const all = await writes(page);
  console.log("copy:", JSON.stringify(all.map((w) => ({ ...w, text: w.text === key ? "the key" : w.text === null ? null : "another text" }))));
  expect(all.map((w) => [w.inPress, w.outcome, w.text === key])).toEqual([[true, "taken", true]]);
  await nowhereInThePage(page, key);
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
  const all = await writes(page);
  console.log("made, no copy kept:", JSON.stringify(all.map((w) => ({ ...w, text: w.text === made.key ? "the key" : w.text === null ? null : "another text" }))));
  expect(all.map((w) => [w.inPress, w.outcome, w.text === made.key])).toEqual([[true, "taken", true]]);
  expect((await state(request)).keys_revoked).toBe(0);
  await expect(page.getByTestId("key-pick").locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  await nowhereInThePage(page, made.key);
});

test("the deployment stopped keeping copies after the page read that it keeps them: what WebKit does with a key written once the answer is here", async ({ page, request }) => {
  await keys(request);
  await open(page);
  expect((await request.post("/__test/keys", { data: { switches: { key_copy: false } } })).ok()).toBe(true);
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "阳台那台的助手");
  const made = await (await answer).json();
  await expect(page.getByTestId("key-new")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveCount(1);
  const all = await writes(page);
  console.log("made, answer holds the text:", JSON.stringify({ said: await saidSentence(page).textContent(), revoked: (await state(request)).keys_revoked, writes: all.map((w) => ({ ...w, text: w.text === made.key ? "the key" : w.text === null ? null : "another text" })) }));
  await nowhereInThePage(page, made.key);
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
  const shot = (name: string) => page.getByTestId("keys-block").screenshot({ path: test.info().outputPath(name) });
  await shot("webkit-390-long-name.png");
  const own = await box();
  await pick.selectOption(ids[3]);
  const short = await box();
  await shot("webkit-390-short-name.png");
  await pick.selectOption(ids[4]);
  // The select left to the system: the style sheet's part for a select that draws its own list is taken away.
  await page.addStyleTag({ content: "select, select::picker(select) { appearance: none !important; -webkit-appearance: none !important; } select { display: block !important; } .key-pick select > button { display: none !important; }" });
  const system = await box();
  await shot("webkit-390-long-name-system-select.png");
  await pick.selectOption(ids[3]);
  const systemShort = await box();
  await shot("webkit-390-short-name-system-select.png");
  console.log("select:", JSON.stringify({ own, short, system, systemShort }));
  expect(own.screen).toBe(390);
  expect(own.height).toBe(short.height);
  expect(system.height).toBe(systemShort.height);
  expect([system.appearance, system.wraps, system.cut]).toEqual(["none", "nowrap", "ellipsis"]);
});

// A measure, not a case of the page: what the browser does with what was on the clipboard, and what it reports, when
// the text promised within a press never comes.
test("measure: a promise given to the clipboard within a press and then refused", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => void (["error", "warning"].includes(m.type()) && errors.push(`console ${m.type()}: ${m.text()}`)));
  page.on("pageerror", (e) => void errors.push(`pageerror: ${e.message}`));
  await page.goto("/v1/meta");
  await page.setContent(`<button id="a">a</button><button id="b">b</button><button id="d">d</button><textarea id="t"></textarea><pre id="o"></pre>`);
  await page.evaluate(() => {
    const out = (s: string) => (document.getElementById("o")!.textContent += s + "\n");
    window.addEventListener("unhandledrejection", (e) => out(`unhandledrejection: ${e.reason}`));
    window.addEventListener("error", (e) => out(`error: ${e.message}`));
    const on = (id: string, f: () => Promise<unknown>) => document.getElementById(id)!.addEventListener("click", () => void f().then((v) => out(`${id} ok ${v ?? ""}`), (e) => out(`${id} failed ${e?.name}: ${e?.message}`)));
    on("a", () => navigator.clipboard.writeText("before"));
    on("b", () => navigator.clipboard.write([new ClipboardItem({ "text/plain": new Promise<Blob>((_, no) => setTimeout(() => no(new Error("no text")), 300)) })]));
    on("d", () => navigator.clipboard.write([new ClipboardItem({ "text/plain": new Promise<Blob>((yes) => setTimeout(() => yes(new Blob(["after"], { type: "text/plain" })), 300)) })]));
  });
  // What is on the clipboard is read by pasting it into a field: this WebKit lets no page read it.
  const pasted = async (how: string) => {
    await page.locator("#t").fill("");
    await page.locator("#t").focus();
    await page.keyboard.press(how);
    await page.waitForTimeout(300);
    const v = await page.locator("#t").inputValue();
    await page.evaluate(([h, x]) => (document.getElementById("o")!.textContent += `pasted with ${h}: ${JSON.stringify(x)}\n`), [how, v]);
  };
  for (const id of ["a", "b", "d"]) {
    await page.locator(`#${id}`).click();
    await page.waitForTimeout(1200);
    await pasted("Control+v");
    await pasted("Meta+v");
  }
  console.log("measure:\n" + (await page.locator("#o").textContent()) + errors.join("\n"));
});
