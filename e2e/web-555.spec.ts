// web#555: what the review of the list "Your keys" (web#548) left without a case.
//
//   A. A device connected earlier that was revoked and still has a record: the core lists it as a revoked row; the
//      fake core now does too. The row is marked, says where it comes from, has nothing to press but its record, and
//      goes when its last line is cleared.
//   B. Where the fake core was wider than the core: a line that is not a deletion has its item's title as the item
//      has it now, and none once the item is gone; `limit` is held as the contract has it; the revoked rows are in
//      the order they were revoked in.
//   C. Changes to the page that no case turned red, one case each (the list of breaks is dev/e2e-broken/web-555.json):
//      C1 the record is read again after a copy the browser refused; C3 the list is read again after one line was
//      cleared; C4 "Yesterday"; C5 the year, when it is not this year; C6 a key that was used, by no one named, is
//      not asked about as one never used; C7 the record is read past its first page; C8 the days after which an
//      idle device runs out; C9 the days a record is kept. (C2, the limit of the field a key is renamed in, is
//      e2e/web-551.spec.ts.)
//
// The clipboard is the case's own stand-in where one is needed: it refuses, keeps nothing, and is not read. No key's
// text is looked for except to see that it is nowhere. Every name is made up.
//
// A file of its own with a step in `e2e-install-keys`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, resetAtNoon, saidSentence, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
type Line = { action: string; client?: string; ago_ms: number; count?: number; title?: string; item_gone?: boolean };
type Put = { name: string; kind: string; source?: string; used_ms?: number; by?: string; action?: string; made_ms?: number; revoked_ms?: number; expired?: boolean; activity?: Line[] };
async function keys(request: APIRequestContext, list: Put[], more: Record<string, unknown> = {}) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, key_delete_keeps_title: true }, keys: list, ...more } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
const list = (page: Page) => page.getByTestId("keys-list");
const row = (page: Page, id: string) => list(page).locator(`.key-row[data-key="${id}"]`);
const head = (page: Page, id: string) => row(page, id).locator(".key-row-head");
const lines = (page: Page, id: string) => row(page, id).locator(".key-line");
const chips = (page: Page, id: string) => row(page, id).locator(".key-row-name > .key-chip");
async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const nowhere = async (page: Page) => expect(await page.evaluate(() => /k[aw]_FAKE-/.test(document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href))).toBe(false);

const WORKS: Put = { name: "只管收集的", kind: "writer", used_ms: 2 * HOUR, by: "curl/8.5", action: "save", made_ms: 10 * DAY };

test.beforeEach(async ({ request }) => reset(request));

// ---- A

test("A: a device connected earlier that was revoked and has a record is a row of its own: marked as revoked, with where it comes from, nothing to press but its record, and gone once its last line is cleared", async ({ page, request }) => {
  const ids = await keys(request, [
    { name: "旧的那条快捷指令", kind: "writer", source: "shortcut", used_ms: 3 * DAY, by: "快捷指令", action: "save", made_ms: 200 * DAY, revoked_ms: 2 * DAY, activity: [{ action: "save", client: "快捷指令", ago_ms: 3 * DAY, title: "一个人的周末书单" }] },
    WORKS,
  ]);
  await open(page);
  // The core lists it, after the key that works, as revoked.
  const listed = (await (await request.get("/v1/keys", { headers: await auth(page) })).json()).keys as { id: string; source: string; revoked_at: string | null; can_copy: boolean; expired: boolean }[];
  expect(listed.map((k) => k.id)).toEqual([ids[1], ids[0]]);
  expect(listed[1]).toMatchObject({ source: "shortcut", can_copy: false, expired: false });
  expect(listed[1].revoked_at).toBeTruthy();
  // It is not offered above.
  await expect(page.getByTestId("key-pick").locator("option")).toHaveText([/^只管收集的 · /]);
  await expect(list(page).locator(".key-row")).toHaveCount(2);
  await expect(row(page, ids[0])).toHaveAttribute("data-standing", "revoked");
  await expect(chips(page, ids[0])).toHaveText(["存入", "已撤掉"]);
  await head(page, ids[0]).click();
  await expect(row(page, ids[0]).getByTestId("key-row-say")).toHaveText("这把钥匙已经撤掉，不能用了。它的使用记录留到满 30 天或你清掉为止，之后这一行就不在了。");
  await expect(row(page, ids[0]).locator(".key-facts")).toContainText("来自 iPhone 快捷指令");
  // Nothing to rename, copy, replace or revoke: only the record, a line of which can be cleared, and all of it.
  expect(await row(page, ids[0]).locator(".key-acts.row .btn").count()).toBe(0);
  expect(await row(page, ids[0]).getByTestId("key-row-old").count()).toBe(0);
  await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText(["快捷指令 存入了一条一个人的周末书单"]);
  await expect(row(page, ids[0]).getByTestId("key-clear-open")).toHaveCount(1);
  // Its last line cleared, the row goes: the core no longer lists it.
  await lines(page, ids[0]).nth(0).getByRole("button", { name: "清掉这一条" }).click();
  await expect(row(page, ids[0])).toHaveCount(0);
  await expect(list(page).locator(".key-row")).toHaveCount(1);
  await nowhere(page);
});

test("A: a device connected earlier with a record is revoked on the page: its row stays, marked as revoked, with its record; one without a record leaves the list", async ({ page, request }) => {
  const ids = await keys(request, [
    { name: "没留记录的扩展", kind: "writer", source: "extension", made_ms: 30 * DAY },
    { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY, activity: [{ action: "save", client: "浏览器扩展", ago_ms: 3 * DAY, title: "长期主义的三个误会" }] },
    WORKS,
  ]);
  await open(page);
  for (const id of [ids[1], ids[0]]) {
    await head(page, id).click();
    await row(page, id).getByTestId("key-revoke-open").click();
    await page.getByTestId("key-revoke").locator(".key-acts .btn").filter({ hasText: /^撤掉$/ }).click();
    await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  }
  await expect(row(page, ids[0])).toHaveCount(0);
  await expect(row(page, ids[1])).toHaveAttribute("data-standing", "revoked");
  await expect(chips(page, ids[1])).toHaveText(["存入", "已撤掉"]);
  if ((await row(page, ids[1]).getAttribute("data-open")) === null) await head(page, ids[1]).click();
  await expect(row(page, ids[1]).locator(".key-facts")).toContainText("来自浏览器扩展");
  expect(await row(page, ids[1]).locator(".key-acts.row .btn").count()).toBe(0);
  await expect(lines(page, ids[1])).toHaveCount(1);
  // The core knows it still: revoked again it answers as the first time, renamed it says that it was revoked.
  const headers = await auth(page);
  expect((await request.delete(`/v1/keys/${ids[1]}`, { headers })).status()).toBe(204);
  expect((await request.patch(`/v1/keys/${ids[1]}`, { headers, data: { name: "换个名字" } })).status()).toBe(409);
});

// ---- B

test("B: a line that is not a deletion has its item's title as the item has it now, and none once the item is gone; the line of a deletion keeps the title the record kept", async ({ page, request }) => {
  const ids = await keys(request, [{ name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "delete", made_ms: 2 * HOUR, activity: [
    { action: "delete", client: "Claude Code", ago_ms: 8 * MIN, title: "为什么慢就是快" },
    { action: "edit", client: "Claude Code", ago_ms: 19 * MIN, title: "把笔记写给一年后的自己" },
    { action: "save", client: "Claude Code", ago_ms: 30 * MIN, title: "早就不在了的那一条", item_gone: true },
  ] }]);
  await open(page);
  const headers = await auth(page);
  const record = async () => (await (await request.get(`/v1/keys/${ids[0]}/activity?limit=100`, { headers })).json()).entries as { action: string; item_id: string | null; title: string | null }[];
  const before = await record();
  expect(before.map((l) => [l.action, l.title])).toEqual([["delete", "为什么慢就是快"], ["edit", "把笔记写给一年后的自己"], ["save", null]]);
  await head(page, ids[0]).click();
  await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText(["Claude Code 删了一条为什么慢就是快（只留了标题）", "Claude Code 改了一条把笔记写给一年后的自己", "Claude Code 存入了一条"]);
  // The item is deleted: the line that is not a deletion has no title any more.
  const item = before[1].item_id!;
  expect(item).toBeTruthy();
  expect((await request.delete(`/v1/items/${item}`, { headers })).ok()).toBe(true);
  expect((await record()).map((l) => [l.action, l.title])).toEqual([["delete", "为什么慢就是快"], ["edit", null], ["save", null]]);
  await page.reload();
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await head(page, ids[0]).click();
  await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText(["Claude Code 删了一条为什么慢就是快（只留了标题）", "Claude Code 改了一条", "Claude Code 存入了一条"]);
});

test("B: the record's `limit` is held as the contract has it: 0, 101, a fraction and a word are refused with 400 in the core's sentence; 1 and 100 are taken; without it a page has 20", async ({ page, request }) => {
  const ids = await keys(request, [{ ...WORKS, activity: Array.from({ length: 25 }, (_, i) => ({ action: "save", client: "curl/8.5", ago_ms: (i + 1) * MIN })) }]);
  await open(page, "en");
  const headers = { ...(await auth(page)), "Accept-Language": "en" };
  const ask = (limit: string | null) => request.get(`/v1/keys/${ids[0]}/activity${limit === null ? "" : `?limit=${limit}`}`, { headers });
  for (const [limit, says] of [["0", "Field limit: must be at least 1."], ["101", "Field limit: must be at most 100."], ["1.5", "Field limit: must be of type integer."], ["many", "Field limit: must be of type integer."]] as const) {
    const res = await ask(limit);
    expect(res.status(), limit).toBe(400);
    expect((await res.json()).error, limit).toMatchObject({ code: "bad_request", message: says });
  }
  expect(((await (await ask("1")).json()).entries as unknown[]).length).toBe(1);
  expect(((await (await ask("100")).json()).entries as unknown[]).length).toBe(25);
  const usual = await (await ask(null)).json();
  expect((usual.entries as unknown[]).length).toBe(20);
  expect(usual.next_cursor).toBeTruthy();
});

test("B: the revoked rows are in the order they were revoked in, the one revoked last first, whenever they were made", async ({ page, request }) => {
  const line = (ago_ms: number): Line[] => [{ action: "save", client: "curl/8.5", ago_ms }];
  const ids = await keys(request, [
    { name: "最早建、最后撤", kind: "writer", made_ms: 90 * DAY, revoked_ms: 1 * HOUR, activity: line(2 * DAY) },
    { name: "旧设备、中间撤", kind: "writer", source: "shortcut", made_ms: 60 * DAY, revoked_ms: 1 * DAY, activity: line(3 * DAY) },
    { name: "最后建、最早撤", kind: "writer", made_ms: 5 * DAY, revoked_ms: 3 * DAY, activity: line(4 * DAY) },
    WORKS,
  ]);
  await open(page);
  const listed = (await (await request.get("/v1/keys", { headers: await auth(page) })).json()).keys as { id: string }[];
  expect(listed.map((k) => k.id)).toEqual([ids[3], ids[0], ids[1], ids[2]]);
  expect(await list(page).locator(".key-row").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.key))).toEqual([ids[3], ids[0], ids[1], ids[2]]);
});

// ---- C

test("C1: the browser does not let the page copy: it is said, and the open record is read again, where the copy the core counted is a line", async ({ page, request }) => {
  const ids = await keys(request, [WORKS]);
  await page.addInitScript(() => {
    const no = () => Promise.reject(new DOMException("not allowed here", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { write: no, writeText: no, readText: no }, configurable: true });
  });
  await open(page);
  await head(page, ids[0]).click();
  await expect(row(page, ids[0]).getByTestId("key-log-none")).toHaveCount(1);
  await row(page, ids[0]).getByTestId("key-row-copy").click();
  await expect(saidSentence(page)).toHaveText("这个浏览器没让我们复制。这段话可以按住选中、自己复制；钥匙请换个浏览器再点。");
  await expect(lines(page, ids[0]).locator(".key-line-what")).toHaveText([/^在「.+」上复制了钥匙$/]);
  await nowhere(page);
});

test("C3: a revoked key's last line is cleared at a press: the list is read again, and the row, which the core no longer lists, is gone", async ({ page, request }) => {
  const ids = await keys(request, [{ name: "撤掉的那把", kind: "writer", made_ms: 9 * DAY, revoked_ms: 2 * DAY, used_ms: 3 * DAY, by: "curl/8.5", action: "save", activity: [{ action: "save", client: "curl/8.5", ago_ms: 3 * DAY }, { action: "save", client: "curl/8.5", ago_ms: 4 * DAY }] }, WORKS]);
  await open(page);
  let read = 0;
  page.on("request", (r) => void (r.method() === "GET" && new URL(r.url()).pathname === "/v1/keys" && read++));
  await head(page, ids[0]).click();
  await expect(lines(page, ids[0])).toHaveCount(2);
  await lines(page, ids[0]).nth(0).getByRole("button", { name: "清掉这一条" }).click();
  await expect(lines(page, ids[0])).toHaveCount(1);
  await expect.poll(() => read).toBe(1);
  await lines(page, ids[0]).nth(0).getByRole("button", { name: "清掉这一条" }).click();
  await expect(row(page, ids[0])).toHaveCount(0);
  await expect.poll(() => read).toBe(2);
  await expect(list(page).locator(".key-row")).toHaveCount(1);
});

for (const lang of ["zh", "en"] as const) {
  test(`C4, C5 (${lang}): a merged line of today says "Today", of the day before "Yesterday", of an earlier day its date; a date of this year has no year, one of another year has it`, async ({ page, request }) => {
    // Noon on 16 December 2026 where the account lives, for the fake core and for the page.
    await resetAtNoon(request, page, lang === "en" ? { account_lang: "en" } : {});
    const ids = await keys(request, [
      { name: "去年建的", kind: "writer", made_ms: 400 * DAY, used_ms: 1 * HOUR, by: "curl/8.5", action: "read", activity: [
        { action: "read", client: "curl/8.5", ago_ms: 1 * HOUR, count: 2 },
        { action: "read", client: "curl/8.5", ago_ms: 1 * DAY + HOUR, count: 3 },
        { action: "read", client: "curl/8.5", ago_ms: 2 * DAY + HOUR, count: 4 },
      ] },
      { name: "今年建的", kind: "writer", made_ms: 10 * DAY },
    ]);
    await open(page, lang);
    await head(page, ids[0]).click();
    await expect(lines(page, ids[0]).locator(".key-line-when")).toHaveText(lang === "zh" ? ["今天", "昨天", "12月14日"] : ["Today", "Yesterday", "14 Dec"]);
    // Made 400 days before: on 11 November 2025, said with its year.
    await expect(row(page, ids[0]).locator(".key-facts")).toContainText(lang === "zh" ? "建于 2025年11月11日" : "Created 11 Nov 2025");
    await head(page, ids[1]).click();
    const made = (await row(page, ids[1]).locator(".key-facts").innerText()).replace(/\s+/g, " ");
    expect(made).toContain(lang === "zh" ? "建于 12月6日" : "Created 6 Dec");
    expect(made).not.toMatch(/2026/);
  });
}

test("C6: a key that was used, by no one the core names, is not asked about as one never used: the card says only what revoking does", async ({ page, request }) => {
  const ids = await keys(request, [{ name: "没留名字的", kind: "writer", used_ms: 5 * MIN, action: "save", made_ms: 2 * HOUR }, { name: "从没用过的", kind: "writer", made_ms: 3 * HOUR }]);
  await open(page);
  await head(page, ids[0]).click();
  await row(page, ids[0]).getByTestId("key-revoke-open").click();
  await expect(page.getByTestId("key-revoke-lead")).toHaveText("撤掉之后，用这把钥匙的助手马上就连不上了。");
  expect(await page.getByTestId("key-revoke").getByText("还没被用过").count()).toBe(0);
});

test("C7: a record longer than one page is read to its end: every line is there, and the page asked for the pages after the first", async ({ page, request }) => {
  const ids = await keys(request, [{ ...WORKS, activity: Array.from({ length: 130 }, (_, i) => ({ action: "save", client: "curl/8.5", ago_ms: (i + 1) * MIN })) }]);
  await open(page);
  const asked: (string | null)[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && u.pathname === `/v1/keys/${ids[0]}/activity`) asked.push(u.searchParams.get("cursor"));
  });
  await head(page, ids[0]).click();
  await expect(lines(page, ids[0])).toHaveCount(130);
  expect(asked.length).toBe(2);
  expect(asked[0]).toBeNull();
  expect(asked[1]).toBeTruthy();
});

test("C8, C9: the days after which an idle device runs out, and the days a record is kept, are the deployment's numbers: 120 and 45 where it says so, not 90 and 30", async ({ page, request }) => {
  const ids = await keys(request, [
    { name: "很久没用的快捷指令", kind: "writer", source: "shortcut", used_ms: 150 * DAY, by: "快捷指令", action: "save", made_ms: 200 * DAY, expired: true },
    { name: "撤掉的那把", kind: "writer", made_ms: 9 * DAY, revoked_ms: 2 * DAY, activity: [{ action: "save", client: "curl/8.5", ago_ms: 3 * DAY }] },
    WORKS,
  ], { limits: { device_idle_days: 120, key_activity_days: 45 } });
  await open(page);
  await head(page, ids[0]).click();
  await expect(row(page, ids[0]).getByTestId("key-row-say")).toHaveText("这把 120 天没用过，已经失效，不能用了。还要用就新建一把。");
  await head(page, ids[2]).click();
  await expect(row(page, ids[2]).locator(".key-log-head")).toHaveText("使用记录留 45 天");
  await head(page, ids[1]).click();
  await expect(row(page, ids[1]).getByTestId("key-row-say")).toHaveText("这把钥匙已经撤掉，不能用了。它的使用记录留到满 45 天或你清掉为止，之后这一行就不在了。");
  await expect(row(page, ids[1]).locator(".key-log-head")).toHaveText("使用记录留 45 天");
});
