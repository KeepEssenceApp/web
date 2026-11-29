// W15: on an item's page, ask the built-in assistant about the item. The answers come from the fake core (made up
// from the item, never a model): what is checked is what the page sends, shows, keeps and does not keep.
import { expect, test, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const Q1 = "这个结论根据原文哪一段？";
const Q2 = "它适用于我之前说的小团队场景吗？";

async function ask(page: Page, question: string) {
  await page.getByTestId("ask-box").fill(question);
  await page.getByTestId("ask-send").click();
}

test("W15: a question under the reading gets an answer, signed, that says what was read; the next question carries the earlier turn", async ({ page, request }) => {
  await signIn(page, "/item/it_worth");
  const panel = page.getByTestId("ask");
  await expect(panel.getByRole("heading", { name: "问内置助手" })).toBeVisible();
  // It sits under the reading and above the original. Nothing takes the keyboard on arrival (B5).
  const [read, askBox, original] = await Promise.all([".read", '[data-testid="ask"]', ".original"].map(async (s) => (await page.locator(s).boundingBox())!.y));
  expect(read).toBeLessThan(askBox);
  expect(askBox).toBeLessThan(original);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
  await expect(page.getByTestId("ask-send")).toBeDisabled();

  await ask(page, Q1);
  const answers = page.getByTestId("ask-answer");
  await expect(answers).toHaveCount(1);
  await expect(answers.first()).toContainText("原文里的这一句：「");
  await expect(page.getByTestId("ask-question").first()).toContainText(Q1);
  // Who answered and what it was given: the item, its analysis, the user's own rules. No notes of this item yet.
  await expect(page.getByTestId("ask-read").first()).toHaveText("内置助手 回答 · 它读了这一条、它的解读、你的规则。");
  await expect(page.getByTestId("ask-box")).toHaveValue("");

  await ask(page, Q2);
  await expect(answers).toHaveCount(2);
  await expect(answers.nth(1)).toContainText("第 2 问的回答");
  const sent = (await state(request)).ask_requests;
  expect(sent).toHaveLength(2);
  expect(sent[0]).toEqual({ item_id: "it_worth", question: Q1, history: [] });
  expect(sent[1].question).toBe(Q2);
  expect(sent[1].history).toHaveLength(2);
  expect(sent[1].history[0]).toEqual({ role: "user", text: Q1 });
  expect(sent[1].history[1].role).toBe("assistant");
  expect(sent[1].history[1].text).toContain("第 1 问的回答");

  // W14: the page is not wider than the screen with the conversation on it.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("W15: from Today, 'Deep dive' on an item offers asking the built-in assistant, and leads to the item's page with the box ready", async ({ page, request }) => {
  await signIn(page);
  await page.locator('[data-item="it_worth"] .actions button', { hasText: "深挖" }).click();
  const sheet = page.getByRole("dialog");
  // The choices that were there stay: the queue, and going to an assistant.
  await expect(sheet.getByRole("button", { name: "加入深挖队列" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "开始深挖" })).toBeVisible();
  await sheet.getByRole("button", { name: "问内置助手" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/item\/it_worth$/);
  // The user pressed for it, so the box has the keyboard and is on the screen.
  await expect(page.getByTestId("ask-box")).toBeFocused();
  await expect(page.getByTestId("ask-box")).toBeInViewport();
  // Nothing was registered by choosing: no deep-dive request, no question yet.
  expect((await state(request)).ask_requests).toEqual([]);
  await page.keyboard.type(Q1);
  await page.getByTestId("ask-send").click();
  await expect(page.getByTestId("ask-answer")).toHaveCount(1);

  // An item that cannot be asked about has no such choice in the sheet.
  await reset(request, { no_model: true });
  await signIn(page);
  await page.locator('[data-item="it_worth"] .actions button', { hasText: "深挖" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "加入深挖队列" })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "问内置助手" })).toHaveCount(0);
});

test("W15: an answer is kept only when the user saves it as a note, signed by the built-in assistant", async ({ page, request }) => {
  await signIn(page, "/item/it_worth");
  const before = (await state(request)).counts.notes;
  await ask(page, Q1);
  await expect(page.getByTestId("ask-answer")).toHaveCount(1);
  expect((await state(request)).counts.notes).toBe(before);

  await page.getByTestId("ask-keep").click();
  await expect(page.getByTestId("ask-kept")).toContainText("已存成笔记。");
  await expect(page.getByTestId("ask-keep")).toHaveCount(0);
  expect((await state(request)).counts.notes).toBe(before + 1);
  const href = await page.getByTestId("ask-kept").getByRole("link", { name: "看这份笔记" }).getAttribute("href");
  const note = await (await request.get(`/v1${href}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).json();
  expect(note.assistant.name).toBe("内置助手");
  expect(note.origin.item_id).toBe("it_worth");
  expect(note.body).toContain(`> 问：${Q1}`);
  expect(note.body).toContain("原文里的这一句：「");

  // The next answer about this item is told of the note that was kept from it.
  await ask(page, Q2);
  await expect(page.getByTestId("ask-read").nth(1)).toContainText("你的 1 份笔记（租约与认领");
});

test("W15: the conversation is not kept: it is gone when the page is left, and nothing of it is stored in the browser", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  await ask(page, Q1);
  await expect(page.getByTestId("ask-answer")).toHaveCount(1);
  await expect(page.getByTestId("ask-hint")).toContainText("离开这一页就没有了");
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain("根据原文");
  expect(stored).not.toContain("原文里的这一句");

  await page.goto("/");
  await page.goto("/item/it_worth");
  await expect(page.getByTestId("ask")).toBeVisible();
  await expect(page.getByTestId("ask-answer")).toHaveCount(0);
  await expect(page.getByTestId("ask-question")).toHaveCount(0);
});

test("W15: no way to ask where there is nothing to read, or nobody to ask", async ({ page, request }) => {
  await signIn(page, "/item/it_unavail");
  await expect(page.locator(".read")).toBeVisible();
  await expect(page.getByTestId("ask")).toHaveCount(0);

  // The core has no model: the same item that could be asked about has no box, not a button that does nothing.
  await reset(request, { no_model: true });
  await signIn(page, "/item/it_worth");
  await expect(page.locator(".read")).toBeVisible();
  await expect(page.getByTestId("ask")).toHaveCount(0);
});

test("W15: no answer and the day's limit are each said in one sentence, and the question stays to be asked again", async ({ page, request }) => {
  await signIn(page, "/item/it_worth");
  await request.post("/__test/ask", { data: { no_answer: true } });
  await ask(page, Q1);
  await expect(page.getByTestId("ask-fail")).toHaveText("内置助手这次没答上来，再问一次试试。");
  await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
  await expect(page.getByTestId("ask-answer")).toHaveCount(0);
  // Asked again as it stands, it is answered, and the sentence is gone.
  await page.getByTestId("ask-send").click();
  await expect(page.getByTestId("ask-answer")).toHaveCount(1);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);

  // Few left: the page says how many. None left: the core's sentence, and nothing is lost.
  await request.post("/__test/ask", { data: { left: 1 } });
  await ask(page, Q2);
  await expect(page.getByTestId("ask-hint")).toContainText("今天还能问 0 次。");
  await ask(page, "再问一个");
  await expect(page.getByTestId("ask-fail")).toHaveText("今天的 50 问用完了，明天再问。");
  await expect(page.getByTestId("ask-box")).toHaveValue("再问一个");
  await expect(page.getByTestId("ask-answer")).toHaveCount(2);
});

test("W15: in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, "/item/it_worth");
  await expect(page.getByTestId("ask").getByRole("heading", { name: "Ask the built-in assistant" })).toBeVisible();
  await ask(page, "Which passage is this based on?");
  await expect(page.getByTestId("ask-answer").first()).toContainText("This sentence of the original:");
  await expect(page.getByTestId("ask-read").first()).toContainText("It read this item, its analysis, your rules.");
  await expect(page.getByTestId("ask-keep")).toHaveText("Save as a note");
  await expect(page.getByTestId("ask-hint")).toContainText("is not kept");
});
