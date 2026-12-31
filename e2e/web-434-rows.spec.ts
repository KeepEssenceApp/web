// "Settings › Devices", under the keys (design `static-key-1217`, states 14 to 17): the devices signed in to the
// account, as rows, and the assistants connected the old way. Against the fake core's rows (`/__test/devices`); every
// name here is made up.
//
// What is held: a row for the sign-ins of one name, this device's first and marked; what an opened row says and
// offers; renaming a row; revoking a row at the press, said in the notice, and never the sign-in this page uses; the
// rows not used for long as a group, revoked together after a card asks; an assistant connected the old way with how
// it stands, removed after a card asks; the connections of one assistant from this machine as one row; and what goes
// wrong, said in the card that is open or in the app's one notice.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, saidAsWrong, saidSentence, signIn, state, resetJustAfterNoon } from "./helpers";

test.skip(!FAKE, "needs the fake's rows of devices");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
/** Two rows in use and three not used for long: 48 sign-ins in the three. */
const ROWS = [
  { name: "Safari · iPhone", count: 11, used_ms: 15 * HOUR, made_ms: 40 * DAY },
  { name: "Chrome · Galaxy S23", count: 1, used_ms: 2 * DAY + 3 * HOUR, made_ms: 9 * DAY },
  { name: "Firefox · Mac", count: 41, used_ms: 76 * DAY, made_ms: 200 * DAY },
  { name: "Edge · Windows", count: 6, used_ms: 94 * DAY, made_ms: 150 * DAY },
  { name: "Safari · iPad", count: 1, used_ms: 109 * DAY, made_ms: 130 * DAY },
];
const OLD = [
  { name: "Claude", status: "in_use", seen_ms: 20 * MIN, runs_at: "claude.example.com" },
  { name: "ChatGPT", status: "renewal_only", seen_ms: 17 * DAY, runs_at: "chat.example.com" },
  { name: "my-test-agent", status: "ended", seen_ms: 14 * DAY, runs_at: "agent.example.com" },
  ...Array.from({ length: 9 }, (_, i) => ({ name: `试过的助手 ${i + 1}`, status: i % 2 ? "ended" : "renewal_only", seen_ms: (20 + i * 3) * DAY, runs_at: `a${i}.example.com` })),
];
const failNext = async (request: APIRequestContext, method: string, path: string) => expect((await request.post("/__test/fail-next", { data: { method, path } })).ok()).toBe(true);
/** The core refuses the next such request itself, with a 403 of its own: that alone says it was not done (web#585; a 500 says nothing of it, and the list is read). */
const refuseNext = async (request: APIRequestContext, method: string, path: string) => expect((await request.post("/__test/fail-next", { data: { method, path, refused: true } })).ok()).toBe(true);

const rows = (page: Page) => page.getByTestId("device-rows");
const row = (page: Page, name: string) => rows(page).locator(".key-row", { has: page.locator(".key-row-name > b", { hasText: new RegExp(`^${name}$`) }) });
const mine = (page: Page) => rows(page).locator(".key-row", { has: page.locator(".key-chip[data-here]") });
const names = (page: Page) => rows(page).locator(".key-row .key-row-name > b");
const earlier = (page: Page) => page.getByTestId("earlier");
const old = (page: Page, name: string) => earlier(page).locator(".key-row", { has: page.locator(".key-row-name > b", { hasText: new RegExp(`^${name}$`) }) });
const said = (page: Page) => page.getByTestId("said");
/** The requests the page sent that change something at the core, as `METHOD path`. */
function sent(page: Page) {
  const all: string[] = [];
  page.on("request", (r) => void (r.method() !== "GET" && /\/v1\/(device-groups|assistants|devices)/.test(r.url()) && all.push(`${r.method()} ${new URL(r.url()).pathname}`)));
  return all;
}

/** Signs in, puts the rows there as this device sees them, and reads the page again. The ids of the rows and of the assistants. */
async function open(page: Page, request: APIRequestContext, body: Record<string, unknown> = { mine: 7, rows: ROWS, old: OLD }) {
  await signIn(page, "/assistants/devices");
  return put(page, request, body);
}
async function put(page: Page, request: APIRequestContext, body: Record<string, unknown>) {
  const res = await request.post("/__test/devices", { data: body, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await expect(rows(page).locator(".key-row").first()).toBeVisible();
  return (await res.json()) as { ids: string[]; assistants: string[] };
}

test.beforeEach(async ({ request }) => reset(request));

test.describe("signed-in devices", () => {
  test("a row for each name: this device first and marked, how many sign-ins where there are several, and the rows not used for long as a group under the others", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
    // is of this year, does not change with the night the case runs in.
    await resetJustAfterNoon(request, page);
    await open(page, request);
    await expect(rows(page).locator("h2")).toHaveText("登录过的设备");
    await expect(rows(page).locator(".key-list-lead")).toHaveText("在这些浏览器里登录过你的账户。名字一样的并成一行。");
    await expect(names(page)).toHaveCount(6);
    await expect(mine(page)).toHaveCount(1);
    await expect(rows(page).locator(".key-row").first().locator(".key-chip[data-here]")).toHaveText("这台设备");
    await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚 · 共 8 次登录");
    await expect(row(page, "Safari · iPhone").locator(".key-row-last")).toHaveText(/^上次：(今天|昨天) \d\d:\d\d · 共 11 次登录$/);
    // One sign-in: no count.
    await expect(row(page, "Chrome · Galaxy S23").locator(".key-row-last")).toHaveText(/^上次：[^·]+$/);
    // The group: its head stands between the rows in use and the three that are not, and those say "最后一次".
    await expect(page.getByTestId("stale-head")).toContainText("很久没用（30 天以上）");
    await expect(rows(page).locator(".key-rows > li")).toHaveCount(7);
    await expect(rows(page).locator(".key-rows > li").nth(3)).toHaveAttribute("data-testid", "stale-head");
    await expect(rows(page).locator(".key-row[data-stale]")).toHaveCount(3);
    await expect(row(page, "Firefox · Mac").locator(".key-row-last")).toHaveText(/^最后一次：\d+月\d+日 · 共 41 次登录$/);
    await expect(row(page, "Safari · iPad").locator(".key-row-last")).toHaveText(/^最后一次：\d+月\d+日$/);
    // Every row has the one picture of a device, a phone's as a computer's: a laptop with a phone in front of it.
    const pictures = await rows(page).locator(".key-row .key-mark svg").evaluateAll((all) => all.map((el) => `${el.getAttribute("data-icon")} ${el.querySelector("path")!.getAttribute("d")}`));
    expect(pictures).toHaveLength(6);
    expect(new Set(pictures).size).toBe(1);
    expect(pictures[0]).toMatch(/^device M/);
    // Four strokes: the laptop's screen and the line under it, the phone and its small line. The laptop alone was two.
    expect(pictures[0].match(/M/g)).toHaveLength(4);
    // Nothing is opened, and nothing of the list that was here before is left: no permission to choose, no legend.
    await expect(rows(page).locator(".key-row-open")).toHaveCount(0);
    await expect(page.locator("[data-device]")).toHaveCount(0);
    await expect(page.getByTestId("tier-legend")).toHaveCount(0);
    await expect(page.locator("main select")).toHaveCount(1);
    await expect(page.locator("main")).not.toContainText("标签");
  });

  test("the page from top to bottom: the block of keys, the keys, the signed-in devices, the assistants connected earlier, the short code", async ({ page, request }) => {
    await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true }, keys: [{ name: "只管收集的", kind: "writer", made_ms: HOUR }] } });
    await open(page, request);
    const tops = await page.evaluate(() => ["keys-block", "keys-list", "device-rows", "earlier"].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top).concat(document.querySelector(".code-input")!.getBoundingClientRect().top));
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    expect(new Set(tops).size).toBe(5);
  });

  test("this device's row, opened: when it first signed in, that the name puts sign-ins together, rename, and revoking the others at the press; the sign-in this page uses stays", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
    // is of this year, does not change with the night the case runs in.
    await resetJustAfterNoon(request, page);
    await open(page, request);
    const all = sent(page);
    const before = (await state(request)).counts.devices;
    await mine(page).locator(".key-row-head").click();
    const opened = mine(page).locator(".key-row-open");
    await expect(opened.locator(".key-facts span")).toHaveText([/^第一次登录：\d+月\d+日$/, "同一个名字的登录并成这一行"]);
    await expect(opened.locator("button")).toHaveText(["改名", "撤掉另外 7 次登录"]);
    await expect(page.getByTestId("row-stays")).toHaveText("你正在用的这一次会留着。");
    await page.getByTestId("row-revoke").click();
    // No card asks: it is done, and said.
    await expect(saidSentence(page)).toHaveText("已撤掉另外 7 次登录");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(page.locator(".sheet")).toHaveCount(0);
    expect(all.filter((r) => r.startsWith("DELETE"))).toHaveLength(1);
    expect((await state(request)).counts.devices).toBe(before - 7);
    // The row is still this device's, still open, with one sign-in and nothing more to revoke.
    await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚");
    await expect(mine(page).locator(".key-row-open button")).toHaveText(["改名"]);
    await expect(page.getByTestId("row-stays")).toHaveCount(0);
    // Still signed in: the page reads again and is the same page.
    await page.reload();
    await expect(mine(page)).toHaveCount(1);
  });

  test("this device's row with no other sign-in offers only a new name", async ({ page, request }) => {
    await open(page, request, { rows: ROWS.slice(0, 2) });
    await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚");
    await mine(page).locator(".key-row-head").click();
    await expect(mine(page).locator(".key-row-open button")).toHaveText(["改名"]);
    await expect(page.getByTestId("row-revoke")).toHaveCount(0);
    await expect(page.getByTestId("row-stays")).toHaveCount(0);
  });

  test("another row is revoked at the press: one request, no card, the notice names it, and the row is gone", async ({ page, request }) => {
    await open(page, request);
    const all = sent(page);
    const before = (await state(request)).counts.devices;
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await expect(row(page, "Safari · iPhone").locator(".key-row-open button")).toHaveText(["改名", "撤掉这一行"]);
    await expect(page.getByTestId("row-stays")).toHaveCount(0);
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
    await expect(page.locator(".sheet")).toHaveCount(0);
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    await expect(names(page)).toHaveCount(5);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatch(/^DELETE \/v1\/device-groups\/dg_[0-9a-f]{32}$/);
    expect((await state(request)).counts.devices).toBe(before - 11);
  });

  test("a row that could not be revoked: the notice says the core's own sentence and asks for no button again (web#600), the row stays open, and pressing again revokes it", async ({ page, request }) => {
    await open(page, request);
    const before = (await state(request)).counts.devices;
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    // The core refuses it itself (web#585): a 500 would say nothing of the row, and the rows would be read to learn it.
    await refuseNext(request, "DELETE", "/v1/device-groups/");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(row(page, "Safari · iPhone").locator(".key-row-last")).toHaveText(/共 11 次登录$/);
    expect((await state(request)).counts.devices).toBe(before);
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
  });

  test("this device's other sign-ins could not be revoked: the notice says the core's own sentence, as for any other row (web#600); pressing again revokes them", async ({ page, request }) => {
    await open(page, request);
    const before = (await state(request)).counts.devices;
    await mine(page).locator(".key-row-head").click();
    // The core refuses it itself (web#585): a 500 would say nothing of the row, and the rows would be read to learn it.
    await refuseNext(request, "DELETE", "/v1/device-groups/");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    expect((await state(request)).counts.devices).toBe(before);
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("已撤掉另外 7 次登录");
  });

  test("one other sign-in and one row not used for long: in Chinese the sentences count them as they count any number", async ({ page, request }) => {
    await open(page, request, { mine: 1, rows: [ROWS[0], ROWS[4]] });
    await page.getByTestId("stale-revoke-open").click();
    await expect(page.getByTestId("stale-revoke").locator("h2, h3").first()).toHaveText("撤掉这 1 行很久没用的？");
    await page.getByTestId("stale-revoke").getByRole("button", { name: "先留着" }).click();
    await mine(page).locator(".key-row-head").click();
    await expect(mine(page).locator(".key-row-open button")).toHaveText(["改名", "撤掉另外 1 次登录"]);
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("已撤掉另外 1 次登录");
  });

  test("with no row at all the sentence over the rows does not speak of rows put together", async ({ page, request }) => {
    await open(page, request);
    await expect(rows(page).locator(".key-list-lead")).toHaveText("在这些浏览器里登录过你的账户。名字一样的并成一行。");
    await page.route("**/v1/device-groups", (route) => route.fulfill({ json: { groups: [] } }));
    await page.reload();
    await expect(rows(page).locator(".key-list-lead")).toHaveText("在这些浏览器里登录过你的账户。");
    await expect(rows(page).locator(".key-row")).toHaveCount(0);
    // And no card is drawn for them: under the sentence there is no frame, not even its line (web#531).
    await expect(rows(page).locator(".key-rows, .card")).toHaveCount(0);
    await expect(rows(page).locator("> *")).toHaveCount(2);
    await expect(page.getByTestId("stale-head")).toHaveCount(0);
  });

  test("renaming a row: the field has the name, selected, and takes 60 characters; nothing typed cannot be saved; saved, the row has the new name, stays open, and nothing more is said", async ({ page, request }) => {
    await open(page, request);
    const all = sent(page);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-rename-open").click();
    const field = page.getByTestId("row-rename").locator("input");
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("Safari · iPhone");
    await expect(field).toHaveAttribute("maxlength", "60");
    expect(await field.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!)).toBe("Safari · iPhone".length);
    await field.fill("   ");
    await expect(page.getByTestId("row-rename-save")).toBeDisabled();
    await field.fill("我的手机");
    await expect(page.getByTestId("row-rename").locator("button")).toHaveText(["存好", "不改了"]);
    await page.getByTestId("row-rename-save").click();
    await expect(row(page, "我的手机").locator(".key-row-last")).toHaveText(/共 11 次登录$/);
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    await expect(page.getByTestId("row-rename")).toHaveCount(0);
    await expect(row(page, "我的手机").locator(".key-row-open")).toBeVisible();
    expect(await said(page).count()).toBe(0);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatch(/^PATCH \/v1\/device-groups\//);
    // The name it has, saved again, asks nothing of the core.
    await page.getByTestId("row-rename-open").click();
    await page.getByTestId("row-rename-save").click();
    await expect(page.getByTestId("row-rename")).toHaveCount(0);
    expect(all).toHaveLength(1);
  });

  test("a row given the name of another goes into that row: one row less, with the sign-ins of both, and it is the one that is open", async ({ page, request }) => {
    await open(page, request);
    await row(page, "Chrome · Galaxy S23").locator(".key-row-head").click();
    await page.getByTestId("row-rename-open").click();
    await page.getByTestId("row-rename").locator("input").fill("Safari · iPhone");
    await page.getByTestId("row-rename-save").click();
    await expect(names(page)).toHaveCount(5);
    await expect(row(page, "Chrome · Galaxy S23")).toHaveCount(0);
    await expect(row(page, "Safari · iPhone").locator(".key-row-last")).toHaveText(/共 12 次登录$/);
    await expect(row(page, "Safari · iPhone").locator(".key-row-open")).toBeVisible();
  });

  test("a name that was not saved: the notice says it is unchanged, the field keeps what was typed, and saving again saves it", async ({ page, request }) => {
    await open(page, request);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-rename-open").click();
    await page.getByTestId("row-rename").locator("input").fill("我的手机");
    await failNext(request, "PATCH", "/v1/device-groups/");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(page.getByTestId("row-rename").locator("input")).toHaveValue("我的手机");
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    await page.getByTestId("row-rename-save").click();
    await expect(row(page, "我的手机")).toHaveCount(1);
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
  });

  test("a row whose sign-ins have run out is marked, says so when opened, and can only be revoked", async ({ page, request }) => {
    await open(page, request, { mine: 2, rows: [ROWS[0], { name: "Chrome · 旧笔记本", count: 2, used_ms: 97 * DAY, made_ms: 300 * DAY, expired: true }] });
    const gone = row(page, "Chrome · 旧笔记本");
    await expect(gone.locator('.key-chip[data-standing="expired"]')).toHaveText("已失效");
    await expect(row(page, "Safari · iPhone").locator(".key-chip")).toHaveCount(0);
    await gone.locator(".key-row-head").click();
    await expect(page.getByTestId("row-say")).toHaveText("很久没用，这次登录已经失效。再用要重新登录。");
    await expect(gone.locator(".key-row-open button")).toHaveText(["撤掉这一行"]);
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Chrome · 旧笔记本」");
    await expect(gone).toHaveCount(0);
  });

  test("revoking everything not used for long is asked first: which rows, how many sign-ins, when each was last used; keeping them sends nothing", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
    // is of this year, does not change with the night the case runs in.
    await resetJustAfterNoon(request, page);
    await open(page, request);
    const all = sent(page);
    await page.getByTestId("stale-revoke-open").click();
    const card = page.getByTestId("stale-revoke");
    await expect(card.locator("h2, h3").first()).toHaveText("撤掉这 3 行很久没用的？");
    await expect(card.locator(".key-sheet-words")).toHaveText(["一共 48 次登录，都已经 30 天以上没用过：", "撤掉后，这些地方要重新登录才能用。你现在这台设备、你的钥匙和助手都不受影响。"]);
    await expect(page.getByTestId("stale-which").locator("li span")).toHaveText(["Firefox · Mac", "Edge · Windows", "Safari · iPad"]);
    await expect(page.getByTestId("stale-which").locator("li small")).toHaveText([/^\d+月\d+日 · 共 41 次登录$/, /^\d+月\d+日 · 共 6 次登录$/, /^\d+月\d+日$/]);
    await expect(card.locator(".key-acts button")).toHaveText(["先留着", "都撤掉"]);
    await card.getByRole("button", { name: "先留着" }).click();
    await expect(card).toHaveCount(0);
    await expect(names(page)).toHaveCount(6);
    expect(all).toHaveLength(0);
  });

  test("all of them revoked: one request that names exactly the rows not used for long, the notice says how many sign-ins went, the group is gone and the rows in use are not touched", async ({ page, request }) => {
    const { ids } = await open(page, request);
    const all = sent(page);
    const before = (await state(request)).counts.devices;
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉 48 次很久没用的登录");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(page.getByTestId("stale-revoke")).toHaveCount(0);
    await expect(page.getByTestId("stale-head")).toHaveCount(0);
    await expect(names(page)).toHaveCount(3);
    await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚 · 共 8 次登录");
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    expect(all).toEqual(["POST /v1/device-groups/stale/revoke"]);
    const now = await state(request);
    expect(now.stale_revokes).toHaveLength(1);
    expect([...now.stale_revokes[0]].sort()).toEqual(ids.slice(2).sort());
    expect(now.counts.devices).toBe(before - 48);
    // The sentence over the rows is the same with the group gone.
    await expect(rows(page).locator(".key-list-lead")).toHaveText("在这些浏览器里登录过你的账户。名字一样的并成一行。");
  });

  test("the notice says how many the core revoked, not how many the page counted: a row used in the meantime is passed over by the core", async ({ page, request }) => {
    await open(page, request);
    await page.route("**/v1/device-groups/stale/revoke", (route) => route.fulfill({ json: { revoked: 7, groups: 2 } }));
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉 7 次很久没用的登录");
  });

  test("they could not be revoked: the card stays, shakes its head and says the sign-ins still work; pressing again revokes them", async ({ page, request }) => {
    await open(page, request);
    await page.getByTestId("stale-revoke-open").click();
    await refuseNext(request, "POST", "/v1/device-groups/stale/revoke");
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("没撤成，这些登录现在还有效。再点一次。");
    // In red after a "!", as a notice says what went wrong (web#531).
    await saidAsWrong(page, "stale-revoke-failed");
    await expect(page.getByTestId("stale-revoke")).toHaveAttribute("data-shaken", "1");
    expect(await said(page).count()).toBe(0);
    await expect(rows(page).locator(".key-row[data-stale]")).toHaveCount(3);
    await page.getByTestId("stale-revoke-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉 48 次很久没用的登录");
    await expect(rows(page).locator(".key-row[data-stale]")).toHaveCount(0);
  });

  test("the rows could not be read: the part says so in the app's sentence, and the keys above are there all the same", async ({ page }) => {
    await page.route("**/v1/device-groups", (route) => route.fulfill({ status: 500, json: { error: { code: "server_error", message: "" } } }));
    await signIn(page, "/assistants/devices");
    await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
    await expect(rows(page).locator('[role="alert"]')).toHaveText("出错了，请稍后再试。");
    await expect(rows(page).locator(".key-row")).toHaveCount(0);
  });

  test("in English", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
    // is of this year, does not change with the night the case runs in.
    await resetJustAfterNoon(request, page, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await open(page, request);
    await expect(rows(page).locator("h2")).toHaveText("Signed-in devices");
    await expect(rows(page).locator(".key-list-lead")).toHaveText("Browsers where you’ve signed in to your account. Ones with the same name are shown as one row.");
    await expect(mine(page).locator(".key-chip[data-here]")).toHaveText("This device");
    await expect(mine(page).locator(".key-row-last")).toHaveText("Last used: just now · 8 sign-ins");
    await expect(page.getByTestId("stale-head")).toContainText("Not used in a while (30+ days)");
    await expect(page.getByTestId("stale-head").locator("button")).toHaveText("Sign out all of these");
    await expect(row(page, "Firefox · Mac").locator(".key-row-last")).toHaveText(/^Last used: \d+ \w+ · 41 sign-ins$/);
    await mine(page).locator(".key-row-head").click();
    await expect(mine(page).locator(".key-facts span")).toHaveText([/^First signed in: \d+ \w+$/, "Sign-ins with the same name are shown as this row"]);
    await expect(mine(page).locator(".key-row-open button")).toHaveText(["Rename", "Sign out the other 7"]);
    await expect(page.getByTestId("row-stays")).toHaveText("The one you’re using now stays signed in.");
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await expect(row(page, "Safari · iPhone").locator(".key-row-open button")).toHaveText(["Rename", "Sign out this row"]);
    await page.getByTestId("stale-revoke-open").click();
    const card = page.getByTestId("stale-revoke");
    await expect(card.locator("h2, h3").first()).toHaveText("Sign out these 3 rows?");
    await expect(card.locator(".key-sheet-words")).toHaveText(["48 sign-ins in total, none used in over 30 days:", "These will need to sign in again. This device, your keys and your assistants are not affected."]);
    await expect(card.locator(".key-acts button")).toHaveText(["Keep them", "Sign out all"]);
    await refuseNext(request, "POST", "/v1/device-groups/stale/revoke");
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("That didn’t go through. These sign-ins still work. Try again.");
    await page.getByTestId("stale-revoke-do").click();
    await expect(saidSentence(page)).toHaveText("Signed out 48 unused sign-ins");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("Signed out “Safari · iPhone”");
    await mine(page).locator(".key-row-head").click();
    await failNext(request, "DELETE", "/v1/device-groups/");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("That didn’t go through. The other 7 are still signed in. Try again.");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("Signed out the other 7");
  });

  test("in English, one row of several sign-ins: the row is \"it\", its sign-ins are counted", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await open(page, request, { mine: 1, rows: [ROWS[0], ROWS[2]] });
    await page.getByTestId("stale-revoke-open").click();
    const card = page.getByTestId("stale-revoke");
    await expect(card.locator("h2, h3").first()).toHaveText("Sign out this row?");
    await expect(card.locator(".key-sheet-words")).toHaveText(["41 sign-ins in total, none used in over 30 days:", "It will need to sign in again. This device, your keys and your assistants are not affected."]);
    await expect(card.locator(".key-acts button")).toHaveText(["Keep it", "Sign out"]);
  });

  test("one row not used for long, in Chinese: the card's words are those of several, which hold for one", async ({ page, request }) => {
    await open(page, request, { mine: 1, rows: [ROWS[0], ROWS[4]] });
    await page.getByTestId("stale-revoke-open").click();
    const card = page.getByTestId("stale-revoke");
    await expect(card.locator(".key-sheet-words")).toHaveText(["一共 1 次登录，都已经 30 天以上没用过：", "撤掉后，这些地方要重新登录才能用。你现在这台设备、你的钥匙和助手都不受影响。"]);
    await expect(card.locator(".key-acts button")).toHaveText(["先留着", "都撤掉"]);
    await card.getByRole("button", { name: "先留着" }).click();
    await mine(page).locator(".key-row-head").click();
    await failNext(request, "DELETE", "/v1/device-groups/");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("没撤成，另外那 1 次登录现在还有效。再点一次。");
  });

  test("in English, of one: this row, the other one; and a row that could not be signed out", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await open(page, request, { mine: 1, rows: [ROWS[0], ROWS[4]] });
    await page.getByTestId("stale-revoke-open").click();
    const card = page.getByTestId("stale-revoke");
    await expect(card.locator("h2, h3").first()).toHaveText("Sign out this row?");
    // One row, one sign-in: nothing in it is said of several (web#531).
    await expect(card.locator(".key-sheet-words")).toHaveText(["1 sign-in, not used in over 30 days:", "It will need to sign in again. This device, your keys and your assistants are not affected."]);
    await expect(card.locator(".key-acts button")).toHaveText(["Keep it", "Sign out"]);
    await card.getByRole("button", { name: "Keep it" }).click();
    await mine(page).locator(".key-row-head").click();
    await expect(mine(page).locator(".key-row-open button")).toHaveText(["Rename", "Sign out the other one"]);
    await failNext(request, "DELETE", "/v1/device-groups/");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("That didn’t go through. The other one is still signed in. Try again.");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("Signed out the other one");
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await failNext(request, "DELETE", "/v1/device-groups/");
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("That didn’t go through. This row is still signed in. Press “Sign out this row” again.");
    await page.route("**/v1/device-groups", (route) => route.fulfill({ json: { groups: [] } }));
    await page.reload();
    await expect(rows(page).locator(".key-list-lead")).toHaveText("Browsers where you’ve signed in to your account.");
  });
});

test.describe("assistants connected earlier", () => {
  test("the assistants connected the old way, each with how it stands and when it last came: three are shown and the rest is folded; the built-in one and a key's are not among them", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
    // is of this year, does not change with the night the case runs in.
    await resetJustAfterNoon(request, page);
    await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true }, keys: [{ name: "书房电脑上的助手", kind: "analyzer", made_ms: HOUR }] } });
    await open(page, request);
    await expect(earlier(page).locator("h2")).toHaveText("以前接上的助手");
    await expect(earlier(page).locator(".key-list-lead")).toHaveText("这些是用老办法接上的，照常能用，我们不会替你删。以后新接助手，用上面的钥匙更省心。");
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude", "ChatGPT", "my-test-agent"]);
    await expect(earlier(page).locator(".key-row .key-chip")).toHaveText(["在用", "现在没连着，还能自己回来", "已经连不上了"]);
    await expect(old(page, "Claude").locator(".key-row-last")).toHaveText("上次见到：20 分钟前");
    await expect(old(page, "ChatGPT").locator(".key-row-last")).toHaveText(/^上次见到：\d+月\d+日$/);
    await expect(earlier(page).locator(".key-row button")).toHaveText(["撤掉", "撤掉", "撤掉"]);
    await expect(page.getByTestId("earlier-more")).toHaveText("还有 9 个");
    await page.getByTestId("earlier-more").click();
    await expect(earlier(page).locator(".key-row")).toHaveCount(12);
    await expect(page.getByTestId("earlier-more")).toHaveCount(0);
    await expect(earlier(page)).not.toContainText("内置助手");
    await expect(earlier(page)).not.toContainText("书房电脑上的助手");
    // The key's assistant is with the keys.
    await expect(page.getByTestId("keys-list")).toContainText("书房电脑上的助手");
  });

  test("with three or fewer nothing is folded, and with none the part is not there", async ({ page, request }) => {
    await open(page, request, { old: OLD.slice(0, 3) });
    await expect(earlier(page).locator(".key-row")).toHaveCount(3);
    await expect(page.getByTestId("earlier-more")).toHaveCount(0);
    await put(page, request, { old: [] });
    await expect(rows(page)).toBeVisible();
    await expect(earlier(page)).toHaveCount(0);
  });

  test("an assistant that never came says so under its name, and its row is as tall as the others; several connections of one that never came say so before their number", async ({ page, request }) => {
    await open(page, request, { old: [OLD[2], { name: "从没来过的助手", status: "ended", seen_ms: null, runs_at: "new.example.com" }, { name: "确实来过的助手", status: "ended", seen_ms: 3 * DAY, runs_at: "came.example.com" }, { name: "本机没来过的", status: "ended", seen_ms: null, runs_at: "localhost:50250" }, { name: "本机没来过的", status: "ended", seen_ms: null, runs_at: "localhost:50251" }] });
    await page.getByTestId("earlier-more").click();
    await expect(old(page, "从没来过的助手").locator(".key-chip")).toHaveText("已经连不上了");
    await expect(old(page, "从没来过的助手").locator(".key-row-last")).toHaveText("还没来过");
    await expect(old(page, "本机没来过的").locator(".key-row-last")).toHaveText("还没来过 · 共 2 次接入");
    // The row under it came once and stands the same way: the two are as tall as each other.
    const tall = (name: string) => old(page, name).evaluate((el) => el.getBoundingClientRect().height);
    expect(await tall("从没来过的助手")).toBe(await tall("确实来过的助手"));
  });

  test("removing one is asked first; keeping it sends nothing; removed, the notice names it, it is gone, and one that was folded takes its place", async ({ page, request }) => {
    const { assistants } = await open(page, request);
    const all = sent(page);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    const card = page.getByTestId("earlier-remove");
    await expect(card.locator("h2, h3").first()).toHaveText("撤掉「my-test-agent」？");
    await expect(card.locator(".key-sheet-words")).toHaveText(["撤掉之后它就连不上了。以后要再接，建一把钥匙给它。"]);
    await expect(card.locator(".key-acts button")).toHaveText(["先留着", "撤掉"]);
    await card.getByRole("button", { name: "先留着" }).click();
    await expect(card).toHaveCount(0);
    expect(all).toHaveLength(0);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(card).toHaveCount(0);
    expect(all).toEqual([`DELETE /v1/assistants/${assistants[2]}`]);
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude", "ChatGPT", "试过的助手 1"]);
    await expect(page.getByTestId("earlier-more")).toHaveText("还有 8 个");
  });

  test("one that could not be removed: the card stays, shakes its head and says it can still connect and which button to press again; it is still listed, and pressing again removes it", async ({ page, request }) => {
    await open(page, request);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await failNext(request, "DELETE", "/v1/assistants/");
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
    await saidAsWrong(page, "earlier-remove-failed");
    await expect(page.getByTestId("earlier-remove")).toHaveAttribute("data-shaken", "1");
    expect(await said(page).count()).toBe(0);
    await expect(old(page, "my-test-agent")).toHaveCount(1);
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
    await expect(old(page, "my-test-agent")).toHaveCount(0);
  });

  const LOCAL = [
    { name: "Claude Code", status: "ended", seen_ms: 9 * DAY, runs_at: "localhost:50250" },
    { name: "Claude Code", status: "in_use", seen_ms: 20 * MIN, runs_at: "127.0.0.1:61012" },
    { name: "Claude Code", status: "renewal_only", seen_ms: 3 * DAY, runs_at: "localhost:49911" },
    { name: "Claude Code", status: "ended", seen_ms: 6 * DAY, runs_at: "code.example.com" },
    { name: "另一个本机助手", status: "renewal_only", seen_ms: 2 * DAY, runs_at: "localhost:50001" },
  ];

  test("one assistant connected several times from this machine is one row: how many connections, the latest time one came and the best of their states; the same name somewhere else is a row of its own", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
    // is of this year, does not change with the night the case runs in.
    await resetJustAfterNoon(request, page);
    await open(page, request, { old: LOCAL });
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude Code", "Claude Code", "另一个本机助手"]);
    const merged = old(page, "Claude Code").first();
    await expect(merged.locator(".key-row-last")).toHaveText("最后一次：20 分钟前 · 共 3 次接入");
    await expect(merged.locator(".key-chip")).toHaveText("在用");
    const other = old(page, "Claude Code").nth(1);
    await expect(other.locator(".key-row-last")).toHaveText(/^上次见到：\d+月\d+日$/);
    await expect(other.locator(".key-chip")).toHaveText("已经连不上了");
    await expect(old(page, "另一个本机助手").locator(".key-row-last")).toHaveText(/^上次见到：/);
  });

  test("removing that row removes each connection, one request each, and nothing else", async ({ page, request }) => {
    const { assistants } = await open(page, request, { old: LOCAL });
    const all = sent(page);
    const before = (await state(request)).counts.assistants;
    await old(page, "Claude Code").first().getByTestId("earlier-remove-open").click();
    await expect(page.getByTestId("earlier-remove").locator("h2, h3").first()).toHaveText("撤掉「Claude Code」？");
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Claude Code」");
    expect(all).toEqual(assistants.slice(0, 3).map((id) => `DELETE /v1/assistants/${id}`));
    expect((await state(request)).counts.assistants).toBe(before - 3);
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude Code", "另一个本机助手"]);
    await expect(old(page, "Claude Code").locator(".key-row-last")).toHaveText(/^上次见到：/);
  });

  test("one of its connections could not be removed: the others are, the card stays and says how many went and how many are left, the row keeps what is left; pressing again removes that too", async ({ page, request }) => {
    await open(page, request, { old: LOCAL });
    const all = sent(page);
    const before = (await state(request)).counts.assistants;
    await old(page, "Claude Code").first().getByTestId("earlier-remove-open").click();
    await refuseNext(request, "DELETE", "/v1/assistants/");
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("撤掉了 2 次，还有 1 次没撤成，它现在还连得上。再点一次「撤掉」。");
    await expect(page.getByTestId("earlier-remove")).toHaveAttribute("data-shaken", "1");
    expect(await said(page).count()).toBe(0);
    expect(all).toHaveLength(3);
    expect((await state(request)).counts.assistants).toBe(before - 2);
    // What is left is the first connection, which is no longer connected: the row says what that one says.
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude Code", "Claude Code", "另一个本机助手"]);
    await expect(old(page, "Claude Code").first().locator(".key-chip")).toHaveText("已经连不上了");
    await expect(old(page, "Claude Code").first().locator(".key-row-last")).toHaveText(/^上次见到：/);
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Claude Code」");
    expect(all).toHaveLength(4);
    expect((await state(request)).counts.assistants).toBe(before - 3);
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude Code", "另一个本机助手"]);
  });

  test("its first connection is removed and the two after it are not: the card stays with the row that is left and says one went and two are left; none of the three removed, it says what is said of one", async ({ page, request }) => {
    const { assistants } = await open(page, request, { old: LOCAL });
    const before = (await state(request)).counts.assistants;
    // The core refuses the second and the third, as often as they are asked for.
    let refuse = true;
    await page.route(/\/v1\/assistants\/[^/]+$/, (route) => {
      const stays = refuse && route.request().method() === "DELETE" && assistants.slice(1, 3).some((id) => route.request().url().endsWith(`/${id}`));
      return stays ? route.fulfill({ status: 500, json: { error: { code: "server_error", message: "" } } }) : route.fallback();
    });
    await old(page, "Claude Code").first().getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("撤掉了 1 次，还有 2 次没撤成，它现在还连得上。再点一次「撤掉」。");
    await expect(page.getByTestId("earlier-remove")).toHaveAttribute("data-shaken", "1");
    expect((await state(request)).counts.assistants).toBe(before - 1);
    await expect(old(page, "Claude Code").first().locator(".key-row-last")).toHaveText("最后一次：20 分钟前 · 共 2 次接入");
    // Pressed again with nothing changed: none of the two goes, and that is said as it is of one.
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove")).toHaveAttribute("data-shaken", "2");
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
    await saidAsWrong(page, "earlier-remove-failed");
    expect((await state(request)).counts.assistants).toBe(before - 1);
    refuse = false;
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Claude Code」");
    expect((await state(request)).counts.assistants).toBe(before - 3);
    await expect(earlier(page).locator(".key-row .key-row-name > b")).toHaveText(["Claude Code", "另一个本机助手"]);
  });

  test("a removal that was carried out though its answer never came is told by what the core lists: the row is gone and it is said to be removed", async ({ page, request }) => {
    const { assistants } = await open(page, request);
    // The request reaches the core and its answer is lost on the way back.
    await page.route(`**/v1/assistants/${assistants[2]}`, async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      await route.fetch();
      await route.abort();
    });
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
    await expect(old(page, "my-test-agent")).toHaveCount(0);
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await open(page, request, { old: [...OLD.slice(0, 5), ...LOCAL.slice(0, 2)] });
    await expect(earlier(page).locator("h2")).toHaveText("Assistants connected earlier");
    await expect(earlier(page).locator(".key-list-lead")).toHaveText("These were connected the old way and still work. We won’t remove them for you. For new assistants, the keys above are less trouble.");
    await expect(earlier(page).locator(".key-row .key-chip")).toHaveText(["In use", "Not connected right now, but can reconnect on its own", "No longer connected"]);
    await expect(old(page, "Claude").locator(".key-row-last")).toHaveText("Last seen: 20 min ago");
    await expect(page.getByTestId("earlier-more")).toHaveText("3 more");
    await page.getByTestId("earlier-more").click();
    await expect(old(page, "Claude Code").locator(".key-row-last")).toHaveText("Last seen: 20 min ago · 2 connections");
    await old(page, "my-test-agent").getByRole("button", { name: "Remove" }).click();
    const card = page.getByTestId("earlier-remove");
    await expect(card.locator("h2, h3").first()).toHaveText("Remove “my-test-agent”?");
    await expect(card.locator(".key-sheet-words")).toHaveText(["It will stop working. To connect it again later, create a key for it."]);
    await expect(card.locator(".key-acts button")).toHaveText(["Keep it", "Remove"]);
    await failNext(request, "DELETE", "/v1/assistants/");
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("That didn’t go through. It can still connect. Press “Remove” again.");
    await page.getByTestId("earlier-remove-do").click();
    await expect(saidSentence(page)).toHaveText("Removed “my-test-agent”");
  });

  test("in English: one that never came, and a row of several with some left", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await open(page, request, { old: [...LOCAL.slice(0, 3), { name: "never-came", status: "ended", seen_ms: null, runs_at: "new.example.com" }, { name: "never-came-here", status: "ended", seen_ms: null, runs_at: "localhost:50250" }, { name: "never-came-here", status: "ended", seen_ms: null, runs_at: "localhost:50251" }] });
    await expect(old(page, "never-came").locator(".key-row-last")).toHaveText("Not seen yet");
    await expect(old(page, "never-came-here").locator(".key-row-last")).toHaveText("Not seen yet · 2 connections");
    await old(page, "Claude Code").getByTestId("earlier-remove-open").click();
    await refuseNext(request, "DELETE", "/v1/assistants/");
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("2 removed, 1 still left, so it can still connect. Press “Remove” again.");
  });
});

// web#572. A one-line field keeps a pasted tab, and the core (v1.37.3) refuses a name with a control character in it.
// The page holds such a name back by the core's rule and says the core's sentence at once; a name the core refuses in
// words of its own is said in those words. `insertText` puts the text in as one input, as a paste does.
test.describe("a row's name the core would refuse", () => {
  const UNUSABLE = "名字里有不能用的字，可能是看不见的。把名字重新打一遍再试。";
  const UNUSABLE_EN = "That name has a character that can’t be used. It may be invisible. Type the name again.";
  async function rename(page: Page, name: string, to: string) {
    await row(page, name).locator(".key-row-head").click();
    await page.getByTestId("row-rename-open").click();
    const field = page.getByTestId("row-rename").locator("input");
    await field.fill("");
    await page.keyboard.insertText(to);
    return field;
  }
  /** The core's answer to the next request to rename a row, put in its place: the core is not asked. */
  const answer = (page: Page, status: number, body: string, type = "application/json") =>
    page.route(/\/v1\/device-groups\/[^/]+$/, (route) => (route.request().method() === "PATCH" ? route.fulfill({ status, contentType: type, body }) : route.fallback()));

  test("a name with a tab in it is not sent: the sentence is said at once, the field keeps what was put in, the row keeps its name; typed again, the sentence goes and the name is saved", async ({ page, request }) => {
    await open(page, request);
    const all = sent(page);
    const field = await rename(page, "Safari · iPhone", "我的\t手机");
    // The tab is in the field: this is a name that can be put in.
    await expect(field).toHaveValue("我的\t手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText(UNUSABLE);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(field).toHaveValue("我的\t手机");
    await expect(page.getByTestId("row-rename-save")).toBeEnabled();
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    // Pressed again: said again, still nothing sent.
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText(UNUSABLE);
    expect(all).toEqual([]);
    await field.fill("我的手机");
    await expect(said(page)).toHaveCount(0);
    await page.getByTestId("row-rename-save").click();
    await expect(row(page, "我的手机")).toHaveCount(1);
    expect(await said(page).count()).toBe(0);
    expect(all).toHaveLength(1);
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await open(page, request);
    const all = sent(page);
    await rename(page, "Safari · iPhone", "my\tphone");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText(UNUSABLE_EN);
    expect(all).toEqual([]);
  });

  test("a tab at an end of the name is taken off with the blanks, as the core does, and the name is sent", async ({ page, request }) => {
    await open(page, request);
    await rename(page, "Safari · iPhone", "\t我的手机 \t");
    const asked = page.waitForRequest((r) => r.method() === "PATCH" && /\/v1\/device-groups\//.test(r.url()));
    await page.getByTestId("row-rename-save").click();
    expect((await asked).postDataJSON()).toEqual({ name: "我的手机" });
    await expect(row(page, "我的手机")).toHaveCount(1);
    expect(await said(page).count()).toBe(0);
  });

  test("another control character (U+0085) is held back the same way", async ({ page, request }) => {
    await open(page, request);
    const all = sent(page);
    await rename(page, "Safari · iPhone", "我的\u0085手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText(UNUSABLE);
    expect(all).toEqual([]);
  });

  test("the core refuses a name the page let through, in a sentence of its own: that sentence is said, not the page's", async ({ page, request }) => {
    await open(page, request);
    await answer(page, 400, JSON.stringify({ error: { code: "bad_request", message: UNUSABLE } }));
    const field = await rename(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText(UNUSABLE);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(field).toHaveValue("我的手机");
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    // Whatever the core's sentence is: it is shown as it came.
    await page.unroute(/\/v1\/device-groups\/[^/]+$/);
    await answer(page, 409, JSON.stringify({ error: { code: "conflict", message: "这个名字现在用不了，换一个再试。" } }));
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText("这个名字现在用不了，换一个再试。");
  });

  test("a 4xx with no sentence to show (a gateway's page, or the core's with only its code) is said in the page's own sentence, as before", async ({ page, request }) => {
    await open(page, request);
    await answer(page, 400, "<h1>Bad Request</h1>", "text/html");
    await rename(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
    await page.unroute(/\/v1\/device-groups\/[^/]+$/);
    await answer(page, 400, JSON.stringify({ error: { code: "bad_request", message: "bad_request" } }));
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
  });

  test("no answer at all (the connection is cut) is said in the page's own sentence, as before", async ({ page, request }) => {
    await open(page, request);
    await page.route(/\/v1\/device-groups\/[^/]+$/, (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
    await rename(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
  });

  test("a 5xx that carries a sentence is still said in the page's own sentence", async ({ page, request }) => {
    await open(page, request);
    await answer(page, 503, JSON.stringify({ error: { code: "server_error", message: "服务器出了点问题。" } }));
    await rename(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
  });
});

// web#597, as web#600 has it: the core itself refusing to revoke a row, or this device's other sign-ins, is a
// refusal, and the core's to say. The notice says the core's own sentence, in the language of the page, where it said
// "not revoked, press again" in words of the page; of this device's row as of any other. Where the core's answer has
// no sentence that can be said, it is the system's. The rows are not read for it: the core said what it did. A 500
// says nothing of the row: then the rows are read, and what they show is said (web#585).
test.describe("the core itself refuses to revoke (web#597)", () => {
  const WORDS = {
    zh: { cores: "这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。", system: "出错了，请稍后再试。", last: "上次：刚刚 · 共 8 次登录" },
    en: { cores: "This device isn’t allowed to do that. Try again on a device with Manage permission.", system: "Something went wrong. Try again later.", last: "Last used: just now · 8 sign-ins" },
  };
  /** How often the rows were read from here on. */
  function rowsRead(page: Page) {
    const seen = { n: 0 };
    page.on("request", (r) => void (r.method() === "GET" && /\/v1\/device-groups$/.test(new URL(r.url()).pathname) && seen.n++));
    return seen;
  }
  /** What the page had to send by now has been sent: a request of the case's own went out after it and came back. */
  const settled = (page: Page) => page.evaluate(() => fetch("/v1/meta").then((r) => r.status));
  /** Said as what went wrong is said here: in the notice, red, whole, and staying until it is pressed away. */
  async function wrongSaid(page: Page, words: string) {
    await expect(saidSentence(page)).toHaveText(words);
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(said(page)).toHaveClass(/\bwhole\b/);
  }
  async function openIn(page: Page, request: APIRequestContext, lang: "zh" | "en") {
    if (lang === "en") {
      await reset(request, { account_lang: "en" });
      await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    }
    await open(page, request);
  }

  for (const lang of ["zh", "en"] as const) {
    test(`a row the core itself refuses to revoke, in ${lang}: the notice says the core's own sentence, with nothing before it and no button to press again; one request, the rows read 0 times, and the row stays as it was (web#600)`, async ({ page, request }) => {
      await openIn(page, request, lang);
      const all = sent(page);
      const before = (await state(request)).counts.devices;
      await row(page, "Safari · iPhone").locator(".key-row-head").click();
      await refuseNext(request, "DELETE", "/v1/device-groups/");
      const read = rowsRead(page);
      await page.getByTestId("row-revoke").click();
      await wrongSaid(page, WORDS[lang].cores);
      await expect(row(page, "Safari · iPhone")).toHaveAttribute("data-open", "");
      await expect(names(page)).toHaveCount(6);
      await expect(page.getByTestId("row-revoke")).toBeEnabled();
      expect(await settled(page)).toBe(200);
      expect(all).toHaveLength(1);
      expect(all[0]).toMatch(/^DELETE \/v1\/device-groups\/dg_[0-9a-f]{32}$/);
      expect(read.n).toBe(0);
      expect((await state(request)).counts.devices).toBe(before);
    });

    test(`this device's other sign-ins the core itself refuses to revoke, in ${lang}: the notice says the core's own sentence, as for any other row; one request, the rows read 0 times, and the row says its 8 sign-ins (web#600)`, async ({ page, request }) => {
      await openIn(page, request, lang);
      const all = sent(page);
      const before = (await state(request)).counts.devices;
      await mine(page).locator(".key-row-head").click();
      await refuseNext(request, "DELETE", "/v1/device-groups/");
      const read = rowsRead(page);
      await page.getByTestId("row-revoke").click();
      await wrongSaid(page, WORDS[lang].cores);
      await expect(mine(page).locator(".key-row-last")).toHaveText(WORDS[lang].last);
      await expect(page.getByTestId("row-revoke")).toBeEnabled();
      expect(await settled(page)).toBe(200);
      expect(all).toHaveLength(1);
      expect(all[0]).toMatch(/^DELETE \/v1\/device-groups\/dg_[0-9a-f]{32}$/);
      expect(read.n).toBe(0);
      expect((await state(request)).counts.devices).toBe(before);
    });

    test(`a refusal of the core's that has no sentence to say, in ${lang}: of a row and of this device's other sign-ins the notice says the system's sentence, and the rows are read 0 times (web#600)`, async ({ page, request }) => {
      await openIn(page, request, lang);
      const before = (await state(request)).counts.devices;
      // Answered here in the core's place: its own JSON 4xx with the code alone, then with a sentence that is only the code again.
      const bodies = [{ error: { code: "forbidden" } }, { error: { code: "forbidden", message: "forbidden" } }];
      let asked = 0;
      await page.route(/\/v1\/device-groups\/dg_[^/]+$/, (route) =>
        route.request().method() !== "DELETE" ? route.fallback() : route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify(bodies[asked++ % 2]) }),
      );
      const read = rowsRead(page);
      await row(page, "Safari · iPhone").locator(".key-row-head").click();
      await page.getByTestId("row-revoke").click();
      await wrongSaid(page, WORDS[lang].system);
      await said(page).click();
      await expect(said(page)).toHaveCount(0);
      await mine(page).locator(".key-row-head").click();
      await page.getByTestId("row-revoke").click();
      await wrongSaid(page, WORDS[lang].system);
      expect(await settled(page)).toBe(200);
      expect(asked).toBe(2);
      expect(read.n).toBe(0);
      expect((await state(request)).counts.devices).toBe(before);
    });
  }
});

// web#630: this device's row has no button that revokes it, because revoking the sign-in this page uses is signing
// out. Opened, under "Rename", the row says where that is done, word for word, and the word for Account leads there.
// Only this row says it.
const WHERE = {
  zh: { all: "要撤掉这台设备，到「账户」里点「退出」。", link: "账户", stays: "你正在用的这一次会留着。", out: "退出" },
  en: { all: "To revoke this device, sign out under Account.", link: "Account", stays: "The one you’re using now stays signed in.", out: "Sign out" },
};
for (const lang of ["zh", "en"] as const) {
  const openIn = async (page: Page, request: APIRequestContext, body?: Record<string, unknown>) => {
    if (lang === "en") {
      await reset(request, { account_lang: "en" });
      await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    }
    await (body ? open(page, request, body) : open(page, request));
  };

  test(`this device's row, opened, says where it is revoked, in ${lang}: one sentence under Rename, word for word, with other sign-ins and with none; the word for Account leads to Account, where Sign out is; no button more`, async ({ page, request }) => {
    await openIn(page, request);
    await mine(page).locator(".key-row-head").click();
    const opened = mine(page).locator(".key-row-open");
    const where = opened.getByTestId("row-revoke-where");
    await expect(where).toHaveText(WHERE[lang].all);
    await expect(opened.locator("button")).toHaveCount(2);
    // Under the buttons, and under the line about the sign-in that stays.
    await expect(opened.locator(".key-never")).toHaveText([WHERE[lang].stays, WHERE[lang].all]);
    const [acts, line] = await Promise.all([opened.locator(".key-acts").boundingBox(), where.boundingBox()]);
    expect(line!.y).toBeGreaterThanOrEqual(acts!.y + acts!.height);
    // The other sign-ins revoked: with this one alone the row has "Rename" and the sentence, nothing else.
    await page.getByTestId("row-revoke").click();
    await expect(opened.locator("button")).toHaveCount(1);
    await expect(opened.locator(".key-never")).toHaveText([WHERE[lang].all]);
    const go = where.getByTestId("row-revoke-where-go");
    await expect(go).toHaveText(WHERE[lang].link);
    await expect(where.locator("a, button")).toHaveCount(1);
    await go.click();
    await expect(page).toHaveURL(/\/assistants\/account$/);
    await expect(page.getByRole("button", { name: WHERE[lang].out, exact: true })).toBeVisible();
  });

  test(`a row of another device, opened, does not say where this device is revoked, in ${lang}: the sentence is under this device's row alone`, async ({ page, request }) => {
    await openIn(page, request);
    for (const name of ["Safari · iPhone", "Chrome · Galaxy S23"]) {
      await row(page, name).locator(".key-row-head").click();
      await expect(row(page, name).locator(".key-row-open .key-acts")).toBeVisible();
      await expect(page.getByTestId("row-revoke-where")).toHaveCount(0);
    }
    await mine(page).locator(".key-row-head").click();
    await expect(page.getByTestId("row-revoke-where")).toHaveCount(1);
  });
}
