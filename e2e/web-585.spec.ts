// "Settings › Devices" (web#585): only the core's own JSON 4xx says that the core refused a request to change
// something. Any 5xx, whoever sent it and whatever its shape, an answer that is not the core's (a 4xx page of
// something in between, a 2xx that is not what the core answers) and a request with no answer all leave it unknown
// what the core did: the list is read, once, and says. And the list that is read is held to being that list: one
// whose items are not what it lists is no list, and "not known" is said, never "revoked".
//
// Held here for each request of the page that changes something: a key made (where a copy is kept and where none
// is), "Get a new one", a key revoked, a key renamed, a line of a record cleared, a record cleared, a row of
// sign-ins revoked, this device's other sign-ins revoked, a row renamed, the rows not used for long revoked together,
// an assistant connected earlier removed. Every answer is given by the case in the core's place (`page.route`, gone
// with the page); `reaches` is whether the fake core got the request and did it all the same. Every name is made up.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, saidSentence, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys and rows of devices");

type Answer = { status: number; contentType?: string; body: string };
const page_ = (status: number, title: string): Answer => ({ status, contentType: "text/html", body: `<html><body><h1>${status} ${title}</h1></body></html>` });
const cores = (status: number, code: string, message: string): Answer => ({ status, contentType: "application/json", body: JSON.stringify({ error: { code, message } }) });
/** Answers that say nothing of what the core did with the request. */
const UNKNOWN: [string, Answer][] = [
  ["a 500 page that is not the core's", page_(500, "Internal Server Error")],
  ["a 500 in the core's form", cores(500, "server_error", "核心出了问题。")],
  ["a 504 page that is not the core's", page_(504, "Gateway Timeout")],
  ["a 504 in the core's form", cores(504, "timeout", "核心没来得及回答。")],
  // Not what the core answers to any of these requests, and with the one word in it by which an answer that is a key
  // may be taken without the key's text (`can_copy`, web#596): what keeps it from being taken is that it is no key.
  ["a 200 that is not what the core answers", { status: 200, contentType: "application/json", body: '{"can_copy":true}' }],
  ["a 202 with nothing in it", { status: 202, body: "" }],
  ["a 403 page that is not the core's", page_(403, "Forbidden")],
];
/** Of those, the ones also tried with a core that never got the request. */
const NOT_REACHED = ["a 500 in the core's form", "a 504 page that is not the core's", "a 200 that is not what the core answers"];
const REFUSED_WORDS = "这个凭据的权限不允许这样做。";
const REFUSED = cores(403, "forbidden", REFUSED_WORDS);

/** A request of `method` to `at` is answered with `answer`. `reaches`: the core gets it first and does what it asks. `n`: how many the page sent. */
async function answered(page: Page, method: string, at: RegExp, answer: Answer, reaches: boolean) {
  const seen = { n: 0 };
  await page.route(at, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    seen.n++;
    if (reaches) await route.fetch().catch(() => null);
    await route.fulfill(answer);
  });
  return seen;
}
/** How often `at` was read from here on, and how many of those reads are over (`over`: answered, or failed). */
function reads(page: Page, at: RegExp) {
  const seen = { n: 0, over: 0 };
  const is = (r: { method(): string; url(): string }) => r.method() === "GET" && at.test(r.url());
  page.on("request", (r) => void (is(r) && seen.n++));
  page.on("requestfinished", (r) => void (is(r) && seen.over++));
  page.on("requestfailed", (r) => void (is(r) && seen.over++));
  return seen;
}
/** What the page had to send by now has been sent: a request of the case's own went out after it and came back. */
const settled = (page: Page) => page.evaluate(() => fetch("/v1/meta").then((r) => r.status));
const said = (page: Page) => page.getByTestId("said");
const wrong = async (page: Page, words: string) => {
  await expect(saidSentence(page)).toHaveText(words);
  await expect(said(page)).toHaveClass(/\bbad\b/);
};

/** One request of the page that changes something, and what the page shows for each way it can come out. */
interface Path<C> {
  what: string;
  method: string;
  at: RegExp;
  /** What is read to learn what became of it. */
  list: RegExp;
  /** The page opened and brought to where one press sends the request. */
  ask: (page: Page, request: APIRequestContext) => Promise<C>;
  press: (page: Page, c: C) => Promise<unknown>;
  /** The core did it, and the page says so. */
  done: (page: Page, c: C, request: APIRequestContext) => Promise<unknown>;
  /** The core did not, and the list says so: what the page says then. */
  not: (page: Page, c: C, request: APIRequestContext) => Promise<unknown>;
  /** The core refused in its own words: what the page says, and how often it reads the list for that. */
  refused: (page: Page, c: C) => Promise<unknown>;
  refusedReads: number;
  /** How often the list is read when the core did not do it: once, unless the page reads again for a reason of its own. */
  notReads?: number;
}

function held<C>(p: Path<C>) {
  for (const [how, answer] of UNKNOWN) {
    test(`${p.what}, answered by ${how}, though the core did it: the list is read and the page says it was done; nothing is sent twice`, async ({ page, request }) => {
      const c = await p.ask(page, request);
      const sent = await answered(page, p.method, p.at, answer, true);
      const read = reads(page, p.list);
      await p.press(page, c);
      await p.done(page, c, request);
      // Counted when it has gone out, not before. A line of a record is taken from the page as soon as it is
      // pressed, so there `done` holds while the request is still on its way through `answered`, and the page reads
      // only once that is answered (web#601). The requests are counted after that too.
      await expect.poll(() => read.n).toBeGreaterThanOrEqual(1);
      expect(await settled(page)).toBe(200);
      expect(sent.n).toBe(1);
      // And it is still so once what was read is here (web#612). Where the page changes at the press, `done` above
      // held before anything was read: a page that put the line back when the record came, or said then that it was
      // not cleared, was as green. So every read is waited for to its end, a request of the case's own goes round
      // after it (the page has by then done what it does with the answer), and `done` is looked at once more.
      await expect.poll(() => read.over).toBe(read.n);
      expect(await settled(page)).toBe(200);
      await p.done(page, c, request);
      expect(read.over).toBe(read.n);
      expect(sent.n).toBe(1);
    });
    if (NOT_REACHED.includes(how))
      test(`${p.what}, answered by ${how}, and the core did not do it: the list is read once and the page goes by the list; nothing is sent twice`, async ({ page, request }) => {
        const c = await p.ask(page, request);
        const sent = await answered(page, p.method, p.at, answer, false);
        const read = reads(page, p.list);
        await p.press(page, c);
        await p.not(page, c, request);
        expect(await settled(page)).toBe(200);
        expect(sent.n).toBe(1);
        expect(read.n).toBe(p.notReads ?? 1);
      });
  }
  test(`${p.what}, refused by the core in its own JSON 4xx: that is the core's refusal, said as one, and nothing is read to learn what became of it`, async ({ page, request }) => {
    const c = await p.ask(page, request);
    const sent = await answered(page, p.method, p.at, REFUSED, false);
    const read = reads(page, p.list);
    await p.press(page, c);
    await p.refused(page, c);
    expect(await settled(page)).toBe(200);
    expect(sent.n).toBe(1);
    expect(read.n).toBe(p.refusedReads);
  });
}

test.beforeEach(async ({ request }) => reset(request));

// ---------------------------------------------------------------------------------------------------------------
// The keys.
// ---------------------------------------------------------------------------------------------------------------
test.describe("the keys", () => {
  const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
  const RECORD = [
    { action: "delete", client: "Claude Code", ago_ms: 8 * MIN, title: "为什么慢就是快" },
    { action: "edit", client: "Claude Code", ago_ms: 19 * MIN, title: "把笔记写给一年后的自己" },
    { action: "save", client: "Claude Code", ago_ms: 30 * MIN, title: "长期主义的三个误会" },
  ];
  /** Five keys: two devices connected earlier, three keys made here. The fifth, used last, has a record of three lines. */
  const FIVE = [
    { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
    { name: "iPhone 上的快捷指令", kind: "writer", source: "shortcut", used_ms: 6 * HOUR, by: "快捷指令", action: "save", made_ms: 12 * DAY },
    { name: "给新助手留的", kind: "analyzer", made_ms: 3 * HOUR },
    { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
    { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "delete", made_ms: 2 * HOUR, activity: RECORD },
  ];
  const KEY = /\/v1\/keys\/[^/]+$/;
  const KEYS = /\/v1\/keys$/;
  const LOG = /\/v1\/keys\/[^/]+\/activity(\?.*)?$/;
  const LINE = /\/v1\/keys\/[^/]+\/activity\/[^/?]+$/;
  const list = (page: Page) => page.getByTestId("keys-list");
  const row = (page: Page, id: string) => list(page).locator(`.key-row[data-key="${id}"]`);
  const lines = (page: Page, id: string) => row(page, id).locator(".key-line");
  const pick = (page: Page) => page.getByTestId("key-pick");
  const sheet = (page: Page) => page.getByTestId("key-new");
  const swap = (page: Page) => page.getByTestId("key-swap");
  const card = (page: Page) => page.getByTestId("key-revoke");
  const clearCard = (page: Page) => page.getByTestId("key-clear");

  /** The five keys put there and the page opened; `copy`: whether this deployment keeps a copy of a key. Their ids. */
  async function open(page: Page, request: APIRequestContext, copy = true) {
    const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: copy, analyzer_key_delete: true, key_delete_keeps_title: true }, keys: FIVE } });
    expect(res.ok()).toBe(true);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await signIn(page, "/assistants/devices");
    await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
    return (await res.json()).ids as string[];
  }
  async function openRow(page: Page, id: string) {
    await row(page, id).locator(".key-row-head").click();
    await expect(row(page, id).getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  }
  async function fillNew(page: Page) {
    await page.getByTestId("key-new-open").click();
    await sheet(page).locator('.key-kind[data-kind="writer"]').click();
    await page.getByTestId("key-new-name").fill("阳台那台的助手");
  }
  const NEW_UNSURE = "没拿到确切的回音，不确定「阳台那台的助手」建好了没有。先关掉，到「你的钥匙」里看一眼：有它，就是建好了；没有，再建一次。";
  const SWAP_UNSURE = "没拿到确切的回音，不确定新钥匙建好了没有。先关掉，到「你的钥匙」里看一眼：多了一把，就是建好了；没有，再来换一次。";
  const LOST = "「阳台那台的助手」建好了，但钥匙没送到这里，这一把复制不出来了。把它撤掉，再建一把。";
  const REVOKE_UNSURE = "没拿到确切的回音，不确定「书房电脑上的助手」撤掉了没有。点「再看一次」，看它还在不在列表里。";
  const UNSURE = "没拿到确切的回音，不确定刚才那一步做成了没有。点「再看一次」，看列表现在是什么样。";
  /** Not known whether a key was made: nothing to press but "Close", nothing said as a failure, and the core has no key more. */
  const newUnsure = async (page: Page, request: APIRequestContext) => {
    await expect(page.getByTestId("key-new-unsure")).toHaveText(NEW_UNSURE);
    await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
    await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
    await expect(page.getByTestId("key-new-create")).toHaveCount(0);
    expect((await state(request)).keys).toBe(3);
  };

  held<string[]>({
    what: "a key made",
    method: "POST",
    at: KEYS,
    list: KEYS,
    ask: async (page, request) => {
      const ids = await open(page, request);
      await fillNew(page);
      return ids;
    },
    press: (page) => page.getByTestId("key-new-create").click(),
    done: async (page, _ids, request) => {
      await expect(sheet(page)).toHaveCount(0);
      await expect(saidSentence(page)).toHaveText("「阳台那台的助手」建好了，已经选上。接下来把下面这段话交给你的助手。");
      await expect(pick(page).locator("option:checked")).toHaveText("阳台那台的助手 · 存入");
      // One key more, and only one.
      expect((await state(request)).keys).toBe(4);
    },
    not: (page, _ids, request) => newUnsure(page, request),
    refused: async (page) => {
      await expect(page.getByTestId("key-new-failed")).toHaveText(REFUSED_WORDS);
      await expect(page.getByTestId("key-new-create")).toBeEnabled();
    },
    refusedReads: 0,
  });

  held<string[]>({
    what: "a key made where no copy of a key is kept",
    method: "POST",
    at: KEYS,
    list: KEYS,
    ask: async (page, request) => {
      const ids = await open(page, request, false);
      await fillNew(page);
      return ids;
    },
    press: (page) => page.getByTestId("key-new-create").click(),
    // The key is there and its text was in the answer that was not the core's: it can never be copied, and that is said.
    done: async (page, _ids, request) => {
      await expect(page.getByTestId("key-new-lost")).toHaveText(LOST);
      await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
      expect((await state(request)).keys).toBe(4);
    },
    not: (page, _ids, request) => newUnsure(page, request),
    refused: async (page) => {
      await expect(page.getByTestId("key-new-failed")).toHaveText(REFUSED_WORDS);
      await expect(page.getByTestId("key-new-create")).toBeEnabled();
    },
    refusedReads: 0,
  });

  held<string[]>({
    what: '"Get a new one"',
    method: "POST",
    at: KEYS,
    list: KEYS,
    ask: async (page, request) => {
      const ids = await open(page, request);
      await pick(page).selectOption(ids[1]);
      await page.getByTestId("key-swap-open").click();
      return ids;
    },
    press: (page) => page.getByTestId("key-swap-do").click(),
    done: async (page, _ids, request) => {
      await expect(swap(page)).toHaveCount(0);
      await expect(saidSentence(page)).toHaveText("「iPhone 上的快捷指令」建好了，已经选上。接下来把下面这段话交给你的助手。");
      await expect(pick(page).locator("option:checked")).toHaveText("iPhone 上的快捷指令 · 存入");
      expect((await state(request)).keys).toBe(4);
    },
    not: async (page, _ids, request) => {
      await expect(page.getByTestId("key-swap-unsure")).toHaveText(SWAP_UNSURE);
      await expect(swap(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
      await expect(page.getByTestId("key-swap-failed")).toHaveCount(0);
      await expect(page.getByTestId("key-swap-do")).toHaveCount(0);
      expect((await state(request)).keys).toBe(3);
    },
    refused: async (page) => {
      await expect(page.getByTestId("key-swap-failed")).toHaveText(REFUSED_WORDS);
      await expect(page.getByTestId("key-swap-do")).toBeEnabled();
    },
    refusedReads: 0,
  });

  held<string[]>({
    what: "a key revoked",
    method: "DELETE",
    at: KEY,
    list: KEYS,
    ask: async (page, request) => {
      const ids = await open(page, request);
      await openRow(page, ids[4]);
      await row(page, ids[4]).getByTestId("key-revoke-open").click();
      return ids;
    },
    press: (page) => page.getByTestId("key-revoke-do").click(),
    done: async (page, ids) => {
      await expect(card(page)).toHaveCount(0);
      await expect(saidSentence(page)).toHaveText("已撤掉「书房电脑上的助手」");
      await expect(row(page, ids[4])).toHaveAttribute("data-standing", "revoked");
    },
    not: async (page, ids) => {
      await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
      await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
      expect(await said(page).count()).toBe(0);
    },
    refused: (page) => expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。"),
    refusedReads: 0,
  });

  held<string[]>({
    what: "a key renamed",
    method: "PATCH",
    at: KEY,
    list: KEYS,
    ask: async (page, request) => {
      const ids = await open(page, request);
      await openRow(page, ids[4]);
      await row(page, ids[4]).getByTestId("key-rename-open").click();
      await row(page, ids[4]).locator(".key-rename input").fill("书房的电脑");
      return ids;
    },
    press: (page, ids) => row(page, ids[4]).getByTestId("key-rename-save").click(),
    done: async (page, ids) => {
      await expect(row(page, ids[4]).locator(".key-rename")).toHaveCount(0);
      await expect(row(page, ids[4]).locator(".key-row-name > b")).toHaveText("书房的电脑");
      expect(await said(page).count()).toBe(0);
    },
    not: async (page, ids) => {
      await wrong(page, "名字没存上，还是原来那个。再点一次「存好」。");
      await expect(row(page, ids[4]).locator(".key-rename input")).toHaveValue("书房的电脑");
    },
    refused: (page) => wrong(page, REFUSED_WORDS),
    refusedReads: 0,
  });

  held<string[]>({
    what: "a line of a key's record cleared",
    method: "DELETE",
    at: LINE,
    list: LOG,
    ask: async (page, request) => {
      const ids = await open(page, request);
      await openRow(page, ids[4]);
      await expect(lines(page, ids[4])).toHaveCount(3);
      return ids;
    },
    press: (page, ids) => lines(page, ids[4]).nth(1).getByRole("button", { name: "清掉这一条" }).click(),
    done: async (page, ids) => {
      await expect(lines(page, ids[4]).locator(".key-line-title")).toHaveText(["为什么慢就是快", "长期主义的三个误会"]);
      expect(await said(page).count()).toBe(0);
    },
    not: async (page, ids) => {
      await wrong(page, "没清掉，这一条还在。再点一次。");
      await expect(lines(page, ids[4])).toHaveCount(3);
    },
    refused: async (page, ids) => {
      await wrong(page, REFUSED_WORDS);
      await expect(lines(page, ids[4])).toHaveCount(3);
    },
    refusedReads: 0,
  });

  held<string[]>({
    what: "a key's record cleared",
    method: "DELETE",
    at: LOG,
    list: LOG,
    ask: async (page, request) => {
      const ids = await open(page, request);
      await openRow(page, ids[4]);
      await row(page, ids[4]).getByTestId("key-clear-open").click();
      return ids;
    },
    press: (page) => page.getByTestId("key-clear-do").click(),
    done: async (page, ids) => {
      await expect(clearCard(page)).toHaveCount(0);
      await expect(saidSentence(page)).toHaveText("记录已清掉");
      await expect(lines(page, ids[4])).toHaveCount(0);
    },
    not: async (page, ids) => {
      await expect(page.getByTestId("key-clear-failed")).toHaveText("没清掉，记录都还在。再点一次。");
      await expect(lines(page, ids[4])).toHaveCount(3);
    },
    refused: (page) => expect(page.getByTestId("key-clear-failed")).toHaveText(REFUSED_WORDS),
    refusedReads: 0,
  });

  // The list that is read to learn what became of a request is held to being a list of keys. Each of these is a 200
  // whose `keys` is an array, and none of them is a list of keys.
  const SWITCHES = { key_copy: true, analyzer_key_delete: true, key_delete_keeps_title: true };
  const NOT_KEYS: [string, (id: string) => unknown[]][] = [
    ["[null]", () => [null]],
    ["an item with only its id, the fields of a key missing", (id) => [{ id }]],
    ['["x"]', () => ["x"]],
    ["[{}]", () => [{}]],
  ];
  const listIs = (page: Page, items: unknown[]) =>
    page.route(KEYS, (route) => (route.request().method() !== "GET" ? route.fallback() : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ keys: items, switches: SWITCHES }) })));
  for (const [what, items] of NOT_KEYS) {
    test(`revoking was answered by a 500 and the list that is read has ${what} for its keys: that is no list of keys; it is not known, said with "Check again" and "Close", and never that the key was revoked`, async ({ page, request }) => {
      const ids = await open(page, request);
      await openRow(page, ids[4]);
      await row(page, ids[4]).getByTestId("key-revoke-open").click();
      const sent = await answered(page, "DELETE", KEY, page_(500, "Internal Server Error"), false);
      await listIs(page, items(ids[4]));
      await page.getByTestId("key-revoke-do").click();
      await expect(page.getByTestId("key-revoke-unsure")).toHaveText(REVOKE_UNSURE);
      await expect(card(page).locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
      await expect(page.getByTestId("key-revoke-look")).toBeEnabled();
      await expect(page.getByTestId("key-revoke-failed")).toHaveCount(0);
      expect(await said(page).count()).toBe(0);
      await expect(row(page, ids[4])).toHaveAttribute("data-standing", "works");
      // Read again, with a list that is one: the key is still there, and that is what the card says.
      await page.unroute(KEYS);
      await page.getByTestId("key-revoke-look").click();
      await expect(page.getByTestId("key-revoke-failed")).toHaveText("没撤成，这把钥匙现在还能用。再点一次「撤掉」。");
      expect(sent.n).toBe(1);
    });

    test(`making a key was answered by a 504 and the list that is read has ${what} for its keys: not known, with "Close" alone`, async ({ page, request }) => {
      const ids = await open(page, request);
      await fillNew(page);
      const sent = await answered(page, "POST", KEYS, page_(504, "Gateway Timeout"), false);
      await listIs(page, items(ids[4]));
      await page.getByTestId("key-new-create").click();
      await expect(page.getByTestId("key-new-unsure")).toHaveText(NEW_UNSURE);
      await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
      await expect(page.getByTestId("key-new-failed")).toHaveCount(0);
      expect(sent.n).toBe(1);
    });
  }

  test("renaming a key was answered by a 500 and the list that is read is no list of keys, in each of the four ways: not known, said in the notice with \"Check again\"; with a list that is one, the name was not saved", async ({ page, request }) => {
    const ids = await open(page, request);
    await openRow(page, ids[4]);
    await row(page, ids[4]).getByTestId("key-rename-open").click();
    await row(page, ids[4]).locator(".key-rename input").fill("书房的电脑");
    const sent = await answered(page, "PATCH", KEY, cores(500, "server_error", "核心出了问题。"), false);
    await listIs(page, NOT_KEYS[0][1](ids[4]));
    await row(page, ids[4]).getByTestId("key-rename-save").click();
    for (const [, items] of NOT_KEYS.slice(1)) {
      await expect(saidSentence(page)).toHaveText(UNSURE);
      await expect(said(page)).not.toHaveClass(/\bbad\b/);
      await page.unroute(KEYS);
      await listIs(page, items(ids[4]));
      const again = page.waitForResponse((r) => KEYS.test(r.url()) && r.request().method() === "GET");
      await said(page).locator(".said-act").click();
      await again;
    }
    await expect(saidSentence(page)).toHaveText(UNSURE);
    await page.unroute(KEYS);
    await said(page).locator(".said-act").click();
    await wrong(page, "名字没存上，还是原来那个。再点一次「存好」。");
    expect(sent.n).toBe(1);
  });

  test("clearing the record was answered by a 504 and the record that is read has lines that are no lines, in each of the four ways: not known, in the card; with a record that is one, it was not cleared", async ({ page, request }) => {
    const ids = await open(page, request);
    await openRow(page, ids[4]);
    await row(page, ids[4]).getByTestId("key-clear-open").click();
    const sent = await answered(page, "DELETE", LOG, page_(504, "Gateway Timeout"), false);
    const recordIs = (entries: unknown[]) =>
      page.route(LOG, (route) => (route.request().method() !== "GET" ? route.fallback() : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entries, next_cursor: null }) })));
    await recordIs([null]);
    await page.getByTestId("key-clear-do").click();
    for (const entries of [[{ title: "为什么慢就是快" }], ["x"], [{}]]) {
      await expect(page.getByTestId("key-clear-unsure")).toHaveText(UNSURE);
      await expect(page.getByTestId("key-clear-look")).toBeEnabled();
      await page.unroute(LOG);
      await answered(page, "DELETE", LOG, page_(504, "Gateway Timeout"), false);
      await recordIs(entries);
      const again = page.waitForResponse((r) => LOG.test(r.url()) && r.request().method() === "GET");
      await page.getByTestId("key-clear-look").click();
      await again;
    }
    await expect(page.getByTestId("key-clear-unsure")).toHaveText(UNSURE);
    await expect(page.getByTestId("key-clear-look")).toBeEnabled();
    await page.unroute(LOG);
    await page.getByTestId("key-clear-look").click();
    await expect(page.getByTestId("key-clear-failed")).toHaveText("没清掉，记录都还在。再点一次。");
    expect(sent.n).toBe(1);
  });

  // web#596. A key whose making fails with what is no answer of the core's at all: nothing came that can be read as
  // an answer, so it is not the core's refusal and nothing is known of what the core did. The card used to say "not
  // made, press again" for it, which could make a second key of the same name. It now goes the way of every outcome
  // that is not known: the list is read, once, and says, in the words there already are.
  // The page's `fetch` is handed, for the request that makes a key, something whose `ok` cannot be read. No answer
  // a core or a gateway sends does that (each of those is held above); it stands for whatever fails outside them.
  const WORDS = {
    zh: { made: (name: string) => `「${name}」建好了，已经选上。接下来把下面这段话交给你的助手。`, newUnsure: NEW_UNSURE, swapUnsure: SWAP_UNSURE, lost: LOST, close: "先关掉" },
    en: {
      made: (name: string) => `“${name}” is ready and selected. Next, give the note below to your assistant.`,
      newUnsure: "We didn’t get a clear answer, so we can’t tell whether “阳台那台的助手” was made. Close this and look under “Your keys”. If it is there, it was made. If not, create it again.",
      swapUnsure: "We didn’t get a clear answer, so we can’t tell whether the new key was made. Close this and look under “Your keys”. If there is one more, it was made. If not, come back and try again.",
      lost: "“阳台那台的助手” was made, but its key never reached this page, so it can’t be copied. Revoke it and create a new one.",
      close: "Close",
    },
  } as const;
  /** The request that makes a key fails with no answer at all. `reaches`: the core gets it and makes the key all the same. Gives how many the page sent. */
  async function noAnswerAtAll(page: Page, reaches: boolean) {
    await page.evaluate((reaches) => {
      const real = window.fetch.bind(window);
      const w = window as unknown as { keysAsked: number };
      w.keysAsked = 0;
      window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (init?.method !== "POST" || !/\/v1\/keys$/.test(url)) return real(input, init);
        w.keysAsked++;
        if (reaches) await real(input, init);
        return {
          get ok(): boolean {
            throw new TypeError("nothing here can be read as an answer");
          },
        } as unknown as Response;
      };
    }, reaches);
    return () => page.evaluate(() => (window as unknown as { keysAsked: number }).keysAsked);
  }
  /** Neither card says that the key was not made, and neither has its button to press again. */
  const neverPressAgain = async (page: Page) => {
    for (const id of ["key-new-failed", "key-swap-failed", "key-new-create", "key-swap-do"]) await expect(page.getByTestId(id)).toHaveCount(0);
  };
  for (const lang of ["zh", "en"] as const) {
    const words = WORDS[lang];
    const inLang = async (page: Page) => {
      if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    };
    for (const copy of [true, false])
      for (const reaches of [true, false])
        test(`a key made${copy ? "" : " where no copy of a key is kept"}, failing with no answer of the core's at all, ${reaches ? "though the core made it" : "and the core did not make it"}, in ${lang}: the list is read once and says, and nothing asks for "Create" again (web#596)`, async ({ page, request }) => {
          await inLang(page);
          await open(page, request, copy);
          await fillNew(page);
          const sent = await noAnswerAtAll(page, reaches);
          const read = reads(page, KEYS);
          await page.getByTestId("key-new-create").click();
          if (reaches && copy) {
            await expect(sheet(page)).toHaveCount(0);
            await expect(saidSentence(page)).toHaveText(words.made("阳台那台的助手"));
            await expect(pick(page).locator("option:checked")).toContainText("阳台那台的助手");
          } else {
            const says = page.getByTestId(reaches ? "key-new-lost" : "key-new-unsure");
            await expect(says).toHaveText(reaches ? words.lost : words.newUnsure);
            await expect(sheet(page).locator(".key-acts .btn")).toHaveText([words.close]);
            await expect(page.getByTestId("key-new-name")).toHaveValue("阳台那台的助手");
            expect(await said(page).count()).toBe(0);
          }
          await neverPressAgain(page);
          expect(await settled(page)).toBe(200);
          expect(await sent()).toBe(1);
          // Read once to learn what became of the key; a key that is made has the list read again, as any key made has.
          expect(read.n).toBe(reaches && copy ? 2 : 1);
          expect((await state(request)).keys).toBe(reaches ? 4 : 3);
        });
    for (const reaches of [true, false])
      test(`"Get a new one", failing with no answer of the core's at all, ${reaches ? "though the core made the key" : "and the core made no key"}, in ${lang}: the list is read once and says, and nothing asks for "Get a new one" again (web#596)`, async ({ page, request }) => {
        await inLang(page);
        const ids = await open(page, request);
        await pick(page).selectOption(ids[1]);
        await page.getByTestId("key-swap-open").click();
        const sent = await noAnswerAtAll(page, reaches);
        const read = reads(page, KEYS);
        await page.getByTestId("key-swap-do").click();
        if (reaches) {
          await expect(swap(page)).toHaveCount(0);
          await expect(saidSentence(page)).toHaveText(words.made("iPhone 上的快捷指令"));
        } else {
          await expect(page.getByTestId("key-swap-unsure")).toHaveText(words.swapUnsure);
          await expect(swap(page).locator(".key-acts .btn")).toHaveText([words.close]);
          expect(await said(page).count()).toBe(0);
        }
        await neverPressAgain(page);
        expect(await settled(page)).toBe(200);
        expect(await sent()).toBe(1);
        expect(read.n).toBe(reaches ? 2 : 1);
        expect((await state(request)).keys).toBe(reaches ? 4 : 3);
      });
  }

  test("a key made, failing with no answer of the core's at all, and the list cannot be read either: not known, in the card, with nothing to press but \"Close\"; closed, the list is read again and has the key the core made (web#596)", async ({ page, request }) => {
    await open(page, request);
    await fillNew(page);
    const sent = await noAnswerAtAll(page, true);
    await page.route(KEYS, (route) => (route.request().method() !== "GET" ? route.fallback() : route.abort()));
    await page.getByTestId("key-new-create").click();
    await expect(page.getByTestId("key-new-unsure")).toHaveText(NEW_UNSURE);
    await expect(sheet(page).locator(".key-acts .btn")).toHaveText(["先关掉"]);
    await neverPressAgain(page);
    await page.unroute(KEYS);
    await page.getByTestId("key-new-close").click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(pick(page).locator("option")).toHaveCount(6);
    expect(await sent()).toBe(1);
    expect((await state(request)).keys).toBe(4);
  });

  // web#596, the other half: the answer is a key as the core lists one, and has neither the key's text nor the word
  // that a copy of it is kept (`can_copy`). The text can then be had from nowhere, so the card does not say "made":
  // the list is read, once, and says, in the words there already are. Where no copy is kept, that is the sentence of
  // a key that can never be copied, with nothing to press but "Close"; "Get a new one" says the same. Where the list
  // says copies are kept, the key can be copied from there and is said as made. An answer that says a copy is kept
  // is every key made in this file where copies are kept: made, as it always was.
  /**
   * The request that makes a key is answered by the key without its text and without the word of a kept copy.
   * `reaches`: the core makes it. `word`: what the answer holds of `can_copy`, which is otherwise `false`; `{}` leaves it out.
   */
  async function noTextInAnswer(page: Page, reaches = true, word: Record<string, unknown> = { can_copy: false }) {
    const seen = { n: 0 };
    await page.route(KEYS, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      seen.n++;
      const body = JSON.parse(route.request().postData() ?? "{}") as { name: string; kind: string };
      let made: Record<string, unknown> = { id: "key_00000000000a", name: body.name, kind: body.kind, source: "key", revoked_at: null, expired: false };
      if (reaches) {
        const { key: _text, can_copy: _copy, ...listed } = (await (await route.fetch()).json()) as Record<string, unknown>;
        made = listed;
      }
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ...made, ...word }) });
    });
    return seen;
  }
  /** The list that is read from here on says that no copy of a key is kept. */
  const listSaysNoCopy = (page: Page) =>
    page.route(KEYS, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const list = (await res.json()) as { switches: Record<string, boolean> };
      await route.fulfill({ response: res, body: JSON.stringify({ ...list, switches: { ...list.switches, key_copy: false } }) });
    });
  const SWAP_LOST = { zh: "「iPhone 上的快捷指令」建好了，但钥匙没送到这里，这一把复制不出来了。把它撤掉，再建一把。", en: "“iPhone 上的快捷指令” was made, but its key never reached this page, so it can’t be copied. Revoke it and create a new one." };
  for (const lang of ["zh", "en"] as const) {
    const words = WORDS[lang];
    const inLang = async (page: Page) => {
      if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    };
    test(`a key made where no copy of a key is kept, answered by a key with no text and no word of a kept copy, in ${lang}: the list is read once and the card says the key can never be copied, with nothing to press but "Close"; never "made" (web#596)`, async ({ page, request }) => {
      await inLang(page);
      await open(page, request, false);
      await fillNew(page);
      const sent = await noTextInAnswer(page);
      const read = reads(page, KEYS);
      await page.getByTestId("key-new-create").click();
      await expect(page.getByTestId("key-new-lost")).toHaveText(words.lost);
      await expect(sheet(page).locator(".key-acts .btn")).toHaveText([words.close]);
      await expect(page.getByTestId("key-new-name")).toHaveValue("阳台那台的助手");
      expect(await said(page).count()).toBe(0);
      await neverPressAgain(page);
      expect(await settled(page)).toBe(200);
      expect(sent.n).toBe(1);
      expect(read.n).toBe(1);
      expect((await state(request)).keys).toBe(4);
    });

    test(`"Get a new one", answered by a key with no text and no word of a kept copy, and the list says no copy is kept, in ${lang}: the card says the same sentence of a key that can never be copied, with nothing to press but "Close" (web#596)`, async ({ page, request }) => {
      await inLang(page);
      const ids = await open(page, request);
      await pick(page).selectOption(ids[1]);
      await page.getByTestId("key-swap-open").click();
      const sent = await noTextInAnswer(page);
      await listSaysNoCopy(page);
      const read = reads(page, KEYS);
      await page.getByTestId("key-swap-do").click();
      await expect(page.getByTestId("key-swap-lost")).toHaveText(SWAP_LOST[lang]);
      await expect(swap(page).locator(".key-acts .btn")).toHaveText([words.close]);
      expect(await said(page).count()).toBe(0);
      await neverPressAgain(page);
      expect(await settled(page)).toBe(200);
      expect(sent.n).toBe(1);
      expect(read.n).toBe(1);
      expect((await state(request)).keys).toBe(4);
    });
  }

  test("a key made where no copy of a key is kept, answered by a key with no text and no word of a kept copy, and the list has no such key: not known, with nothing to press but \"Close\"; never \"made\" (web#596)", async ({ page, request }) => {
    await open(page, request, false);
    await fillNew(page);
    const sent = await noTextInAnswer(page, false);
    const read = reads(page, KEYS);
    await page.getByTestId("key-new-create").click();
    await newUnsure(page, request);
    expect(await said(page).count()).toBe(0);
    expect(await settled(page)).toBe(200);
    expect(sent.n).toBe(1);
    expect(read.n).toBe(1);
  });

  test("a key made where copies are kept, answered by a key with no text and no word of a kept copy: the list is read, has the key and says copies are kept, and the key is said as made (web#596)", async ({ page, request }) => {
    await open(page, request);
    await fillNew(page);
    const sent = await noTextInAnswer(page);
    const read = reads(page, KEYS);
    await page.getByTestId("key-new-create").click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText(WORDS.zh.made("阳台那台的助手"));
    await expect(pick(page).locator("option:checked")).toContainText("阳台那台的助手");
    expect(await settled(page)).toBe(200);
    expect(sent.n).toBe(1);
    // Once to learn what became of the key, and once more as for any key made.
    expect(read.n).toBe(2);
    expect((await state(request)).keys).toBe(4);
  });

  // Only the word itself, `true`, says that a copy is kept (PR #615 c8052022750). An answer that leaves it out, or
  // holds something there that is no boolean, has not said so: it is taken as the answer above, and the list is read.
  const NO_WORD: [string, Record<string, unknown>][] = [
    ["left out", {}],
    ["null", { can_copy: null }],
    ['the text "true"', { can_copy: "true" }],
    ["the number 1", { can_copy: 1 }],
  ];
  for (const [what, word] of NO_WORD) {
    test(`a key made where no copy of a key is kept, answered by a key with no text whose word of a kept copy is ${what}: taken as no word of a kept copy; the list is read once and the card says the key can never be copied, with nothing to press but "Close"; never "made" (web#596)`, async ({ page, request }) => {
      await open(page, request, false);
      await fillNew(page);
      const sent = await noTextInAnswer(page, true, word);
      const read = reads(page, KEYS);
      await page.getByTestId("key-new-create").click();
      await expect(page.getByTestId("key-new-lost")).toHaveText(WORDS.zh.lost);
      await expect(sheet(page).locator(".key-acts .btn")).toHaveText([WORDS.zh.close]);
      expect(await said(page).count()).toBe(0);
      await neverPressAgain(page);
      expect(await settled(page)).toBe(200);
      expect(sent.n).toBe(1);
      expect(read.n).toBe(1);
      expect((await state(request)).keys).toBe(4);
    });
  }

  test('"Get a new one", answered by a key with no text whose word of a kept copy is left out, and the list says no copy is kept: taken as no word of a kept copy; the card says the sentence of a key that can never be copied, with nothing to press but "Close" (web#596)', async ({ page, request }) => {
    const ids = await open(page, request);
    await pick(page).selectOption(ids[1]);
    await page.getByTestId("key-swap-open").click();
    const sent = await noTextInAnswer(page, true, {});
    await listSaysNoCopy(page);
    const read = reads(page, KEYS);
    await page.getByTestId("key-swap-do").click();
    await expect(page.getByTestId("key-swap-lost")).toHaveText(SWAP_LOST.zh);
    await expect(swap(page).locator(".key-acts .btn")).toHaveText([WORDS.zh.close]);
    expect(await said(page).count()).toBe(0);
    await neverPressAgain(page);
    expect(await settled(page)).toBe(200);
    expect(sent.n).toBe(1);
    expect(read.n).toBe(1);
    expect((await state(request)).keys).toBe(4);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// The signed-in devices and the assistants connected earlier.
// ---------------------------------------------------------------------------------------------------------------
test.describe("the rows", () => {
  const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
  /** Two rows in use and three not used for long. */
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
  const ROW = /\/v1\/device-groups\/dg_[^/]+$/;
  const LIST = /\/v1\/device-groups$/;
  const STALE = /\/v1\/device-groups\/stale\/revoke$/;
  const ASSISTANT = /\/v1\/assistants\/[^/]+$/;
  const ASSISTANTS = /\/v1\/assistants$/;
  const rows = (page: Page) => page.getByTestId("device-rows");
  const row = (page: Page, name: string) => rows(page).locator(".key-row", { has: page.locator(".key-row-name > b", { hasText: new RegExp(`^${name}$`) }) });
  const mine = (page: Page) => rows(page).locator(".key-row", { has: page.locator(".key-chip[data-here]") });
  const names = (page: Page) => rows(page).locator(".key-row .key-row-name > b");
  const old = (page: Page, name: string) => page.getByTestId("earlier").locator(".key-row", { has: page.locator(".key-row-name > b", { hasText: new RegExp(`^${name}$`) }) });
  const UNSURE = "没拿到确切的回音，不确定刚才那一步做成了没有。点「再看一次」，看列表现在是什么样。";

  /** Signs in, puts the rows there as this device sees them, and reads the page again. */
  async function open(page: Page, request: APIRequestContext) {
    await signIn(page, "/assistants/devices");
    const res = await request.post("/__test/devices", { data: { mine: 7, rows: ROWS, old: OLD }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    await page.reload();
    await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
    await expect(rows(page).locator(".key-row").first()).toBeVisible();
  }

  held<void>({
    what: "a row of sign-ins revoked",
    method: "DELETE",
    at: ROW,
    list: LIST,
    ask: async (page, request) => {
      await open(page, request);
      await row(page, "Safari · iPhone").locator(".key-row-head").click();
    },
    press: (page) => page.getByTestId("row-revoke").click(),
    done: async (page) => {
      await expect(saidSentence(page)).toHaveText("已撤掉「Safari · iPhone」");
      await expect(said(page)).not.toHaveClass(/\bbad\b/);
      await expect(row(page, "Safari · iPhone")).toHaveCount(0);
      await expect(names(page)).toHaveCount(5);
    },
    not: async (page) => {
      await wrong(page, "没撤成，这一行现在还登录着。再点一次「撤掉这一行」。");
      await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    },
    // The core's own sentence, and the rows are not read for it (web#600).
    refused: (page) => wrong(page, REFUSED_WORDS),
    refusedReads: 0,
  });

  held<void>({
    what: "this device's other sign-ins revoked",
    method: "DELETE",
    at: ROW,
    list: LIST,
    ask: async (page, request) => {
      await open(page, request);
      await mine(page).locator(".key-row-head").click();
    },
    press: (page) => page.getByTestId("row-revoke").click(),
    done: async (page) => {
      await expect(saidSentence(page)).toHaveText("已撤掉另外 7 次登录");
      await expect(said(page)).not.toHaveClass(/\bbad\b/);
      await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚");
    },
    not: async (page) => {
      await wrong(page, "没撤成，另外那 7 次登录现在还有效。再点一次。");
      await expect(mine(page).locator(".key-row-last")).toHaveText("上次：刚刚 · 共 8 次登录");
    },
    refused: (page) => wrong(page, REFUSED_WORDS),
    refusedReads: 0,
  });

  held<void>({
    what: "a row renamed",
    method: "PATCH",
    at: ROW,
    list: LIST,
    ask: async (page, request) => {
      await open(page, request);
      await row(page, "Safari · iPhone").locator(".key-row-head").click();
      await page.getByTestId("row-rename-open").click();
      await page.getByTestId("row-rename").locator("input").fill("我的手机");
    },
    press: (page) => page.getByTestId("row-rename-save").click(),
    done: async (page) => {
      await expect(page.getByTestId("row-rename")).toHaveCount(0);
      await expect(row(page, "我的手机").locator(".key-row-open")).toBeVisible();
      await expect(row(page, "Safari · iPhone")).toHaveCount(0);
      expect(await said(page).count()).toBe(0);
    },
    not: async (page) => {
      await wrong(page, "名字没存上，还是原来那个。再点一次「存好」。");
      await expect(page.getByTestId("row-rename").locator("input")).toHaveValue("我的手机");
    },
    refused: (page) => wrong(page, REFUSED_WORDS),
    refusedReads: 0,
  });

  held<void>({
    what: "the rows not used for long revoked together",
    method: "POST",
    at: STALE,
    list: LIST,
    ask: async (page, request) => {
      await open(page, request);
      await page.getByTestId("stale-revoke-open").click();
    },
    press: (page) => page.getByTestId("stale-revoke-do").click(),
    // Said without a number: only the answer that was not the core's had it.
    done: async (page) => {
      await expect(page.getByTestId("stale-revoke")).toHaveCount(0);
      await expect(saidSentence(page)).toHaveText("很久没用的都撤掉了");
      await expect(names(page)).toHaveCount(3);
    },
    not: (page) => expect(page.getByTestId("stale-revoke-failed")).toHaveText("还剩 3 行没撤掉，现在还登录着。再点一次「都撤掉」。"),
    refused: (page) => expect(page.getByTestId("stale-revoke-failed")).toHaveText("没撤成，这些登录现在还有效。再点一次。"),
    refusedReads: 0,
  });

  held<void>({
    what: "an assistant connected earlier removed",
    method: "DELETE",
    at: ASSISTANT,
    list: ASSISTANTS,
    ask: async (page, request) => {
      await open(page, request);
      await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    },
    press: (page) => page.getByTestId("earlier-remove-do").click(),
    done: async (page) => {
      await expect(page.getByTestId("earlier-remove")).toHaveCount(0);
      await expect(saidSentence(page)).toHaveText("已撤掉「my-test-agent」");
      await expect(old(page, "my-test-agent")).toHaveCount(0);
    },
    not: async (page) => {
      await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
      await expect(old(page, "my-test-agent")).toHaveCount(1);
    },
    refused: (page) => expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。"),
    // What is left is always what the list says: it is read after the requests, whatever they came to. And the row
    // that keeps what is left has the block read the assistants once more, as it did before.
    refusedReads: 2,
    notReads: 2,
  });

  const NOT_ITEMS: [string, unknown[]][] = [
    ["[null]", [null]],
    ["an item with only its id", [{ id: "dg_made_up" }]],
    ['["x"]', ["x"]],
    ["[{}]", [{}]],
  ];

  test("the rows not used for long, answered by a 500, and the rows that are read are no rows, in each of the four ways: the card says it is not known, never that they were revoked; with rows that are rows, it says how many are left", async ({ page, request }) => {
    await open(page, request);
    const sent = await answered(page, "POST", STALE, page_(500, "Internal Server Error"), false);
    const listIs = (groups: unknown[]) => page.route(LIST, (route) => (route.request().method() !== "GET" ? route.fallback() : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ groups }) })));
    await page.getByTestId("stale-revoke-open").click();
    await listIs(NOT_ITEMS[0][1]);
    await page.getByTestId("stale-revoke-do").click();
    for (const [, groups] of NOT_ITEMS.slice(1)) {
      await expect(page.getByTestId("stale-revoke-unsure")).toHaveText("没拿到确切的回音，不确定很久没用的那几行撤掉了没有。点「再看一次」，看它们还在不在列表里。");
      await expect(page.getByTestId("stale-revoke-look")).toBeEnabled();
      expect(await said(page).count()).toBe(0);
      await page.unroute(LIST);
      await listIs(groups);
      const again = page.waitForResponse((r) => LIST.test(r.url()) && r.request().method() === "GET");
      await page.getByTestId("stale-revoke-look").click();
      await again;
    }
    await expect(page.getByTestId("stale-revoke-unsure")).toBeVisible();
    await expect(page.getByTestId("stale-revoke-look")).toBeEnabled();
    await page.unroute(LIST);
    await page.getByTestId("stale-revoke-look").click();
    await expect(page.getByTestId("stale-revoke-failed")).toHaveText("还剩 3 行没撤掉，现在还登录着。再点一次「都撤掉」。");
    expect(sent.n).toBe(1);
  });

  test("a row revoked, answered by a 504 in the core's form, and the rows that are read are no rows: not known, said in the notice with \"Check again\", and the row is not said to be revoked", async ({ page, request }) => {
    await open(page, request);
    const sent = await answered(page, "DELETE", ROW, cores(504, "timeout", "核心没来得及回答。"), false);
    await page.route(LIST, (route) => (route.request().method() !== "GET" ? route.fallback() : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ groups: [{}] }) })));
    await row(page, "Safari · iPhone").locator(".key-row-head").click();
    await page.getByTestId("row-revoke").click();
    await expect(saidSentence(page)).toHaveText(UNSURE);
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    await expect(said(page).locator(".said-act")).toHaveText(["再看一次"]);
    await expect(row(page, "Safari · iPhone")).toHaveCount(1);
    expect(sent.n).toBe(1);
  });

  test("an assistant removed, answered by a 200 that is not the core's 204, and the assistants cannot be read: the card says it is not known, and never that it was removed", async ({ page, request }) => {
    await open(page, request);
    const sent = await answered(page, "DELETE", ASSISTANT, { status: 200, contentType: "application/json", body: "{}" }, false);
    await page.route(ASSISTANTS, (route) => (route.request().method() !== "GET" ? route.fallback() : route.abort()));
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await page.getByTestId("earlier-remove-do").click();
    await expect(page.getByTestId("earlier-remove-unsure")).toHaveText(UNSURE);
    await expect(page.getByTestId("earlier-remove").locator(".key-acts .btn")).toHaveText(["先关掉", "再看一次"]);
    expect(await said(page).count()).toBe(0);
    await expect(old(page, "my-test-agent")).toHaveCount(1);
    expect(sent.n).toBe(1);
  });

  test("an assistant removed, answered by a 500, and the assistants that are read are no assistants, in each of the four ways: the card says it is not known, never that it was removed; with a list that is one, it can still connect", async ({ page, request }) => {
    await open(page, request);
    const sent = await answered(page, "DELETE", ASSISTANT, cores(500, "server_error", "核心出了问题。"), false);
    const listIs = (assistants: unknown[]) =>
      page.route(ASSISTANTS, (route) => (route.request().method() !== "GET" ? route.fallback() : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assistants, connect_url: "https://example.com/mcp" }) })));
    await old(page, "my-test-agent").getByTestId("earlier-remove-open").click();
    await listIs(NOT_ITEMS[0][1]);
    await page.getByTestId("earlier-remove-do").click();
    for (const [, assistants] of NOT_ITEMS.slice(1)) {
      await expect(page.getByTestId("earlier-remove-unsure")).toHaveText(UNSURE);
      await expect(page.getByTestId("earlier-remove-look")).toBeEnabled();
      expect(await said(page).count()).toBe(0);
      await page.unroute(ASSISTANTS);
      await listIs(assistants);
      const again = page.waitForResponse((r) => ASSISTANTS.test(r.url()) && r.request().method() === "GET");
      await page.getByTestId("earlier-remove-look").click();
      await again;
    }
    await expect(page.getByTestId("earlier-remove-unsure")).toHaveText(UNSURE);
    await expect(page.getByTestId("earlier-remove-look")).toBeEnabled();
    await page.unroute(ASSISTANTS);
    await page.getByTestId("earlier-remove-look").click();
    await expect(page.getByTestId("earlier-remove-failed")).toHaveText("没撤成，它现在还连得上。再点一次「撤掉」。");
    expect(sent.n).toBe(1);
  });
});
