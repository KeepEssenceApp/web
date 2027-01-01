// web#434, first part: "Settings › Devices", the block that connects an assistant with a key (design `static-key-1217`,
// states 1 to 7, 12, 13, 18 to 20 and 22). Against the fake core's keys (`/__test/keys`); every key here is made up
// by the fake and says so.
//
// What is held: the key that is picked and its note, to the letter and by the deployment's switches; the two copies
// and what is said after each; that the text of a key is never in the page, a store of the browser or the address;
// making a key; a device connected earlier, which cannot be copied and is replaced; and what goes wrong, said in the
// one notice (as the app says what goes wrong everywhere) or in the card that is open; and a deployment that keeps
// no copy of a key, where a key is copied once as it is made and one that could not be copied is revoked.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { KEY_NOTES, NOTE_ADDRESS, type NoteKind } from "../src/i18n/key-note";
import { credentialOf, FAKE, reset, saidAsWrong, saidSentence, signIn, state, resetJustAfterNoon } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
/** The design's five keys. The newest is "只管收集的"; the one used last, which is not the newest, is the analyzer key "书房电脑上的助手". */
const FIVE = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "iPhone 上的快捷指令", kind: "writer", source: "shortcut", used_ms: 6 * HOUR, by: "快捷指令", action: "save", made_ms: 12 * DAY },
  { name: "给新助手留的", kind: "analyzer", made_ms: 3 * HOUR },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "edit", made_ms: 2 * HOUR },
];
type Switches = Partial<Record<"key_copy" | "analyzer_key_delete" | "key_delete_keeps_title", boolean>>;
async function keys(request: APIRequestContext, switches: Switches = {}, list: object[] = FIVE) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, ...switches }, keys: list } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
const failNext = async (request: APIRequestContext, method: string, path: string) => expect((await request.post("/__test/fail-next", { data: { method, path } })).ok()).toBe(true);

const block = (page: Page) => page.getByTestId("keys-block");
const pick = (page: Page) => page.getByTestId("key-pick");
/** What can be pressed in the block. The select's own part that writes the key picked is a `button` in the markup and is the select, not one more thing to press. */
const buttons = (page: Page) => block(page).locator("button:not(select > button)");
const note = (page: Page) => page.getByTestId("key-note");
const copyNote = (page: Page) => page.getByTestId("key-copy-note");
const copyKey = (page: Page) => page.getByTestId("key-copy-key");
const said = (page: Page) => page.getByTestId("said");
const sheet = (page: Page) => page.getByTestId("key-new");
/** The note as the page is to give it: the design's, with this deployment's address where keepessence.app's stood. */
const noteText = (page: Page, kind: NoteKind, lang: "zh" | "en" = "zh") => KEY_NOTES[kind][lang].replace(NOTE_ADDRESS, `${new URL(page.url()).origin}/mcp`);
const clip = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const BEFORE = "what was on the clipboard before";

async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, "/assistants/devices");
  await expect(block(page)).not.toHaveAttribute("data-state", "reading");
  await page.evaluate((text) => navigator.clipboard.writeText(text), BEFORE);
}
/** Nothing the page holds has this text in it: not what is drawn, not its markup, not a store, not the address. */
async function nowhereInThePage(page: Page, text: string) {
  expect(text.length).toBeGreaterThan(20);
  const held = await page.evaluate(() => ({
    html: document.documentElement.outerHTML,
    values: [...document.querySelectorAll("input, textarea, select")].map((el) => (el as HTMLInputElement).value).join("\n"),
    local: JSON.stringify(Object.entries(localStorage)),
    session: JSON.stringify(Object.entries(sessionStorage)),
    address: location.href,
    history: JSON.stringify(history.state),
  }));
  for (const [where, has] of Object.entries(held)) expect(has, where).not.toContain(text);
}
async function makeKey(page: Page, kind: "writer" | "analyzer", name: string) {
  await page.getByTestId("key-new-open").click();
  await sheet(page).locator(`.key-kind[data-kind="${kind}"]`).click();
  await page.getByTestId("key-new-name").fill(name);
  await page.getByTestId("key-new-create").click();
}

test.beforeEach(async ({ request }) => reset(request));

test("the key used last is picked; its place, its last use and its note are under it, and the note follows the key that is picked", async ({ page, request }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetJustAfterNoon(request, page);
  const ids = await keys(request);
  await open(page);
  await expect(block(page).locator(".key-title")).toHaveText("让助手接上来");
  await expect(block(page).locator(".key-lead")).toHaveText("选一把钥匙，把下面这段话交给你的助手。它读了会告诉你，钥匙怎么给它。");
  // Every key that works, the newest first; the two connected earlier say that they cannot be copied.
  await expect(pick(page).locator("option")).toHaveText(["只管收集的 · 存入", "书房电脑上的助手 · 解读", "给新助手留的 · 解读", "Chrome 里的扩展 · 存入 · 复制不了", "iPhone 上的快捷指令 · 存入 · 复制不了"]);
  // Picked: the one used last, not the first of the list.
  await expect(pick(page)).toHaveValue(ids[4]);
  await expect(pick(page).locator("option:checked")).toHaveText("书房电脑上的助手 · 解读");
  await expect(page.getByTestId("key-mask")).toHaveText("ka_FAKE…MPLE");
  await expect(page.getByTestId("key-last")).toHaveText("上次：Claude Code · 改了一条 · 8 分钟前");
  await expect(page.getByTestId("key-note-label")).toHaveText("给助手的话（「解读」钥匙用的，里面没有钥匙）");
  expect(await note(page).innerText()).toBe(noteText(page, "analyzer"));
  await expect(copyNote(page)).toHaveText("复制这段话");
  await expect(copyKey(page)).toHaveText("复制钥匙");
  await expect(page.getByTestId("key-never-shown")).toHaveText("钥匙不会显示在屏幕上，只能复制。");
  // Nothing on the page shows a key or offers to: there is no such control.
  await expect(buttons(page)).toHaveText(["新建钥匙", "复制这段话", "复制钥匙"]);

  // A Save key: its own note, and what it did last in its own words.
  await pick(page).selectOption(ids[3]);
  await expect(page.getByTestId("key-mask")).toHaveText("kw_FAKE…MPLE");
  await expect(page.getByTestId("key-last")).toHaveText(/^上次：curl\/8\.5 · 存入 · 12月\d+日$/);
  await expect(page.getByTestId("key-note-label")).toHaveText("给助手的话（「存入」钥匙用的，里面没有钥匙）");
  expect(await note(page).innerText()).toBe(noteText(page, "writer"));
  // One that was never used.
  await pick(page).selectOption(ids[2]);
  await expect(page.getByTestId("key-last")).toHaveText("还没用过");
});

test("an analyzer key's note says it can delete only where the deployment lets such a key delete", async ({ page, request }) => {
  await keys(request, { analyzer_key_delete: false });
  await open(page);
  expect(await note(page).innerText()).toBe(noteText(page, "analyzer_no_delete"));
  expect(noteText(page, "analyzer_no_delete")).toContain("删不了条目");
  expect(noteText(page, "analyzer")).not.toContain("删不了条目");
  // Making a key says the same.
  await page.getByTestId("key-new-open").click();
  await expect(sheet(page).locator('.key-kind[data-kind="analyzer"] .key-kind-words > span')).toHaveText("能读、能找、能存，也能改你的条目，还能做摘要、精读和深挖。删不了条目，也碰不了你的账户、设备和钥匙。");
});

test("in English the block, the note and making a key are the design's English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await expect(block(page).locator(".key-title")).toHaveText("Connect an assistant");
  await expect(pick(page).locator("option").first()).toHaveText("只管收集的 · Save");
  await expect(pick(page).locator("option").last()).toHaveText("iPhone 上的快捷指令 · Save · Can’t be copied");
  await expect(page.getByTestId("key-last")).toHaveText("Last used: Claude Code · Edited an item · 8 min ago");
  await expect(page.getByTestId("key-note-label")).toHaveText("Note for your assistant (for an Analyze key; the key is not in it)");
  expect(await note(page).innerText()).toBe(noteText(page, "analyzer", "en"));
  await pick(page).selectOption(ids[3]);
  await expect(page.getByTestId("key-note-label")).toHaveText("Note for your assistant (for a Save key; the key is not in it)");
  expect(await note(page).innerText()).toBe(noteText(page, "writer", "en"));
  await expect(buttons(page)).toHaveText(["New key", "Copy this note", "Copy key"]);
  await expect(page.getByTestId("key-never-shown")).toHaveText("The key is never shown on screen. You can only copy it.");
  await copyNote(page).click();
  await expect(saidSentence(page)).toHaveText("Note copied (the key is not in it). Paste it to your assistant; it will tell you how to hand over the key.");
  await page.getByTestId("key-new-open").click();
  await expect(sheet(page)).toHaveAttribute("aria-label", "New key");
  await expect(sheet(page).locator(".key-kind-words > b")).toHaveText(["Save", "Analyze"]);
  await expect(sheet(page).locator(".key-kind-words > span")).toHaveText([
    "Can only save things in. It can’t see or change what you already have. For an assistant that only collects.",
    "Can read, find and save, and can edit and delete your items. Can also do digests, deep reads and deep dives. It can’t touch your account, devices or keys.",
  ]);
  await expect(page.getByTestId("key-new-hint")).toHaveText("Only you see the name, so you can tell keys apart later. One assistant per key or several is up to you.");
});

test("\"Copy this note\" copies the note and nothing of a key, and says so", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await copyNote(page).click();
  await expect(copyNote(page)).toHaveText("已复制");
  await expect(copyNote(page)).toHaveClass(/\bok\b/);
  await expect(saidSentence(page)).toHaveText("这段话已复制（里面没有钥匙）。贴给你的助手，它会告诉你钥匙怎么给它。");
  await expect(said(page)).not.toHaveClass(/bad|shakes/);
  const copied = await clip(page);
  expect(copied).toBe(noteText(page, "analyzer"));
  expect(copied).not.toMatch(/k[aw]_FAKE/);
  expect((await state(request)).key_copies).toBe(0);
  // The other button is as it was.
  await expect(copyKey(page)).toHaveText("复制钥匙");
});

test("\"Copy key\" puts the key on the clipboard and nowhere in the page, and says so", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await copyKey(page).click();
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  await expect(said(page)).not.toHaveClass(/bad|shakes/);
  const key = await clip(page);
  // The fake's made-up key of an analyzer, whole: not what stands in its place on the page.
  expect(key).toMatch(/^ka_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  expect((await state(request)).key_copies).toBe(1);
  await nowhereInThePage(page, key);
  await expect(page.getByTestId("key-mask")).toHaveText("ka_FAKE…MPLE");
  // Picking another key takes "copied" off the button: it was said of the other one.
  await pick(page).selectOption({ label: "只管收集的 · 存入" });
  await expect(copyKey(page)).toHaveText("复制钥匙");
  await copyKey(page).click();
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  const second = await clip(page);
  expect(second).toMatch(/^kw_FAKE-/);
  await nowhereInThePage(page, second);
});

test("a new key asks for its kind and its name only, and once made it is the one picked", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await page.getByTestId("key-new-open").click();
  await expect(sheet(page)).toHaveAttribute("aria-label", "新建一把钥匙");
  await expect(sheet(page).locator(".key-ask")).toHaveText(["这把钥匙用来做什么", "起个名字"]);
  await expect(sheet(page).locator(".key-kind-words > b")).toHaveText(["存入", "解读"]);
  await expect(sheet(page).locator(".key-kind-words > span")).toHaveText([
    "只能往里存东西。看不到、也动不了你已有的内容。给只负责收集的助手。",
    "能读、能找、能存，也能改和删你的条目，还能做摘要、精读和深挖。碰不了你的账户、设备和钥匙。",
  ]);
  await expect(page.getByTestId("key-new-name")).toHaveAttribute("placeholder", "比如：书房电脑上的助手");
  await expect(page.getByTestId("key-new-hint")).toHaveText("名字只给你自己看，以后一眼认得出是哪把。一把给一个助手还是几个助手用，随你。");
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先不建", "建好"]);
  // Said only where a key is copied once: here it can be copied whenever.
  await expect(page.getByTestId("key-new-once")).toHaveCount(0);
  // Nothing else is asked: two kinds to choose from and one field.
  await expect(sheet(page).locator("input")).toHaveCount(3);
  // Neither kind is chosen for the user, and "Create" waits for both answers.
  await expect(sheet(page).locator("input[type=radio]:checked")).toHaveCount(0);
  const create = page.getByTestId("key-new-create");
  await expect(create).toBeDisabled();
  await page.getByTestId("key-new-name").fill("阳台那台的助手");
  await expect(create).toBeDisabled();
  await sheet(page).locator('.key-kind[data-kind="writer"]').click();
  await expect(create).toBeEnabled();
  await page.getByTestId("key-new-name").fill("   ");
  await expect(create).toBeDisabled();
  // A name a key already has is told, and not refused.
  await page.getByTestId("key-new-name").fill("只管收集的");
  await expect(page.getByTestId("key-new-same")).toHaveText("已经有一把同名的了。还用这个名字也行，只是以后不好认。");
  await expect(create).toBeEnabled();
  await page.getByTestId("key-new-name").fill("阳台那台的助手");
  await expect(page.getByTestId("key-new-same")).toHaveCount(0);
  const asked = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await create.click();
  expect((await asked).postDataJSON()).toEqual({ kind: "writer", name: "阳台那台的助手" });
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，已经选上。接下来把下面这段话交给你的助手。");
  await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  await expect(page.getByTestId("key-last")).toHaveText("还没用过");
  expect(await note(page).innerText()).toBe(noteText(page, "writer"));
  // The core keeps a copy: nothing was copied by making it, and its two buttons are at hand.
  expect(await clip(page)).toBe(BEFORE);
  await copyKey(page).click();
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await nowhereInThePage(page, await clip(page));
  // "Not now" makes nothing.
  await page.getByTestId("key-new-open").click();
  await sheet(page).locator('.key-kind[data-kind="analyzer"]').click();
  await page.getByTestId("key-new-name").fill("不建的这一把");
  await sheet(page).getByRole("button", { name: "先不建" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(pick(page).locator("option")).toHaveCount(6);
});

test("with no key there is one sentence and one button, and the first key made is picked", async ({ page, request }) => {
  await keys(request, {}, []);
  await open(page);
  await expect(block(page)).toHaveAttribute("data-state", "empty");
  await expect(block(page).locator(".key-title")).toHaveText("还没有钥匙");
  await expect(block(page).locator(".key-empty > p")).toHaveText("建一把钥匙，你的助手就能替你把东西存进来，或者帮你读和解读。钥匙建几把、哪把给谁用，都由你定。");
  await expect(buttons(page)).toHaveText(["新建钥匙"]);
  await expect(pick(page)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
  // The signed-in devices are listed under it as ever.
  await expect(page.getByTestId("device-rows").locator(".key-row").first()).toBeVisible();
  await makeKey(page, "analyzer", "第一把");
  await expect(block(page)).toHaveAttribute("data-state", "has");
  await expect(pick(page).locator("option")).toHaveText(["第一把 · 解读"]);
  await expect(saidSentence(page)).toHaveText("「第一把」建好了，已经选上。接下来把下面这段话交给你的助手。");
});

test("a key that was revoked or whose device ran out is not offered: with none that works the block is empty", async ({ page, request }) => {
  await keys(request, {}, [
    { name: "撤掉的那把", kind: "analyzer", revoked_ms: HOUR, used_ms: DAY, by: "Claude Code", action: "edit" },
    { name: "很久没用的扩展", kind: "writer", source: "extension", expired: true, used_ms: 100 * DAY, made_ms: 200 * DAY },
  ]);
  await open(page);
  await expect(block(page)).toHaveAttribute("data-state", "empty");
  await makeKey(page, "writer", "能用的一把");
  await expect(pick(page).locator("option")).toHaveText(["能用的一把 · 存入"]);
});

test("a device connected earlier cannot be copied: the block says why, and \"Get a new one\" makes a Save key under its name", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await pick(page).selectOption(ids[1]);
  await expect(page.getByTestId("key-mask")).toHaveText("kd_…");
  await expect(page.getByTestId("key-old")).toHaveText("这把是早先建的，当时没有留底，所以复制不了。要给别的助手用，就换一把新的；旧的这把照常能用，直到你撤掉它。");
  await expect(copyKey(page)).toHaveCount(0);
  await expect(page.getByTestId("key-never-shown")).toHaveCount(0);
  await expect(block(page).locator(".key-acts.main .btn")).toHaveText(["复制这段话", "换一把新的"]);
  expect(await note(page).innerText()).toBe(noteText(page, "writer"));
  await page.getByTestId("key-swap-open").click();
  const swap = page.getByTestId("key-swap");
  await expect(swap).toHaveAttribute("aria-label", "给「iPhone 上的快捷指令」换一把新的？");
  await expect(swap.locator(".key-sheet-words")).toHaveText(["我们会建一把新的「存入」钥匙，可以复制。旧的这把照常能用，你的快捷指令不用动；哪天不需要了，再把旧的撤掉。"]);
  await expect(swap.locator(".key-acts .btn")).toHaveText(["先不换", "换一把新的"]);
  // "Not now" changes nothing.
  await swap.getByRole("button", { name: "先不换" }).click();
  await expect(swap).toHaveCount(0);
  await expect(pick(page).locator("option")).toHaveCount(5);
  await page.getByTestId("key-swap-open").click();
  const asked = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await page.getByTestId("key-swap-do").click();
  expect((await asked).postDataJSON()).toEqual({ kind: "writer", name: "iPhone 上的快捷指令" });
  await expect(swap).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「iPhone 上的快捷指令」建好了，已经选上。接下来把下面这段话交给你的助手。");
  // The new one is picked and can be copied; the old one is still there, as it was.
  await expect(pick(page).locator("option")).toHaveText(["iPhone 上的快捷指令 · 存入", "只管收集的 · 存入", "书房电脑上的助手 · 解读", "给新助手留的 · 解读", "Chrome 里的扩展 · 存入 · 复制不了", "iPhone 上的快捷指令 · 存入 · 复制不了"]);
  await expect(pick(page).locator("option:checked")).toHaveText("iPhone 上的快捷指令 · 存入");
  await expect(page.getByTestId("key-old")).toHaveCount(0);
  await expect(copyKey(page)).toHaveText("复制钥匙");
});

// web#531: on a phone 390 by 844 the note stood 360 high and pushed the two buttons under the first screen.
for (const lang of ["zh", "en"] as const) {
  test(`on a phone 390 wide the note is no higher than 240 and fades at its foot; both buttons to copy are whole on the first screen, and the note is whole in its box (${lang})`, async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a phone's layout");
    await page.setViewportSize({ width: 390, height: 844 });
    if (lang === "en") await reset(request, { account_lang: "en" });
    await keys(request);
    await open(page, lang);
    // The longer of the two notes, the Analyze key's.
    await expect(page.getByTestId("key-note-label")).toHaveText(lang === "zh" ? "给助手的话（「解读」钥匙用的，里面没有钥匙）" : "Note for your assistant (for an Analyze key; the key is not in it)");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const box = await note(page).evaluate((el) => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      return { high: r.height, inside: el.scrollHeight, mask: s.maskImage || s.webkitMaskImage, under: parseFloat(s.paddingBottom) };
    });
    expect(box.high).toBeLessThanOrEqual(240);
    expect(box.high).toBeGreaterThan(200);
    // More than the box shows, and its foot says so: it fades out over less room than is kept under the last line.
    expect(box.inside).toBeGreaterThan(box.high);
    expect(box.mask).toMatch(/^linear-gradient\(.+ calc\(100% - (\d+)px\), (transparent|rgba\(0, 0, 0, 0\))\)$/);
    expect(Number(/calc\(100% - (\d+)px\)/.exec(box.mask)![1])).toBeLessThanOrEqual(box.under);
    // Not a word of it is left out.
    expect(await note(page).innerText()).toBe(noteText(page, "analyzer", lang));
    // Both buttons whole on the first screen, over the row at the foot of the screen.
    const foot = await page.evaluate(() => document.querySelector("nav.nav")!.getBoundingClientRect().top);
    expect(foot).toBeGreaterThan(700);
    expect(foot).toBeLessThan(844);
    for (const button of [copyNote(page), copyKey(page)]) {
      const at = (await button.boundingBox())!;
      expect(at.y).toBeGreaterThan(0);
      expect(at.y + at.height).toBeLessThanOrEqual(foot);
    }
    // Scrolled to its end, the last line stands clear of the fade.
    const last = await note(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = [...range.getClientRects()], r = el.getBoundingClientRect();
      return { textEnd: Math.max(...lines.map((l) => l.bottom)), fadeFrom: r.bottom - parseFloat(getComputedStyle(el).paddingBottom) };
    });
    expect(last.textEnd).toBeLessThanOrEqual(last.fadeFrom + 1);
  });
}

test("the key could not be had: the notice says nothing was copied as the app says what goes wrong, stays, and \"Try again\" copies", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await failNext(request, "POST", "/v1/keys/[^/]+/copy$");
  await page.clock.install();
  await copyKey(page).click();
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  // The app's one way of saying what went wrong (web#434 c7876314431, point 7): its "!" before the words, not a look of this page's own.
  await expect(said(page)).toHaveClass(/\bbad\b/);
  // The "!" is the sentence's, and there is one only.
  expect(await said(page).evaluate((el) => [getComputedStyle(el, "::before").content, getComputedStyle(el.querySelector("span")!, "::before").content])).toEqual(["none", '"!"']);
  await expect(said(page).locator(".said-act")).toHaveText(["再试一次"]);
  // Beside "Try again" the notice is higher than its one line of words: the "!" stands at the middle of that line,
  // not half a line above it (web#531).
  const at = await said(page).evaluate((el) => {
    const words = el.querySelector("span")!, mark = getComputedStyle(words, "::before");
    const range = document.createRange();
    range.selectNodeContents(words);
    const lines = [...range.getClientRects()], line = lines[0], box = words.getBoundingClientRect();
    return { lines: new Set(lines.map((r) => Math.round(r.top))).size, mark: box.top + parseFloat(mark.top) + parseFloat(mark.height) / 2, line: (line.top + line.bottom) / 2, markLeft: box.left, wordsLeft: line.left, notice: el.getBoundingClientRect().height, lineHigh: line.height };
  });
  expect(at.lines).toBe(1);
  expect(Math.abs(at.mark - at.line)).toBeLessThanOrEqual(1);
  expect(at.wordsLeft - at.markLeft).toBeGreaterThanOrEqual(24);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  expect(await clip(page)).toBe(BEFORE);
  // It does not go by itself: it is there after the time a confirmation stays.
  await page.clock.fastForward(30000);
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  await page.getByTestId("said-retry").click();
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  expect(await clip(page)).toMatch(/^ka_FAKE-/);
});

test("the browser does not let the page copy: said with nothing to press, it stays until it is pressed, and no key is put in the page", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await refuseCopies(page);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await page.clock.install();
  await copyKey(page).click();
  const key = (await (await answer).json()).key as string;
  await expect(saidSentence(page)).toHaveText("这个浏览器没让我们复制。这段话可以按住选中、自己复制；钥匙请换个浏览器再点。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(said(page).locator("button")).toHaveCount(0);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  // The key came and could not be copied: it is not put anywhere in the page to be copied by hand.
  await nowhereInThePage(page, key);
  await page.clock.fastForward(30000);
  await expect(said(page)).toHaveCount(1);
  await said(page).click();
  await expect(said(page)).toHaveCount(0);
  // The note is refused the same way, and can be selected on the page instead.
  await copyNote(page).click();
  await expect(saidSentence(page)).toHaveText("这个浏览器没让我们复制。这段话可以按住选中、自己复制；钥匙请换个浏览器再点。");
  await expect(copyNote(page)).toHaveText("复制这段话");
  expect(await note(page).evaluate((el) => getComputedStyle(el).userSelect)).toBe("text");
});

// web#585: a 500 says nothing of what the core did, so the list is read; with no such key in it, it is not known
// whether the key was made, and nothing asks for the button to be pressed again (that could make a second key).
test("making a key failed with the core's 500 and the list has no such key: the card stays with what was typed and says it is not known, with nothing to press but \"Close\"; made anew from a new card, there is one such key", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await page.getByTestId("key-new-open").click();
  await sheet(page).locator('.key-kind[data-kind="writer"]').click();
  await page.getByTestId("key-new-name").fill("只管收集的 2");
  await failNext(request, "POST", "/v1/keys$");
  await page.getByTestId("key-new-create").click();
  await expect(page.getByTestId("key-new-unsure")).toHaveText("没拿到确切的回音，不确定「只管收集的 2」建好了没有。先关掉，到「你的钥匙」里看一眼：有它，就是建好了；没有，再建一次。");
  // Said in the card, by no notice, and not as "press again".
  expect(await said(page).count()).toBe(0);
  await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
  await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
  await expect(page.getByTestId("key-new-name")).toHaveValue("只管收集的 2");
  await expect(sheet(page).locator('input[type=radio][value="writer"]')).toBeChecked();
  await expect(pick(page).locator("option")).toHaveCount(5);
  await page.getByTestId("key-new-close").click();
  await expect(sheet(page)).toHaveCount(0);
  await makeKey(page, "writer", "只管收集的 2");
  await expect(sheet(page)).toHaveCount(0);
  await expect(pick(page).locator("option:checked")).toHaveText("只管收集的 2 · 存入");
  await expect(pick(page).locator("option")).toHaveCount(6);
});

test("the page could not be read: the block keeps its place, the notice says the keys are still there, and \"Try again\" reads it", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await failNext(request, "GET", "/v1/keys$");
  await page.reload();
  await expect(block(page)).toHaveAttribute("data-state", "unread");
  await expect(block(page).locator(".key-title")).toHaveText("让助手接上来");
  await expect(block(page).locator(".key-skel")).toHaveCount(3);
  await expect(saidSentence(page)).toHaveText("你的钥匙和设备都还在，只是这一页没取到。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(said(page).locator(".said-act")).toHaveText(["再试一次"]);
  await page.getByTestId("said-retry").click();
  await expect(block(page)).toHaveAttribute("data-state", "has");
  await expect(said(page)).toHaveCount(0);
  await expect(pick(page).locator("option")).toHaveCount(5);
});

const DID = [
  { name: "读的", kind: "analyzer", used_ms: 3 * HOUR, by: "阿读", action: "read", made_ms: 3 * DAY },
  { name: "清的", kind: "analyzer", used_ms: 2 * HOUR, by: "Cursor", action: "clear_thread", made_ms: 2 * DAY },
  { name: "解读的", kind: "analyzer", used_ms: 8 * MIN, by: "阿读", action: "analyze", made_ms: 1 * DAY },
];
const ONCE = { name: "只复制过一次的", kind: "analyzer", no_copy: true, used_ms: 1 * MIN, by: "Cursor", action: "save", made_ms: 30 * MIN };

test("what was done last is said for reading, analyzing and clearing a conversation too, without a count", async ({ page, request }) => {
  const ids = await keys(request, {}, DID);
  await open(page);
  await expect(page.getByTestId("key-last")).toHaveText("上次：阿读 · 解读 · 8 分钟前");
  await pick(page).selectOption(ids[0]);
  await expect(page.getByTestId("key-last")).toHaveText(/^上次：阿读 · 读取 · 今天 \d\d:\d\d$|^上次：阿读 · 读取 · 昨天 \d\d:\d\d$/);
  await pick(page).selectOption(ids[1]);
  await expect(page.getByTestId("key-last")).toHaveText(/^上次：Cursor · 清空了一条的对话 · /);
});

test("in English, what was done last and a key that cannot be copied now are said in the design's English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request, {}, [...DID, ONCE]);
  await open(page, "en");
  await expect(pick(page).locator("option:checked")).toHaveText("只复制过一次的 · Analyze · Can’t be copied");
  await expect(page.getByTestId("key-once")).toHaveText("This key can’t be copied now. To use one elsewhere, create a new key. This one keeps working until you revoke it.");
  await pick(page).selectOption(ids[2]);
  await expect(page.getByTestId("key-last")).toHaveText("Last used: 阿读 · Analyzed · 8 min ago");
  await pick(page).selectOption(ids[0]);
  await expect(page.getByTestId("key-last")).toHaveText(/^Last used: 阿读 · Read · /);
  await pick(page).selectOption(ids[1]);
  await expect(page.getByTestId("key-last")).toHaveText(/^Last used: Cursor · Cleared an item’s conversation · /);
});

test("where the deployment keeps no copy of a key, nothing offers to copy one; a new key is copied once as it is made, and says so before and after", async ({ page, request }) => {
  const ids = await keys(request, { key_copy: false });
  await open(page);
  await expect(copyKey(page)).toHaveCount(0);
  await expect(block(page).locator(".key-acts.main .btn")).toHaveText(["复制这段话"]);
  await expect(page.getByTestId("key-never-shown")).toHaveText("钥匙不会显示在屏幕上，只在建好的那一刻复制一次。");
  // A device connected earlier is not said to be replaceable: a new key could not be copied either.
  await expect(pick(page).locator("option").last()).toHaveText("iPhone 上的快捷指令 · 存入");
  await pick(page).selectOption(ids[1]);
  await expect(page.getByTestId("key-old")).toHaveCount(0);
  await expect(page.getByTestId("key-once")).toHaveCount(0);
  await expect(page.getByTestId("key-swap-open")).toHaveCount(0);
  await expect(page.getByTestId("key-never-shown")).toHaveText("钥匙不会显示在屏幕上，只在建好的那一刻复制一次。");
  // The card says, above "Create", that the key is copied this once.
  await page.getByTestId("key-new-open").click();
  await expect(page.getByTestId("key-new-once")).toHaveText("建好的那一刻钥匙会复制一次，之后就复制不了。先想好要贴到哪里。");
  expect(await page.getByTestId("key-new-once").evaluate((el) => !!(el.compareDocumentPosition(document.querySelector('[data-testid="key-new-create"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await sheet(page).locator(".key-acts .btn").first().click();
  // The answer to making a key holds its text this once: it is on the clipboard and nowhere in the page.
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "writer", "阳台那台的助手");
  const made = await (await answer).json();
  expect(made.key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，钥匙已经复制，没有显示在屏幕上。它只复制这一次，现在就交给你的助手。");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  expect(await clip(page)).toBe(made.key);
  await nowhereInThePage(page, made.key);
  expect((await state(request)).keys_revoked).toBe(0);
  // Picked, it says that it cannot be copied now (ticket 546: not that it was copied once); a new key is the way, there is no swap.
  await expect(page.getByTestId("key-once")).toHaveText("这把钥匙现在复制不了。要给别的助手用，就新建一把；这把照常能用，直到你撤掉它。");
  await expect(copyKey(page)).toHaveCount(0);
  await expect(page.getByTestId("key-swap-open")).toHaveCount(0);
  await expect(buttons(page)).toHaveText(["新建钥匙", "复制这段话"]);
});

test("a key made while no copy was kept says so where copies are kept now, and is marked in the list", async ({ page, request }) => {
  const ids = await keys(request, {}, [...FIVE, ONCE]);
  await open(page);
  await expect(pick(page)).toHaveValue(ids[5]);
  await expect(pick(page).locator("option:checked")).toHaveText("只复制过一次的 · 解读 · 复制不了");
  await expect(page.getByTestId("key-once")).toHaveText("这把钥匙现在复制不了。要给别的助手用，就新建一把；这把照常能用，直到你撤掉它。");
  await expect(page.getByTestId("key-old")).toHaveCount(0);
  await expect(buttons(page)).toHaveText(["新建钥匙", "复制这段话"]);
  await expect(page.getByTestId("key-never-shown")).toHaveCount(0);
});

/** A browser that refuses every way of copying. */
const refuseCopies = (page: Page) =>
  page.evaluate(() => {
    const no = () => Promise.reject(new DOMException("refused", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { write: no, writeText: no, readText: no }, configurable: true });
    document.execCommand = () => false;
  });

test("no copy is kept and the browser does not let the page copy: the key just made is revoked for the user, and the notice says so", async ({ page, request }) => {
  await keys(request, { key_copy: false });
  await open(page);
  await refuseCopies(page);
  const before = (await state(request)).keys_working;
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  const revoked = page.waitForRequest((r) => r.method() === "DELETE" && /^\/v1\/keys\/[^/]+$/.test(new URL(r.url()).pathname));
  await page.clock.install();
  await makeKey(page, "writer", "阳台那台的助手");
  const made = await (await answer).json();
  expect(new URL((await revoked).url()).pathname).toBe(`/v1/keys/${made.id}`);
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("这个浏览器没让我们复制，而钥匙只能复制一次，所以刚建的这把我们已经撤掉了。请换个浏览器再建。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(said(page).locator("button")).toHaveCount(0);
  // The key no one could have is gone: not offered, and revoked at the core.
  await expect(pick(page).locator("option")).toHaveCount(5);
  await expect(pick(page).locator("option", { hasText: "阳台那台的助手" })).toHaveCount(0);
  await expect(pick(page).locator("option:checked")).toHaveText("书房电脑上的助手 · 解读");
  const now = await state(request);
  expect([now.keys_working, now.keys_revoked]).toEqual([before, 1]);
  await nowhereInThePage(page, made.key);
  // It stays until it is pressed.
  await page.clock.fastForward(30000);
  await expect(said(page)).toHaveCount(1);
  await said(page).click();
  await expect(said(page)).toHaveCount(0);
});

test("no copy is kept, the browser does not let the page copy and the key could not be revoked either: the notice asks the user to revoke it", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await keys(request, { key_copy: false });
  await open(page, "en");
  await refuseCopies(page);
  await failNext(request, "DELETE", "/v1/keys/[^/]+$");
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "writer", "阳台那台的助手");
  const made = await (await answer).json();
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("This browser didn’t let us copy, and a key can only be copied once. The one just created can’t be used. Please revoke it in the list below and create it again in another browser.");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  // It is still a key that works: listed, for the user to revoke, and not picked for them.
  expect((await state(request)).keys_revoked).toBe(0);
  await expect(pick(page).locator("option", { hasText: "阳台那台的助手" })).toHaveCount(1);
  await expect(pick(page).locator("option:checked")).toHaveText("书房电脑上的助手 · Analyze");
  await nowhereInThePage(page, made.key);
  // "Revoke it in the list below": the key just made is in the list of keys without the page being read again,
  // and revoking it there revokes the key; the block above no longer offers it.
  const below = page.getByTestId("keys-list").locator(`.key-row[data-key="${made.id}"]`);
  await expect(below).toContainText("阳台那台的助手");
  await below.locator(".key-row-head").click();
  await below.getByTestId("key-revoke-open").click();
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(pick(page).locator("option", { hasText: "阳台那台的助手" })).toHaveCount(0);
  await expect(pick(page).locator("option")).toHaveCount(5);
  const now = await state(request);
  expect([now.keys_revoked, now.keys_working]).toEqual([1, 3]);
});

test("the key picked stands on one line in its field whatever its length: what does not fit ends in \"…\" before the arrow, and the field is as high as with a short name", async ({ page, request }) => {
  const LONG = "一个名字起得特别特别长、长到手机上一行怎么也放不下的钥匙名字四十字";
  const ids = await keys(request, {}, [...FIVE, { name: LONG, kind: "writer", made_ms: 20 * MIN }]);
  await open(page);
  const box = () =>
    pick(page).evaluate((el) => {
      const words = el.querySelector("selectedcontent")!, s = getComputedStyle(words), r = el.getBoundingClientRect(), w = words.getBoundingClientRect();
      const arrow = el.parentElement!.querySelector(".icon")!.getBoundingClientRect();
      return { height: r.height, line: w.height, lineHeight: parseFloat(getComputedStyle(el).lineHeight), fits: words.scrollWidth <= words.clientWidth, wordsRight: w.right, arrowLeft: arrow.left, wraps: s.whiteSpace, cut: s.textOverflow, over: s.overflowX, said: words.textContent };
    });
  // A short one: all of it fits.
  await pick(page).selectOption(ids[3]);
  const short = await box();
  expect(short.fits).toBe(true);
  for (const id of [ids[1], ids[5]]) {
    await pick(page).selectOption(id);
    const long = await box();
    expect(long.height, "as high as with a short name").toBe(short.height);
    expect(long.line, "one line").toBeLessThan(long.lineHeight * 1.5);
    expect([long.wraps, long.cut, long.over]).toEqual(["nowrap", "ellipsis", "hidden"]);
    expect(long.wordsRight, "the words end before the arrow").toBeLessThanOrEqual(long.arrowLeft);
  }
  // The longest does not fit on any screen here and is cut; its words are not changed.
  const longest = await box();
  expect(longest.fits).toBe(false);
  expect(longest.said).toBe(`${LONG} · 存入`);
  await expect(pick(page).locator("option:checked")).toHaveText(`${LONG} · 存入`);
  await pick(page).selectOption(ids[1]);
  await expect(pick(page).locator("option:checked")).toHaveText("iPhone 上的快捷指令 · 存入 · 复制不了");
  // Pressed where the key picked is written, the list opens as before (the press is the select's: the part that
  // writes the words takes none), and a key pressed in it is picked.
  await pick(page).click({ position: { x: 40, y: 20 } });
  await pick(page).locator("option", { hasText: "只管收集的" }).click();
  await expect(pick(page)).toHaveValue(ids[3]);
  await expect(page.getByTestId("key-mask")).toHaveText("kw_FAKE…MPLE");
});

test("what was said of a key that could not be had goes when another key is picked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await failNext(request, "POST", "/v1/keys/[^/]+/copy$");
  await copyKey(page).click();
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  await pick(page).selectOption(ids[3]);
  await expect(said(page)).toHaveCount(0);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  expect(await clip(page)).toBe(BEFORE);
  // The key picked now is copied by its own button, and it is this one that reaches the clipboard.
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await copyKey(page).click();
  expect(new URL((await asked).url()).pathname).toBe(`/v1/keys/${ids[3]}/copy`);
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  expect(await clip(page)).toMatch(/^kw_FAKE-/);
});

test("\"Try again\" copies the key that is picked when it is pressed: after the key that failed is gone, it asks for the one picked now", async ({ page, request }) => {
  const ids = await keys(request, {}, [
    { name: "只管收集的", kind: "writer", used_ms: 1 * HOUR, by: "curl/8.5", action: "save", made_ms: 3 * HOUR },
    { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "edit", made_ms: 2 * HOUR },
  ]);
  await open(page);
  await expect(pick(page)).toHaveValue(ids[1]);
  // The key picked is revoked elsewhere; this page has not read that yet.
  expect((await request.post("/__test/keys", { data: { revoke: [ids[1]] } })).ok()).toBe(true);
  await copyKey(page).click();
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  // The list was read again: the key is no longer offered, and the other one is picked.
  await expect(pick(page).locator("option")).toHaveText(["只管收集的 · 存入"]);
  await expect(pick(page)).toHaveValue(ids[0]);
  expect(await clip(page)).toBe(BEFORE);
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await page.getByTestId("said-retry").click();
  expect(new URL((await asked).url()).pathname).toBe(`/v1/keys/${ids[0]}/copy`);
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  // What is on the clipboard is the key that is shown as picked: a Save key.
  expect(await clip(page)).toMatch(/^kw_FAKE-/);
  await expect(page.getByTestId("key-mask")).toHaveText("kw_FAKE…MPLE");
});

test("while a copy is on its way no other key can be picked and none made: what reaches the clipboard is the key that is shown", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  expect((await request.post("/__test/delay", { data: { ms: 1500 } })).ok()).toBe(true);
  await copyKey(page).click();
  await expect(copyKey(page)).toBeDisabled();
  await expect(pick(page)).toBeDisabled();
  await expect(page.getByTestId("key-new-open")).toBeDisabled();
  await expect(copyKey(page)).toHaveText("复制钥匙");
  expect((await request.post("/__test/delay", { data: { ms: 0 } })).ok()).toBe(true);
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  await expect(pick(page)).toBeEnabled();
  await expect(page.getByTestId("key-new-open")).toBeEnabled();
  await expect(pick(page)).toHaveValue(ids[4]);
  expect(await clip(page)).toMatch(/^ka_FAKE-/);
});

test("the core's answer says whether a key is copied once, not what the page read before: a new key whose answer holds its text is copied then, and said so", async ({ page, request }) => {
  await keys(request);
  await open(page);
  await expect(copyKey(page)).toHaveText("复制钥匙");
  // The deployment stops keeping copies after this page has read that it keeps them.
  expect((await request.post("/__test/keys", { data: { switches: { key_copy: false } } })).ok()).toBe(true);
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "writer", "阳台那台的助手");
  const made = await (await answer).json();
  expect(made.key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(sheet(page)).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，钥匙已经复制，没有显示在屏幕上。它只复制这一次，现在就交给你的助手。");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  expect(await clip(page)).toBe(made.key);
  await nowhereInThePage(page, made.key);
  // It is picked and says what is true of it: it cannot be copied now (ticket 546: not that it was copied once).
  await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
  await expect(page.getByTestId("key-once")).toHaveText("这把钥匙现在复制不了。要给别的助手用，就新建一把；这把照常能用，直到你撤掉它。");
  await expect(copyKey(page)).toHaveCount(0);
  await expect(page.getByTestId("key-never-shown")).toHaveText("钥匙不会显示在屏幕上，只在建好的那一刻复制一次。");
  const now = await state(request);
  expect([now.keys_revoked, now.key_copies]).toEqual([0, 0]);
});

test("the same where the browser does not let the page copy: the key no one could have is revoked, and the notice says so", async ({ page, request }) => {
  await keys(request);
  await open(page);
  expect((await request.post("/__test/keys", { data: { switches: { key_copy: false } } })).ok()).toBe(true);
  await refuseCopies(page);
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await makeKey(page, "writer", "阳台那台的助手");
  const made = await (await answer).json();
  await expect(saidSentence(page)).toHaveText("这个浏览器没让我们复制，而钥匙只能复制一次，所以刚建的这把我们已经撤掉了。请换个浏览器再建。");
  await expect(pick(page).locator("option", { hasText: "阳台那台的助手" })).toHaveCount(0);
  expect((await state(request)).keys_revoked).toBe(1);
  await nowhereInThePage(page, made.key);
});

test("a copy that gets no answer is given up after ten seconds: said as a key that could not be had, and another key can be picked again", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await page.clock.install();
  expect((await request.post("/__test/delay", { data: { ms: 20000 } })).ok()).toBe(true);
  await copyKey(page).click();
  await expect(pick(page)).toBeDisabled();
  // Just short of the time allowed it is still waited for.
  await page.clock.fastForward(9000);
  await expect(pick(page)).toBeDisabled();
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1100);
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  await expect(said(page).locator(".said-act")).toHaveText(["再试一次"]);
  await expect(pick(page)).toBeEnabled();
  await expect(page.getByTestId("key-new-open")).toBeEnabled();
  await expect(copyKey(page)).toBeEnabled();
  await expect(copyKey(page)).toHaveText("复制钥匙");
  expect(await clip(page)).toBe(BEFORE);
  expect((await request.post("/__test/delay", { data: { ms: 0 } })).ok()).toBe(true);
  // Free again: another key is picked and copied.
  await pick(page).selectOption(ids[3]);
  await expect(said(page)).toHaveCount(0);
  await copyKey(page).click();
  await expect(copyKey(page)).toHaveText("钥匙已复制");
  expect(await clip(page)).toMatch(/^kw_FAKE-/);
});

test("in English, \"Get a new one\" that failed with the core's 500, with no new key in the list, says that it is not known and where to look (web#585)", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await pick(page).selectOption(ids[1]);
  await page.getByTestId("key-swap-open").click();
  await expect(page.getByTestId("key-swap")).toHaveAttribute("aria-label", "Get a new key for “iPhone 上的快捷指令”?");
  await failNext(request, "POST", "/v1/keys$");
  await page.getByTestId("key-swap-do").click();
  await expect(page.getByTestId("key-swap-unsure")).toHaveText("We didn’t get a clear answer, so we can’t tell whether the new key was made. Close this and look under “Your keys”. If there is one more, it was made. If not, come back and try again.");
  await expect(page.getByTestId("key-swap").locator(".key-acts .btn")).toHaveText(["Close"]);
  await expect(page.getByTestId("key-swap-failed")).toHaveCount(0);
});

// web#585: as for a new key, a 500 leaves it unknown whether the new key was made.
test("\"Get a new one\" failed with the core's 500 and the list has no new key: the card stays and says it is not known, with nothing to press but \"Close\", and nothing is listed; asked anew, the key is made", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await pick(page).selectOption(ids[1]);
  await page.getByTestId("key-swap-open").click();
  const swap = page.getByTestId("key-swap");
  await failNext(request, "POST", "/v1/keys$");
  await page.getByTestId("key-swap-do").click();
  await expect(page.getByTestId("key-swap-unsure")).toHaveText("没拿到确切的回音，不确定新钥匙建好了没有。先关掉，到「你的钥匙」里看一眼：多了一把，就是建好了；没有，再来换一次。");
  // Said in the card, by no notice, and not as "press again"; the card is still the one that asked.
  expect(await said(page).count()).toBe(0);
  await expect(page.getByTestId("key-swap-failed")).toHaveCount(0);
  await expect(swap).toHaveAttribute("aria-label", "给「iPhone 上的快捷指令」换一把新的？");
  await expect(swap.locator(".key-acts .btn")).toHaveText(["先关掉"]);
  const now = await state(request);
  expect([now.keys_working, now.keys_revoked]).toEqual([3, 0]);
  await page.getByTestId("key-swap-close").click();
  await expect(swap).toHaveCount(0);
  await pick(page).selectOption(ids[1]);
  await page.getByTestId("key-swap-open").click();
  await page.getByTestId("key-swap-do").click();
  await expect(swap).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「iPhone 上的快捷指令」建好了，已经选上。接下来把下面这段话交给你的助手。");
  await expect(pick(page).locator("option")).toHaveCount(6);
  await expect(pick(page).locator("option:checked")).toHaveText("iPhone 上的快捷指令 · 存入");
  expect((await state(request)).keys_working).toBe(4);
});

test("\"Get a new one\" where the deployment stopped keeping copies after the page read that it keeps them: the answer holds the key's text, which is copied then, and said so", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await pick(page).selectOption(ids[1]);
  await expect(page.getByTestId("key-swap-open")).toHaveText("换一把新的");
  expect((await request.post("/__test/keys", { data: { switches: { key_copy: false } } })).ok()).toBe(true);
  await page.getByTestId("key-swap-open").click();
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await page.getByTestId("key-swap-do").click();
  const made = await (await answer).json();
  expect(made.key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(page.getByTestId("key-swap")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("「iPhone 上的快捷指令」建好了，钥匙已经复制，没有显示在屏幕上。它只复制这一次，现在就交给你的助手。");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  expect(await clip(page)).toBe(made.key);
  await nowhereInThePage(page, made.key);
  // The new key is picked and says what is true of it; nothing offers to copy it again, and it was not revoked.
  await expect(block(page)).toHaveAttribute("data-key", made.id);
  await expect(page.getByTestId("key-once")).toHaveCount(1);
  await expect(copyKey(page)).toHaveCount(0);
  const now = await state(request);
  expect([now.keys_revoked, now.key_copies]).toEqual([0, 0]);
});

test("the same where the browser does not let the page copy: the new key no one could have is revoked, the notice says so, and the old one is as it was", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await pick(page).selectOption(ids[1]);
  expect((await request.post("/__test/keys", { data: { switches: { key_copy: false } } })).ok()).toBe(true);
  await refuseCopies(page);
  await page.getByTestId("key-swap-open").click();
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await page.getByTestId("key-swap-do").click();
  const made = await (await answer).json();
  await expect(page.getByTestId("key-swap")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("这个浏览器没让我们复制，而钥匙只能复制一次，所以刚建的这把我们已经撤掉了。请换个浏览器再建。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await nowhereInThePage(page, made.key);
  const now = await state(request);
  expect([now.keys_revoked, now.keys_working]).toEqual([1, 3]);
  await expect(pick(page).locator(`option[value="${made.id}"]`)).toHaveCount(0);
  await expect(pick(page).locator(`option[value="${ids[1]}"]`)).toHaveCount(1);
});

// The core refuses to make a key (409: the account has as many as it may have; 429: too many were made today, in the sentence the core has for that day, core#220) and
// says why in a sentence of its own: that sentence is what the card says, not the page's "not made". Answered here
// in the core's place, with the sentences the core has.
for (const [status, code, sentence] of [
  [409, "conflict", "钥匙已经到上限了，先撤掉不用的。"],
  [429, "rate_limited", "今天建的钥匙太多了，过一天再建。"],
] as const)
  test(`the core refuses to make a key (${status}): the card says the core's own sentence, stays with what was typed, and makes the key when pressed again`, async ({ page, request }) => {
    await keys(request);
    await open(page);
    let refused = 0;
    await page.route("**/v1/keys", (route) => (route.request().method() === "POST" && !refused++ ? route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { code, message: sentence } }) }) : route.continue()));
    await makeKey(page, "writer", "只管收集的 2");
    await expect(page.getByTestId("key-new-failed")).toHaveText(sentence);
    expect(await said(page).count()).toBe(0);
    await expect(sheet(page)).toHaveAttribute("data-shaken", "1");
    await expect(page.getByTestId("key-new-name")).toHaveValue("只管收集的 2");
    await expect(pick(page).locator("option")).toHaveCount(5);
    await page.getByTestId("key-new-create").click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(pick(page).locator("option:checked")).toHaveText("只管收集的 2 · 存入");
  });

// web#577. A key the core refuses to make for a reason pressing again does not change, in "New key" and in "Get a
// new one" alike: any 4xx. The card says the core's own sentence where the answer has one, the interface's general
// sentence where it has none, and never asks for the button to be pressed again. That sentence is left for a 5xx.
// Answered here in the core's place, with sentences the core has.
const REFUSED = {
  zh: {
    system: "出错了，请稍后再试。",
    unsure: { new: "没拿到确切的回音，不确定「只管收集的 3」建好了没有。先关掉，到「你的钥匙」里看一眼：有它，就是建好了；没有，再建一次。", swap: "没拿到确切的回音，不确定新钥匙建好了没有。先关掉，到「你的钥匙」里看一眼：多了一把，就是建好了；没有，再来换一次。" },
    said: [
      [400, "bad_request", "名字里有不能用的字，可能是看不见的。把名字重新打一遍再试。"],
      [403, "forbidden", "这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。"],
      [409, "conflict", "钥匙已经到上限了，先撤掉不用的。"],
      [429, "rate_limited", "今天建的钥匙太多了，过一天再建。"],
    ],
  },
  en: {
    system: "Something went wrong. Try again later.",
    unsure: {
      new: "We didn’t get a clear answer, so we can’t tell whether “只管收集的 3” was made. Close this and look under “Your keys”. If it is there, it was made. If not, create it again.",
      swap: "We didn’t get a clear answer, so we can’t tell whether the new key was made. Close this and look under “Your keys”. If there is one more, it was made. If not, come back and try again.",
    },
    said: [
      [400, "bad_request", "That name has a character that can’t be used. It may be invisible. Type the name again."],
      [403, "forbidden", "This device isn’t allowed to do that. Try again on a device with Manage permission."],
      [409, "conflict", "You’ve reached the limit for keys. Revoke one you don’t use first."],
      [429, "rate_limited", "You’ve made too many keys today. Try again in a day."],
    ],
  },
} as const;
for (const lang of ["zh", "en"] as const)
  for (const card of ["new", "swap"] as const)
    test(`${card === "new" ? "a new key" : '"Get a new one"'} the core refuses with a 400, a 403, a 409 or a 429, in ${lang === "zh" ? "Chinese" : "English"}: the card says the core's sentence, or the system's when the answer has none, and never "press again"; a 5xx or a page that is not the core's is no refusal, and then it is not known (web#585)`, async ({ page, request }) => {
      if (lang === "en") await reset(request, { account_lang: "en" });
      const ids = await keys(request);
      await open(page, lang);
      const words = REFUSED[lang];
      // What the core answers next, and how many requests to make a key were sent; the list of keys is not read for any of these.
      let answer: { status: number; body: string; type?: string } | null = null;
      const seen = { sent: 0, read: 0 };
      await page.route(/\/v1\/keys$/, (route) => {
        if (route.request().method() === "GET") seen.read++;
        if (route.request().method() !== "POST" || !answer) return route.fallback();
        seen.sent++;
        return route.fulfill({ status: answer.status, contentType: answer.type ?? "application/json", body: answer.body });
      });
      const failed = page.getByTestId(card === "new" ? "key-new-failed" : "key-swap-failed");
      const dialog = page.getByTestId(card === "new" ? "key-new" : "key-swap");
      const press = page.getByTestId(card === "new" ? "key-new-create" : "key-swap-do");
      if (card === "new") {
        await page.getByTestId("key-new-open").click();
        await sheet(page).locator('.key-kind[data-kind="writer"]').click();
        await page.getByTestId("key-new-name").fill("只管收集的 2");
      } else {
        await pick(page).selectOption(ids[1]);
        await page.getByTestId("key-swap-open").click();
      }
      let presses = 0;
      const refusedWith = async (status: number, body: string, says: string, type?: string) => {
        answer = { status, body, type };
        await press.click();
        await expect(dialog, `${status} ${body}`).toHaveAttribute("data-shaken", String(++presses));
        await expect(failed, `${status} ${body}`).toHaveText(says);
        await expect(press).toBeEnabled();
      };
      // With the core's sentence: that sentence, as it came.
      for (const [status, code, sentence] of words.said) await refusedWith(status, JSON.stringify({ error: { code, message: sentence } }), sentence);
      // Without one (the code alone, a sentence that is only the code again, an empty one): the system's sentence.
      for (const [status, code] of words.said) await refusedWith(status, JSON.stringify({ error: { code } }), words.system);
      await refusedWith(400, JSON.stringify({ error: { code: "bad_request", message: "bad_request" } }), words.system);
      await refusedWith(409, JSON.stringify({ error: { code: "conflict", message: "  " } }), words.system);
      // Another 4xx (web#591): the rule is for every 4xx but 401, not for those four statuses alone.
      const other = lang === "zh" ? "这个请求里有处理不了的内容。" : "Something in this request can’t be processed.";
      await refusedWith(422, JSON.stringify({ error: { code: "unprocessable", message: other } }), other);
      await refusedWith(422, JSON.stringify({ error: { code: "unprocessable" } }), words.system);
      // Said in the card, in red after a "!", and by no notice; what was typed is still there.
      await saidAsWrong(page, card === "new" ? "key-new-failed" : "key-swap-failed");
      expect(await said(page).count()).toBe(0);
      if (card === "new") await expect(page.getByTestId("key-new-name")).toHaveValue("只管收集的 2");
      expect(seen.sent).toBe(presses);
      expect(seen.read).toBe(0);
      expect((await state(request)).keys).toBe(3);
      // The core answers: the key is made.
      answer = null;
      await press.click();
      await expect(dialog).toHaveCount(0);
      expect((await state(request)).keys).toBe(4);
      // web#585. What is not the core's own JSON 4xx is no refusal: the core's 500, and a 4xx page of something in
      // between. Each says nothing of the key: the list is read, and with no new key in it the card says that it is
      // not known, in words that do not ask for the button again, and leaves "Close" alone to press.
      const unsure = page.getByTestId(card === "new" ? "key-new-unsure" : "key-swap-unsure");
      const close = page.getByTestId(card === "new" ? "key-new-close" : "key-swap-close");
      const asked = async () => {
        if (card === "new") {
          await page.getByTestId("key-new-open").click();
          await sheet(page).locator('.key-kind[data-kind="writer"]').click();
          await page.getByTestId("key-new-name").fill("只管收集的 3");
        } else {
          await pick(page).selectOption(ids[1]);
          await page.getByTestId("key-swap-open").click();
        }
      };
      for (const [status, body, type] of [
        [500, JSON.stringify({ error: { code: "server_error", message: lang === "zh" ? "核心出了问题。" : "Something went wrong in the core." } }), undefined],
        [403, "<html><body><h1>403 Forbidden</h1></body></html>", "text/html"],
      ] as const) {
        await asked();
        const before = { ...seen };
        answer = { status, body, type };
        await press.click();
        await expect(unsure, `${status} ${body}`).toHaveText(words.unsure[card]);
        await expect(failed).toHaveCount(0);
        await expect(dialog.locator(".key-acts .btn")).toHaveText([lang === "zh" ? "先关掉" : "Close"]);
        expect(seen.sent).toBe(before.sent + 1);
        expect(seen.read).toBe(before.read + 1);
        answer = null;
        await close.click();
        await expect(dialog).toHaveCount(0);
      }
      expect((await state(request)).keys).toBe(4);
    });

test("the fake core holds the name of an analyzer key's assistant as the core does: none, 41 characters and 61 are refused with 400 and the key keeps its name; 40 are taken", async ({ page, request }) => {
  await keys(request);
  await open(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const listed = await (await request.get("/v1/keys", { headers })).json();
  const key = listed.keys.find((k: { name: string }) => k.name === "给新助手留的");
  expect(key.assistant_id).toBeTruthy();
  const rename = (name: string) => request.patch(`/v1/devices/${key.assistant_id}`, { headers, data: { name } });
  const nameNow = async () => (await (await request.get("/v1/keys", { headers })).json()).keys.find((k: { id: string }) => k.id === key.id).name;
  for (const name of ["", "   ", "长".repeat(41), "长".repeat(61)]) {
    expect((await rename(name)).status(), JSON.stringify(name)).toBe(400);
    expect(await nameNow()).toBe("给新助手留的");
  }
  // The name it has, sent again, changes nothing and is not refused.
  expect((await rename(" 给新助手留的 ")).status()).toBe(200);
  expect((await rename("长".repeat(40))).status()).toBe(200);
  expect(await nameNow()).toBe("长".repeat(40));
});

// The fake core's two switches for a case, `/__test/delay` and `/__test/fail-next`, and a request that is still held
// when the case that sent it is over. A copy that gets no answer (above) leaves one in the fake for twenty seconds:
// it woke in a later case, between that case setting `fail-next` and its press, and used the switch up.
test("the fake core: a request held by a delay while the fake is put back to its seed is cut when it wakes, and the next case's fail-next is still there", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  expect((await request.post("/__test/delay", { data: { ms: 1200 } })).ok()).toBe(true);
  // Sent and waited for, as a page that is gone no longer does.
  const held = request.post(`/v1/keys/${ids[4]}/copy`, { headers }).then((r) => `answered ${r.status()}`, () => "cut");
  await page.waitForTimeout(200);
  // The next case begins: the fake is put back, and that case sets its switch.
  await reset(request);
  await failNext(request, "POST", "/v1/keys/[^/]+/copy$");
  // The held request wakes meanwhile. It gets no answer of the new case's account, and it leaves the switch alone.
  expect(await held).toBe("cut");
  expect((await request.post(`/v1/keys/${ids[4]}/copy`, { headers })).status()).toBe(500);
  // Used once, by the request it was set for.
  expect((await request.post(`/v1/keys/${ids[4]}/copy`, { headers })).status()).not.toBe(500);
});

test("the fake core: within one case, a request that came before fail-next was set and wakes after it is answered as itself, and fail-next waits for the request that comes next", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const before = (await state(request)).key_copies;
  expect((await request.post("/__test/delay", { data: { ms: 1200 } })).ok()).toBe(true);
  const held = request.post(`/v1/keys/${ids[4]}/copy`, { headers }).then((r) => r.status(), () => "cut");
  await page.waitForTimeout(200);
  expect((await request.post("/__test/delay", { data: { ms: 0 } })).ok()).toBe(true);
  await failNext(request, "POST", "/v1/keys/[^/]+/copy$");
  // It wakes after the switch was set: it is the copy it was, not the failure meant for the next one.
  expect(await held).toBe(200);
  expect((await state(request)).key_copies).toBe(before + 1);
  expect((await request.post(`/v1/keys/${ids[4]}/copy`, { headers })).status()).toBe(500);
  expect((await request.post(`/v1/keys/${ids[4]}/copy`, { headers })).status()).toBe(200);
  expect((await state(request)).key_copies).toBe(before + 2);
});

// web#575: the words of these sentences, quotes as they were settled, in both languages.
const SETTLED = {
  zh: { made: "「阳台那台的助手」建好了，已经选上。接下来把下面这段话交给你的助手。", swap: "我们会建一把新的「存入」钥匙，可以复制。旧的这把照常能用，你的快捷指令不用动；哪天不需要了，再把旧的撤掉。" },
  en: { made: "“阳台那台的助手” is ready and selected. Next, give the note below to your assistant.", swap: "We’ll create a new Save key that you can copy. The old one keeps working and your shortcut needs no change. Revoke the old one whenever you no longer need it." },
};
for (const lang of ["zh", "en"] as const) {
  test(`what is said once a key is made, and what the card of "Get a new one" says first, word for word (${lang})`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request);
    await open(page, lang);
    await makeKey(page, "analyzer", "阳台那台的助手");
    await expect(saidSentence(page)).toHaveText(SETTLED[lang].made);
    await pick(page).selectOption(ids[1]);
    await page.getByTestId("key-swap-open").click();
    await expect(page.getByTestId("key-swap").locator(".key-sheet-words")).toHaveText([SETTLED[lang].swap]);
  });
}
