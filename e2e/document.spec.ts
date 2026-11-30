// W18: under the questions and answers of an item's conversation, "生成文稿" has the conversation written as one Markdown
// document and the browser downloads it. Run both ways the conversation can be kept: by the core (the page names the
// assistant and the core reads the conversation itself) and in this browser (the page sends the turns). The file comes from the fake core (put together as the core does it; the part
// a model would write is made up): what is checked is what the page sends, what it downloads, and what it says.
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const Q1 = "这个结论根据原文哪一段？";
const Q2 = "它适用于小团队吗？\n# 这一行是问题里的字";

async function ask(page: Page, question: string, n: number) {
  await page.getByTestId("ask-box").fill(question);
  await page.getByTestId("ask-send").click();
  await expect(page.getByTestId("ask-answer")).toHaveCount(n);
}

for (const kept of ["core", "device"] as const) {
  const device = kept === "device";
  test.describe(`the conversation is kept by the ${device ? "browser" : "core"}`, () => {
    test.beforeEach(async ({ request }) => reset(request, device ? { no_threads: true } : {}));

    test("W18: after a question, the conversation is written as a document and downloaded under the item's title; the file opens by itself", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      // Nothing to write from yet: no button that does nothing.
      await expect(page.getByTestId("ask-document")).toHaveCount(0);
      await ask(page, Q1, 1);
      await ask(page, Q2, 2);
      const button = page.getByTestId("ask-document-write");
      await expect(button).toHaveText("生成文稿");
      await expect(page.getByTestId("ask-document-hint")).toHaveText("把这段问答整理成一篇可以下载的 Markdown 文稿，算今天的一问。这一条的标题和解读、这段问答会发送给模型服务。文稿不会留在这里。");
      await expect(page.getByTestId("ask-document-cut")).toHaveCount(0);
      // It sits under the turns and above the question box.
      const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
      expect(await y("ask-turns")).toBeLessThan(await y("ask-document"));
      expect(await y("ask-document")).toBeLessThan(await y("ask-box"));

      const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
      expect(download.suggestedFilename()).toBe("租约与认领：一份活怎么只归一个人.md".replace(/[:：]/g, (c) => (c === ":" ? " " : c)));
      const file = fs.readFileSync((await download.path())!, "utf8");
      await expect(page.locator("body")).toContainText(`已下载：${download.suggestedFilename()}`);

      // What the page sent: the whole conversation of this page, a question, its answer, the next question, its answer.
      const sent = (await state(request)).document_requests;
      expect(sent).toHaveLength(1);
      expect(sent[0].item_id).toBe("it_worth");
      const answers = await page.getByTestId("ask-answer").allInnerTexts();
      if (device) {
        // Kept in this browser: the turns go with the request, and the built-in assistant is not named.
        expect(Object.keys(sent[0]).sort()).toEqual(["item_id", "turns"]);
        expect(sent[0].turns.map((t: any) => t.role)).toEqual(["user", "assistant", "user", "assistant"]);
        expect(sent[0].turns[0].text).toBe(Q1);
        expect(sent[0].turns[2].text).toBe(Q2);
      } else {
        // Kept by the core: only the assistant is named, and the core reads the conversation itself.
        expect(Object.keys(sent[0]).sort()).toEqual(["assistant", "item_id"]);
        expect(sent[0].assistant).toBe((await state(request)).assistants.find((a: any) => a.built_in).id);
      }
      expect(answers).toHaveLength(2);

      // The file: one title (the item's), its source, and every turn word for word; the question's own "#" is no heading.
      const lines = file.split("\n");
      expect(lines[0]).toBe("# 租约与认领：一份活怎么只归一个人");
      expect(lines.filter((l) => l.startsWith("# "))).toHaveLength(1);
      expect(file).toContain("- 来源：<https://blog.example.dev/leases>");
      expect(file).toContain("## 问答原文");
      expect(file).toContain(`> ${Q1}`);
      expect(file).toContain("> # 这一行是问题里的字");
      // The answers stand under their questions with every word; a heading of an answer's own (here the question's "#",
      // which the made-up answer repeats) is put below the question, so the file keeps one title.
      if (device) for (const t of sent[0].turns.filter((t: any) => t.role === "assistant")) for (const line of t.text.split("\n")) expect(file).toContain(line);
      expect(file).toContain("第 1 问的回答");
      expect(file).toContain("第 2 问的回答");
      expect(file).toContain("\n#### 这一行是问题里的字");
      // It refers to nothing beside itself: no image, no link to a file.
      expect(file).not.toMatch(/!\[|\]\((?!https:)/);

      // The page still holds the conversation, and nothing was kept as a note.
      await expect(page.getByTestId("ask-answer")).toHaveCount(2);
      // W14: not wider than the screen.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test("W18: a document counts as one of the day's questions, and nothing of it is kept as a note", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      const before = (await state(request)).counts.notes;
      await request.post("/__test/ask", { data: { left: 3 } });
      await ask(page, Q1, 1);
      await expect(page.getByTestId("ask-hint")).toContainText("今天还能问 2 次。");
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ask-document-write").click()]);
      expect(download.suggestedFilename()).toMatch(/\.md$/);
      await expect(page.getByTestId("ask-hint")).toContainText("今天还能问 1 次。");
      expect((await state(request)).counts.notes).toBe(before);
      // The next answer says what is left then.
      await ask(page, "再问一个", 2);
      await expect(page.getByTestId("ask-hint")).toContainText("今天还能问 0 次。");
    });

    test("W18: while it is being written the button cannot be pressed again; not written and the day's limit are each one sentence, and the button stays", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      await ask(page, Q1, 1);
      const button = page.getByTestId("ask-document-write");

      await request.post("/__test/ask", { data: { no_document: true } });
      await button.click();
      await expect(page.getByTestId("ask-document-fail")).toHaveText("内置助手这次没写出来，再试一次。");
      await expect(button).toBeEnabled();
      expect((await state(request)).document_requests).toHaveLength(1);

      // Pressed again while the core is slow: one request, a sentence that says it is being written, then the file.
      await request.post("/__test/delay", { data: { ms: 600 } });
      const waiting = page.waitForEvent("download");
      await button.click();
      await expect(page.getByTestId("ask-document-waiting")).toHaveText("内置助手正在把这段问答写成文稿…");
      await expect(button).toBeDisabled();
      await expect(page.getByTestId("ask-document-fail")).toHaveCount(0);
      await button.click({ force: true }).catch(() => undefined);
      await waiting;
      await request.post("/__test/delay", { data: { ms: 0 } });
      await expect(page.getByTestId("ask-document-waiting")).toHaveCount(0);
      expect((await state(request)).document_requests).toHaveLength(2);

      await request.post("/__test/ask", { data: { left: 0 } });
      await button.click();
      await expect(page.getByTestId("ask-document-fail")).toHaveText("今天的 50 问用完了，明天再来。");
      await expect(button).toBeEnabled();
      await expect(page.getByTestId("ask-answer")).toHaveCount(1);
    });

    test("W18: of more than twenty rounds the document is written from the latest twenty and the page says so; the file counts twenty", async ({ page, request }) => {
      test.slow();
      await signIn(page, "/item/it_worth/chat");
      for (let n = 1; n <= 21; n++) await ask(page, `第 ${n} 轮的问题`, n);
      // Twenty rounds would be the whole conversation; the twenty-first is one too many.
      await expect(page.getByTestId("ask-document-cut")).toHaveText("问答超过 20 轮，文稿只用最近的 20 轮。");
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ask-document-write").click()]);
      const file = fs.readFileSync((await download.path())!, "utf8");
      const sent = (await state(request)).document_requests;
      expect(sent).toHaveLength(1);
      if (device) {
        expect(sent[0].turns).toHaveLength(40);
        expect(sent[0].turns[0]).toEqual({ role: "user", text: "第 2 轮的问题" });
        expect(sent[0].turns.at(-2)).toEqual({ role: "user", text: "第 21 轮的问题" });
      } else expect(sent[0].turns).toBeUndefined();
      // The heading counts the rounds that were used, and the first question of the file is the second that was asked.
      expect(file).toContain("根据下面的 20 轮问答");
      expect(file).toContain("### 问 1\n\n> 第 2 轮的问题");
      expect(file).not.toContain("> 第 1 轮的问题");
      expect(file).toContain("### 问 20\n\n> 第 21 轮的问题");
    });

    test("W18: in English", async ({ page, request }) => {
      await reset(request, { account_lang: "en", ...(device ? { no_threads: true } : {}) });
      await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
      await signIn(page, "/item/it_worth/chat");
      await ask(page, "Which passage is this conclusion based on?", 1);
      await expect(page.getByTestId("ask-document-write")).toHaveText("Write a document");
      await expect(page.getByTestId("ask-document-hint")).toContainText("are sent to the model service. The document is not kept here.");
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ask-document-write").click()]);
      const file = fs.readFileSync((await download.path())!, "utf8");
      expect(file).toContain("## Questions and answers");
      expect(file).toContain("> Which passage is this conclusion based on?");
      await expect(page.locator("body")).toContainText(`Downloaded: ${download.suggestedFilename()}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}
