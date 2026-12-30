// "Settings › Devices", under the keys (web#574): a request that changes something and gets no answer is given ten
// seconds, then taken back, and the list is read once to learn what became of it. What is held here, for the
// signed-in devices (a row revoked, a row renamed, the rows not used for long revoked together) and for the
// assistants connected earlier (one removed): what the page says when the list shows the change, when it shows that
// there was none or only a part of it, and when the list cannot be read either; and that nothing is sent a second
// time by itself.
//
// No case sits the ten seconds out: the request is held by the case (`page.route`, gone with the page), and the
// page's clock is the case's to move. Nothing is asked of the fake core that outlasts a case. Every name is made up.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, saidSentence, signIn, state } from "./helpers";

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
];
/** One assistant connected three times from this machine: one row. */
const LOCAL = [
  { name: "Claude Code", status: "ended", seen_ms: 9 * DAY, runs_at: "localhost:50250" },
  { name: "Claude Code", status: "in_use", seen_ms: 20 * MIN, runs_at: "127.0.0.1:61012" },
  { name: "Claude Code", status: "renewal_only", seen_ms: 3 * DAY, runs_at: "localhost:49911" },
];

const rows = (page: Page) => page.getByTestId("device-rows");
const row = (page: Page, name: string) => rows(page).locator(".key-row", { has: page.locator(".key-row-name > b", { hasText: new RegExp(`^${name}$`) }) });
const mine = (page: Page) => rows(page).locator(".key-row", { has: page.locator(".key-chip[data-here]") });
const names = (page: Page) => rows(page).locator(".key-row .key-row-name > b");
const earlier = (page: Page) => page.getByTestId("earlier");
const old = (page: Page, name: string) => earlier(page).locator(".key-row", { has: page.locator(".key-row-name > b", { hasText: new RegExp(`^${name}$`) }) });
const said = (page: Page) => page.getByTestId("said");

/** Signs in, puts the rows there as this device sees them, reads the page again, and takes the page's clock. The ids of the rows and of the assistants. */
async function open(page: Page, request: APIRequestContext, body: Record<string, unknown> = { mine: 7, rows: ROWS, old: OLD }, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, "/assistants/devices");
  const res = await request.post("/__test/devices", { data: body, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await expect(rows(page).locator(".key-row").first()).toBeVisible();
  await page.clock.install();
  return (await res.json()) as { ids: string[]; assistants: string[] };
}

// The addresses: one row, the rows, the rows not used for long revoked together, one assistant, the assistants.
const ROW = /\/v1\/device-groups\/dg_[^/]+$/;
const LIST = /\/v1\/device-groups$/;
const STALE = /\/v1\/device-groups\/stale\/revoke$/;
const ASSISTANT = /\/v1\/assistants\/[^/]+$/;
const ASSISTANTS = /\/v1\/assistants$/;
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
/** What is read at `at` cannot be read: no answer at once, or a 200 that is not a list. */
const unread = (page: Page, at: RegExp, how: "cut" | "not a list" = "cut") =>
  page.route(at, (route) => (route.request().method() !== "GET" ? route.fallback() : how === "cut" ? route.abort() : route.fulfill({ status: 200, contentType: "application/json", body: "{}" })));
/** How often `at` was read from here on. */
function reads(page: Page, at: RegExp) {
  const seen = { n: 0 };
  page.on("request", (r) => void (r.method() === "GET" && at.test(r.url()) && seen.n++));
  return seen;
}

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

test.beforeEach(async ({ request }) => reset(request));

test.describe("a row revoked", () => {
  test("no answer, and the row was revoked all the same: after ten seconds the rows are read, the row is gone and it is said as always", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "DELETE", ROW, true);
    const read = reads(page, LIST);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    const clock = await stopped(page);
    await page.getByTestId("row-revoke").click();
    // A tenth of a second short of the ten, and the clock stays there: the request is still out, the rows were not
    // read, nothing is said. A time limit shorter than that has run out by now, and the rows were asked for (web#583).
    await clock.at(9_900);
    expect(await settled(page)).toBe(200);
    expect(read.n).toBe(0);
    expect(sent.n).toBe(1);
    await expect(page.getByTestId("row-revoke")).toHaveAttribute("aria-busy", "true");
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    expect(await said(page).count()).toBe(0);
    // Ten and a half seconds after the press, and the clock stays there: by then the request is taken back and the
    // rows are read. A time limit longer than that would never run out here.
    await clock.at(10_500);
    await expect.poll(() => read.n).toBe(1);
    await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    await expect(names(page)).toHaveCount(5);
    expect(read.n).toBe(1);
    expect(sent.n).toBe(1);
  });

  // web#583: green before with the app broken there. The id of a row stands for its kind and its name, so a new
  // sign-in under the same name is the same row; it must not come back open because the one before it was.
  test("no answer, and the row was revoked: it is no longer the open row, so a new sign-in of that name, read later, is a closed row", async ({ page, request }) => {
    await open(page, request);
    await hold(page, "DELETE", ROW, true);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await expect(row(page, "Safari · iPhone")).toHaveAttribute("data-open", "");
    const clock = await stopped(page);
    await page.getByTestId("row-revoke").click();
    await clock.at(10_500);
    await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    await page.unroute(ROW);
    // That browser signs in again; the page learns of it when it next reads its rows, after the rows not used for
    // long were revoked. None of those was the open row, so that closes nothing by itself.
    expect((await request.post("/__test/devices", { data: { rows: [{ name: "Safari · iPhone", count: 1, used_ms: 1 * MIN, made_ms: 1 * MIN }] } })).ok()).toBe(true);
    await page.clock.resume();
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke")).toHaveCount(0);
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    await expect(names(page)).toHaveCount(3);
    await expect(row(page, "Safari · iPhone")).not.toHaveAttribute("data-open");
    await expect(page.getByTestId("row-revoke")).toHaveCount(0);
  });

  test("no answer, and the row is still there: said as a row that was not revoked, the row stays open and can be pressed again, and nothing is sent again by itself", async ({ page, request }) => {
    await open(page, request);
    const before = (await state(request)).counts.devices;
    const sent = await hold(page, "DELETE", ROW);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await page.clock.fastForward(10_500);
    await expect(saidSentence(page)).toHaveText("没撤成，这一行现在还登录着。再点一次「撤掉这一行」。");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(row(page, "Safari · iPhone").locator(".key-row-open")).toBeVisible();
    await expect(page.getByTestId("row-revoke")).toBeEnabled();
    await page.clock.fastForward(21_000);
    expect(sent.n).toBe(1);
    expect((await state(request)).counts.devices).toBe(before);
  });

  test("no answer, and the rows cannot be read: it is not known, said in the notice as words that explain, with \"Check again\", which reads the rows and sends nothing", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "DELETE", ROW, true);
    await unread(page, LIST);
    const read = reads(page, LIST);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await page.clock.fastForward(10_500);
    await expect(saidSentence(page)).toHaveText(UNSURE);
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    await expect(page.getByTestId("row-revoke")).toBeEnabled();
    expect(read.n).toBe(1);
    // Checked again, still unreadable: said again. Then readable: the row went.
    await said(page).locator(".said-act").click();
    await expect.poll(() => read.n).toBe(2);
    await expect(saidSentence(page)).toHaveText(UNSURE);
    await page.unroute(LIST);
    await said(page).locator(".said-act").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    expect(sent.n).toBe(1);
  });

  test("a gateway's 404, and what the rows answer is a 200 that is not a list: not known, in English; then, the rows read, the row is still there", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await open(page, request, undefined, "en");
    await gateway404(page, "DELETE", ROW);
    await unread(page, LIST, "not a list");
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText(UNSURE_EN);
    await expect(said(page).locator(".said-act")).toHaveText(["Check again"]);
    await page.unroute(LIST);
    await said(page).locator(".said-act").click();
    await expect(saidSentence(page)).toHaveText("That didn’t go through. This row is still signed in. Press “Sign out this row” again.");
    await expect(said(page)).toHaveClass(/\bbad\b/);
  });

  test("this device's other sign-ins, no answer: revoked, it says how many the row had; still there, it says how many are left", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "DELETE", ROW);
    await mine(page).locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await page.clock.fastForward(10_500);
    await expect(saidSentence(page)).toHaveText("没撤成，另外那 7 次登录现在还有效。再点一次。");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚 · 共 8 次登录");
    expect(sent.n).toBe(1);
    // Pressed again: the core gets it this time, and still no answer comes.
    await page.unroute(ROW);
    await hold(page, "DELETE", ROW, true);
    await page.getByTestId("row-revoke").click();
    await page.clock.fastForward(10_500);
    await expect(saidSentence(page)).toHaveText("已撤掉另外 7 次登录");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚");
    await expect(mine(page).locator(".key-row-open button")).toHaveText(["改名"]);
  });
});

test.describe("a row renamed", () => {
  async function renameTo(page: Page, name: string, to: string) {
    await row(page, name).locator(".key-row-head").click();
    await page.getByTestId("row-rename-open").click();
    const field = page.getByTestId("row-rename").locator("input");
    await field.fill(to);
    return field;
  }

  test("no answer, and the name was saved all the same: after ten seconds the rows are read, the field closes, the row has the new name and stays open, and nothing is said", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "PATCH", ROW, true);
    await renameTo(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await page.clock.fastForward(9_000);
    await expect(page.getByTestId("row-rename-save")).toHaveAttribute("aria-busy", "true");
    await page.clock.fastForward(1_500);
    await expect(page.getByTestId("row-rename")).toHaveCount(0);
    await expect(row(page, "我的手机").locator(".key-row-open")).toBeVisible();
    await expect(row(page, "我的手机").locator(".key-row-last")).toHaveText(/共 11 次登录$/);
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    expect(await said(page).count()).toBe(0);
    expect(sent.n).toBe(1);
  });

  test("no answer, and the row has the old name: said as a name that was not saved, the field stays with what was typed, and nothing is sent again by itself", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "PATCH", ROW);
    const read = reads(page, LIST);
    const field = await renameTo(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await page.clock.fastForward(10_500);
    await expect(saidSentence(page)).toHaveText("名字没存上，还是原来那个。再点一次「存好」。");
    await expect(said(page)).toHaveClass(/\bbad\b/);
    await expect(field).toHaveValue("我的手机");
    await expect(page.getByTestId("row-rename-save")).toBeEnabled();
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    expect(read.n).toBe(1);
    expect(sent.n).toBe(1);
  });

  test("no answer or a gateway's 404, and the rows cannot be read: not known, said in the notice with \"Check again\"; the field keeps what was typed; checked again with rows that can be read, the name was saved", async ({ page, request }) => {
    await open(page, request);
    const sent = await gateway404(page, "PATCH", ROW, true);
    await unread(page, LIST);
    const field = await renameTo(page, "Safari · iPhone", "我的手机");
    await page.getByTestId("row-rename-save").click();
    await expect(saidSentence(page)).toHaveText(UNSURE);
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
    await expect(field).toHaveValue("我的手机");
    await page.unroute(LIST);
    await said(page).locator(".said-act").click();
    await expect(page.getByTestId("row-rename")).toHaveCount(0);
    await expect(row(page, "我的手机").locator(".key-row-open")).toBeVisible();
    await expect(said(page)).toHaveCount(0);
    expect(sent.n).toBe(1);
  });
});

test.describe("the rows not used for long, revoked together", () => {
  const card = (page: Page) => page.getByTestId("stale-revoke");
  /** The request gets no answer; of the rows it names, the core gets only the first `n` (all of them when left out). */
  async function holdSome(page: Page, n?: number) {
    const seen = { n: 0 };
    await page.route(STALE, async (route) => {
      seen.n++;
      const ids = route.request().postDataJSON().ids as string[];
      if (n !== 0) await route.fetch({ postData: JSON.stringify({ ids: n === undefined ? ids : ids.slice(0, n) }) }).catch(() => null);
    });
    return seen;
  }

  test("no answer, and none of them is left: after ten seconds the rows are read, the card closes, and it is said without a number", async ({ page, request }) => {
    await open(page, request);
    const sent = await holdSome(page);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await page.clock.fastForward(9_000);
    await expect(page.getByTestId("stale-revoke-do")).toHaveAttribute("aria-busy", "true");
    expect(await said(page).count()).toBe(0);
    await page.clock.fastForward(1_500);
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("很久没用的都撤掉了");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(page.getByTestId("stale-head")).toHaveCount(0);
    await expect(names(page)).toHaveCount(3);
    expect(sent.n).toBe(1);
  });

  // web#583: the Chinese sentence was held, the English one by no case.
  test("in English, no answer and none of them is left: said without a number, in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await open(page, request, undefined, "en");
    const sent = await holdSome(page);
    await page.getByTestId("stale-revoke-open").click();
    const clock = await stopped(page);
    await page.getByTestId("stale-revoke-do").click();
    await clock.at(10_500);
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("Signed out all the unused ones");
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(names(page)).toHaveCount(3);
    expect(sent.n).toBe(1);
  });

  test("no answer, and some are left: the card stays, lists those that are left with their sign-ins counted again, and says how many rows are left, never how many went; pressed again it revokes them", async ({ page, request }) => {
    await open(page, request);
    const sent = await holdSome(page, 1);
    await page.getByTestId("stale-revoke-open").click();
    await expect(card(page).locator("h2, h3").first()).toHaveText("撤掉这 3 行很久没用的？");
    await page.getByTestId("stale-revoke-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("还剩 2 行没撤掉，现在还登录着。再点一次「都撤掉」。");
    await expect(card(page)).toHaveAttribute("data-shaken", "1");
    await expect(page.getByTestId("stale-which").locator("li")).toHaveCount(2);
    await expect(card(page).locator("h2, h3").first()).toHaveText("撤掉这 2 行很久没用的？");
    const left = await page.getByTestId("stale-which").locator("li > span").allTextContents();
    const sum = ROWS.filter((r) => left.includes(r.name)).reduce((n, r) => n + r.count, 0);
    expect(left).toHaveLength(2);
    await expect(card(page).locator(".key-sheet-words").first()).toHaveText(`一共 ${sum} 次登录，都已经 30 天以上没用过：`);
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["先留着", "都撤掉"]);
    expect(await said(page).count()).toBe(0);
    await expect(rows(page).locator(".key-row[data-stale]")).toHaveCount(2);
    expect(sent.n).toBe(1);
    // Pressed again with a core that answers: the number is the one the core gives.
    await page.unroute(STALE);
    await page.getByTestId("stale-revoke-do").click();
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText(`已撤掉 ${sum} 次很久没用的登录`);
  });

  test("no answer, and all of them are left: the card says how many, and nothing is sent again by itself", async ({ page, request }) => {
    await open(page, request);
    const sent = await holdSome(page, 0);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("还剩 3 行没撤掉，现在还登录着。再点一次「都撤掉」。");
    await expect(page.getByTestId("stale-which").locator("li")).toHaveCount(3);
    await page.clock.fastForward(21_000);
    expect(sent.n).toBe(1);
  });

  test("in English, with one row left: the sentence and the card are those of one", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await open(page, request, undefined, "en");
    await holdSome(page, 2);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("1 row is still signed in. Press “Sign out” again.");
    await expect(card(page).locator("h2, h3").first()).toHaveText("Sign out this row?");
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["Keep it", "Sign out"]);
  });

  test("in English, with two rows left", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await open(page, request, undefined, "en");
    await holdSome(page, 1);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("2 rows are still signed in. Press “Sign out all” again.");
  });

  test("no answer, and the rows cannot be read: the card says it is not known, as words that explain, with \"Close\" and \"Check again\"; checked again, none is left and that is said", async ({ page, request }) => {
    await open(page, request);
    const sent = await holdSome(page);
    await unread(page, LIST);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await page.clock.fastForward(10_500);
    const unsure = page.getByTestId("stale-revoke-unsure");
    await expect(unsure).toHaveText("没拿到确切的回音，不确定很久没用的那几行撤掉了没有。点「再看一次」，看它们还在不在列表里。");
    await expect(unsure).not.toHaveAttribute("role", "alert");
    await expect(unsure).not.toHaveClass(/\bbad\b/);
    await expect(card(page)).not.toHaveAttribute("data-shaken", "1");
    await expect(page.getByTestId("stale-revoke-failed")).toHaveCount(0);
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
    await expect(page.getByTestId("stale-revoke-do")).toHaveCount(0);
    expect(await said(page).count()).toBe(0);
    await page.getByTestId("stale-revoke-look").click();
    await expect(unsure).toBeVisible();
    await expect(page.getByTestId("stale-revoke-look")).toBeEnabled();
    await page.unroute(LIST);
    await page.getByTestId("stale-revoke-look").click();
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("很久没用的都撤掉了");
    expect(sent.n).toBe(1);
  });

  test("a gateway's 404 and rows that are not a list: not known, in English; \"Close\" closes the card and nothing is said", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await open(page, request, undefined, "en");
    await gateway404(page, "POST", STALE);
    await unread(page, LIST, "not a list");
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke-unsure")).toHaveText("We didn’t get a clear answer, so we can’t tell whether those rows were signed out. Press “Check again” to see whether they are still in the list.");
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["Close", "Check again"]);
    await page.getByTestId("stale-revoke-close").click();
    await expect(card(page)).toHaveCount(0);
    expect(await said(page).count()).toBe(0);
  });

  test("a request the core itself refused, in its own JSON 4xx, is said as before, and the rows are not read for it (a 5xx is not that: web#585)", async ({ page, request }) => {
    await open(page, request);
    await page.route(STALE, (route) => route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { code: "forbidden", message: "这个凭据的权限不允许这样做。" } }) }));
    const read = reads(page, LIST);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("没撤成，这些登录现在还有效。再点一次。");
    expect(read.n).toBe(0);
  });
});

test.describe("an assistant connected earlier, removed", () => {
  const card = (page: Page) => page.getByTestId("earlier-remove");

  test("no answer, and it was removed all the same: after ten seconds the assistants are read, the card closes and it is said as always", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "DELETE", ASSISTANT, true);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await page.clock.fastForward(9_000);
    await expect(page.getByTestId("earlier-remove-do")).toHaveAttribute("aria-busy", "true");
    expect(await said(page).count()).toBe(0);
    await page.clock.fastForward(1_500);
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
    await expect(old(page, "my-test-agent")).toHaveCount(0);
    expect(sent.n).toBe(1);
  });

  test("no answer, and it is still listed: the card stays and says it can still connect; nothing is sent again by itself", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "DELETE", ASSISTANT);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
    await expect(card(page)).toHaveAttribute("data-shaken", "1");
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["先留着", "撤掉"]);
    await page.clock.fastForward(21_000);
    expect(sent.n).toBe(1);
  });

  test("no answer, and the assistants cannot be read: the card says it is not known, as words that explain, with \"Close\" and \"Check again\"; checked again, it is gone and that is said", async ({ page, request }) => {
    await open(page, request);
    const sent = await hold(page, "DELETE", ASSISTANT, true);
    await unread(page, ASSISTANTS);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await page.clock.fastForward(10_500);
    const unsure = page.getByTestId("earlier-remove-unsure");
    await expect(unsure).toHaveText(UNSURE);
    await expect(unsure).not.toHaveAttribute("role", "alert");
    await expect(unsure).not.toHaveClass(/\bbad\b/);
    await expect(card(page)).not.toHaveAttribute("data-shaken", "1");
    await expect(page.getByTestId("earlier-remove-failed")).toHaveCount(0);
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
    await expect(page.getByTestId("earlier-remove-do")).toHaveCount(0);
    await page.getByTestId("earlier-remove-look").click();
    await expect(unsure).toBeVisible();
    await expect(page.getByTestId("earlier-remove-look")).toBeEnabled();
    await page.unroute(ASSISTANTS);
    await page.getByTestId("earlier-remove-look").click();
    await expect(card(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
    expect(sent.n).toBe(1);
  });

  test("a gateway's 404 and assistants that are not a list: not known, in English; \"Close\" closes the card and nothing is said", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await open(page, request, undefined, "en");
    await gateway404(page, "DELETE", ASSISTANT);
    await unread(page, ASSISTANTS, "not a list");
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-unsure")).toHaveText(UNSURE_EN);
    await expect(card(page).locator(".key-acts .btn")).toHaveText(["Close", "Check again"]);
    await page.getByTestId("earlier-remove-close").click();
    await expect(card(page)).toHaveCount(0);
    expect(await said(page).count()).toBe(0);
  });

  test("a row of several connections whose first request gets no answer: the others are not sent after it, the assistants are read, and the card says what is left", async ({ page, request }) => {
    await open(page, request, { old: LOCAL });
    const sent = await hold(page, "DELETE", ASSISTANT);
    const read = reads(page, ASSISTANTS);
    await old(page, "Claude Code").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
    expect(sent.n).toBe(1);
    await page.clock.fastForward(21_000);
    expect(sent.n).toBe(1);
    expect(read.n).toBeGreaterThanOrEqual(1);
    await expect(old(page, "Claude Code").locator(".key-row-last")).toHaveText("最后一次：20 分钟前 · 共 3 次接入");
  });

  test("a row of several connections whose first request gets no answer though the core removed it: the card says one went and two are left, and the row keeps the two", async ({ page, request }) => {
    await open(page, request, { old: LOCAL });
    const sent = await hold(page, "DELETE", ASSISTANT, true);
    await old(page, "Claude Code").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await page.clock.fastForward(10_500);
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("撤掉了 1 次，还有 2 次没撤成，它现在还连得上。再点一次「撤掉」。");
    await expect(old(page, "Claude Code").locator(".key-row-last")).toContainText("共 2 次接入");
    expect(sent.n).toBe(1);
  });
});

// A 502, a 503 and a cut connection say nothing of what the core did, here as for the keys: the list is read.
test.describe("an answer that says nothing of what the core did", () => {
  const GATEWAY_502 = { status: 502, contentType: "text/html", body: "<h1>Bad Gateway</h1>" };
  const CORE_503 = { status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "unavailable", message: "服务暂时不可用。" } }) };
  const answered = (page: Page, method: string, at: RegExp, answer: typeof GATEWAY_502 | null, reaches: boolean) =>
    page.route(at, async (route) => {
      if (route.request().method() !== method) return route.fallback();
      if (reaches) await route.fetch().catch(() => null);
      await (answer ? route.fulfill(answer) : route.abort());
    });

  test("a row revoked, a gateway's 502, and the row went: the rows are read and it is said to be revoked; a cut connection and rows that cannot be read: not known", async ({ page, request }) => {
    await open(page, request);
    await answered(page, "DELETE", ROW, GATEWAY_502, true);
    const read = reads(page, LIST);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
    await expect(row(page, "Safari · iPhone")).toHaveCount(0);
    expect(read.n).toBe(1);
    await page.unroute(ROW);
    await answered(page, "DELETE", ROW, null, false);
    await unread(page, LIST);
    await row(page, "Chrome · Galaxy S23").locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText(UNSURE);
    await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
  });

  test("a row renamed, a 503, and the name was saved: the rows are read and the row has the new name, nothing said", async ({ page, request }) => {
    await open(page, request);
    await answered(page, "PATCH", ROW, CORE_503, true);
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-rename-open").click();
    await page.getByTestId("row-rename").locator("input").fill("我的手机");
    await page.getByTestId("row-rename-save").click();
    await expect(page.getByTestId("row-rename")).toHaveCount(0);
    await expect(row(page, "我的手机").locator(".key-row-open")).toBeVisible();
    expect(await said(page).count()).toBe(0);
  });

  test("the rows not used for long, a cut connection, and none is left: said without a number; a gateway's 502 and all are left: the card says how many", async ({ page, request }) => {
    await open(page, request);
    await answered(page, "POST", STALE, GATEWAY_502, false);
    await page.getByTestId("stale-revoke-open").click();
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("还剩 3 行没撤掉，现在还登录着。再点一次「都撤掉」。");
    await page.unroute(STALE);
    await answered(page, "POST", STALE, null, true);
    await page.getByTestId("stale-revoke-do").click();
    await expect(page.getByTestId("stale-revoke")).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("很久没用的都撤掉了");
  });

  test("an assistant removed, a 503 and assistants that cannot be read: not known, in the card; a row of several whose first is answered by a 502: the others are not sent after it", async ({ page, request }) => {
    await open(page, request, { old: [...OLD, ...LOCAL] });
    await answered(page, "DELETE", ASSISTANT, CORE_503, true);
    await unread(page, ASSISTANTS);
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-unsure")).toHaveText(UNSURE);
    await page.unroute(ASSISTANTS);
    await page.getByTestId("earlier-remove-look").click();
    await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
    await page.unroute(ASSISTANT);
    let sent = 0;
    await page.route(ASSISTANT, (route) => (route.request().method() !== "DELETE" ? route.fallback() : (sent++, route.fulfill(GATEWAY_502))));
    await old(page, "Claude Code").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
    expect(sent).toBe(1);
  });
});
