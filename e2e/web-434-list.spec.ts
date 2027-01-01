// "Settings › Devices", the list "Your keys" under the block that connects an assistant (design `static-key-1217`,
// states 8 to 11, 21 and 23, and the list's half of 12 and 13). Against the fake core's keys (`/__test/keys`); every
// key here is made up by the fake and says so, and every name and title is made up.
//
// What is held: a row for each key and what it says; what an opened row offers by how the key stands (it works, it
// cannot be copied, its device ran out, it was revoked); renaming in place; revoking, asked in a card, and what is
// left of a revoked key; the record of a key's use, line by line, and clearing one line or all of them; and what goes
// wrong, said in the card that is open or in the app's one notice.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, saidAsWrong, saidSentence, signIn, state, resetJustAfterNoon } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const RECORD = [
  { action: "delete", client: "Claude Code", ago_ms: 8 * MIN, title: "为什么慢就是快" },
  { action: "edit", client: "Claude Code", ago_ms: 19 * MIN, title: "把笔记写给一年后的自己" },
  { action: "save", client: "Claude Code", ago_ms: 30 * MIN, title: "长期主义的三个误会" },
  { action: "read", client: "Claude Code", ago_ms: 12 * MIN, count: 12 },
  { action: "analyze", client: "Cursor", ago_ms: 3 * DAY, count: 3 },
  { action: "read", client: "curl/8.5", ago_ms: 5 * DAY, count: 1 },
];
/** The design's five keys. The newest is "只管收集的"; the one used last is the analyzer key "书房电脑上的助手", which has a record. */
const FIVE = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "iPhone 上的快捷指令", kind: "writer", source: "shortcut", used_ms: 6 * HOUR, by: "快捷指令", action: "save", made_ms: 12 * DAY, activity: [{ action: "save", client: "快捷指令", ago_ms: 6 * HOUR, title: "一个人的周末书单" }] },
  { name: "给新助手留的", kind: "analyzer", made_ms: 3 * HOUR },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "delete", made_ms: 2 * HOUR, activity: RECORD },
];
type Switches = Partial<Record<"key_copy" | "analyzer_key_delete" | "key_delete_keeps_title", boolean>>;
async function keys(request: APIRequestContext, switches: Switches = {}, list: object[] = FIVE) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, key_delete_keeps_title: true, ...switches }, keys: list } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
const failNext = async (request: APIRequestContext, method: string, path: string) => expect((await request.post("/__test/fail-next", { data: { method, path } })).ok()).toBe(true);
/** The core refuses the next such request itself, with a 403 of its own: that alone says it was not done (web#585; a 500 says nothing of it, and the record is read). */
const refuseNext = async (request: APIRequestContext, method: string, path: string) => expect((await request.post("/__test/fail-next", { data: { method, path, refused: true } })).ok()).toBe(true);

const list = (page: Page) => page.getByTestId("keys-list");
const row = (page: Page, id: string) => list(page).locator(`.key-row[data-key="${id}"]`);
const head = (page: Page, id: string) => row(page, id).locator(".key-row-head");
const lines = (page: Page, id: string) => row(page, id).locator(".key-line");
const pick = (page: Page) => page.getByTestId("key-pick");
const said = (page: Page) => page.getByTestId("said");
const ONCE_LEFT = "这个浏览器没让我们复制，而钥匙只能复制一次。刚建的这把用不上了，请在下面的列表里把它撤掉，换个浏览器再建。";
const clip = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  // Chromium is asked for the clipboard; WebKit has no such permission to give, and the cases of this file that
  // run there (ticket 964) copy nothing.
  if (page.context().browser()?.browserType().name() === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}

test.beforeEach(async ({ request }) => reset(request));

test("a row for each key: its name, its kind and who used it last; opened, what stands for the key, when it was made and what can be done", async ({ page, request }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetJustAfterNoon(request, page);
  const ids = await keys(request);
  await open(page);
  await expect(list(page).locator(".key-list-title")).toHaveText("你的钥匙");
  // The order the core lists them in: the newest first.
  await expect(list(page).locator(".key-row-name > b")).toHaveText(["只管收集的", "书房电脑上的助手", "给新助手留的", "Chrome 里的扩展", "iPhone 上的快捷指令"]);
  await expect(list(page).locator(".key-row-name > .key-chip")).toHaveText(["存入", "解读", "解读", "存入", "存入"]);
  await expect(row(page, ids[4]).locator(".key-row-last")).toHaveText("上次：Claude Code · 删了一条 · 8 分钟前");
  await expect(row(page, ids[2]).locator(".key-row-last")).toHaveText("还没用过");
  // Closed until it is pressed; nothing of a record is asked for before.
  await expect(list(page).locator(".key-row-open")).toHaveCount(0);
  await expect(head(page, ids[4])).toHaveAttribute("aria-expanded", "false");
  await head(page, ids[4]).click();
  await expect(head(page, ids[4])).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, ids[4]).locator(".key-facts > span")).toHaveText(["ka_FAKE…MPLE", /^建于 \d+月\d+日$/]);
  await expect(row(page, ids[4]).locator(".key-acts.row .btn")).toHaveText(["改名", "复制钥匙", "撤掉"]);
  // One row is open at a time.
  await head(page, ids[3]).click();
  await expect(list(page).locator(".key-row-open")).toHaveCount(1);
  await expect(row(page, ids[3]).locator(".key-facts > span").first()).toHaveText("kw_FAKE…MPLE");
  await head(page, ids[3]).click();
  await expect(list(page).locator(".key-row-open")).toHaveCount(0);
});

test("the record of a key's use: reading and analyzing merged by day, every change a line of its own with the item's title, a deleted one marked", async ({ page, request }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetJustAfterNoon(request, page);
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await expect(row(page, ids[4]).locator(".key-log-head")).toHaveText("使用记录留 30 天");
  await expect(lines(page, ids[4]).locator(".key-line-what")).toHaveText([
    "Claude Code 删了一条为什么慢就是快（只留了标题）",
    "Claude Code 改了一条把笔记写给一年后的自己",
    "Claude Code 存入了一条长期主义的三个误会",
    /^Claude Code 读取 12 次 · 最后一次 \d\d:\d\d$/,
    /^Cursor 解读 3 次 · 最后一次 \d\d:\d\d$/,
    /^curl\/8\.5 读取 1 次 · 最后一次 \d\d:\d\d$/,
  ]);
  await expect(lines(page, ids[4]).locator(".key-line-when")).toHaveText(["8 分钟前", "19 分钟前", "30 分钟前", /^(今天|昨天)$/, /^\d+月\d+日$/, /^\d+月\d+日$/]);
  // The deleted one is the only one marked, by the colour of what cannot be taken back.
  await expect(lines(page, ids[4]).locator(".key-line-del")).toHaveText(["删了一条"]);
  const [del, plain] = await lines(page, ids[4]).evaluateAll((els) => [getComputedStyle(els[0].querySelector(".key-line-del")!).color, getComputedStyle(els[1].querySelector(".key-line-what > span")!).color]);
  expect(del).not.toBe(plain);
  // Each line can be cleared, and all of them at once.
  await expect(lines(page, ids[4]).getByRole("button", { name: "清掉这一条" })).toHaveCount(6);
  await expect(row(page, ids[4]).getByTestId("key-clear-open")).toHaveText("清掉这把钥匙的全部记录");
  // A key that was never used says so; nothing to clear.
  await head(page, ids[2]).click();
  await expect(row(page, ids[2]).getByTestId("key-log-none")).toHaveText("这把钥匙还没被用过。");
  await expect(row(page, ids[2]).getByTestId("key-clear-open")).toHaveCount(0);
  // One that was used and has no line left says the other sentence.
  await head(page, ids[3]).click();
  await expect(row(page, ids[3]).getByTestId("key-log-none")).toHaveText("这里现在没有记录。");
});

test("in English the list, an opened row and the record are the design's English; one of a thing is not said in the plural", async ({ page, request }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetJustAfterNoon(request, page, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await expect(list(page).locator(".key-list-title")).toHaveText("Your keys");
  await head(page, ids[4]).click();
  await expect(row(page, ids[4]).locator(".key-facts > span").nth(1)).toHaveText(/^Created \d+ \w+$/);
  await expect(row(page, ids[4]).locator(".key-acts.row .btn")).toHaveText(["Rename", "Copy key", "Revoke"]);
  await expect(row(page, ids[4]).locator(".key-log-head")).toHaveText("Activitykept for 30 days");
  await expect(lines(page, ids[4]).locator(".key-line-what")).toHaveText([
    // After the name of who did it, what was done begins small (web#531).
    "Claude Code deleted an item为什么慢就是快 (only the title is kept)",
    "Claude Code edited an item把笔记写给一年后的自己",
    "Claude Code saved an item长期主义的三个误会",
    /^Claude Code read 12 times · last at \d\d:\d\d$/,
    /^Cursor analyzed 3 times · last at \d\d:\d\d$/,
    /^curl\/8\.5 read 1 time · last at \d\d:\d\d$/,
  ]);
  // In the row's summary, after the "·", it is as it was.
  await expect(row(page, ids[4]).locator(".key-row-last")).toHaveText(/^Last used: Claude Code · Deleted an item · /);
  await expect(lines(page, ids[4]).getByRole("button", { name: "Clear this entry" })).toHaveCount(6);
  await expect(row(page, ids[4]).getByTestId("key-clear-open")).toHaveText("Clear all activity for this key");
  await head(page, ids[1]).click();
  await expect(row(page, ids[1]).locator(".key-facts > span").last()).toHaveText("From the iPhone shortcut");
  await expect(row(page, ids[1]).getByTestId("key-row-old")).toHaveText("This key was made earlier and no copy was kept, so it can’t be copied. You can only get a new one. The old one keeps working until you revoke it.");
  await row(page, ids[1]).getByTestId("key-revoke-open").click();
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("aria-label", "Revoke “iPhone 上的快捷指令”?");
  await expect(page.getByTestId("key-revoke-lead")).toHaveText(/^Any assistant using this key will stop working right away\. Last used by 快捷指令 \(.+\)\.$/);
  await expect(page.getByTestId("key-revoke").locator(".key-acts .btn")).toHaveText(["Keep it", "Revoke"]);
});

test("a key is renamed in place; the block above takes the new name; a name that was not saved is said, and what was typed stays", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-rename-open").click();
  const field = row(page, ids[4]).locator(".key-rename input");
  await expect(field).toHaveValue("书房电脑上的助手");
  await expect(field).toBeFocused();
  await expect(row(page, ids[4]).locator(".key-rename .btn")).toHaveText(["存好", "不改了"]);
  // "Cancel" changes nothing.
  await field.fill("别的名字");
  await row(page, ids[4]).locator(".key-rename .btn").nth(1).click();
  await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  // No name is not a name.
  await row(page, ids[4]).getByTestId("key-rename-open").click();
  await field.fill("   ");
  await expect(row(page, ids[4]).getByTestId("key-rename-save")).toBeDisabled();
  // Not saved: said in the notice, as the app says what goes wrong; the field stays with what was typed. The core's
  // 500 says nothing of the name (web#585): the list is read, once, and it is the list that says the name is the old one.
  await field.fill("书房电脑上的 Claude");
  await failNext(request, "PATCH", "/v1/keys/[^/]+$");
  const readForName = await listReads(page);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  expect(readForName.n).toBe(1);
  await expect(field).toHaveValue("书房电脑上的 Claude");
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  // Pressed again it is saved, with one request that carries the name alone.
  const asked = page.waitForRequest((r) => r.method() === "PATCH" && new URL(r.url()).pathname === `/v1/keys/${ids[4]}`);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  expect((await asked).postDataJSON()).toEqual({ name: "书房电脑上的 Claude" });
  await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的 Claude");
  await expect(pick(page).locator("option:checked")).toHaveText("书房电脑上的 Claude · 解读");
  await page.reload();
  await expect(pick(page).locator("option:checked")).toHaveText("书房电脑上的 Claude · 解读");
});

test("revoking a key is asked in a card that says who used it last; revoked, it is said, the key is no longer offered above, and its row stays for its record", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  const card = page.getByTestId("key-revoke");
  await expect(card).toHaveAttribute("aria-label", "撤掉「书房电脑上的助手」？");
  await expect(card.locator(".key-sheet-words")).toHaveText(["撤掉之后，用这把钥匙的助手马上就连不上了。上次是 Claude Code 在用（8 分钟前）。", "撤掉后不能恢复；以后还要用，就新建一把。你存的东西不受影响。"]);
  await expect(card.locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
  // "Keep it" keeps it.
  await card.locator(".key-acts .btn").first().click();
  await expect(card).toHaveCount(0);
  expect((await state(request)).keys_revoked).toBe(0);
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  await page.getByTestId("key-revoke-do").click();
  await expect(card).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  expect((await state(request)).keys_revoked).toBe(1);
  // Not offered above any more; another key is picked.
  await expect(pick(page).locator("option")).toHaveText(["只管收集的 · 存入", "给新助手留的 · 解读", "Chrome 里的扩展 · 存入 · 复制不了", "iPhone 上的快捷指令 · 存入 · 复制不了"]);
  // Its row is the last now, marked, and says what is left of it: its record, to read and to clear, and nothing else.
  await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-key", ids[4]);
  await expect(row(page, ids[4]).locator(".key-row-name > .key-chip")).toHaveText(["解读", "已撤掉"]);
  await expect(row(page, ids[4]).getByTestId("key-row-say")).toHaveText("这把钥匙已经撤掉，不能用了。它的使用记录留到满 30 天或你清掉为止，之后这一行就不在了。");
  await expect(row(page, ids[4]).locator(".key-acts.row")).toHaveCount(0);
  await expect(lines(page, ids[4])).toHaveCount(6);
  // Its whole record cleared, the row is gone.
  await row(page, ids[4]).getByTestId("key-clear-open").click();
  await page.getByTestId("key-clear-do").click();
  await expect(saidSentence(page)).toHaveText("记录已清掉");
  await expect(row(page, ids[4])).toHaveCount(0);
  await expect(list(page).locator(".key-row")).toHaveCount(4);
});

test("a key that was never used says so before it is revoked, and with no record it leaves the list at once", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[2]).click();
  await row(page, ids[2]).getByTestId("key-revoke-open").click();
  await expect(page.getByTestId("key-revoke-lead")).toHaveText("撤掉之后，这把钥匙就不能用了。它还没被用过。");
  await page.getByTestId("key-revoke-do").click();
  await expect(saidSentence(page)).toHaveText("已撤掉「给新助手留的」");
  await expect(row(page, ids[2])).toHaveCount(0);
  await expect(list(page).locator(".key-row")).toHaveCount(4);
});

test("the key was not revoked: the card stays, says in itself that the key still works and shakes; pressed again it is revoked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  // The core's 500 says nothing of the key (web#585): the list is read, once, and it is the list that says the key still works.
  await failNext(request, "DELETE", "/v1/keys/[^/]+$");
  const readForKey = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  expect(readForKey.n).toBe(1);
  // Said in the card, in red after a "!" (web#531), and by no notice.
  expect(await said(page).count()).toBe(0);
  await saidAsWrong(page, "key-revoke-failed");
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("data-shaken", "1");
  expect((await state(request)).keys_revoked).toBe(0);
  await expect(pick(page).locator("option")).toHaveCount(5);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  expect((await state(request)).keys_revoked).toBe(1);
});

test("one line of the record is cleared at a press, with no card; one that could not be cleared comes back and is said", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await expect(lines(page, ids[4])).toHaveCount(6);
  const before = (await state(request)).key_lines;
  const asked = page.waitForRequest((r) => r.method() === "DELETE" && /\/activity\/[^/]+$/.test(new URL(r.url()).pathname));
  await lines(page, ids[4]).nth(1).getByRole("button", { name: "清掉这一条" }).click();
  expect(new URL((await asked).url()).pathname).toMatch(new RegExp(`^/v1/keys/${ids[4]}/activity/[^/]+$`));
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0);
  await expect(lines(page, ids[4])).toHaveCount(5);
  await expect(lines(page, ids[4]).locator(".key-line-what").nth(1)).toHaveText("Claude Code 存入了一条长期主义的三个误会");
  await expect.poll(async () => (await state(request)).key_lines).toBe(before - 1);
  // The key and what it did last are as they were.
  await expect(row(page, ids[4]).locator(".key-row-last")).toHaveText("上次：Claude Code · 删了一条 · 8 分钟前");
  // Not cleared, the core refusing it: the line is back in its place, and why is said.
  await refuseNext(request, "DELETE", "/v1/keys/[^/]+/activity/[^/]+$");
  await lines(page, ids[4]).first().getByRole("button", { name: "清掉这一条" }).click();
  await expect(saidSentence(page)).toHaveText("这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(lines(page, ids[4])).toHaveCount(5);
  await expect(lines(page, ids[4]).locator(".key-line-what").first()).toHaveText("Claude Code 删了一条为什么慢就是快（只留了标题）");
  expect((await state(request)).key_lines).toBe(before - 1);
});

test("clearing the whole record is asked in a card; cleared, it is said, the row says there is nothing to show, and who used the key last is no longer said", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-clear-open").click();
  const card = page.getByTestId("key-clear");
  await expect(card).toHaveAttribute("aria-label", "清掉这把钥匙的全部记录？");
  await expect(card.locator(".key-sheet-words")).toHaveText(["「书房电脑上的助手」的使用记录会清空，包括助手删过的那些条目的标题。钥匙本身不受影响，照常能用。"]);
  await expect(card.locator(".key-acts .btn")).toHaveText(["先留着", "清掉"]);
  await card.locator(".key-acts .btn").first().click();
  await expect(card).toHaveCount(0);
  await expect(lines(page, ids[4])).toHaveCount(6);
  // Not cleared, the core refusing it (web#585: a 500 is not that): said in the card, in the core's words, and the card stays and shakes.
  await row(page, ids[4]).getByTestId("key-clear-open").click();
  await refuseNext(request, "DELETE", "/v1/keys/[^/]+/activity$");
  await page.getByTestId("key-clear-do").click();
  await expect(page.getByTestId("key-clear-failed")).toHaveText("这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。");
  await saidAsWrong(page, "key-clear-failed");
  await expect(card).toHaveAttribute("data-shaken", "1");
  expect(await said(page).count()).toBe(0);
  await page.getByTestId("key-clear-do").click();
  await expect(card).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("记录已清掉");
  await expect(row(page, ids[4]).getByTestId("key-log-none")).toHaveText("这里现在没有记录。");
  await expect(row(page, ids[4]).getByTestId("key-clear-open")).toHaveCount(0);
  // The key works as before: still offered above, and when it was used last is still known, not by whom.
  await expect(row(page, ids[4]).locator(".key-row-last")).toHaveText("上次：8 分钟前");
  await expect(pick(page).locator("option")).toHaveCount(5);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("a device connected earlier says in its row where it comes from and why it cannot be copied; \"Get a new one\" there makes a Save key that is picked above", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[1]).click();
  await expect(row(page, ids[1]).locator(".key-facts > span")).toHaveText(["kd_…", /^建于 /, "来自 iPhone 快捷指令"]);
  await expect(row(page, ids[1]).getByTestId("key-row-old")).toHaveText("这把是早先建的，当时没有留底，所以复制不了，只能换一把。换了新的，旧的这把照常能用，直到你撤掉它。");
  await expect(row(page, ids[1]).locator(".key-acts.row .btn")).toHaveText(["改名", "换一把新的", "撤掉"]);
  await expect(lines(page, ids[1]).locator(".key-line-what")).toHaveText(["快捷指令 存入了一条一个人的周末书单"]);
  await head(page, ids[0]).click();
  await expect(row(page, ids[0]).locator(".key-facts > span").last()).toHaveText("来自浏览器扩展");
  await head(page, ids[1]).click();
  await row(page, ids[1]).getByTestId("key-row-swap").click();
  await expect(page.getByTestId("key-swap")).toHaveAttribute("aria-label", "给「iPhone 上的快捷指令」换一把新的？");
  await page.getByTestId("key-swap-do").click();
  await expect(page.getByTestId("key-swap")).toHaveCount(0);
  await expect(pick(page).locator("option:checked")).toHaveText("iPhone 上的快捷指令 · 存入");
  await expect(list(page).locator(".key-row")).toHaveCount(6);
  // Where no copy of a key is kept there is nothing to swap to.
  await keys(request, { key_copy: false });
  await page.reload();
  await list(page).locator(".key-row", { hasText: "iPhone 上的快捷指令" }).locator(".key-row-head").click();
  await expect(list(page).getByTestId("key-row-swap")).toHaveCount(0);
  await expect(list(page).getByTestId("key-row-old")).toHaveCount(0);
  await expect(list(page).locator(".key-row-open .key-acts.row .btn")).toHaveText(["改名", "撤掉"]);
});

test("\"Copy key\" in a row copies that key and nothing of it is in the page; the copy is a line of its record, under this device's name", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await page.evaluate(() => navigator.clipboard.writeText("before"));
  await head(page, ids[3]).click();
  await expect(row(page, ids[3]).getByTestId("key-log-none")).toHaveText("这里现在没有记录。");
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/keys/${ids[3]}/copy`);
  await row(page, ids[3]).getByTestId("key-row-copy").click();
  const key = (await (await answer).json()).key as string;
  expect(key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  expect(await clip(page)).toBe(key);
  const held = await page.evaluate(() => [document.documentElement.outerHTML, JSON.stringify(Object.entries(localStorage)), JSON.stringify(Object.entries(sessionStorage)), location.href].join("\n"));
  expect(held).not.toContain(key);
  // The block's button is about the key picked there, which is another one.
  await expect(page.getByTestId("key-copy-key")).toHaveText("复制钥匙");
  await expect(lines(page, ids[3]).locator(".key-line-what")).toHaveText([/^在「.+」上复制了钥匙$/]);
  // A copy is not a use of the key.
  await expect(row(page, ids[3]).locator(".key-row-last")).toHaveText(/^上次：curl\/8\.5 · 存入 · /);
});

test("a device that ran out by idleness is marked and says so with the deployment's number of days; it can only be revoked. A key copied once says so in its row", async ({ page, request }) => {
  const ids = await keys(request, {}, [
    { name: "很久没用的快捷指令", kind: "writer", source: "shortcut", used_ms: 120 * DAY, by: "快捷指令", action: "save", made_ms: 200 * DAY, expired: true },
    { name: "只复制过一次的", kind: "analyzer", no_copy: true, made_ms: 30 * MIN },
    { name: "只管收集的", kind: "writer", made_ms: 10 * MIN },
  ]);
  await open(page);
  await expect(row(page, ids[0]).locator(".key-row-name > .key-chip")).toHaveText(["存入", "已失效"]);
  await head(page, ids[0]).click();
  await expect(row(page, ids[0]).getByTestId("key-row-say")).toHaveText("这把 90 天没用过，已经失效，不能用了。还要用就新建一把。");
  await expect(row(page, ids[0]).locator(".key-acts.row .btn")).toHaveText(["撤掉"]);
  await expect(row(page, ids[0]).getByTestId("key-row-old")).toHaveCount(0);
  await head(page, ids[1]).click();
  await expect(row(page, ids[1]).getByTestId("key-row-once")).toHaveText("这把钥匙现在复制不了。要给别的助手用，就新建一把；这把照常能用，直到你撤掉它。");
  await expect(row(page, ids[1]).locator(".key-acts.row .btn")).toHaveText(["改名", "撤掉"]);
});

test("with no key at all there is no list; with only a revoked key the block is empty and the list has its row", async ({ page, request }) => {
  await keys(request, {}, []);
  await open(page);
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "empty");
  await expect(list(page)).toHaveCount(0);
  const ids = await keys(request, {}, [{ name: "撤掉了的", kind: "writer", revoked_ms: 2 * DAY, used_ms: 3 * DAY, by: "curl/8.5", action: "save", activity: [{ action: "save", client: "curl/8.5", ago_ms: 3 * DAY, title: "一条旧的" }] }]);
  await page.reload();
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "empty");
  await expect(list(page).locator(".key-row")).toHaveCount(1);
  await expect(row(page, ids[0]).locator(".key-row-name > .key-chip")).toHaveText(["存入", "已撤掉"]);
});

test("in English a line of the record with no name before it begins with a capital", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request, {}, [{ name: "没留名字的", kind: "analyzer", used_ms: 5 * MIN, action: "edit", made_ms: 2 * HOUR, activity: [{ action: "edit", ago_ms: 5 * MIN, title: "把笔记写给一年后的自己" }, { action: "read", ago_ms: 9 * MIN, count: 2 }] }]);
  await open(page, "en");
  await head(page, ids[0]).click();
  await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText(["Edited an item把笔记写给一年后的自己", /^Read 2 times · last at \d\d:\d\d$/]);
});

test("in English the record that could not be read is named", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await failNext(request, "GET", "/v1/keys/[^/]+/activity$");
  await head(page, ids[4]).click();
  await expect(row(page, ids[4]).getByTestId("key-log-failed")).toHaveText("The activity couldn’t be loaded. Try again");
});

test("the record could not be read: the row says so and reads it again at a press", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await failNext(request, "GET", "/v1/keys/[^/]+/activity$");
  await head(page, ids[4]).click();
  // What could not be read is named, and the way to read it again stands beside it.
  await expect(row(page, ids[4]).getByTestId("key-log-failed")).toHaveText("使用记录没读出来。 再试一次");
  expect(await said(page).count()).toBe(0);
  await expect(lines(page, ids[4])).toHaveCount(0);
  await row(page, ids[4]).getByTestId("key-log-failed").getByRole("button", { name: "再试一次" }).click();
  await expect(lines(page, ids[4])).toHaveCount(6);
});

test("a row's key could not be had: \"Try again\" copies that row's key, not the one picked above; once that key is gone it copies nothing and the notice goes", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await page.evaluate(() => navigator.clipboard.writeText("before"));
  // Picked above: the analyzer key used last. The row is another key, a Save key.
  await expect(pick(page)).toHaveValue(ids[4]);
  await head(page, ids[3]).click();
  await failNext(request, "POST", "/v1/keys/[^/]+/copy$");
  await row(page, ids[3]).getByTestId("key-row-copy").click();
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  expect(await clip(page)).toBe("before");
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname.endsWith("/copy"));
  await page.getByTestId("said-retry").click();
  expect(new URL((await asked).url()).pathname).toBe(`/v1/keys/${ids[3]}/copy`);
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  expect(await clip(page)).toMatch(/^kw_FAKE-/);
  // The block's button is about the key picked there.
  await expect(page.getByTestId("key-copy-key")).toHaveText("复制钥匙");

  // Again, and meanwhile the key is revoked from another of the user's devices: what is listed is read again after a
  // copy that failed, so the key is known to be gone when "Try again" is pressed.
  await page.evaluate(() => navigator.clipboard.writeText("before"));
  await failNext(request, "POST", "/v1/keys/[^/]+/copy$");
  expect((await request.post("/__test/keys", { data: { revoke: [ids[3]] } })).ok()).toBe(true);
  await row(page, ids[3]).getByTestId("key-row-copy").click();
  await expect(saidSentence(page)).toHaveText("这次没取到钥匙，什么都没复制。");
  await expect(row(page, ids[3])).toHaveAttribute("data-standing", "revoked");
  let copies = 0;
  page.on("request", (r) => void (new URL(r.url()).pathname.endsWith("/copy") && copies++));
  await page.getByTestId("said-retry").click();
  await expect(said(page)).toHaveCount(0);
  expect(copies).toBe(0);
  expect(await clip(page)).toBe("before");
});

test("a key that no one could have and that could not be revoked for the user is in this list, as the notice says, and is revoked here", async ({ page, request }) => {
  await keys(request, { key_copy: false });
  await open(page);
  await page.evaluate(() => {
    const no = () => Promise.reject(new DOMException("refused", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { write: no, writeText: no, readText: no }, configurable: true });
  });
  await failNext(request, "DELETE", "/v1/keys/[^/]+$");
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/keys");
  await page.getByTestId("key-new-open").click();
  await page.getByTestId("key-new").locator('.key-kind[data-kind="writer"]').click();
  await page.getByTestId("key-new-name").fill("阳台那台的助手");
  await page.getByTestId("key-new-create").click();
  const made = await (await answer).json();
  await expect(saidSentence(page)).toHaveText(ONCE_LEFT);
  expect((await state(request)).keys_revoked).toBe(0);
  // "The list below" is this one: the key is its first row, and is revoked there.
  await expect(list(page).locator(".key-row").first()).toHaveAttribute("data-key", made.id);
  await head(page, made.id).click();
  await row(page, made.id).getByTestId("key-revoke-open").click();
  await page.getByTestId("key-revoke-do").click();
  await expect(saidSentence(page)).toHaveText("已撤掉「阳台那台的助手」");
  expect((await state(request)).keys_revoked).toBe(1);
  await expect(row(page, made.id)).toHaveCount(0);
  await expect(pick(page).locator("option", { hasText: "阳台那台的助手" })).toHaveCount(0);
});

test("the revoked keys are the last rows whatever order the core lists the keys in", async ({ page, request }) => {
  const ids = await keys(request, {}, [...FIVE.slice(0, 4), { name: "撤掉的那把", kind: "writer", made_ms: 30 * MIN, revoked_ms: 10 * MIN, activity: [{ action: "save", client: "curl/8.5", ago_ms: 20 * MIN, title: "一个人的周末书单" }] }, FIVE[4]]);
  // The core's list, with the revoked key moved to the front.
  await page.route("**/v1/keys", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const answer = await route.fetch(), body = await answer.json();
    body.keys = [...body.keys.filter((k: { revoked_at: string | null }) => k.revoked_at), ...body.keys.filter((k: { revoked_at: string | null }) => !k.revoked_at)];
    await route.fulfill({ response: answer, json: body });
  });
  await open(page);
  await expect(list(page).locator(".key-row")).toHaveCount(6);
  await expect(list(page).locator(".key-row").first()).toHaveAttribute("data-standing", "works");
  await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-key", ids[4]);
  await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-standing", "revoked");
  // And it is not offered above.
  await expect(pick(page).locator("option")).toHaveCount(5);
});

// A request to revoke a key that gets no answer (web#534). It is held here and never answered; `reaches`: the core gets it and
// revokes the key all the same. `n` counts the requests to revoke the page sent.
async function holdRevoke(page: Page, reaches: boolean) {
  const seen = { n: 0 };
  await page.route(/\/v1\/keys\/[^/]+$/, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    seen.n++;
    if (reaches) await route.fetch().catch(() => null);
  });
  return seen;
}
// The list of keys cannot be read: the request gets no answer at once (`cut`) or never (`held`).
const noList = (page: Page, how: "cut" | "held" = "cut") => page.route(/\/v1\/keys$/, (route) => (route.request().method() !== "GET" ? route.fallback() : how === "cut" ? route.abort() : undefined));
const UNSURE = "没拿到确切的回音，不确定「书房电脑上的助手」撤掉了没有。点「再看一次」，看它还在不在列表里。";
// The card to revoke the fifth key is open and the page's clock is the case's to move: the ten seconds are not sat out.
async function askRevoke(page: Page, id: string) {
  await head(page, id).click();
  await row(page, id).getByTestId("key-revoke-open").click();
  await page.clock.install();
}

test("revoking got no answer and the key was revoked all the same: after ten seconds the page reads the list itself, closes the card and says it was revoked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, true);
  await page.getByTestId("key-revoke-do").click();
  await expect.poll(async () => (await state(request)).keys_revoked).toBe(1);
  // Short of the ten seconds it waits and says nothing.
  await page.clock.fastForward(9_000);
  await expect(page.getByTestId("key-revoke-do")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByTestId("key-revoke").locator(".key-sheet-words")).toHaveCount(2);
  expect(await said(page).count()).toBe(0);
  await page.clock.fastForward(1_500);
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
  await expect(pick(page).locator("option")).toHaveCount(4);
  expect(seen.n).toBe(1);
});

test("revoking got no answer and the key was not revoked: after ten seconds the card says it still works, as when revoking fails, and the request is not sent again by itself", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, false);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-revoke-unsure")).toHaveCount(0);
  await expect(page.getByTestId("key-revoke").locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
  await expect(page.getByTestId("key-revoke-do")).toBeEnabled();
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  expect(seen.n).toBe(1);
  expect((await state(request)).keys_revoked).toBe(0);
  // Pressed again, with a core that answers, it is revoked.
  await page.unroute(/\/v1\/keys\/[^/]+$/);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  expect((await state(request)).keys_revoked).toBe(1);
});

test("revoking got no answer and the list cannot be read either: the card stays, stops waiting and says it is not known, with \"Check again\" and \"Close\"; checked again, it goes by what the list says", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, true);
  await noList(page);
  await page.getByTestId("key-revoke-do").click();
  await expect.poll(async () => (await state(request)).keys_revoked).toBe(1);
  await page.clock.fastForward(10_500);
  const card = page.getByTestId("key-revoke");
  const unsure = page.getByTestId("key-revoke-unsure");
  await expect(unsure).toHaveText(UNSURE);
  // Neither "revoked" nor "not revoked" is said, in the card or by a notice; the card is not shaken and nothing is red.
  await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(card).not.toHaveAttribute("data-shaken", "1");
  await expect(unsure).not.toHaveAttribute("role", "alert");
  const [colour, words] = await card.evaluate((el) => [getComputedStyle(el.querySelector('[data-testid="key-revoke-unsure"]')!).color, getComputedStyle(el.querySelector(".key-sheet-words")!).color]);
  expect(colour).toBe(words);
  await expect(card.locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
  await expect(page.getByTestId("key-revoke-do")).toHaveCount(0);
  await expect(page.getByTestId("key-revoke-look")).toBeEnabled();
  await expect(page.getByTestId("key-revoke-look")).toHaveAttribute("aria-busy", "false");
  // The row is as it was: the page has not been told anything of the key.
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  // Checked again while the list still cannot be read: the same sentence, and the request to revoke is not sent again.
  await page.getByTestId("key-revoke-look").click();
  await expect(unsure).toHaveText(UNSURE);
  await expect(page.getByTestId("key-revoke-look")).toBeEnabled();
  await expect(card).toHaveCount(1);
  // A list that never answers is given ten seconds too.
  await page.unroute(/\/v1\/keys$/);
  await noList(page, "held");
  await page.getByTestId("key-revoke-look").click();
  await expect(page.getByTestId("key-revoke-look")).toHaveAttribute("aria-busy", "true");
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-look")).toHaveAttribute("aria-busy", "false");
  await expect(unsure).toHaveText(UNSURE);
  // The list can be read again: the key is revoked in it.
  await page.unroute(/\/v1\/keys$/);
  await page.getByTestId("key-revoke-look").click();
  await expect(card).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
  expect(seen.n).toBe(1);
});

test("not known whether the key was revoked, then the list has it as one that works: the card says it was not revoked and offers to revoke again; \"Close\" closes the card and leaves the row as it is", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, false);
  await noList(page);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText(UNSURE);
  // "Close": the card goes, nothing is said, the row is as it was, and the list is not asked for (web#579).
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-close").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  await expect(row(page, ids[4]).getByTestId("key-revoke-open")).toBeVisible();
  await page.evaluate(() => fetch("/v1/meta"));
  expect(reads.n).toBe(0);
  // Asked again, with the list still not to be read, then readable.
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText(UNSURE);
  await page.unroute(/\/v1\/keys$/);
  await page.getByTestId("key-revoke-look").click();
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  await expect(page.getByTestId("key-revoke-unsure")).toHaveCount(0);
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-revoke").locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
  expect(await said(page).count()).toBe(0);
  expect(seen.n).toBe(2);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("in English: not known whether the key was revoked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page, "en");
  await askRevoke(page, ids[4]);
  await holdRevoke(page, false);
  await noList(page);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText("We didn’t get a clear answer, so we can’t tell whether “书房电脑上的助手” was revoked. Press “Check again” to see whether it is still in the list.");
  await expect(page.getByTestId("key-revoke").locator(".key-acts .btn")).toHaveText(["Close", "Check again"]);
});

// The core's own answer that there is no such key (its JSON, `not_found`), put in the place of the core's answer.
const coreSays404 = { status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "没有这个东西。" } }) };

test("a 404 says nothing of the key, a gateway's or the core's own: the list is read, and the key is said to be revoked only when the list no longer has it (web#574)", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const mine = /\/v1\/keys\/[^/]+$/;
  await head(page, ids[0]).click();
  await row(page, ids[0]).getByTestId("key-revoke-open").click();
  // Not the core's answer (a gateway's page): nothing is known from it, so the list is read (web#571), and the list
  // has the key as one that works.
  await page.route(mine, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 404, contentType: "text/html", body: "<h1>Not Found</h1>" }) : route.fallback()));
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("data-shaken", "1");
  expect(await said(page).count()).toBe(0);
  // The core's own 404, and the list has the key as one that works: it is not said to be revoked.
  await page.unroute(mine);
  await page.route(mine, (route) => (route.request().method() === "DELETE" ? route.fulfill(coreSays404) : route.fallback()));
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("data-shaken", "2");
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[0])).toHaveAttribute("data-standing", "works");
  expect(reads.n).toBe(1);
  // The core's own 404 once more, and this time the core did revoke the key: the list no longer has it.
  await page.unroute(mine);
  await page.route(mine, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    expect((await route.fetch()).status()).toBe(204);
    await route.fulfill(coreSays404);
  });
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「Chrome 里的扩展」");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(row(page, ids[0])).toHaveCount(0);
  await expect(list(page).locator(".key-row")).toHaveCount(4);
  // The list that said so is the one that is drawn: it is not read again.
  expect(reads.n).toBe(2);
});

// web#571. While the list is read, after a request to revoke that got no answer, the button says so in words, and
// the card can be closed all the while. The dots are the words' own: the button is not given a second "…".
const CHECKING = "在看撤掉了没有…";
const dots = (page: Page, testid: string) => page.getByTestId(testid).evaluate((el) => getComputedStyle(el, "::after").content);
const keep = (page: Page) => page.getByTestId("key-revoke").locator(".key-acts .btn").first();
// How often the list of keys was asked for from here on.
async function listReads(page: Page) {
  const seen = { n: 0 };
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === "/v1/keys") seen.n++;
  });
  return seen;
}

test("for the first ten seconds the button says \"Revoke\" and waits; from then on, while the list is read, it says that it is being looked at; the button beside it says \"Close\" from the press on (web#574), can be pressed all the while and only closes the card", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, false);
  await noList(page, "held");
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(9_000);
  // The first ten seconds: as it was.
  await expect(page.getByTestId("key-revoke-do")).toHaveText("撤掉");
  await expect(page.getByTestId("key-revoke-do")).toHaveAttribute("aria-busy", "true");
  expect(await dots(page, "key-revoke-do")).toBe('"…"');
  await expect(keep(page)).toHaveText("先关掉");
  await expect(keep(page)).toBeEnabled();
  expect(reads.n).toBe(0);
  // The request is taken back and the list is read.
  await page.clock.fastForward(1_500);
  await expect(page.getByTestId("key-revoke-do")).toHaveText(CHECKING);
  await expect(page.getByTestId("key-revoke-do")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByTestId("key-revoke-do")).toBeDisabled();
  expect(await dots(page, "key-revoke-do")).toBe("none");
  await expect.poll(() => reads.n).toBe(1);
  await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
  await expect(page.getByTestId("key-revoke-unsure")).toHaveCount(0);
  await expect(keep(page)).toHaveText("先关掉");
  await expect(keep(page)).toBeEnabled();
  // "Close" closes the card and nothing else: nothing is said, the row is as it was, nothing more is sent.
  await keep(page).click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  expect(seen.n).toBe(1);
  expect(reads.n).toBe(1);
});

test("the button beside \"Revoke\" can be pressed in the first ten seconds too, when it says \"Close\" (web#574), and only closes the card", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, false);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(3_000);
  await expect(page.getByTestId("key-revoke-do")).toHaveAttribute("aria-busy", "true");
  await expect(keep(page)).toHaveText("先关掉");
  await expect(keep(page)).toBeEnabled();
  await keep(page).click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  expect(seen.n).toBe(1);
});

test("\"Check again\", once pressed, says that it is being looked at while the list is read, and is \"Check again\" once more when the list could not be read; \"Close\" can be pressed all the while", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await holdRevoke(page, false);
  await noList(page);
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText(UNSURE);
  await expect(page.getByTestId("key-revoke-look")).toHaveText("再看一次");
  expect(await dots(page, "key-revoke-look")).toBe("none");
  // The list never answers this time.
  await page.unroute(/\/v1\/keys$/);
  await noList(page, "held");
  await page.getByTestId("key-revoke-look").click();
  await expect(page.getByTestId("key-revoke-look")).toHaveText(CHECKING);
  await expect(page.getByTestId("key-revoke-look")).toHaveAttribute("aria-busy", "true");
  expect(await dots(page, "key-revoke-look")).toBe("none");
  // What is not known is still said, and the card can be closed.
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText(UNSURE);
  await expect(page.getByTestId("key-revoke-close")).toHaveText("先关掉");
  await expect(page.getByTestId("key-revoke-close")).toBeEnabled();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-look")).toHaveText("再看一次");
  await expect(page.getByTestId("key-revoke-look")).toHaveAttribute("aria-busy", "false");
  // Pressed again and closed while the list is read: the card goes, nothing is said.
  await page.getByTestId("key-revoke-look").click();
  await expect(page.getByTestId("key-revoke-look")).toHaveText(CHECKING);
  // From here on the list is not asked for again: "Close" only closes the card (web#579).
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-close").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  expect(seen.n).toBe(1);
  await page.evaluate(() => fetch("/v1/meta"));
  expect(reads.n).toBe(0);
});

test("in English the button says \"Checking…\" while the list is read, from \"Revoke\" and from \"Check again\"", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request);
  await open(page, "en");
  await askRevoke(page, ids[4]);
  await holdRevoke(page, false);
  await noList(page, "held");
  await page.getByTestId("key-revoke-do").click();
  await page.clock.fastForward(9_000);
  await expect(page.getByTestId("key-revoke-do")).toHaveText("Revoke");
  await page.clock.fastForward(1_500);
  await expect(page.getByTestId("key-revoke-do")).toHaveText("Checking…");
  expect(await dots(page, "key-revoke-do")).toBe("none");
  await expect(keep(page)).toHaveText("Close");
  await expect(keep(page)).toBeEnabled();
  await page.clock.fastForward(10_500);
  await expect(page.getByTestId("key-revoke-look")).toHaveText("Check again");
  await page.getByTestId("key-revoke-look").click();
  await expect(page.getByTestId("key-revoke-look")).toHaveText("Checking…");
  await expect(page.getByTestId("key-revoke-close")).toBeEnabled();
});

// web#571: a 404 that is not the core's (a gateway's page) says nothing of what the core did with the request. It
// goes the way of a request with no answer: the list is read once, at once, and the key is spoken of by the list.
// `reaches`: the core gets the request and revokes the key; the page is given the gateway's page all the same.
async function gateway404(page: Page, reaches: boolean) {
  const seen = { n: 0 };
  await page.route(/\/v1\/keys\/[^/]+$/, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    seen.n++;
    if (reaches) expect((await route.fetch()).status()).toBe(204);
    await route.fulfill({ status: 404, contentType: "text/html", body: "<html><body><h1>404 Not Found</h1></body></html>" });
  });
  return seen;
}

test("a gateway's 404 and the list no longer has the key as one that works: it was revoked, which is said as always", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  const seen = await gateway404(page, true);
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
  await expect(pick(page).locator("option")).toHaveCount(4);
  expect(seen.n).toBe(1);
  // The list was read once, and what it said is what is drawn: it is not read a second time.
  expect(reads.n).toBe(1);
  expect((await state(request)).keys_revoked).toBe(1);
});

test("a gateway's 404 and the list still has the key: it was not revoked, said in the card as when revoking fails, after the list was read; nothing is sent again by itself", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  const seen = await gateway404(page, false);
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  await expect(page.getByTestId("key-revoke")).toHaveAttribute("data-shaken", "1");
  await expect(page.getByTestId("key-revoke-unsure")).toHaveCount(0);
  await expect(page.getByTestId("key-revoke").locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
  await expect(page.getByTestId("key-revoke-do")).toBeEnabled();
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  // It is the list that said so.
  expect(reads.n).toBe(1);
  expect(seen.n).toBe(1);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("a gateway's 404 and the list cannot be read either: it is not known, said with \"Check again\" and \"Close\", not as revoked and not as not revoked; while the list is awaited the button says that it is being looked at", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await askRevoke(page, ids[4]);
  const seen = await gateway404(page, true);
  await noList(page, "held");
  await page.getByTestId("key-revoke-do").click();
  // At once, not after ten seconds: the gateway did answer.
  await expect(page.getByTestId("key-revoke-do")).toHaveText(CHECKING);
  await expect(keep(page)).toBeEnabled();
  await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
  await page.clock.fastForward(10_500);
  const card = page.getByTestId("key-revoke");
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText(UNSURE);
  await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(card).not.toHaveAttribute("data-shaken", "1");
  await expect(card.locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
  // The list can be read again: by it the key was revoked.
  await page.unroute(/\/v1\/keys$/);
  await page.getByTestId("key-revoke-look").click();
  await expect(card).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  expect(seen.n).toBe(1);
});

test("another answer that is not the core's (a gateway's 502) says nothing of the key either (web#574): the list is read, once, and it has the key, so the key is said not to be revoked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  await page.route(/\/v1\/keys\/[^/]+$/, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad Gateway</h1>" }) : route.fallback()));
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
  expect(reads.n).toBe(1);
});

test("the core's own 404 and the list cannot be read: it is not known whether the key was revoked, and that is what is said (web#574)", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const mine = /\/v1\/keys\/[^/]+$/;
  await head(page, ids[0]).click();
  await row(page, ids[0]).getByTestId("key-revoke-open").click();
  await page.route(mine, (route) => (route.request().method() === "DELETE" ? route.fulfill(coreSays404) : route.fallback()));
  await noList(page);
  const reads = await listReads(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(page.getByTestId("key-revoke-unsure")).toHaveText("没拿到确切的回音，不确定「Chrome 里的扩展」撤掉了没有。点「再看一次」，看它还在不在列表里。");
  await expect(page.getByTestId("key-revoke").locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
  await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  await expect(row(page, ids[0])).toHaveAttribute("data-standing", "works");
  expect(reads.n).toBe(1);
});

// web#572. The same for a key's name as for a device row's: a name with a control character in it (a one-line field
// keeps a pasted tab) is held back by the core's rule and the core's sentence is said at once; a name the core refuses
// in words of its own is said in those words; and what was said goes when the name is typed again.
const UNUSABLE = "名字里有不能用的字，可能是看不见的。把名字重新打一遍再试。";
const NOT_SAVED = "名字没存上，还是原来那个。再点一次「存好」。";
/** The fifth key's name field, with `to` put in as one input, as a paste does. */
async function renameTo(page: Page, id: string, to: string) {
  await head(page, id).click();
  await row(page, id).getByTestId("key-rename-open").click();
  const field = row(page, id).locator(".key-rename input");
  await field.fill("");
  await page.keyboard.insertText(to);
  return field;
}
/** The requests to rename a key the page sent from here on. */
function renames(page: Page) {
  const all: string[] = [];
  page.on("request", (r) => void (r.method() === "PATCH" && /\/v1\/keys\/[^/]+$/.test(new URL(r.url()).pathname) && all.push(r.postData() ?? "")));
  return all;
}
/** The core's answer to a request to rename a key, put in its place: the core is not asked. */
const renameAnswer = (page: Page, status: number, body: string, type = "application/json") =>
  page.route(/\/v1\/keys\/[^/]+$/, (route) => (route.request().method() === "PATCH" ? route.fulfill({ status, contentType: type, body }) : route.fallback()));

test("a key's name with a tab in it is not sent: the sentence is said at once, the field keeps what was put in and the key its name; typed again, the sentence goes and the name is saved", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const all = renames(page);
  const field = await renameTo(page, ids[4], "书房\t电脑");
  await expect(field).toHaveValue("书房\t电脑");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(UNUSABLE);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(field).toHaveValue("书房\t电脑");
  await expect(row(page, ids[4]).getByTestId("key-rename-save")).toBeEnabled();
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(UNUSABLE);
  expect(all).toEqual([]);
  await field.fill("书房电脑");
  await expect(said(page)).toHaveCount(0);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑");
  expect(all).toEqual([JSON.stringify({ name: "书房电脑" })]);
});

test("in English: a key's name with a tab in it", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page, "en");
  const all = renames(page);
  await renameTo(page, ids[4], "study\tlaptop");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("That name has a character that can’t be used. It may be invisible. Type the name again.");
  expect(all).toEqual([]);
});

test("a key's name with a tab at an end: the tab is taken off with the blanks, as the core does, and the name is sent", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const all = renames(page);
  await renameTo(page, ids[4], "\t书房电脑 \t");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑");
  expect(all).toEqual([JSON.stringify({ name: "书房电脑" })]);
  expect(await said(page).count()).toBe(0);
});

test("the core refuses a key's name the page let through, in a sentence of its own: that sentence is said, not the page's", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await renameAnswer(page, 400, JSON.stringify({ error: { code: "bad_request", message: UNUSABLE } }));
  const field = await renameTo(page, ids[4], "书房电脑");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(UNUSABLE);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect(field).toHaveValue("书房电脑");
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  await page.unroute(/\/v1\/keys\/[^/]+$/);
  // Another refusal in the core's own words. Not a 409: the core answers a rename with 409 for one thing only, a key
  // that was revoked, and the page has its own sentence for that (ticket 556, below).
  await renameAnswer(page, 403, JSON.stringify({ error: { code: "forbidden", message: "这个名字现在用不了，换一个再试。" } }));
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这个名字现在用不了，换一个再试。");
});

// web#556 (user experience, c8236945670). The key was revoked elsewhere (another window, another device) while this
// page still lists it as one that works. Renaming it is refused by the core with 409, which for a rename means that
// and nothing else: the page says the key was revoked and that its name cannot be changed, takes the field away, and
// reads the list at once, so the row is what is left of a revoked key. Nothing says to press Save again.
// Revoking it is not refused: the core answers 204 as for any key, and the page says it was revoked, as always.
/** The key is revoked behind the page's back: by this device's own credential, as another window would. */
async function revokedElsewhere(page: Page, id: string) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  expect((await page.request.delete(`/v1/keys/${id}`, { headers })).status()).toBe(204);
}
const AGAIN = /再点一次|again/i;
for (const lang of ["zh", "en"] as const) {
  const w = lang === "zh"
    ? { said: "这把钥匙已经撤掉了，名字改不了。", name: "书房电脑上的助手", chips: ["解读", "已撤掉"] }
    : { said: "This key has already been revoked, so it can’t be renamed.", name: "书房电脑上的助手", chips: ["Analyze", "Revoked"] };
  test(`a key revoked elsewhere is renamed here, in ${lang}: the page says it was revoked and cannot be renamed, the field is gone, the row is a revoked key's, and nothing says to press again`, async ({ page, request }) => {
    const ids = await keys(request);
    await open(page, lang);
    const all = renames(page);
    await renameTo(page, ids[4], "书房电脑");
    await revokedElsewhere(page, ids[4]);
    const reads = await listReads(page);
    await row(page, ids[4]).getByTestId("key-rename-save").click();
    await expect(saidSentence(page)).toHaveText(w.said);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    expect(await page.getByText(AGAIN).count()).toBe(0);
    // The field is gone and the name is the one the key had.
    await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
    await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText(w.name);
    // The list was read, once, and the row is what is left of a revoked key.
    await expect(row(page, ids[4]).locator(".key-row-name > .key-chip")).toHaveText(w.chips);
    await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-key", ids[4]);
    await expect(row(page, ids[4]).getByTestId("key-rename-open")).toHaveCount(0);
    expect(reads.n).toBe(1);
    // Said once, and the rename was sent once.
    await expect(said(page)).toHaveCount(1);
    expect(all).toEqual([JSON.stringify({ name: "书房电脑" })]);
  });
}

// Ticket 965 (user experience, c8277865849, item 1), after ticket 962 found that no case went where the read of the
// list that follows the 409 gives nothing. The core said 409: the row is a revoked key's from that moment, whether or
// not the list can be read. "Rename" and "Revoke" are gone from it at once, with "Copy"; the field is gone and the
// sentence is said, as before; the mark is the page's own word for a revoked key; no time of revoking is written,
// none is known; the row stays where it is. So it stays until the list is next read, and then it is what was read.
// The line held: after the 409 nothing in this row sends a rename again.
//
// These two run in WebKit on a phone as well (ticket 964, by their titles, ci.yml). They answer the read of the
// list in the core's place; in WebKit a request that the app's service worker stands before cannot be answered so
// (ticket 586), so their pages are opened without it, in every browser alike.
test.describe("after the 409, whatever comes of the read of the list", () => {
test.use({ serviceWorkers: "block" });
test("a key revoked elsewhere is renamed here and the list cannot be read afterwards: the row is a revoked key's at once, with nothing in it that renames, copies or revokes, no time is written, and it stays so until the list is read", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const all = renames(page);
  await renameTo(page, ids[4], "书房电脑");
  await revokedElsewhere(page, ids[4]);
  const r = row(page, ids[4]);
  const before = { chips: await r.locator(".key-row-name > .key-chip").allTextContents(), last: await r.locator(".key-row-last").textContent(), at: await list(page).locator(".key-row").evaluateAll((rows, id) => rows.findIndex((el) => el.getAttribute("data-key") === id), ids[4]) };
  expect(before.chips).not.toContain("已撤掉");
  await expect(r.getByTestId("key-revoke-open")).toHaveCount(1);
  await expect(r.getByTestId("key-row-copy")).toHaveCount(1);
  const reads = await listReads(page);
  // The read of the list that follows gets no answer.
  await page.route("**/v1/keys", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()));
  await r.getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这把钥匙已经撤掉了，名字改不了。");
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await expect.poll(() => reads.n).toBe(1);
  // The row is a revoked key's: the field is gone, and so is everything that could be pressed about the key.
  await expect(r.locator(".key-rename")).toHaveCount(0);
  await expect(r.locator(".key-row-name > .key-chip")).toHaveText([...before.chips, "已撤掉"]);
  await expect(r).toHaveAttribute("data-standing", "revoked");
  for (const gone of ["key-rename-open", "key-revoke-open", "key-row-copy", "key-row-swap", "key-rename-save"]) expect(await r.getByTestId(gone).count(), gone).toBe(0);
  expect(await r.locator(".key-acts button").count()).toBe(0);
  // The name is the one the key had, no time of revoking is written, and the row is where it was.
  await expect(r.locator(".key-row-name > b")).toHaveText("书房电脑上的助手");
  expect(await r.locator(".key-row-last").textContent()).toBe(before.last);
  expect(await list(page).locator(".key-row").evaluateAll((rows, id) => rows.findIndex((el) => el.getAttribute("data-key") === id), ids[4])).toBe(before.at);
  expect(await page.getByText(AGAIN).count()).toBe(0);
  await expect(said(page)).toHaveCount(1);
  // Closed and opened again, it is still so: nothing of the row sends a rename, and one was sent in all.
  await head(page, ids[4]).click();
  await head(page, ids[4]).click();
  await expect(r.getByTestId("key-log")).toHaveCount(1);
  expect(await r.getByTestId("key-rename-open").count()).toBe(0);
  expect(await r.locator(".key-acts button").count()).toBe(0);
  await expect(r.locator(".key-row-name > .key-chip")).toHaveText([...before.chips, "已撤掉"]);
  expect(all).toEqual([JSON.stringify({ name: "书房电脑" })]);
  // The list is read, and the row is what was read: the revoked key's, last in the list.
  await page.unroute("**/v1/keys");
  await page.reload();
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await expect(row(page, ids[4]).locator(".key-row-name > .key-chip")).toHaveText([...before.chips, "已撤掉"]);
  await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-key", ids[4]);
});

// The same moment with the read of the list held back: the row is a revoked key's before the list has answered, and
// when it answers the row is what was read.
test("a key revoked elsewhere is renamed here and the list is slow to be read: the row is a revoked key's before the list answers, and what was read when it does", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await renameTo(page, ids[4], "书房电脑");
  await revokedElsewhere(page, ids[4]);
  const r = row(page, ids[4]);
  let go: () => void = () => {};
  const until = new Promise<void>((done) => (go = done));
  const reads = await listReads(page);
  await page.route("**/v1/keys", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await until;
    await route.fallback();
  });
  await r.getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这把钥匙已经撤掉了，名字改不了。");
  await expect.poll(() => reads.n).toBe(1);
  await expect(r).toHaveAttribute("data-standing", "revoked");
  expect(await r.getByTestId("key-rename-open").count()).toBe(0);
  expect(await r.locator(".key-acts button").count()).toBe(0);
  // Not yet read: the row has not moved to the revoked keys' end of the list.
  expect(await list(page).locator(".key-row").last().getAttribute("data-key")).not.toBe(ids[4]);
  go();
  await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-key", ids[4]);
  await expect(r.locator(".key-row-name > .key-chip")).toHaveText(["解读", "已撤掉"]);
  expect(await r.getByTestId("key-rename-open").count()).toBe(0);
});

// Ticket 968 (user experience, ticket 965 c8278830150, place 2): the block above the list still had the key in its
// list to pick from, and "Copy key" for it, until the list was read. It goes from there at the 409 too, and where it
// was the key picked, another is, as after any key is revoked. The line held: after the 409 nothing on the page
// sends a request about this key.
test("a key revoked elsewhere is renamed here and the list cannot be read afterwards, the key being the one picked in the block above: it is gone from the keys to pick from at once and another key is picked, as after a key is revoked", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const block = page.getByTestId("keys-block");
  // The key used last is the one picked when the page opens.
  await expect(pick(page)).toHaveValue(ids[4]);
  await expect(block).toHaveAttribute("data-key", ids[4]);
  await renameTo(page, ids[4], "书房电脑");
  await revokedElsewhere(page, ids[4]);
  await page.route("**/v1/keys", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()));
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这把钥匙已经撤掉了，名字改不了。");
  await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
  // Not among the keys to pick from, and not the key picked: the one used last of those left is.
  const options = await pick(page).locator("option").evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value));
  expect(options).not.toContain(ids[4]);
  expect(options.length).toBe(4);
  await expect(pick(page)).toHaveValue(ids[1]);
  await expect(block).toHaveAttribute("data-key", ids[1]);
  expect(await block.getByText("书房电脑上的助手").count()).toBe(0);
  // Nothing on the page that can be pressed is about this key: the row has no button but its head and its record's.
  expect(await row(page, ids[4]).locator(".key-acts button").count()).toBe(0);
  expect(await page.locator(`[data-key="${ids[4]}"]`).count()).toBe(1);
});

// Ticket 972 (user experience, ticket 968 c8279860696, the second to settle): the key refused is the only one.
// With none left to pick, the block is as it is with no keys at all, as after the last key is revoked, and nothing
// on the page sends a request about the key.
test("the only key, revoked elsewhere, is renamed here and the list cannot be read afterwards: the block above is as with no keys, with \"New key\" alone to press, and nothing about this key can be pressed but its row's head", async ({ page, request }) => {
  const ids = await keys(request, {}, [FIVE[4]]);
  await open(page);
  const block = page.getByTestId("keys-block");
  await expect(block).toHaveAttribute("data-key", ids[0]);
  await renameTo(page, ids[0], "书房电脑");
  await revokedElsewhere(page, ids[0]);
  await page.route("**/v1/keys", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()));
  // Every request about this key from here on.
  const about: string[] = [];
  page.on("request", (r) => void (new URL(r.url()).pathname.startsWith(`/v1/keys/${ids[0]}`) && about.push(`${r.method()} ${new URL(r.url()).pathname}`)));
  await row(page, ids[0]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这把钥匙已经撤掉了，名字改不了。");
  await expect(row(page, ids[0])).toHaveAttribute("data-standing", "revoked");
  await expect(block).toHaveAttribute("data-state", "empty");
  await expect(block.locator(".key-title")).toHaveText("还没有钥匙");
  await expect(block.locator("button")).toHaveCount(1);
  await expect(block.getByTestId("key-new-open")).toBeVisible();
  expect(await pick(page).count()).toBe(0);
  expect(await page.getByTestId("key-copy-key").count()).toBe(0);
  expect(await block.getByText("书房电脑上的助手").count()).toBe(0);
  expect(await row(page, ids[0]).locator(".key-acts button").count()).toBe(0);
  expect(await page.locator(`[data-key="${ids[0]}"]`).count()).toBe(1);
  expect(about).toEqual([`PATCH /v1/keys/${ids[0]}`]);
});
});

test("a key revoked elsewhere is revoked here: the core answers as for any key, the card closes, the page says it was revoked and reads the list, and nothing says to press again", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await head(page, ids[4]).click();
  await row(page, ids[4]).getByTestId("key-revoke-open").click();
  await revokedElsewhere(page, ids[4]);
  const answered = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname === `/v1/keys/${ids[4]}`);
  await page.getByTestId("key-revoke-do").click();
  expect((await answered).status()).toBe(204);
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  expect(await page.getByText(AGAIN).count()).toBe(0);
  await expect(row(page, ids[4]).locator(".key-row-name > .key-chip")).toHaveText(["解读", "已撤掉"]);
  await expect(list(page).locator(".key-row").last()).toHaveAttribute("data-key", ids[4]);
  expect((await state(request)).keys_revoked).toBe(1);
});

test("a key's name refused with no sentence to show (a gateway's page, the core's code alone) or by a 5xx is said in the page's own sentence, as before", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await renameAnswer(page, 400, "<h1>Bad Request</h1>", "text/html");
  await renameTo(page, ids[4], "书房电脑");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(NOT_SAVED);
  for (const [status, body] of [[400, { error: { code: "bad_request", message: "bad_request" } }], [503, { error: { code: "server_error", message: "服务器出了点问题。" } }]] as const) {
    await row(page, ids[4]).locator(".key-rename input").fill(`书房电脑 ${status}`);
    await expect(said(page)).toHaveCount(0);
    await page.unroute(/\/v1\/keys\/[^/]+$/);
    await renameAnswer(page, status, JSON.stringify(body));
    await row(page, ids[4]).getByTestId("key-rename-save").click();
    await expect(saidSentence(page)).toHaveText(NOT_SAVED);
  }
});

test("what was said of a key's name that was not saved goes when the name is typed again, and is not there after the name is saved", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const field = await renameTo(page, ids[4], "书房电脑");
  // The core's 500: the list is read, once, and says the name is the old one (web#585).
  await failNext(request, "PATCH", "/v1/keys/[^/]+$");
  const readForName = await listReads(page);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(NOT_SAVED);
  expect(readForName.n).toBe(1);
  await field.fill("书房的电脑");
  await expect(said(page)).toHaveCount(0);
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房的电脑");
  expect(await said(page).and(page.locator(".bad")).count()).toBe(0);
  expect(await page.getByText(NOT_SAVED).count()).toBe(0);
});

test("a key's name that got no answer at all (the connection is cut) is said in the page's own sentence, as before", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  await page.route(/\/v1\/keys\/[^/]+$/, (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
  await renameTo(page, ids[4], "书房电脑");
  await row(page, ids[4]).getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText(NOT_SAVED);
});

// web#575: the words of these sentences, quotes and capitals as they were settled, in both languages.
const WORDS = {
  zh: { attach: "Claude Code 给一条加了附件长期主义的三个误会", copy: "在「书房的 Mac」上复制了钥匙", clear: "「书房电脑上的助手」的使用记录会清空，包括助手删过的那些条目的标题。钥匙本身不受影响，照常能用。", revoked: "已撤掉「书房电脑上的助手」" },
  en: { attach: "Claude Code added an attachment to an item长期主义的三个误会", copy: "Key copied on “书房的 Mac”", clear: "The activity for “书房电脑上的助手” will be cleared, including the titles of items an assistant deleted. The key itself keeps working.", revoked: "Revoked “书房电脑上的助手”" },
};
for (const lang of ["zh", "en"] as const) {
  test(`the record's lines for an attachment and for a copy, the card that asks before the record is cleared, and what is said once a key is revoked, word for word (${lang})`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const activity = [{ action: "attach", client: "Claude Code", ago_ms: 4 * MIN, title: "长期主义的三个误会" }, { action: "copy", client: "书房的 Mac", ago_ms: 6 * MIN }];
    const ids = await keys(request, {}, [{ name: "书房电脑上的助手", kind: "analyzer", used_ms: 4 * MIN, by: "Claude Code", action: "attach", made_ms: 2 * HOUR, activity }]);
    await open(page, lang);
    await head(page, ids[0]).click();
    await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText([WORDS[lang].attach, WORDS[lang].copy]);
    await row(page, ids[0]).getByTestId("key-clear-open").click();
    const card = page.getByTestId("key-clear");
    await expect(card.locator(".key-sheet-words")).toHaveText([WORDS[lang].clear]);
    await card.locator(".key-acts .btn").first().click();
    await expect(card).toHaveCount(0);
    await row(page, ids[0]).getByTestId("key-revoke-open").click();
    await page.getByTestId("key-revoke-do").click();
    await expect(saidSentence(page)).toHaveText(WORDS[lang].revoked);
  });
}

// web#597: the core itself refusing to clear a record, or one line of it, is a refusal and is said in the core's own
// sentence, in both languages. Each in a case of its own: the request is refused by the fake core as the core refuses
// (a 403 of its own), and the record is not read to learn what became of it, which is what a 500 leads to (web#585).
// The sentence is the one the core has for a device it refuses (core#220): the page is a device, and its tier being
// below the operation's is the 403 the core gives a device here.
const CORE_REFUSED = { zh: "这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。", en: "This device isn’t allowed to do that. Try again on a device with Manage permission." };
/** How often the record of a key was asked for from here on. */
function recordReads(page: Page) {
  const seen = { n: 0 };
  page.on("request", (r) => void (r.method() === "GET" && /^\/v1\/keys\/[^/]+\/activity$/.test(new URL(r.url()).pathname) && seen.n++));
  return seen;
}
/** What the page had to send by now has been sent: a request of the case's own went out after it and came back. */
const settled = (page: Page) => page.evaluate(() => fetch("/v1/meta").then((r) => r.status));
for (const lang of ["zh", "en"] as const) {
  test(`a key's record that the core itself refuses to clear, in ${lang}: the card says the core's own sentence, stays with the record as it was, and the record is not read to learn what became of it (web#597)`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request);
    await open(page, lang);
    await head(page, ids[4]).click();
    await expect(lines(page, ids[4])).toHaveCount(6);
    const before = (await state(request)).key_lines;
    await row(page, ids[4]).getByTestId("key-clear-open").click();
    await refuseNext(request, "DELETE", "/v1/keys/[^/]+/activity$");
    const read = recordReads(page);
    await page.getByTestId("key-clear-do").click();
    await expect(page.getByTestId("key-clear-failed")).toHaveText(CORE_REFUSED[lang]);
    await saidAsWrong(page, "key-clear-failed");
    await expect(page.getByTestId("key-clear")).toHaveAttribute("data-shaken", "1");
    await expect(page.getByTestId("key-clear-unsure")).toHaveCount(0);
    expect(await said(page).count()).toBe(0);
    expect(await settled(page)).toBe(200);
    expect(read.n).toBe(0);
    await expect(lines(page, ids[4])).toHaveCount(6);
    expect((await state(request)).key_lines).toBe(before);
  });

  test(`a line of a key's record that the core itself refuses to clear, in ${lang}: the notice says the core's own sentence, the line is back in its place, and the record is not read to learn what became of it (web#597)`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request);
    await open(page, lang);
    await head(page, ids[4]).click();
    await expect(lines(page, ids[4])).toHaveCount(6);
    const first = (await lines(page, ids[4]).locator(".key-line-what").first().textContent())!;
    const before = (await state(request)).key_lines;
    await refuseNext(request, "DELETE", "/v1/keys/[^/]+/activity/[^/]+$");
    const read = recordReads(page);
    await lines(page, ids[4]).first().locator("button").click();
    await expect(saidSentence(page)).toHaveText(CORE_REFUSED[lang]);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    expect(await settled(page)).toBe(200);
    expect(read.n).toBe(0);
    await expect(lines(page, ids[4])).toHaveCount(6);
    await expect(lines(page, ids[4]).locator(".key-line-what").first()).toHaveText(first);
    expect((await state(request)).key_lines).toBe(before);
  });
}

// web#631: who came with a key is given by the core as the caller said it of itself. A browser says a whole line
// ("Mozilla/5.0 (X11; Linux x86_64) …"): it is shown as a sign-in names its device ("Chrome · Linux"), the same in the
// line "Last used: …", in the record and in the question before the key is revoked. What is not a browser is shown as
// it is, cut to 40 characters when it is longer. Every text here is made up.
const UA = {
  chrome: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0",
  safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  long: "some-agent-nobody-here-has-heard-of/1.0 (+https://example.com/agent; made up)",
};
const LONG_CUT = "some-agent-nobody-here-has-heard-of/1.0…";
const BROWSERS = [
  { action: "save", client: UA.chrome, ago_ms: 2 * MIN, title: "长期主义的三个误会" },
  { action: "save", client: UA.edge, ago_ms: 5 * MIN, title: "把笔记写给一年后的自己" },
  { action: "save", client: UA.firefox, ago_ms: 9 * MIN, title: "为什么慢就是快" },
  { action: "save", client: UA.safari, ago_ms: 14 * MIN, title: "一个人的周末书单" },
  { action: "save", client: "node", ago_ms: 20 * MIN, title: "周末要读的三篇" },
  { action: "save", client: UA.long, ago_ms: 26 * MIN, title: "还没想好标题的那篇" },
];
/** The extension's key, used last by a browser: the one the block has selected, and the one row of the list. */
const browserKey = (by: string) => [{ name: "Chrome 里的扩展", kind: "writer", used_ms: 2 * MIN, by, action: "save", made_ms: 8 * DAY, activity: BROWSERS }];
const CAME = {
  zh: {
    last: "上次：Chrome · Linux · 存入 · 2 分钟前",
    lastCut: `上次：${LONG_CUT} · 存入 · 2 分钟前`,
    lines: ["Chrome · Linux 存入了一条长期主义的三个误会", "Edge · Windows 存入了一条把笔记写给一年后的自己", "Firefox · Mac 存入了一条为什么慢就是快", "Safari · iPhone 存入了一条一个人的周末书单", "node 存入了一条周末要读的三篇", `${LONG_CUT} 存入了一条还没想好标题的那篇`],
    ask: "撤掉之后，用这把钥匙的助手马上就连不上了。上次是 Edge · Windows 在用（2 分钟前）。",
  },
  en: {
    last: "Last used: Chrome · Linux · Saved · 2 min ago",
    lastCut: `Last used: ${LONG_CUT} · Saved · 2 min ago`,
    lines: ["Chrome · Linux saved an item长期主义的三个误会", "Edge · Windows saved an item把笔记写给一年后的自己", "Firefox · Mac saved an item为什么慢就是快", "Safari · iPhone saved an item一个人的周末书单", "node saved an item周末要读的三篇", `${LONG_CUT} saved an item还没想好标题的那篇`],
    ask: "Any assistant using this key will stop working right away. Last used by Edge · Windows (2 min ago).",
  },
};
for (const lang of ["zh", "en"] as const) {
  test(`a browser that came with a key last is named as a sign-in names its device, in ${lang}: under the selected key and in the key's row, not the browser's whole line; what is no browser and too long is cut to 40 characters`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    let ids = await keys(request, {}, browserKey(UA.chrome));
    await open(page, lang);
    await expect(page.getByTestId("key-last")).toHaveText(CAME[lang].last);
    await expect(row(page, ids[0]).locator(".key-row-last")).toHaveText(CAME[lang].last);
    await expect(page.getByTestId("keys-block")).not.toContainText("Mozilla");
    await expect(list(page)).not.toContainText("Mozilla");
    ids = await keys(request, {}, browserKey(UA.long));
    await page.reload();
    await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
    await expect(page.getByTestId("key-last")).toHaveText(CAME[lang].lastCut);
    await expect(row(page, ids[0]).locator(".key-row-last")).toHaveText(CAME[lang].lastCut);
  });

  test(`the browsers in a key's record are named as a sign-in names its device, in ${lang}: Chrome, Edge, Firefox and Safari each by its name and its system, node as it is, a long name nobody knows cut to 40 characters`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request, {}, browserKey(UA.chrome));
    await open(page, lang);
    await head(page, ids[0]).click();
    await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText(CAME[lang].lines);
    await expect(lines(page, ids[0]).locator(".key-line-what > b")).toHaveText(["Chrome · Linux", "Edge · Windows", "Firefox · Mac", "Safari · iPhone", "node", LONG_CUT]);
    await expect(row(page, ids[0])).not.toContainText("Mozilla");
  });

  test(`the question before a key is revoked names the browser that came last as a sign-in names its device, in ${lang}: not the browser's whole line`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request, {}, browserKey(UA.edge));
    await open(page, lang);
    await head(page, ids[0]).click();
    await row(page, ids[0]).getByTestId("key-revoke-open").click();
    await expect(page.getByTestId("key-revoke-lead")).toHaveText(CAME[lang].ask);
  });
}
