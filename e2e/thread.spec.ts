// project#4: the conversation about one item, on its own full screen, entered from the item. It is found again after a
// reload or a visit elsewhere, and the next question goes on from where it stood. Two ways of keeping it are checked with
// the same steps: the core keeps it (per account, item and assistant), or, for a core that keeps no conversation, this
// browser does. The answers come from the fake core (made up from the item, never a model): what is checked is what the
// page sends, shows, finds again and clears.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

const Q1 = "这个结论根据原文哪一段？";
const Q2 = "它适用于我之前说的小团队场景吗？";
const Q3 = "沿用刚才的顺序，再核对一遍。";
const TITLE = "租约与认领：一份活怎么只归一个人";
// The line under the box (project#4, notice "c"): what a question takes with it to the model service. Unchanged.
const SENT_ZH = "提问时，这一条（连同它的解读和精读）、本页前几轮问答、你的规则和偏好说明（有的话）、有关笔记的摘录会发送给模型服务。";
const SENT_EN =
  "When you ask, this item (with its analysis and deep read), the earlier questions and answers on this page, your rules and preference note (if you have one), and excerpts from your related notes are sent to the model service.";
const KEPT = {
  core: {
    zh: "这段问答随这一条保存在你的账户里，换设备也能接着问；这一条删除或到期时一起删除，开始新对话时也会清掉。想留下的回答，存成笔记。",
    en: "This conversation is kept with the item in your account, so you can go on from another device. It is deleted when the item is deleted or expires, and cleared when you start a new conversation. Save an answer as a note to keep it.",
  },
  device: {
    zh: "这段问答只保存在这个浏览器里，换设备看不到，退出登录就没有了。想留下的回答，存成笔记。",
    en: "This conversation is kept in this browser only: other devices do not have it, and it is gone when you sign out. Save an answer as a note to keep it.",
  },
} as const;

const MODES = [
  { kept: "core", name: "the core keeps the conversation", core: {} },
  { kept: "device", name: "this browser keeps the conversation (a core without conversations)", core: { no_threads: true } },
] as const;

async function ask(page: Page, question: string) {
  await page.getByTestId("ask-box").fill(question);
  await page.getByTestId("ask-send").click();
}
const answers = (page: Page) => page.getByTestId("ask-answer");
const questions = (page: Page) => page.getByTestId("ask-question");
/** What this browser keeps of conversations. */
const keptKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ke.chat.")));
const slow = (request: APIRequestContext, ms: number) => request.post("/__test/thread", { data: { answer_ms: ms } });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Reading a conversation takes this long from now on: the core's own read where it keeps conversations, every request where the browser does. */
const slowRead = (request: APIRequestContext, kept: string, ms: number) =>
  kept === "core" ? request.post("/__test/thread", { data: { load_ms: ms } }) : request.post("/__test/delay", { data: { ms } });
async function made(page: Page, name: string, instructions: string) {
  const res = await page.request.post("/v1/assistants", { headers: { Authorization: `Bearer ${await credentialOf(page)}` }, data: { name, instructions } });
  expect(res.status()).toBe(201);
  return (await res.json()).id as string;
}

for (const mode of MODES) {
  test.describe(mode.name, () => {
    test.beforeEach(async ({ request }) => reset(request, mode.core));

    test("from the item, the conversation opens on its own screen; two questions, a reload, and the third goes on; back through the item it is still there", async ({ page, request }) => {
      await signIn(page, "/item/it_worth");
      // The way in is on the item's page, under its reading and above the original.
      const [read, open, original] = await Promise.all([".read", '[data-testid="chat-open"]', ".original"].map(async (s) => (await page.locator(s).boundingBox())!.y));
      expect(read).toBeLessThan(open);
      expect(open).toBeLessThan(original);
      await page.getByTestId("chat-open").click();
      await expect(page).toHaveURL(/\/item\/it_worth\/chat$/);
      const chat = page.getByTestId("ask");
      await expect(chat).toHaveAttribute("data-kept", mode.kept);
      // Which item, who answers, and the way back to the item.
      await expect(chat.getByRole("heading", { level: 1 })).toHaveText(TITLE);
      await expect(page.getByTestId("ask-with")).toHaveText("内置助手");
      await expect(page.getByTestId("ask-back")).toHaveAttribute("href", "/item/it_worth");
      // Nothing takes the keyboard on arrival (B5), and nothing can be sent yet.
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
      await expect(page.getByTestId("ask-send")).toBeDisabled();
      await expect(page.getByTestId("ask-hint")).toHaveText(KEPT[mode.kept].zh);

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
      const s = await state(request);
      if (mode.kept === "core") {
        // The core has the conversation: the question names the turn it follows, and two answers came before it.
        expect(s.ask_requests).toEqual([]);
        expect(s.thread_requests.map((r: { question: string; earlier: number; assistant: string }) => [r.question, r.earlier, r.assistant])).toEqual([[Q1, 0, "as_builtin"], [Q2, 1, "as_builtin"], [Q3, 2, "as_builtin"]]);
        expect(s.thread_requests[2].after).toBe(s.thread_requests[1].turn_id);
        expect(await keptKeys(page)).toEqual([]);
      } else {
        // The core keeps nothing: the earlier turns go with the question, from what this browser kept across the reload.
        expect(s.thread_requests).toEqual([]);
        expect(s.ask_requests).toHaveLength(3);
        expect(s.ask_requests[2].question).toBe(Q3);
        expect(s.ask_requests[2].history.map((h: { role: string }) => h.role)).toEqual(["user", "assistant", "user", "assistant"]);
        expect(s.ask_requests[2].history[0]).toEqual({ role: "user", text: Q1 });
        expect(s.ask_requests[2].history[3].text).toContain("第 2 问的回答");
        expect(await keptKeys(page)).toHaveLength(1);
      }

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
    });

    test("the line under the box says what a question takes to the model service, and a line under the turns says where the conversation is kept", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      const top = async (id: string) => (await page.getByTestId(id).boundingBox())!;
      const line = page.getByTestId("ask-sent");
      await expect(line).toHaveText(SENT_ZH);
      await expect(line).toBeInViewport();
      const [box, send, sent, hint] = await Promise.all(["ask-box", "ask-send", "ask-sent", "ask-hint"].map(top));
      expect(sent.y).toBeGreaterThanOrEqual(Math.max(box.y + box.height, send.y + send.height));
      // Where the conversation is kept is said under the turns, above the box: it scrolls with the conversation.
      expect(hint.y + hint.height).toBeLessThanOrEqual(box.y);
      expect(await page.getByTestId("ask-box").getAttribute("aria-describedby")).toBe(await line.getAttribute("id"));
      await expect(page.locator("#ask-sent")).toHaveCount(1);
      // Nothing lies over its first or its last line.
      const covered = await line.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [r.top + 4, r.top + r.height / 2, r.bottom - 4].filter((y) => !el.contains(document.elementFromPoint(r.left + r.width / 2, y))).length;
      });
      expect(covered).toBe(0);
      expect(await fits(page)).toBe(true);
      // Nothing was asked by opening the conversation.
      const s = await state(request);
      expect([s.ask_requests, s.thread_requests]).toEqual([[], []]);
    });

    test("from Today, 'Deep dive' on an item leads to its conversation; nothing is registered by choosing", async ({ page, request }) => {
      await signIn(page);
      await page.locator('[data-item="it_worth"] .actions button', { hasText: "深挖" }).click();
      const sheet = page.getByRole("dialog");
      // The choices that were there stay: the queue, and going to an assistant.
      await expect(sheet.getByRole("button", { name: "加入深挖队列" })).toBeVisible();
      await expect(sheet.getByRole("button", { name: "开始深挖" })).toBeVisible();
      await sheet.getByTestId("dive-ask").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page).toHaveURL(/\/item\/it_worth\/chat$/);
      await expect(page.getByTestId("ask-box")).toBeVisible();
      const s = await state(request);
      expect([s.ask_requests, s.thread_requests]).toEqual([[], []]);
      await ask(page, Q1);
      await expect(answers(page)).toHaveCount(1);
    });

    test("a new conversation asks first, clears only after the answer, and stays cleared", async ({ page }) => {
      await signIn(page, "/item/it_worth/chat");
      // Nothing to clear yet: no such control.
      await expect(page.getByTestId("ask-box")).toBeVisible();
      await expect(page.getByTestId("ask-new")).toHaveCount(0);
      await ask(page, Q1);
      await expect(answers(page)).toHaveCount(1);
      await page.getByTestId("ask-new").click();
      await expect(page.getByTestId("ask-new-confirm")).toContainText("清掉和内置助手关于这一条的问答？已经留成笔记的不受影响。");
      // Not before the answer: "cancel" leaves it as it was.
      await expect(answers(page)).toHaveCount(1);
      await page.getByTestId("ask-new-no").click();
      await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
      await expect(answers(page)).toHaveCount(1);
      await page.getByTestId("ask-new").click();
      await page.getByTestId("ask-new-yes").click();
      await expect(answers(page)).toHaveCount(0);
      await expect(questions(page)).toHaveCount(0);
      await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("ask-box")).toBeVisible();
      await expect(questions(page)).toHaveCount(0);
      expect(await keptKeys(page)).toEqual([]);
      // The new conversation starts from nothing: its first answer is a first answer.
      await ask(page, Q2);
      await expect(answers(page).first()).toContainText("第 1 问的回答");
    });

    test("a new conversation while an answer is awaited: the wait is stopped, the conversation cleared, and no answer shows up afterwards", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      await ask(page, Q1);
      await expect(answers(page)).toHaveCount(1);
      await slow(request, 2000);
      await ask(page, Q2);
      await expect(page.getByTestId("ask-waiting")).toBeVisible();
      await page.getByTestId("ask-new").click();
      await page.getByTestId("ask-new-yes").click();
      await expect(questions(page)).toHaveCount(0);
      // Longer than the answer took: it does not come back, here or after a reload.
      await page.waitForTimeout(2600);
      await expect(questions(page)).toHaveCount(0);
      await expect(page.getByTestId("ask-fail")).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("ask-box")).toBeVisible();
      await expect(questions(page)).toHaveCount(0);
      await expect(answers(page)).toHaveCount(0);
    });

    test("an answer kept as a note: the note is of this item, signed, and the conversation still leads to it after a reload", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      await ask(page, Q1);
      await expect(answers(page)).toHaveCount(1);
      const before = (await state(request)).counts.notes;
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

    // project#4 7279891486 / 7280055866: on a slow read, what was typed right after choosing another assistant was lost.
    test("another assistant is chosen while its conversation is slow to come: what is typed at once stays in the box, cannot be sent until the conversation is there, and then goes to that assistant only", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      await ask(page, Q1);
      await expect(answers(page)).toHaveCount(1);
      const id = await made(page, "条理君", "先给结论，再列依据，每条依据引一句原文。");
      await page.reload();
      const who = page.getByTestId("ask-assistant");
      await expect(who).toHaveValue("as_builtin");
      await expect(answers(page)).toHaveCount(1);
      const box = page.getByTestId("ask-box");
      const send = page.getByTestId("ask-send");
      const asked = async (question: string) => {
        const s = await state(request);
        return (mode.kept === "core" ? s.thread_requests : s.ask_requests).filter((r: any) => r.question === question);
      };

      await slowRead(request, mode.kept, 1500);
      await who.selectOption({ label: "条理君" });
      // Typed at once, while the conversation with 条理君 is still being read: the box is the one that was there, the
      // words stay in it, the page shows that it is reading, and nothing can be sent yet (not with the keyboard either).
      await box.fill(Q2);
      await expect(who).toHaveValue(id);
      await expect(box).toHaveValue(Q2);
      await expect(send).toBeDisabled();
      await expect(page.locator(".chat-transcript [aria-busy], .chat-transcript .loading").first()).toBeVisible();
      await box.press("Control+Enter");
      expect(await asked(Q2)).toHaveLength(0);
      // The conversation is there: the same words, and now they can be sent.
      await expect(send).toBeEnabled({ timeout: 10_000 });
      await expect(box).toHaveValue(Q2);
      await expect(questions(page)).toHaveCount(0);
      await slowRead(request, mode.kept, 0);
      await send.click();
      await expect(answers(page)).toHaveCount(1);
      await expect(page.getByTestId("ask-read").first()).toContainText("条理君 回答");
      // Asked once, of the assistant that was chosen. The built-in assistant's conversation has only its own question.
      const sent = await asked(Q2);
      expect(sent).toHaveLength(1);
      expect(sent[0].assistant).toBe(id);

      // Chosen back and forth on a slow read (条理君 → 内置助手 → 条理君 → 内置助手): the draft stays with whoever is chosen
      // now, and nothing is sent by the choosing.
      await slowRead(request, mode.kept, 1500);
      await box.fill("先放在这里的一句");
      await who.selectOption({ label: "内置助手" });
      await who.selectOption({ label: "条理君" });
      await who.selectOption({ label: "内置助手" });
      await expect(box).toHaveValue("先放在这里的一句");
      await expect(send).toBeDisabled();
      await expect(send).toBeEnabled({ timeout: 10_000 });
      await expect(who).toHaveValue("as_builtin");
      await expect(box).toHaveValue("先放在这里的一句");
      await expect(answers(page)).toHaveCount(1);
      await expect(questions(page).first()).toContainText(Q1);
      await slowRead(request, mode.kept, 0);
      expect(await asked("先放在这里的一句")).toHaveLength(0);
      expect(await asked(Q2)).toHaveLength(1);
      expect(await asked(Q1)).toHaveLength(1);
    });

    // project#4, web#58 7280616443 / 7280654954: following the conversation. Asking brings the page back to the newest
    // turn however far up the reader was and however fast the answer comes; reading further up while an answer is awaited
    // is left alone. Only the reader's own scrolling (here: the wheel) leaves following.
    const scrolled = (page: Page) => page.locator(".chat-scroll").evaluate((el) => Math.round(el.scrollTop));
    /** How far the end of the newest answer lies below the bottom edge of what is seen of the conversation (0 or less: in sight). */
    const answerEndBelow = (page: Page) =>
      page.evaluate(() => {
        const seen = document.querySelector(".chat-scroll")!.getBoundingClientRect();
        const all = document.querySelectorAll('[data-testid="ask-answer"]');
        return Math.round(all[all.length - 1].getBoundingClientRect().bottom - seen.bottom);
      });
    /** Whether the newest question lies inside what is seen of the conversation. */
    const questionSeen = (page: Page) =>
      page.evaluate(() => {
        const seen = document.querySelector(".chat-scroll")!.getBoundingClientRect();
        const all = document.querySelectorAll('[data-testid="ask-question"]');
        const q = all[all.length - 1].getBoundingClientRect();
        return q.top >= seen.top - 1 && q.bottom <= seen.bottom + 1;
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
    /** The reader turns the wheel up, to the start of the conversation. */
    async function wheelUp(page: Page) {
      await page.locator(".chat-scroll").hover();
      await page.mouse.wheel(0, -20000);
      await expect.poll(() => scrolled(page)).toBeLessThan(40);
    }

    for (const ms of [0, 50, 1300]) {
      test(`asking after scrolling up shows the question, and the end of the answer is in sight when it comes ${ms} ms later`, async ({ page, request }) => {
        await eightRounds(page);
        await wheelUp(page);
        await slow(request, ms);
        await ask(page, "上翻以后再问的一句");
        // The question itself is seen at once, wherever the reader had been.
        await expect.poll(() => questionSeen(page)).toBe(true);
        await expect(answers(page)).toHaveCount(9);
        // Measured twice after the answer is there: about a quarter of a second, and about two seconds.
        await page.waitForTimeout(250);
        expect(await answerEndBelow(page)).toBeLessThanOrEqual(1);
        await page.waitForTimeout(1750);
        expect(await answerEndBelow(page)).toBeLessThanOrEqual(1);
        expect(await fits(page)).toBe(true);
      });
    }

    test("reading further up while an answer is awaited: the answer does not pull the page down", async ({ page, request }) => {
      await eightRounds(page);
      await slow(request, 1500);
      await ask(page, "等回答的时候往上翻");
      await expect(page.getByTestId("ask-waiting")).toBeVisible();
      await wheelUp(page);
      const at = await scrolled(page);
      await expect(answers(page)).toHaveCount(9);
      await page.waitForTimeout(400);
      expect(Math.abs((await scrolled(page)) - at)).toBeLessThanOrEqual(3);
      // The reader comes back down by hand, and the page follows again from there.
      await page.locator(".chat-scroll").hover();
      await page.mouse.wheel(0, 40000);
      await expect.poll(() => answerEndBelow(page)).toBeLessThanOrEqual(1);
      await slow(request, 0);
      await ask(page, "回到底部以后再问");
      await expect(answers(page)).toHaveCount(10);
      await page.waitForTimeout(250);
      expect(await answerEndBelow(page)).toBeLessThanOrEqual(1);
    });

    test("a custom assistant has its own conversation about the item and signs its answers; the built-in one's is untouched", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      // Nobody to choose from until an assistant is made: the page only names who answers.
      await expect(page.getByTestId("ask-with")).toHaveText("内置助手");
      await expect(page.getByTestId("ask-assistant")).toHaveCount(0);
      await ask(page, Q1);
      await expect(answers(page)).toHaveCount(1);
      const id = await made(page, "条理君", "先给结论，再列依据，每条依据引一句原文。");
      await page.reload();
      const who = page.getByTestId("ask-assistant");
      await expect(who.locator("option")).toHaveText(["内置助手", "条理君"]);
      await expect(who).toHaveValue("as_builtin");
      await expect(answers(page)).toHaveCount(1);
      // The other assistant: an empty conversation of its own.
      await who.selectOption({ label: "条理君" });
      await expect(page.getByTestId("ask-box")).toBeVisible();
      await expect(questions(page)).toHaveCount(0);
      await ask(page, Q2);
      await expect(answers(page)).toHaveCount(1);
      await expect(answers(page).first()).toContainText("第 1 问的回答");
      await expect(answers(page).first()).toContainText("「条理君」照你的说明回答。");
      await expect(page.getByTestId("ask-read").first()).toContainText("条理君 回答");
      const s = await state(request);
      if (mode.kept === "core") expect(s.thread_requests.at(-1)).toMatchObject({ question: Q2, assistant: id, earlier: 0 });
      else expect(s.ask_requests.at(-1)).toMatchObject({ question: Q2, assistant: id, history: [] });
      // Back to the built-in one: its conversation is as it was.
      await who.selectOption({ label: "内置助手" });
      await expect(answers(page)).toHaveCount(1);
      await expect(questions(page).first()).toContainText(Q1);
      await expect(page.getByTestId("ask-read").first()).toContainText("内置助手 回答");
      // A reload opens the conversation with whoever was asked last about this item.
      await page.reload();
      await expect(page.getByTestId("ask-assistant")).toHaveValue(id);
      await expect(questions(page).first()).toContainText(Q2);
    });

    test("English: the conversation's own words, the two lines under the box, and the question before clearing", async ({ page }) => {
      await pickLang(page, "en");
      await signIn(page, "/item/it_worth");
      await expect(page.getByTestId("chat-open")).toHaveText("Continue chatting");
      await page.getByTestId("chat-open").click();
      await expect(page.getByTestId("ask-with")).toHaveText("内置助手");
      await expect(page.getByTestId("ask-back")).toHaveText("‹ Back to item");
      await expect(page.getByTestId("ask-send")).toHaveText("Send");
      await expect(page.getByTestId("ask-sent")).toHaveText(SENT_EN);
      await expect(page.getByTestId("ask-hint")).toHaveText(KEPT[mode.kept].en);
      await ask(page, "Which sentence of the original supports this?");
      await expect(answers(page).first()).toContainText("Answer to question 1");
      await expect(page.getByTestId("ask-read").first()).toHaveText("Answer by 内置助手 · It read this item, its analysis, your rules.");
      await expect(page.getByTestId("ask-keep")).toHaveText("Save as a note");
      await page.getByTestId("ask-new").click();
      await expect(page.getByTestId("ask-new-confirm")).toContainText("Clear your questions and answers with 内置助手 about this item? Notes you kept are not affected.");
      await expect(page.getByTestId("ask-new-yes")).toHaveText("Clear and start anew");
      expect(await fits(page)).toBe(true);
    });
  });
}

test.describe("the core keeps the conversation: waiting, stopping, failing", () => {
  test.beforeEach(async ({ request }) => reset(request));

  test("a question is shown as waiting at once and can be stopped; the stopped question can be asked again, and is then answered", async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await slow(request, 2500);
    await ask(page, Q1);
    // At once: the question, the wait, and the way to stop it in the place of the send button.
    await expect(questions(page)).toHaveCount(1);
    await expect(page.getByTestId("ask-waiting")).toHaveText("内置助手正在读这一条…");
    await expect(page.getByTestId("ask-send")).toHaveCount(0);
    await expect(page.getByTestId("ask-box")).toHaveValue("");
    await page.getByTestId("ask-stop").click();
    await expect(page.getByTestId("ask-failed")).toContainText("已停止，这一问没有回答。");
    await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
    // The answer that was on its way is not recorded, now or later.
    await page.waitForTimeout(3000);
    await expect(answers(page)).toHaveCount(0);
    await slow(request, 0);
    await page.getByTestId("ask-retry").click();
    await expect(answers(page)).toHaveCount(1);
    await expect(answers(page).first()).toContainText("第 1 问的回答");
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    const sent = (await state(request)).thread_requests;
    expect(sent.map((r: { kind: string; question: string }) => [r.kind, r.question])).toEqual([["send", Q1], ["retry", Q1]]);
    expect(sent[1].turn_id).toBe(sent[0].turn_id);
  });

  test("a page reloaded while the answer is awaited shows the wait, and then the answer", async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await slow(request, 3000);
    await ask(page, Q1);
    await expect(page.getByTestId("ask-waiting")).toBeVisible();
    await page.reload();
    await expect(questions(page)).toHaveCount(1);
    await expect(page.getByTestId("ask-waiting")).toBeVisible();
    await expect(answers(page)).toHaveCount(1);
    await expect(answers(page).first()).toContainText("第 1 问的回答");
    // Asked once, however the page came to show it.
    expect((await state(request)).thread_requests).toHaveLength(1);
  });

  test("a question that gets no answer says so in a sentence and can be asked again; one whose send fails goes back into the box", async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await request.post("/__test/thread", { data: { no_answer: true } });
    await ask(page, Q1);
    await expect(page.getByTestId("ask-failed")).toContainText("这次没有答上来，再问一次试试。");
    await page.getByTestId("ask-retry").click();
    await expect(answers(page)).toHaveCount(1);
    // The day's questions used up: the core says so before it records anything, and the question stays in the box.
    await request.post("/__test/ask", { data: { left: 0 } });
    await ask(page, Q2);
    await expect(page.getByTestId("ask-fail")).toHaveText("今天的 50 问用完了，明天再问。");
    await expect(page.getByTestId("ask-box")).toHaveValue(Q2);
    await expect(questions(page)).toHaveCount(1);
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    // With questions left again, the same question is sent as it stands, and answered.
    await request.post("/__test/ask", { data: { left: 5 } });
    await page.getByTestId("ask-send").click();
    await expect(answers(page)).toHaveCount(2);
    await expect(page.getByTestId("ask-fail")).toHaveCount(0);
    await expect(page.getByTestId("ask-hint")).toContainText("今天还能问 4 次。");
    // A question without an answer is not part of the conversation: the next question takes its place.
    await request.post("/__test/thread", { data: { no_answer: true } });
    await ask(page, "这一问不会有回答");
    await expect(page.getByTestId("ask-failed")).toHaveCount(1);
    await ask(page, Q3);
    await expect(answers(page)).toHaveCount(3);
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    await expect(questions(page)).toHaveText([new RegExp(Q1), new RegExp(Q2), new RegExp(Q3)]);
    // The send itself fails (the core is not reached): nothing is recorded, the question is in the box, one sentence says so.
    await request.post("/__test/fail-next", { data: { method: "POST", path: "/v1/items/it_worth/thread$" } });
    await ask(page, "核心没收到的一问");
    await expect(page.getByTestId("ask-fail")).toHaveText("核心出了问题。");
    await expect(page.getByTestId("ask-box")).toHaveValue("核心没收到的一问");
    await expect(questions(page)).toHaveCount(3);
    // Sent again as it is, it is answered, once.
    await page.getByTestId("ask-send").click();
    await expect(answers(page)).toHaveCount(4);
    const sends = (await state(request)).thread_requests.filter((r: { question: string }) => r.question === "核心没收到的一问");
    expect(sends).toHaveLength(1);
  });

  test("no model to ask: the item still leads to its conversation, which says so and has no box", async ({ page, request }) => {
    await reset(request, { no_model: true });
    await signIn(page, "/item/it_worth");
    await page.getByTestId("chat-open").click();
    await expect(page.getByTestId("ask-unavailable")).toHaveText("现在没有助手可以回答，请稍后再试。");
    await expect(page.getByTestId("ask-box")).toHaveCount(0);
  });
});

test.describe("this browser keeps the conversation: waiting, stopping, failing, signing out", () => {
  test.beforeEach(async ({ request }) => reset(request, { no_threads: true }));

  test("a stopped question goes back into the box and its answer never shows; asked again, it is answered", async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await slow(request, 2500);
    await ask(page, Q1);
    await expect(page.getByTestId("ask-waiting")).toHaveText("内置助手正在读这一条…");
    await page.getByTestId("ask-stop").click();
    await expect(questions(page)).toHaveCount(0);
    await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
    await expect(page.getByTestId("ask-fail")).toHaveCount(0);
    await page.waitForTimeout(3000);
    await expect(answers(page)).toHaveCount(0);
    await slow(request, 0);
    await page.getByTestId("ask-send").click();
    await expect(answers(page)).toHaveCount(1);
    await expect(answers(page).first()).toContainText("第 1 问的回答");
    // Nothing of the stopped question was kept: the answered one went with no earlier turns.
    expect((await state(request)).ask_requests.at(-1).history).toEqual([]);
  });

  test("a reload while an answer is awaited loses only the unanswered question, which is offered again in the box", async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    await slow(request, 2500);
    await ask(page, Q2);
    await expect(page.getByTestId("ask-waiting")).toBeVisible();
    await page.reload();
    await expect(answers(page)).toHaveCount(1);
    await expect(questions(page)).toHaveCount(1);
    await expect(page.getByTestId("ask-box")).toHaveValue(Q2);
    await page.waitForTimeout(3000);
    await expect(answers(page)).toHaveCount(1);
    await slow(request, 0);
    await page.getByTestId("ask-send").click();
    await expect(answers(page)).toHaveCount(2);
    await expect(answers(page).nth(1)).toContainText("第 2 问的回答");
  });

  test("no answer, and the day's questions used up: one sentence each, and the question stays in the box", async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await request.post("/__test/ask", { data: { no_answer: true } });
    await ask(page, Q1);
    await expect(page.getByTestId("ask-fail")).toHaveText("内置助手这次没答上来，再问一次试试。");
    await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
    await expect(questions(page)).toHaveCount(0);
    await page.getByTestId("ask-send").click();
    await expect(answers(page)).toHaveCount(1);
    await request.post("/__test/ask", { data: { left: 0 } });
    await ask(page, Q2);
    await expect(page.getByTestId("ask-fail")).toHaveText("今天的 50 问用完了，明天再问。");
    await expect(page.getByTestId("ask-box")).toHaveValue(Q2);
    await expect(answers(page)).toHaveCount(1);
  });

  test("signing out removes what this browser kept: the next sign-in finds no conversation", async ({ page }) => {
    await signIn(page, "/item/it_worth/chat");
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    expect(await keptKeys(page)).toHaveLength(1);
    await page.goto("/assistants/account");
    await page.getByRole("button", { name: "退出", exact: true }).click();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    expect(await keptKeys(page)).toEqual([]);
    await signIn(page, "/item/it_worth/chat");
    await expect(page.getByTestId("ask-box")).toBeVisible();
    await expect(questions(page)).toHaveCount(0);
  });

  test("an item that is gone takes what this browser kept about it", async ({ page }) => {
    await signIn(page, "/item/it_worth/chat");
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    expect(await keptKeys(page)).toHaveLength(1);
    const res = await page.request.delete("/v1/items/it_worth", { headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.status()).toBe(204);
    await page.goto("/item/it_worth");
    await expect(page.locator(".page.reading [role=alert]")).toBeVisible();
    expect(await keptKeys(page)).toEqual([]);
  });

  test("no model to ask: the item has no way into a conversation, and its address says the item cannot be asked about", async ({ page, request }) => {
    await reset(request, { no_threads: true, no_model: true });
    await signIn(page, "/item/it_worth");
    await expect(page.locator(".read")).toBeVisible();
    await expect(page.getByTestId("chat-open")).toHaveCount(0);
    await page.goto("/item/it_worth/chat");
    await expect(page.getByTestId("ask-unavailable")).toHaveText("这一条现在问不了。");
    await expect(page.getByTestId("ask-box")).toHaveCount(0);
  });
});

test("a core from before custom assistants: nobody to choose in the conversation, nothing to make in Assistants, and the conversation works", async ({ page, request }) => {
  await reset(request, { old_core: true });
  await signIn(page, "/assistants");
  await expect(page.locator('[data-assistant="as_builtin"]')).toBeVisible();
  await expect(page.getByTestId("made-assistants")).toHaveCount(0);
  await page.goto("/item/it_worth/chat");
  await expect(page.getByTestId("ask")).toHaveAttribute("data-kept", "device");
  await expect(page.getByTestId("ask-assistant")).toHaveCount(0);
  await ask(page, Q1);
  await expect(answers(page)).toHaveCount(1);
  // The question carries no assistant: that core would not take one.
  expect((await state(request)).ask_requests[0]).toEqual({ item_id: "it_worth", question: Q1, history: [] });
});
