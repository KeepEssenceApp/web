// project#8: the conversation about one item with the built-in assistant, on its own full screen, entered from the item.
// The core keeps it (contract v1.14.0: `getItemThread`, `sendItemThreadQuestion`, `updateItemThreadTurn`,
// `clearItemThread`); nothing of it is kept in this browser. The answers come from the fake core (made up from the item,
// never a model): what is checked is what the page sends, shows, finds again and clears, and how it reads what the core
// answers (what came of a question is read from the conversation, 409 is read again, 404 is "this item is gone").
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn, state, actionBar, openAgain, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

const Q1 = "这个结论根据原文哪一段？";
const Q2 = "它适用于我之前说的小团队场景吗？";
const Q3 = "沿用刚才的顺序，再核对一遍。";
const TITLE = "租约与认领：一份活怎么只归一个人";
// The words user experience settled (project#8 c7560043180), as they are.
const KEPT = {
  zh: "对话存在 KeepEssence 里，下次打开这一条可以接着聊。",
  en: "This conversation is kept in KeepEssence. Open this item again to pick it up where you left off.",
};
const CONFIRM = {
  zh: "清掉关于这一条的对话？已经存成笔记的不受影响。",
  en: "Clear the conversation about this item? Notes you saved are not affected.",
};
const DATA_OUT = {
  zh: "里面没有：已经删除的条目、文件本身的内容，和你在条目里跟助手的对话。文件只列出名称、类型和大小，要到它所在的条目里单独下载。对话里想留的回答，先存成笔记，笔记在下载里。",
  en: "It does not hold items that were already deleted, the contents of files, or your conversations with the assistant on an item. Files are listed by name, type and size; each one is downloaded separately from its own item. To keep an answer from a conversation, save it as a note first; notes are in the download.",
};
const DELETE_WHAT = {
  zh: "这会删除你的账户和里面的一切：条目、解读、每日摘要、笔记、和助手的对话、文件、设备和助手。删除后不能恢复。",
  en: "This deletes your account and everything in it: items, analyses, daily digests, notes, conversations with the assistant, files, devices and assistants. It cannot be undone.",
};
// What a question takes with it to the model service: unchanged words, now under the turns.
const SENT_ZH = "提问时，这一条（连同它的解读和精读）、这段对话的前几轮、你的规则和偏好说明（有的话）、有关笔记的摘录会发送给模型服务。";
// The core's own sentences (the fake says them as core `main` does): the page shows them and writes none in their place.
const NO_REPLY = { zh: "这次没答上来。", en: "No answer came this time." };
const MOVED = "这段对话刚刚有了新的内容，看过最新的再问。";
// The item's own page says the core's sentence for an item that is not there; the conversation's screen says its own.
const NOT_FOUND = "没有这个东西。";
const CANNOT = "这一条现在问不了。";
const NOTHING_TO_READ = "这一条还没有可用的解读，也没有可读的内容，现在问不了。";
// The words user experience settled on the pictures (web#260 c7562173968), as they are.
// The words user experience settled for the moment the old conversation is being deleted (web#260 c7570253856), as they are.
const CLEARING = { zh: "正在清掉旧对话…", en: "Clearing the old conversation…" };
// The delete failed and the turns from before are still there (web#260 c7570253856); the conversation could not be read
// again either, and the page does not know (the sentence the site already has, user experience c7570384961).
const NOT_CLEARED = { zh: "没清掉，旧对话还在。", en: "Couldn't clear it. Your old conversation is still here." };
const OFFLINE = { zh: "连不上，请稍后再试。", en: "No connection. Try again later." };
const ENTRY = { zh: { first: "聊聊这一条", again: "继续聊" }, en: { first: "Chat about this item", again: "Continue chatting" } };
/**
 * The way in on the item: beside a list narrower than 1440 the English row of buttons says "Chat", the first time
 * and after (web#510; it was 1180 before web#427 gave the three actions beside it their pictures, then 1680). The
 * dialog of "Deep dive" and a phone's page have the whole words.
 */
const onItem = (page: Page, lang: "zh" | "en", which: "first" | "again") => {
  const width = page.viewportSize()?.width ?? 0;
  return lang === "en" && width >= 1024 && width < 1440 ? "Chat" : ENTRY[lang][which];
};
const GONE = { zh: { sentence: "这一条已经不在了。", back: "‹ 回到今天" }, en: { sentence: "This item is no longer here.", back: "‹ Back to Today" } };

async function ask(page: Page, question: string) {
  await page.getByTestId("ask-box").fill(question);
  await page.getByTestId("ask-send").click();
}
const answers = (page: Page) => page.getByTestId("ask-answer");
const questions = (page: Page) => page.getByTestId("ask-question");
const hook = (request: APIRequestContext, data: Record<string, unknown>) => request.post("/__test/thread", { data });
const slow = (request: APIRequestContext, ms: number) => hook(request, { answer_ms: ms });
/** Every request this page makes from here on to a conversation (`…/thread`, any method, any item), as "METHOD path". */
function threadCalls(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (/\/thread(\/|$)/.test(path)) seen.push(`${r.method()} ${path}`);
  });
  return seen;
}
/** How many times this page has read the item itself (`GET /v1/items/<id>`) from here on. */
function itemReads(page: Page, id: string): { n: number } {
  const count = { n: 0 };
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === `/v1/items/${id}`) count.n++;
  });
  return count;
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Everything this browser keeps: the three stores a page can write to. */
const stored = (page: Page) =>
  page.evaluate(async () => ({
    local: JSON.stringify(Object.entries(localStorage)),
    session: JSON.stringify(Object.entries(sessionStorage)),
    databases: (await indexedDB.databases()).map((d) => d.name ?? ""),
  }));
/** A call to the core as this device, from outside the page (another tab, another device of the account). */
async function elsewhere(page: Page, method: "POST" | "DELETE", path: string, data?: unknown) {
  const res = await page.request.fetch(path, { method, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Accept-Language": "zh" }, data });
  expect(res.ok(), `${method} ${path}`).toBe(true);
  return res.json();
}
/**
 * The page that says the item is gone: the page's own sentence, in the colour of ordinary text and not as an alert (it
 * is nobody's mistake), the way to Today (the item is not there to go back to), and nothing to ask with.
 */
async function isGonePage(page: Page, lang: Lang = "zh") {
  const sentence = page.getByTestId("ask-gone");
  await expect(sentence).toHaveText(GONE[lang].sentence);
  await expect(page.locator("body")).not.toContainText(NOT_FOUND);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(sentence).not.toHaveClass(/bad/);
  expect(await sentence.evaluate((el) => getComputedStyle(el).color === getComputedStyle(document.body).color)).toBe(true);
  const back = page.getByTestId("ask-back");
  await expect(back).toHaveText(GONE[lang].back);
  expect(await back.getAttribute("href")).toBe("/");
  for (const id of ["ask-box", "ask-send", "ask-fail", "ask-question", "ask-answer", "ask-waiting", "chat-kept", "ask-new"]) await expect(page.getByTestId(id)).toHaveCount(0);
}

test.beforeEach(async ({ request }) => reset(request));

test("from the item, the conversation opens on its own screen; two questions, a reload, and the third goes on; back through the item it is still there", async ({ page, request }) => {
  const paths: string[] = [];
  page.on("request", (r) => paths.push(new URL(r.url()).pathname));
  await signIn(page, "/item/it_worth");
  if (wide(page)) {
    // Beside a list (a wide screen, web#285) the way in is in the row at the foot of the column, left of the three actions.
    await expect(page.getByTestId("panel-foot").getByTestId("chat-open")).toBeVisible();
    await expect(page.getByTestId("chat-open")).toHaveCount(1);
  } else {
    // The way in is on the item's page, under its reading and above the original.
    const [read, open, original] = await Promise.all([".read", '[data-testid="chat-open"]', ".original"].map(async (s) => (await page.locator(s).boundingBox())!.y));
    expect(read).toBeLessThan(open);
    expect(open).toBeLessThan(original);
  }
  await page.getByTestId("chat-open").click();
  await expect(page).toHaveURL(/\/item\/it_worth\/chat$/);
  const chat = page.getByTestId("ask");
  // Which item, and the way back to the item.
  await expect(chat.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(page.getByTestId("ask-back")).toHaveAttribute("href", "/item/it_worth");
  // Nothing takes the keyboard on arrival (B5), and nothing can be sent yet.
  await expect(page.getByTestId("ask-box")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
  await expect(page.getByTestId("ask-send")).toBeDisabled();
  // Nothing was asked by opening the conversation.
  expect((await state(request)).thread_requests).toEqual([]);

  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await expect(answers(page).first()).toContainText("第 1 问的回答");
  await expect(answers(page).first()).toContainText("原文里的这一句：「");
  await expect(questions(page).first()).toContainText(Q1);
  // Who answered and what it was given: the item, its analysis, the user's own rules.
  await expect(page.getByTestId("ask-read").first()).toHaveText("内置助手 回答 · 它读了这一条、它的解读、你的规则。");
  await expect(page.getByTestId("ask-box")).toHaveValue("");
  await ask(page, Q2);
  await expect(answers(page)).toHaveCount(2);
  await expect(answers(page).nth(1)).toContainText("第 2 问的回答");

  // A reload: both are there, in order, and the third question goes on from them.
  await page.reload();
  await expect(answers(page)).toHaveCount(2);
  await expect(questions(page)).toHaveText([new RegExp(Q1), new RegExp(Q2)]);
  await ask(page, Q3);
  await expect(answers(page)).toHaveCount(3);
  await expect(answers(page).nth(2)).toContainText("第 3 问的回答");
  // The core has the conversation: each question names the turn it follows.
  const s = await state(request);
  expect(s.thread_requests.map((r: { question: string; earlier: number }) => [r.question, r.earlier])).toEqual([[Q1, 0], [Q2, 1], [Q3, 2]]);
  expect(s.thread_requests[0].after).toBe(null);
  expect(s.thread_requests[2].after).toBe(s.thread_requests[1].turn_id);

  // Away to Today and back the ordinary way, through the item: all three are still there.
  await page.goto("/");
  await page.goto("/item/it_worth");
  await page.getByTestId("chat-open").click();
  await expect(answers(page)).toHaveCount(3);
  await expect(questions(page).nth(2)).toContainText(Q3);
  // Another item has a conversation of its own: nothing is carried over.
  await page.goto("/item/it_triaged/chat");
  await expect(page.getByTestId("ask-box")).toBeVisible();
  await expect(answers(page)).toHaveCount(0);
  // W14: the screen is not wider than the page, with the conversation on it.
  await page.goto("/item/it_worth/chat");
  await expect(answers(page)).toHaveCount(3);
  expect(await fits(page)).toBe(true);

  // The technical gate, in the browser: no request went to the old stateless question (`…/ask`), and neither a question
  // nor an answer is in anything this browser keeps.
  expect(paths.filter((p) => /\/ask(\/|$)/.test(p))).toEqual([]);
  const kept = await stored(page);
  for (const words of [Q1, Q2, Q3, "问的回答"]) expect(kept.local + kept.session, words).not.toContain(words);
  expect(kept.databases).toEqual([]);
});

for (const lang of ["zh", "en"] as const) {
  test(`${lang}, 390 wide: where the conversation is kept is one small line right under the box, there from the start and after an answer, and the box and the last answer stay on the first screen`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await pickLang(page, lang);
    await signIn(page, "/item/it_worth/chat");
    const line = page.getByTestId("chat-kept");
    const rect = async (id: string) => (await page.getByTestId(id).boundingBox())!;
    const check = async () => {
      await expect(line).toHaveText(KEPT[lang]);
      await expect(line).toBeInViewport({ ratio: 1 });
      const [box, send, kept] = await Promise.all(["ask-box", "ask-send", "chat-kept"].map(rect));
      // Right under the box: nothing between them, and no more than a few pixels of air.
      const under = Math.max(box.y + box.height, send.y + send.height);
      expect(kept.y).toBeGreaterThanOrEqual(under);
      expect(kept.y - under).toBeLessThanOrEqual(8);
      // Small and in the secondary colour; one line in Chinese, at most two in English.
      const look = await line.evaluate((el) => {
        const cs = getComputedStyle(el), probe = document.createElement("span");
        probe.style.color = "var(--ke-text-3)";
        el.appendChild(probe);
        const secondary = getComputedStyle(probe).color;
        probe.remove();
        return { size: parseFloat(cs.fontSize), body: parseFloat(getComputedStyle(document.body).fontSize), color: cs.color, secondary, lines: Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight)) };
      });
      expect(look.size).toBeLessThan(look.body);
      expect(look.color).toBe(look.secondary);
      expect(look.lines).toBeLessThanOrEqual(lang === "zh" ? 1 : 2);
      await expect(page.getByTestId("ask-box")).toBeInViewport({ ratio: 1 });
      expect(await fits(page)).toBe(true);
    };
    // Before anything is asked: it is there already, not something that appears once.
    await check();
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    await check();
    // The whole of the last answer is on the first screen, above the box.
    await expect(answers(page).last()).toBeInViewport({ ratio: 1 });
    await page.reload();
    await expect(answers(page)).toHaveCount(1);
    await check();
    await expect(answers(page).last()).toBeInViewport({ ratio: 1 });
  });
}

test("what a question takes to the model service is said under the turns, before the first question, and the box points to both lines", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  const line = page.getByTestId("ask-sent");
  await expect(line).toHaveText(SENT_ZH);
  await expect(line).toBeInViewport({ ratio: 1 });
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const [sent, box] = await Promise.all(["ask-sent", "ask-box"].map(top));
  expect(sent.y + sent.height).toBeLessThanOrEqual(box.y);
  expect(await page.getByTestId("ask-box").getAttribute("aria-describedby")).toBe("ask-sent chat-kept");
  await expect(page.locator("#ask-sent")).toHaveCount(1);
  await expect(page.locator("#chat-kept")).toHaveCount(1);
  expect((await state(request)).thread_requests).toEqual([]);
});

test("the conversation switched off by the operator (0 a day): no way in on the item, 'Deep dive' opens none, and the address says the item cannot be asked about, without the line about where it is kept", async ({ page, request }) => {
  await reset(request, { ask_per_day: 0 });
  const calls = threadCalls(page);
  await signIn(page, "/item/it_worth");
  await expect(page.locator(".original")).toBeVisible();
  await expect(page.getByTestId("chat-open")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  // 'Deep dive' is pressed once since web#286: the item is in the queue, nothing opens, and nothing of it leads to a
  // conversation. (It used to open a dialog, and the case counted that the dialog read the item no second time. The
  // press is a mark now, and a mark reads the item again as "seen" and "not interested" always did: nothing is
  // counted here any more.)
  await page.locator(".actions button", { hasText: "深挖" }).click();
  // Beside Today's list the column goes on after "Deep dive" as after a mark (web#650): the item is opened again.
  await openAgain(page, "it_worth");
  await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("dive-ask")).toHaveCount(0);
  await expect(page.getByTestId("chat-open")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.goto("/item/it_worth/chat");
  await expect(page.getByTestId("ask-unavailable")).toHaveText(CANNOT);
  for (const id of ["ask-box", "chat-kept", "ask-sent"]) await expect(page.getByTestId(id)).toHaveCount(0);
  // Switched off, the browser asked the core nothing about a conversation: no question, and no read either.
  await page.waitForLoadState("networkidle");
  expect(calls).toEqual([]);
  expect((await state(request)).thread_requests).toEqual([]);
});

for (const lang of ["zh", "en"] as const) {
  for (const perDay of [0, 50]) {
    test(`${lang}, ${perDay} questions a day: the account page says the download holds no conversation and that deleting the account deletes them`, async ({ page, request }) => {
      await reset(request, { ask_per_day: perDay });
      await pickLang(page, lang);
      await signIn(page, "/assistants/account");
      await expect(page.getByTestId("data-out")).toHaveText(DATA_OUT[lang]);
      await expect(page.getByTestId("delete-what")).toHaveText(DELETE_WHAT[lang]);
    });
  }
}

// web#286: 'Deep dive' asks nothing any more. Pressed, the item is in the queue; the way to the conversation is the
// item's own ("Chat about this item"), and going there registers nothing.
test("'Deep dive' on an item puts it into the queue and reads nothing of its conversation; the item's own way in leads to the conversation, and nothing is registered by going there", async ({ page, request }) => {
  const calls = threadCalls(page);
  await signIn(page, "/item/it_worth");
  await expect(page.getByTestId("chat-open")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(calls).toEqual(["GET /v1/items/it_worth/thread"]);
  const before = (await state(request)).counts.queue;
  /** What was asked about this item's conversation (beside Today's list the column also reads the item it goes on to). */
  const mine = () => calls.filter((c) => c.includes("/it_worth/"));
  await page.locator(".actions button", { hasText: "深挖" }).click();
  // Beside Today's list the column goes on after "Deep dive" as after a mark (web#650). What the press read of this
  // item's conversation is counted there, before the item is opened again, which reads it once as any opening does.
  if (wide(page)) {
    await expect(page.locator('[data-open-item="it_worth"]')).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(mine()).toEqual(["GET /v1/items/it_worth/thread"]);
    await openAgain(page, "it_worth");
  }
  await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("dive-ask")).toHaveCount(0);
  await expect.poll(async () => (await state(request)).counts.queue).toBe(before + 1);
  // The press read nothing of the conversation: the page has it.
  await page.waitForLoadState("networkidle");
  expect(mine()).toEqual(wide(page) ? ["GET /v1/items/it_worth/thread", "GET /v1/items/it_worth/thread"] : ["GET /v1/items/it_worth/thread"]);
  await page.getByTestId("chat-open").click();
  await expect(page).toHaveURL(/\/item\/it_worth\/chat$/);
  await expect(page.getByTestId("ask-box")).toBeVisible();
  const s = await state(request);
  expect(s.thread_requests).toEqual([]);
  expect(s.counts.queue).toBe(before + 1);
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
});

// web#260 c7569439275: the way to the conversation was in 'Deep dive', which was opened in three places. Since web#286
// 'Deep dive' opens nothing: on the item's own page the way in is the item's; a daily digest's card has none (its
// "Deep dive" queues the item, and the item's page is one press away); and the queue's "Start a deep dive" is the page
// of a queue entry, whose first button is the way in. That page reads the item itself and looks at `can_chat` itself,
// and reads the conversation itself for its word: this is the one that reads for itself.
const ENTRY_PAGE = { id: "it_queued", path: "/notes/queue?read=it_queued" } as const;

test("the conversation switched off (0 a day), a queue entry's page: no way to the conversation on it, its first button opens the item, and the browser asks the core nothing about a conversation", async ({ page, request }) => {
  const from = ENTRY_PAGE;
  await reset(request, { ask_per_day: 0 });
  const calls = threadCalls(page);
  const reads = itemReads(page, from.id);
  await signIn(page, from.path);
  const entry = page.getByTestId("queue-entry");
  await expect(entry.getByTestId("entry-item")).toHaveText("打开这一条");
  await page.waitForLoadState("networkidle");
  // It did read the item (that is where `can_chat` false came from), so the missing way in is the core's answer.
  expect(reads.n).toBeGreaterThanOrEqual(1);
  await expect(entry.getByTestId("entry-chat")).toHaveCount(0);
  await expect(entry).not.toContainText(ENTRY.zh.first);
  await expect(entry).not.toContainText(ENTRY.zh.again);
  expect(calls).toEqual([]);
  expect((await state(request)).thread_requests).toEqual([]);
});

test("the conversation on, a queue entry's page: its first button is the way to the conversation, it leads to this item's conversation, and says \"continue\" once there is one", async ({ page, request }) => {
  const from = ENTRY_PAGE;
  await signIn(page, from.path);
  const way = page.getByTestId("queue-entry").getByTestId("entry-chat");
  await expect(way).toHaveText(ENTRY.zh.first);
  const before = (await state(request)).counts.queue;
  await way.click();
  await expect(page).toHaveURL(new RegExp(`/item/${from.id}/chat$`));
  await expect(page.getByTestId("ask-back")).toHaveAttribute("href", `/item/${from.id}`);
  await expect(page.getByTestId("ask-box")).toBeVisible();
  // Nothing is registered by choosing: no question, and the queue is as it was.
  const s = await state(request);
  expect(s.thread_requests).toEqual([]);
  expect(s.counts.queue).toBe(before);
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  expect((await state(request)).thread_requests.map((r: { item_id: string }) => r.item_id)).toEqual([from.id]);
  // Opened there again: the page reads the conversation itself, and the word is the one for going on.
  await page.goto(from.path);
  await expect(way).toHaveText(ENTRY.zh.again);
});

// web#260 c7570075573: the word alone, with the conversation made where this page did not see it (another device of
// the account), so that only the page's own read of the conversation can tell. Without that read the word would
// stay the one for a first time.
test("a queue entry's page: the way in says \"chat about this item\" while the item has no conversation and \"continue\" when it has one, and the page reads that itself", async ({ page, request }) => {
  const from = ENTRY_PAGE;
  const calls = threadCalls(page);
  const read = `GET /v1/items/${from.id}/thread`;
  const answered = () => page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${from.id}/thread`);
  const way = page.getByTestId("queue-entry").getByTestId("entry-chat");

  // No conversation: the read has answered (200, no turns), and the word is the one for a first time.
  let got = answered();
  await signIn(page, from.path);
  expect((await (await got).json()).turns).toEqual([]);
  await expect(way).toHaveText(ENTRY.zh.first);
  await page.waitForLoadState("networkidle");
  await expect(way).toHaveText(ENTRY.zh.first);
  expect(calls).toEqual([read]);

  // A question asked and answered elsewhere: this page sent none, and has nothing of it.
  await elsewhere(page, "POST", `/v1/items/${from.id}/thread`, { turn_id: "elsewhere-turn-0001", after: null, question: Q1 });
  expect((await state(request)).thread_turns[from.id]).toBe(1);
  got = answered();
  await page.goto(from.path);
  expect((await (await got).json()).turns).toHaveLength(1);
  await expect(way).toHaveText(ENTRY.zh.again);
  // The second way is still there, and the page asked nothing else of the conversation: two reads.
  await expect(page.getByTestId("entry-elsewhere")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(calls).toEqual([read, read]);
});

// A core from before the conversation says nothing about it: an item's detail has no `can_chat` field. No field is no
// way in, everywhere the field is read; it is never taken for "on".
test("a core that does not say `can_chat` at all: no way in on the item, on a queue entry's page, or at the address, and the browser asks nothing about a conversation", async ({ page, request }) => {
  await reset(request, { no_can_chat: true });
  const calls = threadCalls(page);
  await signIn(page, "/item/it_worth");
  // What the page reads is what this is about: the item is there, whole, and the field is not in it.
  const detail = await (await page.request.get("/v1/items/it_worth", { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).json();
  expect(detail.id).toBe("it_worth");
  expect("can_chat" in detail).toBe(false);
  await expect(page.locator(".original")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("chat-open")).toHaveCount(0);
  // 'Deep dive' opens nothing (web#286); the page of a queue entry, which has the way in where there is one, has none.
  await page.locator(".actions button", { hasText: "深挖" }).click();
  // Beside Today's list the column goes on after "Deep dive" as after a mark (web#650): the item is opened again.
  await openAgain(page, "it_worth");
  await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("dive-ask")).toHaveCount(0);
  await page.goto(ENTRY_PAGE.path);
  await expect(page.getByTestId("queue-entry").getByTestId("entry-item")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("entry-chat")).toHaveCount(0);
  await page.goto("/item/it_worth/chat");
  await expect(page.getByTestId("ask-unavailable")).toHaveText(CANNOT);
  for (const id of ["ask-box", "chat-kept", "ask-sent"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(calls).toEqual([]);
  expect((await state(request)).thread_requests).toEqual([]);
});

// 404 straight from the request itself (not 409 and then a read): keeping an answer, a new conversation, asking again.
// The item went while the page stood open with nothing awaited, so no other request of the page finds out first.
/** The statuses the core answered this page's requests about the item's conversation with, from here on, as "METHOD status". */
function threadAnswers(page: Page): string[] {
  const seen: string[] = [];
  page.on("response", (r) => {
    if (/\/v1\/items\/it_worth\/thread(\/|$)/.test(new URL(r.url()).pathname)) seen.push(`${r.request().method()} ${r.status()}`);
  });
  return seen;
}
/** The item went while its conversation was on the page: the page still has the item's title, and keeps it over the sentence. */
async function isGoneMidway(page: Page) {
  await isGonePage(page);
  await expect(page.getByTestId("ask").getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(page.getByTestId("ask-keep")).toHaveCount(0);
  await expect(page.getByTestId("ask-retry")).toHaveCount(0);
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
}

test("'Save as a note' answered 404 (the item went meanwhile): the page is 'this item is gone', no note is made, and nothing else is said", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  const notes = (await state(request)).counts.notes;
  await hook(request, { delete_item: "it_worth" });
  const seen = threadAnswers(page);
  await page.getByTestId("ask-keep").click();
  await isGoneMidway(page);
  // It was that: the request to keep answered 404 itself, and nothing was asked after it.
  await page.waitForTimeout(1500);
  expect(seen).toEqual(["POST 404"]);
  await isGoneMidway(page);
  expect((await state(request)).counts.notes).toBe(notes);
});

test("'New conversation' confirmed and answered 404 (the item went meanwhile): the page is 'this item is gone'", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await page.getByTestId("ask-new").click();
  await expect(page.getByTestId("ask-new-yes")).toBeVisible();
  await hook(request, { delete_item: "it_worth" });
  const seen = threadAnswers(page);
  await page.getByTestId("ask-new-yes").click();
  await isGoneMidway(page);
  await page.waitForTimeout(1500);
  expect(seen).toEqual(["DELETE 404"]);
  await isGoneMidway(page);
});

test("'Ask again' answered 404 (the item went meanwhile): the page is 'this item is gone', and the question does not wait on", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await hook(request, { no_answer: true });
  await ask(page, Q1);
  await expect(page.getByTestId("ask-retry")).toBeVisible();
  await hook(request, { delete_item: "it_worth" });
  const seen = threadAnswers(page);
  await page.getByTestId("ask-retry").click();
  await isGoneMidway(page);
  await page.waitForTimeout(1500);
  expect(seen).toEqual(["POST 404"]);
  await isGoneMidway(page);
  expect((await state(request)).thread_requests.map((r: { kind: string }) => r.kind)).toEqual(["send"]);
});

test("'New conversation' pressed once clears nothing: it asks first, 'Cancel' leaves all as it was, and only the second press clears, for good", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  // Nothing to clear yet: no such control.
  await expect(page.getByTestId("ask-box")).toBeVisible();
  await expect(page.getByTestId("ask-new")).toHaveCount(0);
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await page.getByTestId("ask-new").click();
  await expect(page.getByTestId("ask-new-confirm").locator("p")).toHaveText(CONFIRM.zh);
  await expect(page.getByTestId("ask-new-yes")).toHaveText("清掉，开始新对话");
  await expect(page.getByTestId("ask-new-no")).toHaveText("取消");
  // One press: the page and the core both still have the conversation, also after a reload.
  await expect(answers(page)).toHaveCount(1);
  expect((await state(request)).thread_turns).toEqual({ it_worth: 1 });
  await page.reload();
  await expect(answers(page)).toHaveCount(1);
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-no").click();
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
  await expect(answers(page)).toHaveCount(1);
  expect((await state(request)).thread_turns).toEqual({ it_worth: 1 });
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-yes").click();
  await expect(answers(page)).toHaveCount(0);
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
  expect((await state(request)).thread_turns).toEqual({});
  await page.reload();
  await expect(page.getByTestId("ask-box")).toBeVisible();
  await expect(questions(page)).toHaveCount(0);
  // The new conversation starts from nothing: its first answer is a first answer.
  await ask(page, Q2);
  await expect(answers(page).first()).toContainText("第 1 问的回答");
});

test("a new conversation while an answer is awaited: the conversation is cleared, and no answer shows up afterwards", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await slow(request, 2000);
  await ask(page, Q2);
  await expect(page.getByTestId("ask-waiting")).toHaveText("内置助手正在读这一条…");
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-yes").click();
  await expect(questions(page)).toHaveCount(0);
  // Longer than the answer took: it does not come back, here or after a reload, and nothing is said about it.
  await page.waitForTimeout(2600);
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(page.getByTestId("ask-box")).toHaveValue("");
  await page.reload();
  await expect(page.getByTestId("ask-box")).toBeVisible();
  await expect(questions(page)).toHaveCount(0);
  await expect(answers(page)).toHaveCount(0);
});

test("a question sent while 'new conversation' is still deleting the old one goes nowhere and stays in the box, by the button and by Ctrl+Enter; once the delete is back it is asked in the new conversation", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  // The delete is held from here until it is let go.
  let letGo = () => {};
  const held = new Promise<void>((done) => (letGo = done));
  let deletes = 0;
  await page.route("**/v1/items/it_worth/thread", async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    deletes++;
    await held;
    await route.continue();
  });
  const calls = threadCalls(page);
  const box = page.getByTestId("ask-box");
  const send = page.getByTestId("ask-send");
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-yes").click();
  await expect.poll(() => deletes).toBe(1);
  // The box is not locked: the next question can be typed. The button cannot be pressed, and the page says what it waits for.
  await box.fill(Q2);
  await expect(box).toBeEnabled();
  await expect(send).toBeDisabled();
  await expect(page.getByTestId("ask-clearing")).toHaveText(CLEARING.zh);
  await send.click({ force: true });
  await box.press("Control+Enter");
  await page.waitForTimeout(400);
  // Nothing was asked: no request left the browser, and the core recorded only the first question.
  expect(calls.filter((c) => !c.startsWith("DELETE"))).toEqual([]);
  expect((await state(request)).thread_requests.map((r: { question: string }) => r.question)).toEqual([Q1]);
  await expect(box).toHaveValue(Q2);
  await expect(box).toBeFocused();
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  letGo();
  // An empty new conversation, the words still in the box, and nothing left of the wait.
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-clearing")).toHaveCount(0);
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
  await expect(box).toHaveValue(Q2);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  expect((await state(request)).thread_turns).toEqual({});
  await expect(send).toBeEnabled();
  await send.click();
  await expect(questions(page)).toHaveCount(1);
  await expect(questions(page).first()).toContainText(Q2);
  await expect(answers(page).first()).toContainText("第 1 问的回答");
  await expect(box).toHaveValue("");
  expect((await state(request)).thread_turns).toEqual({ it_worth: 1 });
  expect((await state(request)).thread_requests.at(-1)).toMatchObject({ kind: "send", question: Q2, after: null, earlier: 0 });
});

test("the delete of 'new conversation' answered 500: the page says it was not cleared and the old conversation is still here; the turns, the words in the box and the buttons are all there, and a second press clears", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  let refuse = true;
  await page.route("**/v1/items/it_worth/thread", (route) =>
    refuse && route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: { code: "server_error", message: "x" } } }) : route.continue(),
  );
  const box = page.getByTestId("ask-box");
  await box.fill(Q2);
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-yes").click();
  await expect(page.getByTestId("ask-fail")).toHaveText(NOT_CLEARED.zh);
  await expect(page.getByTestId("ask-clearing")).toHaveCount(0);
  await expect(page.getByTestId("ask-send")).toBeEnabled();
  await expect(box).toHaveValue(Q2);
  await expect(questions(page)).toHaveCount(1);
  await expect(answers(page)).toHaveCount(1);
  expect((await state(request)).thread_turns).toEqual({ it_worth: 1 });
  // The confirmation is still there and can be pressed again; this time the core does it.
  refuse = false;
  await expect(page.getByTestId("ask-new-yes")).toBeEnabled();
  await page.getByTestId("ask-new-yes").click();
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(box).toHaveValue(Q2);
  expect((await state(request)).thread_turns).toEqual({});
});

test("the delete of 'new conversation' gets no answer, and neither does the read after it: each is given ten seconds and taken back, the buttons come back, the words stay, and the page does not say the old conversation is still here", async ({ page, request }) => {
  await page.clock.install();
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  // While the answer was awaited the page asked what came of it, a second apart (`POLL_MS`), by a timer; the timer is
  // taken away by the work the page does after it has drawn the answer, a frame or so later. A case that got to
  // `pauseAt` below inside that frame jumped the clock a second on with the timer still set: the jump fired it, the
  // read (`GET`) fell into the route below, and the held calls were ["GET", "DELETE"] (web#423; one in some thousands
  // of runs on a busy machine). So the page's clock is first run on by one such interval, in order, which a jump is
  // not: what the drawing left to do is done and the timer is gone, or, had the answer been that slow, it has fired
  // and asked the core, before anything is held. No real time is waited.
  await page.clock.runFor(1_000);
  // From here nothing about the conversation reaches the core or comes back: the requests are held in the browser.
  const heldCalls: string[] = [];
  await page.route("**/v1/items/it_worth/thread", (route) => void heldCalls.push(route.request().method()));
  const takenBack: string[] = [];
  page.on("requestfailed", (r) => {
    if (/\/thread$/.test(new URL(r.url()).pathname)) takenBack.push(r.method());
  });
  const box = page.getByTestId("ask-box");
  const send = page.getByTestId("ask-send");
  // The page's clock stands still from here and moves only when this case moves it. Left running, real time was
  // added to every step: "just short of ten seconds" had about half a second to spare, and a busy machine used it up
  // (web#316).
  await page.clock.pauseAt(Date.now() + 1_000);
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-yes").click();
  await expect.poll(() => heldCalls).toEqual(["DELETE"]);
  await box.fill(Q2);
  await expect(send).toBeDisabled();
  await expect(page.getByTestId("ask-clearing")).toHaveText(CLEARING.zh);
  // Just short of ten seconds: still waiting, nothing taken back.
  await page.clock.runFor(9_000);
  expect(takenBack).toEqual([]);
  await expect(send).toBeDisabled();
  // Ten seconds: the browser takes the delete back, and the conversation is read again.
  await page.clock.runFor(1_500);
  await expect.poll(() => takenBack).toEqual(["DELETE"]);
  await expect.poll(() => heldCalls).toEqual(["DELETE", "GET"]);
  await expect(send).toBeDisabled();
  await page.clock.runFor(9_000);
  expect(takenBack).toEqual(["DELETE"]);
  await expect(send).toBeDisabled();
  // Ten more: the read is taken back too, and the page is the user's again.
  await page.clock.runFor(1_500);
  await expect.poll(() => takenBack).toEqual(["DELETE", "GET"]);
  await expect(send).toBeEnabled();
  await expect(page.getByTestId("ask-clearing")).toHaveCount(0);
  await expect(page.getByTestId("ask-fail")).toHaveText(OFFLINE.zh);
  await expect(page.locator("body")).not.toContainText("旧对话还在");
  await expect(box).toHaveValue(Q2);
  // What was on the page stays on it, and the confirmation can be pressed again.
  await expect(questions(page)).toHaveCount(1);
  await expect(answers(page)).toHaveCount(1);
  await expect(page.getByTestId("ask-new-yes")).toBeEnabled();
  // The delete never reached the core.
  expect((await state(request)).thread_turns).toEqual({ it_worth: 1 });
});

test("the delete of 'new conversation' is carried out but its answer never comes: after ten seconds the page reads the conversation, finds it cleared, and is the empty new conversation with nothing said; the words in the box are asked in it", async ({ page, request }) => {
  await page.clock.install();
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  let done = 0;
  await page.route("**/v1/items/it_worth/thread", async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    // The core carries the delete out; its answer is never handed to the page.
    await route.fetch();
    done++;
  });
  const box = page.getByTestId("ask-box");
  const send = page.getByTestId("ask-send");
  await box.fill(Q2);
  await page.getByTestId("ask-new").click();
  await page.getByTestId("ask-new-yes").click();
  await expect.poll(() => done).toBe(1);
  expect((await state(request)).thread_turns).toEqual({});
  await expect(send).toBeDisabled();
  await expect(questions(page)).toHaveCount(1);
  await page.clock.runFor(10_500);
  await expect(questions(page)).toHaveCount(0);
  await expect(answers(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("没清掉");
  await expect(page.getByTestId("ask-clearing")).toHaveCount(0);
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
  await expect(box).toHaveValue(Q2);
  await expect(send).toBeEnabled();
  await send.click();
  await expect(questions(page)).toHaveCount(1);
  await expect(questions(page).first()).toContainText(Q2);
  await expect(answers(page).first()).toContainText("第 1 问的回答");
  expect((await state(request)).thread_requests.at(-1)).toMatchObject({ kind: "send", question: Q2, after: null, earlier: 0 });
});

test("an answer kept as a note: the note is of this item, signed, and the conversation still leads to it after a reload", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  const before = (await state(request)).counts.notes;
  // The same words as the button that keeps a pasted text as a note.
  await expect(page.getByTestId("ask-keep")).toHaveText("存成笔记");
  await page.getByTestId("ask-keep").click();
  await expect(page.getByTestId("ask-kept")).toContainText("已存成笔记。");
  expect((await state(request)).counts.notes).toBe(before + 1);
  await page.reload();
  await expect(page.getByTestId("ask-kept")).toHaveCount(1);
  await expect(page.getByTestId("ask-keep")).toHaveCount(0);
  await page.getByTestId("ask-kept").getByRole("link", { name: "看这份笔记" }).click();
  await expect(page).toHaveURL(/\/notes\/n_/);
  await expect(page.locator("body")).toContainText(TITLE);
  await expect(page.locator("body")).toContainText(`问：${Q1}`);
  await expect(page.locator("body")).toContainText("第 1 问的回答");
  await expect(page.locator("body")).toContainText("内置助手");
});

// project#8 c7560062065 (cto c7560018646): a note that came back takes the item out of the deep-dive queue, and the item's
// page says what the core says after it.
test("an item in the deep-dive queue: asked, answered, the answer kept as a note, and back on the item's page nothing says it is in the queue", async ({ page, request }) => {
  await signIn(page, "/item/it_queued");
  const bar = actionBar(page);
  // In the queue: the mark, the way out of the queue, and the line about what the queue does for its days.
  await expect(bar).toContainText("在深挖队列里");
  await expect(bar.getByRole("button", { name: "移出队列" })).toBeVisible();
  const queued = (await state(request)).counts.queue;
  await page.getByTestId("chat-open").click();
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  // Asking alone leaves it in the queue.
  expect((await state(request)).counts.queue).toBe(queued);
  await page.getByTestId("ask-keep").click();
  await expect(page.getByTestId("ask-kept")).toBeVisible();
  expect((await state(request)).counts.queue).toBe(queued - 1);
  await page.getByTestId("ask-back").click();
  await expect(page).toHaveURL(/\/item\/it_queued$/);
  await expect(page.locator(".original")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("在深挖队列里");
  await expect(page.getByRole("button", { name: "移出队列" })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("没有动静会移出队列");
  // The line under the title is the item's own again (its days), whatever it said while the item was queued.
  expect((await page.locator(".page.reading header .quiet.small").first().innerText()).trim()).not.toContain("队列");
  // Today's card follows too.
  await page.goto("/");
  await expect(page.locator('[data-item="it_queued"]')).not.toContainText("在深挖队列里");
});

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: a question that gets no answer shows the core's own sentence and the page's 'ask again'; asked again, it is answered`, async ({ page, request }) => {
    await pickLang(page, lang);
    await signIn(page, "/item/it_worth/chat");
    await hook(request, { no_answer: true });
    await ask(page, Q1);
    const failed = page.getByTestId("ask-failed");
    // The sentence is the core's `failure`, whole and alone; the button is the page's.
    await expect(failed.getByTestId("ask-failure")).toHaveText(NO_REPLY[lang]);
    await expect(failed.getByTestId("ask-retry")).toHaveText(lang === "zh" ? "再问一次" : "Ask again");
    await expect(page.locator("body")).not.toContainText("可以再问一次");
    await expect(answers(page)).toHaveCount(0);
    // It stays after a reload, to be asked again.
    await page.reload();
    await expect(page.getByTestId("ask-failure")).toHaveText(NO_REPLY[lang]);
    await page.getByTestId("ask-retry").click();
    await expect(answers(page)).toHaveCount(1);
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    await expect(questions(page)).toHaveCount(1);
    const s = await state(request);
    expect(s.thread_requests.map((r: { kind: string }) => r.kind)).toEqual(["send", "retry"]);
    expect(s.thread_requests[1].turn_id).toBe(s.thread_requests[0].turn_id);
  });
}

test("a question is shown as waiting at once, the next can be typed and not sent meanwhile; a page reloaded while the answer is awaited shows the wait, and then the answer", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await slow(request, 2500);
  await ask(page, Q1);
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await expect(questions(page)).toHaveText([new RegExp(Q1)]);
  await page.getByTestId("ask-box").fill(Q2);
  await expect(page.getByTestId("ask-send")).toBeDisabled();
  await page.getByTestId("ask-box").press("Control+Enter");
  await page.reload();
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await expect(answers(page)).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
  // Asked once: neither the keys nor the reload sent anything more.
  expect((await state(request)).thread_requests).toHaveLength(1);
});

// project#8 c7557516905: 409 says only that the conversation is not as the page thought. The page reads it again and
// shows what is there; the core's sentence stays when the conversation could be read.
test("a question refused with 409 (asked elsewhere meanwhile): the conversation is read again and shown as it is, the core's sentence is said, and the question is back in the box", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  // Another device of the account asks the next question: this page has not seen it.
  const first = (await state(request)).thread_requests[0].turn_id;
  await elsewhere(page, "POST", "/v1/items/it_worth/thread", { turn_id: "elsewhere-turn-0001", after: first, question: Q2 });
  await ask(page, Q3);
  await expect(page.getByTestId("ask-fail")).toHaveText(MOVED);
  // What the core has now: the other device's question and its answer. This page's question was not recorded.
  await expect(questions(page)).toHaveText([new RegExp(Q1), new RegExp(Q2)]);
  await expect(answers(page)).toHaveCount(2);
  await expect(page.getByTestId("ask-box")).toHaveValue(Q3);
  expect((await state(request)).thread_requests.map((r: { question: string }) => r.question)).toEqual([Q1, Q2]);
  // Asked again from what is on the page now, it goes through.
  await page.getByTestId("ask-send").click();
  await expect(answers(page)).toHaveCount(3);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
});

test("a question refused with 409 and the conversation read again says 404: the page is 'this item is gone', and the 409's sentence is not shown", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  // The item goes between the start of the next question and its recording: the core answers 409, and every read after it 404.
  await hook(request, { gone_at_question: true });
  const seen: number[] = [];
  page.on("response", (r) => {
    if (/\/v1\/items\/it_worth\/thread$/.test(new URL(r.url()).pathname)) seen.push(r.status());
  });
  await ask(page, Q2);
  await isGonePage(page);
  await expect(page.locator("body")).not.toContainText(MOVED);
  // It was that: the question answered 409, the reading after it 404.
  expect(seen.slice(0, 2)).toEqual([409, 404]);
  // And it stays so: nothing asks on.
  await page.waitForTimeout(1500);
  await isGonePage(page);
});

test("'ask again' refused with 409 and the conversation read again says 404: the page is 'this item is gone'", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await hook(request, { no_answer: true });
  await ask(page, Q1);
  await expect(page.getByTestId("ask-retry")).toBeVisible();
  await hook(request, { gone_at_question: true });
  await page.getByTestId("ask-retry").click();
  await isGonePage(page);
  await expect(page.locator("body")).not.toContainText(MOVED);
});

test("'ask again' refused with 409 while the item is still there: the conversation is shown as read again, with the core's sentence", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await hook(request, { no_answer: true });
  await ask(page, Q1);
  await expect(page.getByTestId("ask-retry")).toBeVisible();
  await hook(request, { conflict_next: true });
  await page.getByTestId("ask-retry").click();
  await expect(page.getByTestId("ask-fail")).toHaveText(MOVED);
  await expect(page.getByTestId("ask-failure")).toHaveText(NO_REPLY.zh);
  await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
  await page.getByTestId("ask-retry").click();
  await expect(answers(page)).toHaveCount(1);
});

test("the item is deleted while an answer is awaited: the core answers 404, and the page is 'this item is gone', as if nothing had been asked", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await slow(request, 1500);
  await ask(page, Q2);
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await hook(request, { delete_item: "it_worth" });
  await isGonePage(page);
  // After the held request has come back too (404): still that, and nothing more is said.
  await page.waitForTimeout(2000);
  await isGonePage(page);
  // The way back is to Today: the item's own page would only say that it is not there.
  await page.getByTestId("ask-back").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("ask")).toHaveCount(0);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
});

test("the item is gone before the conversation is opened: the address says so, with the way back", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await expect(page.getByTestId("ask-box")).toBeVisible();
  await hook(request, { delete_item: "it_worth" });
  // A question on a page that still shows the box: 404 at once.
  await ask(page, Q1);
  await isGonePage(page);
  // Opened anew at its address: the same page, the same sentence, the same way back.
  await page.reload();
  await isGonePage(page);
  // Gone from the start, the page never had the item's title: the sentence and the way to Today, and no heading.
  await expect(page.getByTestId("ask").getByRole("heading")).toHaveCount(0);
});

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: the item is gone: the page's own sentence and the way to Today, in this language`, async ({ page, request }) => {
    await pickLang(page, lang);
    await signIn(page, "/item/it_worth/chat");
    await expect(page.getByTestId("ask-box")).toBeVisible();
    await hook(request, { delete_item: "it_worth" });
    await ask(page, Q1);
    await isGonePage(page, lang);
  });

  test(`${lang}: the way in says "chat about this item" before anything was asked and "continue" once there is a conversation, on the item and on its queue entry's page; cleared, it is the first word again`, async ({ page }) => {
    await pickLang(page, lang);
    // An item that is in the queue: its entry's page has the way in too (web#286; it was in 'Deep dive').
    await signIn(page, "/item/it_queued");
    const onEntry = page.getByTestId("queue-entry").getByTestId("entry-chat");
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "first"));
    await page.goto("/notes/queue?read=it_queued");
    await expect(onEntry).toHaveText(ENTRY[lang].first);
    await onEntry.click();
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    await page.getByTestId("ask-back").click();
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "again"));
    await page.goto("/notes/queue?read=it_queued");
    await expect(onEntry).toHaveText(ENTRY[lang].again);
    await page.goto("/item/it_queued");
    // The conversation cleared (from another device): on the item opened anew it is the word for a first time.
    await elsewhere(page, "DELETE", "/v1/items/it_queued/thread");
    await page.reload();
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "first"));
  });
}

test("whether there is a conversation cannot be read (the read fails): the way in is there with the word for a first time, and it still leads to the conversation", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items/it_worth/thread$" } });
  await page.goto("/item/it_worth");
  await expect(page.getByTestId("chat-open")).toHaveText(ENTRY.zh.first);
  await page.waitForTimeout(500);
  await expect(page.getByTestId("chat-open")).toHaveText(ENTRY.zh.first);
  await page.getByTestId("chat-open").click();
  await expect(answers(page)).toHaveCount(1);
});

for (const lang of ["zh", "en"] as const) {
  test(`the way in does not wait for the read that says whether there is a conversation (${lang}): it is there with the item, and the word changes when the read answers`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, "/item/it_worth/chat");
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    // The read is held from here until it is let go.
    let letGo = () => {};
    const held = new Promise<void>((done) => (letGo = done));
    let reads = 0;
    await page.route("**/v1/items/it_worth/thread", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      reads++;
      await held;
      await route.continue();
    });
    await page.goto("/item/it_worth");
    await expect(page.locator("body")).toContainText(TITLE);
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "first"));
    // The three actions are there with it, and 'Deep dive' does not wait for the read either: pressed, the item is
    // in the queue (web#286; it opened a dialog, which had the way in a second time).
    await page.locator(".actions button", { hasText: lang === "zh" ? "深挖" : "Deep dive" }).click();
    // Beside Today's list the column goes on after "Deep dive" as after a mark (web#650): the press's own reads
    // are counted before the item is opened again, which reads the conversation once more, as any opening does.
    if (wide(page)) {
      await expect(page.locator('[data-open-item="it_worth"]')).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(reads).toBe(1);
      await openAgain(page, "it_worth");
    }
    await expect(page.getByTestId("item-state")).toContainText(lang === "zh" ? "在深挖队列里" : "In the deep-dive queue");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // One read, the page's: the press reads nothing of the conversation.
    await page.waitForTimeout(300);
    expect(reads).toBe(wide(page) ? 2 : 1);
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "first"));
    letGo();
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "again"));
    await page.getByTestId("chat-open").click();
    await expect(answers(page)).toHaveCount(1);
    await page.getByTestId("ask-back").click();
    await expect(page.getByTestId("chat-open")).toHaveText(onItem(page, lang, "again"));
  });
}

test("'New conversation' stands apart from the sentences above it: an empty line between them, and none within the sentences", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await hook(request, { asked: 45 });
  await ask(page, Q1);
  await expect(page.getByTestId("ask-left")).toBeVisible();
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const [sent, left, fresh] = [await box("ask-sent"), await box("ask-left"), await box("ask-new")];
  const line = await page.getByTestId("ask-sent").evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  expect(left.y - (sent.y + sent.height)).toBeLessThan(line / 2);
  expect(fresh.y - (left.y + left.height)).toBeGreaterThanOrEqual(line - 1);
  expect(fresh.y - (left.y + left.height)).toBeLessThan(line * 2);
});

test("answered 200 without the question in it (a new conversation was started elsewhere while it was awaited): what came back is shown, nothing is said, and the question is back in the box", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  await slow(request, 1500);
  await ask(page, Q2);
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await elsewhere(page, "DELETE", "/v1/items/it_worth/thread");
  // The conversation the core returns has no turn: that is what the page shows, not an answer and not a sentence.
  await expect(questions(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(answers(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-box")).toHaveValue(Q2);
  await page.waitForTimeout(1800);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-box")).toHaveValue(Q2);
});

test("the day's questions used up, and a send that fails: one sentence each, nothing recorded, and the question stays in the box", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  await hook(request, { asked: 50 });
  await ask(page, Q1);
  await expect(page.getByTestId("ask-fail")).toHaveText("今天的 50 问用完了，明天再问。");
  await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
  await expect(questions(page)).toHaveCount(0);
  await hook(request, { asked: 0 });
  await request.post("/__test/fail-next", { data: { method: "POST", path: "^/v1/items/it_worth/thread$" } });
  await page.getByTestId("ask-send").click();
  await expect(page.getByTestId("ask-fail")).toBeVisible();
  await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
  await expect(questions(page)).toHaveCount(0);
  expect((await state(request)).thread_requests).toEqual([]);
  // Sent again as it is: recorded once.
  await page.getByTestId("ask-send").click();
  await expect(answers(page)).toHaveCount(1);
  expect((await state(request)).thread_requests).toHaveLength(1);
  // Few left today: said under the turns.
  await hook(request, { asked: 45 });
  await ask(page, Q2);
  await expect(page.getByTestId("ask-left")).toHaveText("今天还能问 4 次。");
});

test("no model to ask, and an item with nothing to go on: the conversation says which, and has no box and no line about where it is kept", async ({ page, request }) => {
  await reset(request, { no_model: true });
  await signIn(page, "/item/it_worth");
  // The conversation is on in this core, so the way in is there; whether this item can be asked about now is the conversation's to say.
  await page.getByTestId("chat-open").click();
  await expect(page.getByTestId("ask-unavailable")).toHaveText("现在没有助手可以回答，请稍后再试。");
  for (const id of ["ask-box", "chat-kept", "ask-sent"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await reset(request);
  await signIn(page, "/item/it_unavail/chat");
  // Nothing to go on (no usable analysis, nothing readable): the page's sentence for that, whole, and nothing to ask with.
  await expect(page.getByTestId("ask-unavailable")).toHaveText(NOTHING_TO_READ);
  for (const id of ["ask-box", "ask-send", "chat-kept", "ask-sent"]) await expect(page.getByTestId(id)).toHaveCount(0);
});

// Following the conversation. Asking brings the page back to the newest turn however far up the reader was; reading
// further up while an answer is awaited is left alone. Only the reader's own scrolling (here: the wheel) leaves following.
const scrolled = (page: Page) => page.locator(".chat-scroll").evaluate((el) => Math.round(el.scrollTop));
/** How far the end of the newest answer lies below the bottom edge of what is seen of the conversation (0 or less: in sight). */
const answerEndBelow = (page: Page) =>
  page.evaluate(() => {
    const seen = document.querySelector(".chat-scroll")!.getBoundingClientRect();
    const all = document.querySelectorAll('[data-testid="ask-answer"]');
    return Math.round(all[all.length - 1].getBoundingClientRect().bottom - seen.bottom);
  });
/** A conversation of eight rounds, longer than the screen, and the page at its newest turn. */
async function eightRounds(page: Page) {
  await signIn(page, "/item/it_worth/chat");
  for (let n = 1; n <= 8; n++) {
    await ask(page, `第 ${n} 轮的问题`);
    await expect(answers(page)).toHaveCount(n);
  }
  expect(await page.locator(".chat-scroll").evaluate((el) => el.scrollHeight > el.clientHeight * 2)).toBe(true);
}
async function wheelUp(page: Page) {
  await page.locator(".chat-scroll").hover();
  await page.mouse.wheel(0, -20000);
  await expect.poll(() => scrolled(page)).toBeLessThan(40);
}

test("asking after scrolling up brings the end of the answer in sight; reading further up while an answer is awaited is not pulled down", async ({ page, request }) => {
  await eightRounds(page);
  await wheelUp(page);
  await ask(page, "上翻以后再问的一句");
  await expect(answers(page)).toHaveCount(9);
  await page.waitForTimeout(250);
  expect(await answerEndBelow(page)).toBeLessThanOrEqual(1);
  await slow(request, 1500);
  await ask(page, "等回答的时候往上翻");
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await wheelUp(page);
  const at = await scrolled(page);
  await expect(answers(page)).toHaveCount(10);
  await page.waitForTimeout(400);
  expect(Math.abs((await scrolled(page)) - at)).toBeLessThanOrEqual(3);
  expect(await fits(page)).toBe(true);
});
