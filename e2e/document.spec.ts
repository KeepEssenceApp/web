// W18: under the questions and answers of an item's conversation, "生成文稿" has the conversation written as one Markdown
// document and the browser downloads it. Run both ways the conversation can be kept: by the core (the page names the
// assistant and the core reads the conversation itself) and in this browser (the page sends the turns). The file comes from the fake core (put together as the core does it; the part
// a model would write is made up): what is checked is what the page sends, what it downloads, and what it says.
import fs from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const Q1 = "这个结论根据原文哪一段？";
const Q2 = "它适用于小团队吗？\n# 这一行是问题里的字";

async function ask(page: Page, question: string, n: number) {
  await page.getByTestId("ask-box").fill(question);
  await page.getByTestId("ask-send").click();
  await expect(page.getByTestId("ask-answer")).toHaveCount(n);
}

// web#59: two assistants, each with a conversation of its own about the same item.
const BUILT_IN = { name: "内置助手", questions: ["内置的第一问：结论根据哪一段？", "内置的第二问：现场怎么复核？"] };
const MADE = { name: "条理君", questions: ["条理君的第一问：先列依据。", "条理君的第二问：再给结论。"] };
/** Reading a conversation takes this long from now on: the core's own read where it keeps conversations, every request where the browser does. */
const slowRead = (request: APIRequestContext, device: boolean, ms: number) =>
  device ? request.post("/__test/delay", { data: { ms } }) : request.post("/__test/thread", { data: { load_ms: ms } });
/** Where a real pointer presses "生成文稿" now. */
async function buttonPoint(page: Page) {
  const button = page.getByTestId("ask-document-write");
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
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

    // web#59 (project#4 7286783464): another assistant was chosen and "生成文稿" pressed at once. For about a frame the page
    // still held the conversation it had before, with its button, and showed the choice as not made: the file that came
    // was written from the conversation that had been left. From the choice on, the page is the chosen assistant's: until
    // that conversation is read there is no button to press, and what is written afterwards is that conversation, signed
    // by that assistant. Both directions, each pressed two ways: in the very task of the choice, and with a real pointer.
    test("web#59: another assistant is chosen and the document asked for at once: nothing is written from the conversation that was on the page, and the file that comes is the chosen assistant's", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      for (const [i, q] of BUILT_IN.questions.entries()) await ask(page, q, i + 1);
      const res = await page.request.post("/v1/assistants", { headers: { Authorization: `Bearer ${await credentialOf(page)}` }, data: { name: MADE.name, instructions: "先给结论，再列依据。" } });
      expect(res.status()).toBe(201);
      const builtIn = { ...BUILT_IN, id: (await state(request)).assistants.find((a: any) => a.built_in).id as string };
      const made = { ...MADE, id: (await res.json()).id as string };
      await page.reload();
      const who = page.getByTestId("ask-assistant");
      const button = page.getByTestId("ask-document-write");
      const questions = page.getByTestId("ask-question");
      await expect(who).toHaveValue(builtIn.id);
      await who.selectOption({ label: made.name });
      await expect(page.getByTestId("ask-box")).toBeVisible();
      await expect(questions).toHaveCount(0);
      for (const [i, q] of made.questions.entries()) await ask(page, q, i + 1);
      const written = async () => (await state(request)).document_requests as any[];
      expect(await written()).toHaveLength(0);

      /** The conversation on the page is `a`'s, whole, and can be written. */
      const shows = async (a: typeof made) => {
        await expect(who).toHaveValue(a.id);
        await expect(questions).toHaveCount(2);
        await expect(questions.first()).toContainText(a.questions[0]);
        await expect(page.getByTestId("ask-read").first()).toContainText(`${a.name} 回答`);
        await expect(button).toBeEnabled();
      };
      /** Pressing the button now gives `to`'s conversation as a file, and nothing of `from`'s. */
      const writes = async (to: typeof made, from: typeof made) => {
        const before = (await written()).length;
        const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
        const file = fs.readFileSync((await download.path())!, "utf8");
        const sent = await written();
        expect(sent).toHaveLength(before + 1);
        const last = sent.at(-1);
        if (device) {
          // Kept in this browser: the turns that go with the request are the chosen assistant's, and one the user made is named.
          expect(last.turns.filter((t: any) => t.role === "user").map((t: any) => t.text)).toEqual(to.questions);
          expect(last.assistant).toBe(to.id === made.id ? made.id : undefined);
        } else {
          // Kept by the core: the chosen assistant is named and the core reads its conversation.
          expect(last.turns).toBeUndefined();
          expect(last.assistant).toBe(to.id);
        }
        for (const q of to.questions) expect(file).toContain(`> ${q}`);
        for (const q of from.questions) expect(file).not.toContain(q);
        expect(file.match(new RegExp(`\\*\\*${to.name} 答：\\*\\*`, "g"))).toHaveLength(2);
        expect(file).not.toContain(`**${from.name} 答：**`);
      };

      for (const [from, to] of [[made, builtIn], [builtIn, made]] as const) {
        // 1. In the task of the choice itself, as early as a press can come: the choice arrives as the browser delivers it
        // (the value, then `input` and `change`), the page draws, and whatever button is there is pressed.
        await shows(from);
        let before = (await written()).length;
        const at = await page.evaluate(async (id) => {
          const select = document.querySelector<HTMLSelectElement>('[data-testid="ask-assistant"]')!;
          select.value = id;
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
          // The page draws what the choice changed before anything else can happen.
          for (let i = 0; i < 5; i++) await Promise.resolve();
          const write = document.querySelector<HTMLButtonElement>('[data-testid="ask-document-write"]');
          const seen = { chosen: select.value, button: !!write && !write.disabled };
          write?.click();
          return seen;
        }, to.id);
        // The choice stays chosen, and there is no button that could write from what was on the page.
        expect(at).toEqual({ chosen: to.id, button: false });
        await shows(to);
        expect(await written()).toHaveLength(before);
        await writes(to, from);

        // 2. Back, and the same with the controls a user has, on a read that is slow to come: the choice is made in the
        // selector and a real pointer presses where the button is, at once.
        await who.selectOption({ label: from.name });
        await shows(from);
        before = (await written()).length;
        const point = await buttonPoint(page);
        await slowRead(request, device, 1500);
        await who.selectOption({ label: to.name });
        await page.mouse.click(point.x, point.y);
        // While the chosen conversation is being read: the selector says who was chosen, and there is nothing to press.
        await expect(who).toHaveValue(to.id);
        await expect(button).toHaveCount(0);
        await expect(page.locator(".chat-transcript [aria-busy], .chat-transcript .loading").first()).toBeVisible();
        await page.mouse.click(point.x, point.y);
        await shows(to);
        await slowRead(request, device, 0);
        expect(await written()).toHaveLength(before);
        await writes(to, from);
      }
      await expect(page.getByTestId("ask-document-fail")).toHaveCount(0);
    });

    // web#60 (project#4 7287589380): back in a conversation with an assistant the user made, the document was signed by the
    // built-in assistant when it was asked for before the page's own list of assistants had come, or when the read of that
    // list failed: the request named the assistant only once the list said it was one the user made. Who answered is now
    // said by the conversation that was read. The first read of the list after a reload of this page is the page's own
    // (where the browser keeps the conversation, the store reads the list once more after it, and that one is let through).
    test("web#60: back in a custom assistant's conversation, the document is signed by that assistant while the page's list of assistants is still on its way, and when that list fails", async ({ page, request }) => {
      await signIn(page, "/item/it_worth/chat");
      const res = await page.request.post("/v1/assistants", { headers: { Authorization: `Bearer ${await credentialOf(page)}` }, data: { name: MADE.name, instructions: "先给结论，再列依据。" } });
      expect(res.status()).toBe(201);
      const made = { ...MADE, id: (await res.json()).id as string };
      await page.reload();
      const who = page.getByTestId("ask-assistant");
      const answers = page.getByTestId("ask-answer");
      const button = page.getByTestId("ask-document-write");
      await who.selectOption({ label: made.name });
      await expect(page.getByTestId("ask-box")).toBeVisible();
      await expect(page.getByTestId("ask-question")).toHaveCount(0);
      for (const [i, q] of made.questions.entries()) await ask(page, q, i + 1);
      // Every document this page asks for, as it leaves the browser.
      const posts: any[] = [];
      page.on("request", (r) => {
        if (r.method() === "POST" && /^\/v1\/items\/[^/]+\/document$/.test(new URL(r.url()).pathname)) posts.push(r.postDataJSON());
      });
      /** The conversation is back on the page and the list is not: nobody to choose from, the page names who it is with. */
      const backWithoutList = async () => {
        await expect(answers).toHaveCount(2);
        await expect(page.getByTestId("ask-with")).toHaveText(made.name);
        await expect(who).toHaveCount(0);
        await expect(button).toBeEnabled();
      };
      /** Pressing the button gives the made assistant's conversation as a file, signed by it. */
      const writes = async () => {
        const before = posts.length;
        const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
        const file = fs.readFileSync((await download.path())!, "utf8");
        expect(posts).toHaveLength(before + 1);
        expect(posts.at(-1).assistant).toBe(made.id);
        if (device) expect(posts.at(-1).turns.filter((t: any) => t.role === "user").map((t: any) => t.text)).toEqual(made.questions);
        else expect(posts.at(-1).turns).toBeUndefined();
        for (const q of made.questions) expect(file).toContain(`> ${q}`);
        expect(file.match(new RegExp(`\\*\\*${made.name} 答：\\*\\*`, "g"))).toHaveLength(2);
        expect(file).not.toContain(`**${BUILT_IN.name} 答：**`);
      };

      // 1. The page's list is slow to come: held until the document has been written.
      let reads = 0;
      let waiting = false;
      let release = () => {};
      const held = new Promise<void>((r) => (release = r));
      await page.route("**/v1/assistants", async (route) => {
        if (route.request().method() !== "GET" || reads++ > 0) return route.continue();
        waiting = true;
        await held;
        waiting = false;
        await route.continue();
      });
      await page.reload();
      await backWithoutList();
      expect(waiting).toBe(true);
      await writes();
      expect(waiting).toBe(true);
      // The list comes: the choice appears, on the assistant the conversation is with.
      release();
      await expect(who).toHaveValue(made.id);
      await page.unroute("**/v1/assistants");

      // 2. The read of the page's list fails.
      reads = 0;
      await page.route("**/v1/assistants", async (route) => {
        if (route.request().method() !== "GET" || reads++ > 0) return route.continue();
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "出错了，请稍后再试。" } }) });
      });
      await page.reload();
      await backWithoutList();
      expect(reads).toBeGreaterThan(0);
      await writes();
      await expect(who).toHaveCount(0);
      await page.unroute("**/v1/assistants");

      // 3. The assistant is removed meanwhile: the core does not find it, the page says so in one line beside the button,
      // and nothing is asked again without the name.
      const gone = await page.request.delete(`/v1/assistants/${made.id}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
      expect(gone.ok()).toBe(true);
      const before = posts.length;
      await button.click();
      await expect(page.getByTestId("ask-document-fail")).toBeVisible();
      await expect(page.getByTestId("ask-document-fail")).not.toBeEmpty();
      await expect(button).toBeEnabled();
      expect(posts).toHaveLength(before + 1);
      expect(posts.at(-1).assistant).toBe(made.id);
      expect((await state(request)).document_requests.filter((r: any) => r.assistant === undefined)).toHaveLength(0);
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
