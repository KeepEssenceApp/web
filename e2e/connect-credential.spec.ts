// core#43: the fallback way to connect. An agent the user runs themselves that cannot start OAuth
// and can only be given a fixed request header gets a connect credential: created in the app by a
// manage device, shown once with Copy, never shown again, and gone when the assistant is revoked.
//
// What is checked here, on the fake core (dev/fake-core.mjs), in Chinese and in English, on the wide
// screen and on the phone:
//   1. the choice is the last one and leads with the default way: an agent that can start the
//      connection itself is sent back to it;
//   2. the form is the allow page's (name, kind, steps), and every step says what it reads and changes;
//   3. after creating: the credential, the address and the header line, each with Copy, and the line
//      that it is shown this once;
//   4. the credential is in the page's memory only: not in storage, a cache, a cookie, the address or
//      the history, and leaving, coming back or reloading does not bring it back;
//   5. a separate client that holds nothing but the credential gets in, and is refused once the
//      assistant is revoked with the control the list already had;
//   6. the list marks the assistant, and says where its content goes.
//
// No real credential is used: each one is made by the fake core of this run and dies with it. The
// tests never print one.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and its assistant endpoint");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
const SHAPE = /^ke_[A-Za-z0-9_-]{43}$/;

const WORDS = {
  zh: {
    choice: "自己部署的 agent（只能粘贴请求头）",
    self: "自己部署的 agent",
    ask: "你的 agent 能自己发起连接吗？能，就回去选「自己部署的 agent」：点几下就接好，不用复制粘贴，凭据由它自己管。只有它只能粘贴一行固定的请求头时，才用这里。",
    sent: "拿着这条接入凭据的程序，能按你勾的步骤读你的内容、交回结果。内容会被送到它运行的地方；KeepEssence 不知道那是哪里。",
    once: "这条接入凭据只显示这一次。离开这一页就再也看不到，KeepEssence 也查不回来。现在复制，放进你的助手的配置里。",
    lost: "丢了，或者不想让它再用：撤销这只助手，再创建一条新的。",
    create: "创建接入凭据",
    mark: "接入凭据",
    copy: "复制",
    back: "回到助手",
    never: "还没来过",
    revoke: "撤销",
    chat: "对话型：只在你和它聊天时干活，只能深挖",
    scheduled: "定时型：按时间表自己运行",
    steps: ["解读", "每日摘要", "精读", "深挖"],
    deepDive: "能读到：值得深挖的条目的列表、其中一条的内容。能改动：记下你和它开始深挖了哪一条；把笔记存回来。",
    allChange: "每一步都带一样改动，没有只能读的步骤。",
    taken: "已经有一只助手叫这个名字。",
    where: "KeepEssence 不知道它在哪里运行：内容送到拿着这条接入凭据的程序那里。",
    name: "值班 bot",
  },
  en: {
    choice: "An agent you run yourself (fixed header only)",
    self: "An agent you run yourself",
    ask: "Can your agent start the connection itself? If it can, go back and pick “An agent you run yourself”: a few clicks, nothing to copy or paste, and it keeps its own credential. Use this only when it can only be given one fixed request header.",
    sent: "Whatever program holds this connect credential can read your content and hand results back, within the steps you tick. Your content is sent to wherever it runs; KeepEssence does not know where that is.",
    once: "This connect credential is shown only this once. Once you leave this page it cannot be seen again, and KeepEssence cannot look it up. Copy it now and put it in your assistant's configuration.",
    lost: "Lost it, or want it to stop working: revoke this assistant and create a new one.",
    create: "Create a connect credential",
    mark: "Connect credential",
    copy: "Copy",
    back: "Back to Assistants",
    never: "has not come yet",
    revoke: "Revoke",
    chat: "Chat: works only while you talk to it, and can only deep dive",
    scheduled: "Scheduled: runs on its own timetable",
    steps: ["Analysis", "Daily digest", "Deep read", "Deep dive"],
    deepDive: "Reads: the list of items worth a deep dive, and the content of one of them. Changes: records which item you started a deep dive on with it; saves notes back.",
    allChange: "Every step comes with a change; there is no step that only reads.",
    taken: "Another assistant already has this name.",
    where: "KeepEssence does not know where it runs: content goes to whatever program holds its connect credential.",
    name: "Desk bot",
  },
} as const;

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Everywhere a page could keep something: storage, cookies, caches, the address, the history's state. */
async function keptAnywhere(page: Page, secret: string): Promise<string[]> {
  const inPage = await page.evaluate(async (s) => {
    const found: string[] = [];
    const has = (text: string | null | undefined) => !!text && text.includes(s);
    for (const [name, store] of [["localStorage", localStorage], ["sessionStorage", sessionStorage]] as const) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i)!;
        if (has(key) || has(store.getItem(key))) found.push(`${name}:${key}`);
      }
    }
    if (has(document.cookie)) found.push("cookie");
    if (has(location.href)) found.push("address");
    if (has(JSON.stringify(history.state))) found.push("history");
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (has(request.url)) found.push(`cache:${name}:url`);
        const answer = await cache.match(request);
        if (answer && has(await answer.clone().text())) found.push(`cache:${name}:body`);
      }
    }
    if (indexedDB.databases) for (const d of await indexedDB.databases()) if (has(d.name)) found.push(`indexedDB:${d.name}`);
    return found;
  }, secret);
  const cookies = (await page.context().cookies()).filter((c) => c.value.includes(secret)).map((c) => `cookie:${c.name}`);
  return [...inPage, ...cookies];
}

/** A client that holds nothing but the credential: no cookie, no device, no page. */
async function separateClient(request: APIRequestContext, secret: string, method: string, params?: unknown, id = 7) {
  const res = await request.post("/mcp", { headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, data: { jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }, failOnStatusCode: false });
  return { status: res.status(), json: res.status() === 200 ? await res.json() : null };
}

async function openChoice(page: Page, lang: Lang) {
  await pickLang(page, lang);
  await signIn(page, "/assistants/connect");
  await page.getByRole("tab", { name: WORDS[lang].choice, exact: true }).click();
  await expect(page.getByTestId("header-form")).toBeVisible();
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];

  test(`core#43: the choice is the last one, leads with the default way, and the form says what each step reads and changes (${lang})`, async ({ page, request }) => {
    await pickLang(page, lang);
    await signIn(page, "/assistants/connect");
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveText(["Claude", "ChatGPT", "Gemini", w.self, w.choice]);
    // Claude stays the default; nothing of the fallback shows until it is chosen.
    await expect(page.getByRole("tab", { name: "Claude" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("header-form")).toHaveCount(0);
    await page.getByRole("tab", { name: w.choice, exact: true }).click();
    await expect(page.getByRole("tab", { name: w.choice, exact: true })).toHaveAttribute("aria-selected", "true");
    expect(await fits(page)).toBe(true);

    // First the question, with a way back to the default.
    const ask = page.getByTestId("header-ask");
    await expect(ask.locator("p")).toHaveText(w.ask);
    const form = page.getByTestId("header-form");
    expect((await ask.boundingBox())!.y).toBeLessThan((await form.boundingBox())!.y);
    // The three needs, as for every product.
    await expect(page.locator('[data-testid="connect-needs"] > div')).toHaveCount(3);
    // Where the content goes is said before anything is created (rule D10).
    await expect(page.getByTestId("header-sent")).toHaveText(w.sent);

    // The least to begin with: a chat assistant, deep dive ticked, and the step says it also changes things.
    await expect(form.getByRole("radio", { name: w.chat })).toBeChecked();
    await expect(form.locator('input[type="checkbox"]')).toHaveCount(1);
    await expect(form.locator('input[type="checkbox"]')).toBeChecked();
    await expect(form.locator('[data-can="deep_dive"]')).toHaveText(w.deepDive);
    await expect(form.getByText(w.allChange)).toBeVisible();
    // Nothing can be created without a name, or without a step.
    const create = form.getByRole("button", { name: w.create });
    await expect(create).toBeDisabled();
    await form.locator('input[name="assistant-name"]').fill(w.name);
    await expect(create).toBeEnabled();
    await form.locator('input[type="checkbox"]').uncheck();
    await expect(create).toBeDisabled();
    // A scheduled one is offered the four steps, each with its sentence; none is called read-only.
    await form.getByRole("radio", { name: w.scheduled }).check();
    await expect(form.locator("label.option.can > .stack > span:first-child")).toHaveText([...w.steps]);
    for (const step of ["analysis", "digest", "deep_read", "deep_dive"]) await expect(form.locator(`[data-can="${step}"]`)).toHaveText(lang === "zh" ? /^能读到：.+。能改动：.+。$/ : /^Reads: .+\. Changes: .+\.$/);
    const text = (await page.locator(".connect").innerText()).toLowerCase();
    for (const word of ["只读", "read-only", "read only", "token", "api key", "令牌", "密钥", "钥匙"]) expect(text, word).not.toContain(word);
    expect(await fits(page)).toBe(true);

    // The way back to the default: the agent that can start the connection itself.
    await ask.getByRole("button", { name: w.self, exact: true }).click();
    await expect(page.getByRole("tab", { name: w.self, exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("header-form")).toHaveCount(0);
    await expect(page.locator(".guide-steps li")).toHaveCount(3);
    // Nothing was created by looking.
    expect((await state(request)).counts.connect_credentials).toBe(0);
  });

  test(`core#43: created once, copied, used by a separate client, never shown again, and refused after revoking (${lang})`, async ({ page, request, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const printed: string[] = [];
    page.on("console", (m) => printed.push(m.text()));
    await openChoice(page, lang);
    const assistantsBefore = (await state(request)).counts.assistants;
    await page.getByTestId("header-form").locator('input[name="assistant-name"]').fill(`  ${w.name}  `);
    await page.getByTestId("header-form").getByRole("button", { name: w.create }).click();

    // 3. What is shown: the credential, the line that it is shown this once, the address, the header line.
    const made = page.getByTestId("header-made");
    await expect(made).toBeVisible();
    await expect(page.getByTestId("header-form")).toHaveCount(0);
    const secret = (await page.getByTestId("header-secret").innerText()).trim();
    expect(secret).toMatch(SHAPE);
    await expect(page.getByTestId("header-once")).toHaveText(w.once);
    await expect(page.getByTestId("header-address")).toHaveText(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    await expect(page.getByTestId("header-line")).toHaveText(`Authorization: Bearer ${secret}`);
    await expect(made.getByText(w.lost)).toBeVisible();
    await expect(made.getByRole("button", { name: w.copy })).toHaveCount(3);
    expect(await fits(page)).toBe(true);
    // Copy gives exactly what is shown.
    await made.locator('[data-copy="secret"]').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret);
    await made.locator('[data-copy="line"]').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`Authorization: Bearer ${secret}`);
    await made.locator('[data-copy="address"]').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/mcp$/);
    await page.evaluate(() => navigator.clipboard.writeText(""));

    // One assistant more in the core, one credential, and the page kept it nowhere.
    const counts = (await state(request)).counts;
    expect(counts.assistants).toBe(assistantsBefore + 1);
    expect(counts.connect_credentials).toBe(1);
    expect(await keptAnywhere(page, secret)).toEqual([]);

    // 6. The list: the name as trimmed, the mark, not come yet; opened, where its content goes.
    await page.getByTestId("connect-back").click();
    await expect(page).toHaveURL(/\/assistants$/);
    const row = page.locator("[data-assistant]").filter({ hasText: w.name });
    await expect(row).toHaveCount(1);
    await expect(row.locator("summary b")).toHaveText(w.name);
    await expect(row.getByTestId("fixed-credential")).toHaveText(w.mark);
    await expect(row.locator("summary")).toContainText(w.never);
    await row.locator("summary").click();
    await expect(row.locator('[data-about="sent"] dd')).toHaveText(w.where);
    // The other assistants carry no such mark.
    await expect(page.getByTestId("fixed-credential")).toHaveCount(1);
    expect(await fits(page)).toBe(true);

    // 4. It is not shown again: not in the list, not on coming back with the browser's Back, not after a reload.
    expect(await page.content()).not.toContain(secret);
    await page.goBack();
    await expect(page).toHaveURL(/\/assistants\/connect$/);
    await expect(page.getByRole("tab", { name: "Claude" })).toHaveAttribute("aria-selected", "true");
    expect(await page.content()).not.toContain(secret);
    await page.getByRole("tab", { name: w.choice, exact: true }).click();
    await expect(page.getByTestId("header-form")).toBeVisible();
    await expect(page.getByTestId("header-made")).toHaveCount(0);
    expect(await page.content()).not.toContain(secret);
    await page.reload();
    await page.getByRole("tab", { name: w.choice, exact: true }).click();
    await expect(page.getByTestId("header-form")).toBeVisible();
    expect(await page.content()).not.toContain(secret);
    expect(await keptAnywhere(page, secret)).toEqual([]);
    expect(printed.join("\n")).not.toContain(secret);

    // 5. A separate client with nothing but the credential: initialize, the tool list, one read-only call.
    const init = await separateClient(request, secret, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "separate", version: "1" } }, 11);
    expect(init.status).toBe(200);
    expect(init.json.id).toBe(11);
    expect(init.json.error).toBeUndefined();
    const list = await separateClient(request, secret, "tools/list", undefined, 12);
    expect(list.status).toBe(200);
    expect(list.json.result.tools.map((t: any) => t.name).sort()).toEqual(["get_context", "list_deep_dive_candidates", "register_deep_dive", "save_note"]);
    const called = await separateClient(request, secret, "tools/call", { name: "list_deep_dive_candidates", arguments: {} }, 13);
    expect(called.status).toBe(200);
    expect(called.json.id).toBe(13);
    expect(called.json.error).toBeUndefined();
    expect(called.json.result.isError ?? false).toBe(false);
    expect(Array.isArray(called.json.result.structuredContent.candidates)).toBe(true);
    // A value of the same shape that the core never made is refused.
    expect((await separateClient(request, `ke_${"A".repeat(43)}`, "initialize")).status).toBe(401);
    // The list now says it came.
    await page.goto("/assistants");
    const again = page.locator("[data-assistant]").filter({ hasText: w.name });
    await expect(again.locator("summary")).not.toContainText(w.never);

    // Revoked with the control the list already had: the same credential is refused at once.
    await again.getByRole("button", { name: w.revoke }).click();
    await again.getByRole("alertdialog").getByRole("button", { name: w.revoke }).click();
    await expect(page.locator("[data-assistant]").filter({ hasText: w.name })).toHaveCount(0);
    expect((await separateClient(request, secret, "tools/call", { name: "list_deep_dive_candidates", arguments: {} })).status).toBe(401);
    expect((await separateClient(request, secret, "initialize")).status).toBe(401);
    const after = (await state(request)).counts;
    expect(after.assistants).toBe(assistantsBefore);
    expect(after.connect_credentials).toBe(0);
  });

  test(`core#43: a name already in use is refused in the core's own words, and nothing is created (${lang})`, async ({ page, request }) => {
    await openChoice(page, lang);
    const form = page.getByTestId("header-form");
    await form.locator('input[name="assistant-name"]').fill("阿读");
    await form.getByRole("button", { name: w.create }).click();
    await expect(form.locator('[role="alert"]')).toHaveText(w.taken);
    // The form stays as it was filled, to correct the name; no credential is shown.
    await expect(form.locator('input[name="assistant-name"]')).toHaveValue("阿读");
    await expect(page.getByTestId("header-made")).toHaveCount(0);
    expect((await state(request)).counts.connect_credentials).toBe(0);
    // With another name it goes through, as a scheduled assistant with two steps.
    await form.locator('input[name="assistant-name"]').fill(w.name);
    await form.getByRole("radio", { name: w.scheduled }).check();
    await form.locator('input[type="checkbox"][value="analysis"]').check();
    await form.getByRole("button", { name: w.create }).click();
    await expect(page.getByTestId("header-secret")).toHaveText(SHAPE);
    await page.getByTestId("connect-back").click();
    const row = page.locator("[data-assistant]").filter({ hasText: w.name });
    await expect(row.locator("summary")).toContainText(`${w.steps[0]} · ${w.steps[3]}`);
    await expect(row.getByTestId("fixed-credential")).toHaveText(w.mark);
  });
}

/** The line of choices as it is on the screen: its visible span, whether more lies to either side, and each choice. */
async function line(page: Page) {
  return page.getByRole("tablist").evaluate((el) => {
    const r = el.getBoundingClientRect();
    const left = r.left + el.clientLeft;
    return {
      left,
      right: left + el.clientWidth,
      moreRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      moreLeft: el.scrollLeft > 1,
      choices: [...el.querySelectorAll<HTMLElement>('[role="tab"]')].map((t) => {
        const b = t.getBoundingClientRect();
        return { name: (t.textContent ?? "").trim(), left: b.left, right: b.right, chosen: t.getAttribute("aria-selected") === "true", focused: document.activeElement === t };
      }),
    };
  });
}
type Line = Awaited<ReturnType<typeof line>>;
const whole = (l: Line, c: Line["choices"][number]) => c.left >= l.left - 0.5 && c.right <= l.right + 0.5;
/** How much of the choice the edge cuts through is in sight and out of sight, or null when the edge falls between two. */
const cutAt = (l: Line, edge: "left" | "right") => {
  const at = l[edge];
  const c = l.choices.find((x) => x.left < at && at < x.right);
  return c ? { name: c.name, shown: edge === "right" ? at - c.left : c.right - at, hidden: edge === "right" ? c.right - at : at - c.left } : null;
};

// Project's conditions for the one line (web#75, 7346793120): it must show that there is more, and whatever is chosen
// or reached with the keyboard must be wholly in sight.
for (const width of [390, 320]) {
  for (const lang of ["zh", "en"] as const) {
    test(`core#43: at ${width} px the line of choices shows there is more, and the chosen or focused choice is wholly in sight (${lang})`, async ({ page }) => {
      const w = WORDS[lang];
      await page.setViewportSize({ width, height: 844 });
      await pickLang(page, lang);
      await signIn(page, "/assistants/connect");

      // 1. As the page opens: the five do not fit, and the last one in sight is cut through by the edge, by enough to see.
      await expect.poll(async () => (await line(page)).moreRight).toBe(true);
      const first = await line(page);
      expect(first.choices.map((c) => c.name)).toEqual(["Claude", "ChatGPT", "Gemini", w.self, w.choice]);
      expect(first.moreRight).toBe(true);
      expect(first.moreLeft).toBe(false);
      const cut = cutAt(first, "right");
      expect(cut, "the right edge falls between two choices: nothing says there is more").not.toBeNull();
      expect(cut!.shown, `${cut!.name}: in sight`).toBeGreaterThanOrEqual(8);
      expect(cut!.hidden, `${cut!.name}: out of sight`).toBeGreaterThanOrEqual(8);
      // No choice is wider than the line, so each can be wholly in sight.
      for (const c of first.choices) expect(c.right - c.left, c.name).toBeLessThanOrEqual(first.right - first.left + 0.5);

      // 2. The fallback, chosen: wholly in sight, and now the line shows there is more to the left.
      await page.getByRole("tab", { name: w.choice, exact: true }).click();
      await expect.poll(async () => { const l = await line(page); return whole(l, l.choices[4]); }).toBe(true);
      const atEnd = await line(page);
      expect(atEnd.choices[4].chosen).toBe(true);
      expect(atEnd.moreLeft).toBe(true);
      expect(cutAt(atEnd, "left"), "the left edge falls between two choices").not.toBeNull();
      // The button at the top of the form goes back to the default choice, which comes wholly into sight.
      await page.getByTestId("header-ask").getByRole("button", { name: w.self, exact: true }).click();
      await expect.poll(async () => { const l = await line(page); return l.choices[3].chosen && whole(l, l.choices[3]); }).toBe(true);

      // With the keyboard: from the first choice, Tab reaches the one hidden on the right, and it comes into sight.
      await page.getByRole("tab", { name: "Claude" }).click();
      await expect.poll(async () => (await line(page)).moreLeft).toBe(false);
      expect(whole(await line(page), (await line(page)).choices[4])).toBe(false);
      // Each press is seen to have moved on before the next one is made: a press sent while the page is busy is not lost.
      const focused = async () => (await line(page)).choices.findIndex((c) => c.focused);
      await page.getByRole("tab", { name: "Claude" }).focus();
      await expect.poll(focused).toBe(0);
      for (let i = 1; i <= 4; i++) {
        await page.keyboard.press("Tab");
        await expect.poll(focused).toBe(i);
      }
      await expect.poll(async () => { const l = await line(page); return whole(l, l.choices[4]); }).toBe(true);
      // Reaching it does not choose it; Enter does.
      expect((await line(page)).choices[0].chosen).toBe(true);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("header-form")).toBeVisible();
      await expect.poll(() => fits(page)).toBe(true);
    });
  }
}

// web#75, A2 (Project 7348539574, section 4). The line is put where the chosen choice is as the choice is taken in, not
// a frame later. A frame later it could land after the focus had moved on: in the case above, on a busy machine, the
// place for "Claude" arrived just after Tab had brought the last choice into sight, put the line back at its start, and
// left the choice that had the focus out of sight for good. Here the choice is made and the focus is moved with no
// frame between them, so the order does not depend on how busy the machine is.
for (const width of [390, 320]) {
  for (const lang of ["zh", "en"] as const) {
    test(`core#43 A2: at ${width} px a choice made just before the focus moves on does not take the focused choice out of sight (${lang})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await pickLang(page, lang);
      await signIn(page, "/assistants/connect");
      // As in the case above: a choice near the start is the chosen one and has the focus, and the last choice is out
      // of sight on the right.
      await page.getByRole("tab", { name: "ChatGPT" }).click();
      await expect.poll(async () => { const l = await line(page); return l.choices[1].chosen && l.choices[1].focused; }).toBe(true);
      const before = await line(page);
      expect(whole(before, before.choices[4])).toBe(false);

      const broughtIn = await page.getByRole("tablist").evaluate(async (el) => {
        const tabs = el.querySelectorAll<HTMLElement>('[role="tab"]');
        const edge = () => tabs[4].getBoundingClientRect().right - (el.getBoundingClientRect().left + el.clientLeft + el.clientWidth);
        tabs[0].click();
        // The page takes a choice in before anything else runs, a frame included.
        await Promise.resolve();
        await Promise.resolve();
        // The focus goes to the last choice, which the browser brings into sight there and then.
        tabs[4].focus();
        const wasIn = edge() <= 0.5;
        // Two frames and a little more: longer than anything left for "after the next frame" waits.
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 150))));
        return wasIn;
      });
      expect(broughtIn, "the focus did not bring the last choice into sight: the case tests nothing").toBe(true);

      const l = await line(page);
      expect(l.choices[0].chosen, "the first choice was not taken in").toBe(true);
      expect(l.choices[4].focused).toBe(true);
      expect(whole(l, l.choices[4]), "the choice that has the focus was taken out of sight").toBe(true);
      expect(await fits(page)).toBe(true);
    });
  }
}

// The choices on a narrow screen: one line that moves sideways, so the address stays where it was.
for (const width of [390, 320]) {
  for (const lang of ["zh", "en"] as const) {
    test(`core#43: at ${width} px the five choices are one line, nothing is wider than the screen, and the form and the credential fit (${lang})`, async ({ page }) => {
      const w = WORDS[lang];
      await page.setViewportSize({ width, height: 844 });
      await pickLang(page, lang);
      await signIn(page, "/assistants/connect");
      const strip = page.getByRole("tablist");
      const tops = await page.getByRole("tab").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      expect((await strip.boundingBox())!.width).toBeLessThanOrEqual(width);
      expect(await fits(page)).toBe(true);
      // The last choice is reached and comes into sight when chosen.
      const last = page.getByRole("tab", { name: w.choice, exact: true });
      await last.click();
      await expect(last).toBeInViewport();
      await expect(page.getByTestId("header-form")).toBeVisible();
      expect(await fits(page)).toBe(true);
      await page.getByTestId("header-form").locator('input[name="assistant-name"]').fill(w.name);
      await page.getByTestId("header-form").getByRole("button", { name: w.create }).click();
      await expect(page.getByTestId("header-secret")).toHaveText(SHAPE);
      expect(await fits(page)).toBe(true);
      // The credential and the header line break inside their boxes; they are not cut off.
      for (const id of ["header-secret", "header-line"]) {
        const box = (await page.getByTestId(id).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    });
  }
}

// ---------------------------------------------------------------- web#75, Project's batch 7346866714: B to F
// B: Copy says what really happened. C: a read of the list that fails does not take the address off the result.
// D: leaving the document takes the credential off the page, the browser's back-forward cache included, and an answer
// that comes after a leave is not shown. E: the default way is for a chat agent too. F: the fallback ends, before and
// after creating, with the way back to Assistants and to the built-in assistant.

const MORE = {
  zh: {
    copied: "已复制。",
    copyFailed: "没复制成。请选中文字，手动复制。",
    addressUnread: "接入地址没读到。按「再试一次」只重新读地址，不会再创建接入凭据。",
    left: (name: string) => `这条接入凭据已经创建，但你中途离开过这一页，所以不再显示。到「助手」里撤销「${name}」，再创建一条新的。`,
    list: "助手",
    madeUp: "编出来的助手",
    retry: "再试一次",
    keep: "继续用内置助手",
    selfFor: "你自己运行的 agent，定时型、对话型都走这条路：支持 MCP 的 Streamable HTTP 和 OAuth，并且能在它的 MCP 配置里加远程服务器。对话型的在允许页只勾「深挖」。凭据由它自己接收、保存、续用，你不用复制粘贴。",
    self3: "定时型：给它设一个定时任务，每次来先问有什么活，认领，做完交回。对话型不用设：你和它聊的时候，它直接调用。",
    kindLines: ["定时型 · 解读 · 每日摘要 · 精读 · 深挖", "对话型 · 深挖"],
    selfList: "出现你起的名字，写着你在允许页选的「定时型」或「对话型」和它能干的步骤，状态是「还没来过」。名字出现，只说明你点过「允许」；它第一次连上来，状态才变成「某某时间来过」，这只说明它连上过，不说明某一次调用成功。",
    selfNext: ["定时型：在「谁做哪一步」里把它选作解读、每日摘要或精读的助手，才会有活分给它。", "对话型：要让「深挖」缺省找它：在「谁做哪一步」里把「缺省深挖助手」选成它。不选也行，点「深挖」时可以现选。"],
    onlyScheduled: "写着「定时型」和它能干的步骤",
    chatList: "出现你起的名字，写着「对话型」和它能干的步骤，状态是「还没来过」。名字出现，只说明你点过「允许」；它第一次连上来，状态才变成「某某时间来过」，这只说明它连上过，不说明某一次调用成功。",
    chatNext: "要让「深挖」缺省找它：在「谁做哪一步」里把「缺省深挖助手」选成它。不选也行，点「深挖」时可以现选。",
  },
  en: {
    copied: "Copied.",
    copyFailed: "Could not copy. Select the text and copy it by hand.",
    addressUnread: "The connect address could not be read. “Try again” only reads it again; it does not create another connect credential.",
    left: (name: string) => `The connect credential was created, but you left this page before it arrived, so it is not shown. Revoke “${name}” in “Assistants” and create a new one.`,
    list: "Assistants",
    madeUp: "Made-up Helper",
    retry: "Try again",
    keep: "Keep using the built-in assistant",
    selfFor: "An agent you run yourself, scheduled or chat: it supports MCP over Streamable HTTP and OAuth, and its MCP configuration can take a remote server. For a chat agent, tick only Deep dive on the allow page. It receives, keeps and renews its own credential; you copy and paste nothing.",
    self3: "Scheduled: give it a timetable; on every visit it asks for work, claims it, and hands the results back. A chat agent needs none: it calls directly while you talk to it.",
    kindLines: ["Scheduled · Analysis · Daily digest · Deep read · Deep dive", "Chat · Deep dive"],
    selfList: "A row appears with the name you gave it, marked “Scheduled” or “Chat” as you chose on the allow page, with the steps it may do, and its status reads “has not come yet”. The name appearing only means you pressed Allow; once it has connected for the first time, the status changes to when it came, which only says it connected, not that a call worked.",
    selfNext: ["Scheduled: Under “Who does which step”, choose it for the analysis, the daily digest or the deep read; only then is work given to it.", "Chat: To make Deep dive look for it by default, choose it as “Default assistant for a deep dive” under “Who does which step”. You can also leave that and choose it when you press Deep dive."],
    onlyScheduled: "marked “Scheduled” and the steps it may do",
    chatList: "A row appears with the name you gave it, marked “Chat” and the steps it may do, and its status reads “has not come yet”. The name appearing only means you pressed Allow; once it has connected for the first time, the status changes to when it came, which only says it connected, not that a call worked.",
    chatNext: "To make Deep dive look for it by default, choose it as “Default assistant for a deep dive” under “Who does which step”. You can also leave that and choose it when you press Deep dive.",
  },
} as const;

/** Counts what the page asks of the core, so a test can say that nothing was created twice. */
function asked(page: Page) {
  const seen = { creates: 0, lists: 0 };
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === "POST" && path === "/v1/assistants/credentials") seen.creates++;
    if (r.method() === "GET" && path === "/v1/assistants") seen.lists++;
  });
  return seen;
}
const failNextList = (request: APIRequestContext) => request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/assistants$" } });
const anyCredential = /ke_[A-Za-z0-9_-]{43}/;

async function createOne(page: Page, lang: Lang, name: string = WORDS[lang].name): Promise<string> {
  const form = page.getByTestId("header-form");
  await form.locator('input[name="assistant-name"]').fill(name);
  await form.getByRole("button", { name: WORDS[lang].create }).click();
  await expect(page.getByTestId("header-made")).toBeVisible();
  return (await page.getByTestId("header-secret").innerText()).trim();
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  const m = MORE[lang];

  test(`core#43 B: Copy says "copied" only when it was; when it was not, the page says so beside the button and keeps everything (${lang})`, async ({ page }) => {
    // This page's clipboard refuses, and the older way to copy answers as the test sets it.
    await page.addInitScript(() => {
      const win = window as unknown as { __old: string };
      win.__old = "refuses";
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) } });
      document.execCommand = (() => {
        if (win.__old === "throws") throw new Error("not allowed here");
        return win.__old === "copies";
      }) as typeof document.execCommand;
    });
    const older = (how: "refuses" | "throws" | "copies") => page.evaluate((h) => void ((window as unknown as { __old: string }).__old = h), how);
    await openChoice(page, lang);
    const secret = await createOne(page, lang);
    const made = page.getByTestId("header-made");
    const said = page.locator(".said");

    for (const what of ["secret", "address", "line"] as const) {
      for (const how of ["refuses", "throws"] as const) {
        await older(how);
        const button = made.locator(`[data-copy="${what}"]`);
        await button.click();
        // Said beside the button that was pressed, and once.
        const notice = made.getByTestId("header-copy-failed");
        await expect(notice).toHaveCount(1);
        await expect(notice).toHaveText(m.copyFailed);
        const row = (await button.boundingBox())!;
        const note = (await notice.boundingBox())!;
        expect(note.y).toBeGreaterThanOrEqual(row.y + row.height - 1);
        expect(note.y - (row.y + row.height)).toBeLessThan(40);
        // The sentence that follows an action says the same, and never "copied".
        await expect(said).toHaveText(m.copyFailed);
        await expect(page.getByText(m.copied, { exact: true })).toHaveCount(0);
        // The field the older way used is off the page again, whether it said no or threw.
        await expect(page.locator("textarea")).toHaveCount(0);
        // Everything is still there to copy by hand.
        await expect(page.getByTestId("header-secret")).toHaveText(secret);
        await expect(page.getByTestId("header-line")).toHaveText(`Authorization: Bearer ${secret}`);
        await expect(page.getByTestId("header-address")).toHaveText(/\/mcp$/);
        await expect(made.getByRole("button", { name: w.copy })).toHaveCount(3);
      }
    }
    // One press selects the whole of the credential, to copy by hand.
    await page.getByTestId("header-secret").click();
    expect(await page.evaluate(() => String(getSelection()))).toBe(secret);

    // When the older way does copy, it says so, and the notice beside the button goes.
    await older("copies");
    await made.locator('[data-copy="line"]').click();
    await expect(said).toHaveText(m.copied);
    await expect(made.getByTestId("header-copy-failed")).toHaveCount(0);
    await expect(page.locator("textarea")).toHaveCount(0);
  });

  test(`core#43 C: a read of the list that fails right after creating takes nothing off the result, and nothing is created twice (${lang})`, async ({ page, request }) => {
    const seen = asked(page);
    await openChoice(page, lang);
    // The address was read when the page opened: it is what the first choice shows.
    await page.getByRole("tab", { name: "Claude" }).click();
    const address = (await page.getByTestId("connect-address").innerText()).trim();
    expect(address).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    await page.getByRole("tab", { name: w.choice, exact: true }).click();
    const listsBefore = seen.lists;

    // The read of the list that follows the creating fails.
    await failNextList(request);
    const failed = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/assistants" && r.status() === 500);
    const secret = await createOne(page, lang);
    await failed;
    expect(seen.lists).toBe(listsBefore + 1);

    const made = page.getByTestId("header-made");
    await expect(page.getByTestId("header-secret")).toHaveText(secret);
    await expect(page.getByTestId("header-address")).toHaveText(address);
    await expect(page.getByTestId("header-line")).toHaveText(`Authorization: Bearer ${secret}`);
    await expect(made.getByRole("button", { name: w.copy })).toHaveCount(3);
    await expect(page.getByTestId("header-address-unread")).toHaveCount(0);
    expect(seen.creates).toBe(1);
    expect((await state(request)).counts.connect_credentials).toBe(1);
  });

  test(`core#43 C: when the address was never read, the result reads it on its own, and nothing is created again (${lang})`, async ({ page, request }) => {
    const seen = asked(page);
    await pickLang(page, lang);
    // The first read of the list, as the page opens, fails: the page has no address.
    await failNextList(request);
    await signIn(page, "/assistants/connect");
    await expect(page.getByTestId("connect-address")).toHaveCount(0);
    await page.getByRole("tab", { name: w.choice, exact: true }).click();
    // The read that follows the creating fails too: the result has to get the address by itself.
    await failNextList(request);
    const failed = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/assistants" && r.status() === 500);
    const secret = await createOne(page, lang);
    await failed;
    const made = page.getByTestId("header-made");

    // The credential and the header line are there; in the address's place, that it was not read, and a way to read it.
    await expect(page.getByTestId("header-line")).toHaveText(`Authorization: Bearer ${secret}`);
    await expect(page.getByTestId("header-address")).toHaveCount(0);
    await expect(page.getByTestId("header-address-unread")).toHaveText(m.addressUnread);
    await expect(made.getByRole("button", { name: w.copy })).toHaveCount(2);
    // The sentence names the button under it, which keeps its name.
    const read = page.getByTestId("header-address-read");
    await expect(read).toHaveText(m.retry);
    expect(m.addressUnread).toContain(lang === "zh" ? `「${m.retry}」` : `“${m.retry}”`);
    const listsBefore = seen.lists;
    await read.click();
    await expect(page.getByTestId("header-address")).toHaveText(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    expect(seen.lists).toBe(listsBefore + 1);
    await expect(page.getByTestId("header-address-unread")).toHaveCount(0);
    await expect(made.getByRole("button", { name: w.copy })).toHaveCount(3);
    await expect(page.getByTestId("header-secret")).toHaveText(secret);
    expect(seen.creates).toBe(1);
    expect((await state(request)).counts.connect_credentials).toBe(1);
  });

  test(`core#43 D: leaving the document takes the credential off the page at once, and coming back from the browser's cache does not bring it back (${lang})`, async ({ page, request }) => {
    await page.addInitScript(() => addEventListener("pageshow", (ev) => ((window as unknown as { __persisted: boolean }).__persisted = ev.persisted)));
    await openChoice(page, lang);
    const secret = await createOne(page, lang);

    // The document is left the way the browser says it: nothing of the credential is on the page when that returns.
    const stillThere = await page.evaluate((s) => {
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      return document.documentElement.outerHTML.includes(s) || document.documentElement.outerHTML.includes(s.slice(3));
    }, secret);
    expect(stillThere).toBe(false);
    // Shown again from the cache: the form, empty, and no credential.
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await expect(page.getByTestId("header-made")).toHaveCount(0);
    await expect(page.getByTestId("header-form")).toBeVisible();
    await expect(page.getByTestId("header-form").locator('input[name="assistant-name"]')).toHaveValue("");
    expect(await page.content()).not.toContain(secret);
    expect(await keptAnywhere(page, secret)).toEqual([]);

    // A real leave to another document and back with the browser's Back: whichever way the browser brings the page
    // back, kept whole or loaded anew, the credential is not on it.
    const second = await createOne(page, lang, `${w.name} 2`);
    expect(second).not.toBe(secret);
    await page.goto("/__test/oauth-done?allowed=1");
    await expect(page.locator("#done")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/assistants\/connect$/);
    await expect(page.getByRole("tablist")).toBeVisible();
    expect(await page.content()).not.toMatch(anyCredential);
    await expect(page.getByTestId("header-made")).toHaveCount(0);
    expect(await keptAnywhere(page, second)).toEqual([]);
    test.info().annotations.push({ type: "came back", description: (await page.evaluate(() => (window as unknown as { __persisted?: boolean }).__persisted)) ? "from the back-forward cache" : "loaded anew" });
    // Both were made in the core; neither can be seen again.
    expect((await state(request)).counts.connect_credentials).toBe(2);
  });

  test(`core#43 D: an answer that arrives after the document was left is not shown; the page says what happened and creates nothing more (${lang})`, async ({ page, request }) => {
    const seen = asked(page);
    await openChoice(page, lang);
    const form = page.getByTestId("header-form");
    const box = form.locator('input[name="assistant-name"]');
    // A made-up name, so the sentence can only have it from this creating.
    await box.fill(m.madeUp);
    // The core takes its time over the next requests.
    await request.post("/__test/delay", { data: { ms: 1200 } });
    const answered = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/v1/assistants/credentials");
    await form.getByRole("button", { name: w.create }).click();
    await expect(form.getByRole("button", { name: w.create })).toBeDisabled();
    // While the answer is on its way the box is given other words, and the document is left and shown again.
    await box.fill(`${m.madeUp} (2)`);
    await page.evaluate(() => {
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    const answer = await answered;
    expect(answer.status()).toBe(201);
    expect((await answer.json()).assistant.name).toBe(m.madeUp);
    await request.post("/__test/delay", { data: { ms: 0 } });

    // The sentence names the list by the name it has on the page and the assistant by the name the core gave back,
    // not by what the box holds now; nothing of it is a placeholder.
    const alert = form.locator('[role="alert"]');
    await expect(alert).toHaveText(m.left(m.madeUp));
    const said = await alert.innerText();
    expect(said).toContain(lang === "zh" ? `「${m.list}」` : `“${m.list}”`);
    expect(said).toContain(lang === "zh" ? `「${m.madeUp}」` : `“${m.madeUp}”`);
    expect(said).not.toMatch(/[{}]/);
    expect(said).not.toContain("(2)");
    await expect(box).toHaveValue(`${m.madeUp} (2)`);
    // Nothing that is shown once is on the page: not the credential, not the header line.
    await expect(page.getByTestId("header-made")).toHaveCount(0);
    await expect(page.locator("[data-once]")).toHaveCount(0);
    expect(await page.content()).not.toMatch(anyCredential);
    expect(await page.locator("body").innerText()).not.toMatch(anyCredential);
    // The button is free again, and pressing nothing more happened on its own.
    await expect(form.getByRole("button", { name: w.create })).toBeEnabled();
    expect(seen.creates).toBe(1);
    // What the core made is in the list the sentence names, under the name the sentence gives, marked, and can be
    // revoked there as it says.
    expect((await state(request)).counts.connect_credentials).toBe(1);
    await page.getByTestId("connect-back").click();
    await expect(page.getByRole("heading", { name: m.list, exact: true })).toBeVisible();
    const row = page.locator("[data-assistant]").filter({ hasText: m.madeUp });
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("fixed-credential")).toHaveText(w.mark);
    await row.getByRole("button", { name: w.revoke }).click();
    await row.getByRole("alertdialog").getByRole("button", { name: w.revoke }).click();
    await expect(page.locator("[data-assistant]").filter({ hasText: m.madeUp })).toHaveCount(0);
    expect((await state(request)).counts.connect_credentials).toBe(0);
  });

  test(`core#43 E: the default way says it is for a chat agent too, which ticks only deep dive and needs no timetable (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, "/assistants/connect");
    await page.getByRole("tab", { name: w.self, exact: true }).click();
    await expect(page.locator('[data-testid="connect-needs"] [data-need="for"] dd')).toHaveText(m.selfFor);
    await expect(page.locator(".guide-steps li")).toHaveCount(3);
    await expect(page.locator(".guide-steps li").nth(2)).toHaveText(m.self3);
    expect(await fits(page)).toBe(true);
  });

  // web#75, Project 7348539574 section 3. The kind is picked on the allow page, so the page of an agent the user runs
  // says both wherever it says the kind; it used to say "Scheduled" in all three places, and told a chat agent's user
  // to give it the analysis, the daily digest or the deep read.
  test(`core#43 E: for an agent you run yourself the kind line, the list and what comes next speak of both kinds, and a chat product's page is as it was (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, "/assistants/connect");
    await page.getByRole("tab", { name: w.self, exact: true }).click();
    const self = page.locator('[role="tabpanel"][data-product="self"]');
    const tops = (els: (HTMLElement | SVGElement)[]) => els.map((el) => Math.round(el.getBoundingClientRect().top));

    // 1. The line at the top: one line for each kind, with the steps that kind can be allowed.
    const kinds = self.getByTestId("connect-kinds").locator("[data-kind]");
    await expect(kinds).toHaveText([...m.kindLines]);
    expect(await kinds.evaluateAll((els) => els.map((el) => el.getAttribute("data-kind")))).toEqual(["scheduled", "chat"]);
    const kindTops = await kinds.evaluateAll(tops);
    expect(kindTops[1]).toBeGreaterThan(kindTops[0]);

    // 2. The list: the kind picked on the allow page, one or the other. No sentence expects a scheduled one alone.
    const after = self.getByTestId("connect-after");
    await expect(after.locator('[data-after="list"] dd')).toHaveText(m.selfList);
    expect(await self.innerText()).not.toContain(m.onlyScheduled);

    // 3. What comes next: each kind's own sentence on its own line, led by the kind. Only the scheduled one is told
    //    to be given scheduled work; the chat one is told about the deep dive.
    const next = after.locator('[data-after="next"] dd [data-kind]');
    await expect(next).toHaveText([...m.selfNext]);
    expect(await next.evaluateAll((els) => els.map((el) => el.getAttribute("data-kind")))).toEqual(["scheduled", "chat"]);
    const nextTops = await next.evaluateAll(tops);
    expect(nextTops[1]).toBeGreaterThan(nextTops[0]);
    await expect(after.locator('[data-after="next"] dd')).toHaveText(m.selfNext.join(""));
    expect(await fits(page)).toBe(true);

    // A chat product's page says one kind in the same three places, in the words it had.
    for (const name of ["Claude", "ChatGPT", "Gemini"]) {
      await page.getByRole("tab", { name, exact: true }).click();
      const panel = page.locator(`[role="tabpanel"][data-product="${name.toLowerCase()}"]`);
      await expect(panel.getByTestId("connect-kinds")).toHaveText(m.kindLines[1]);
      await expect(panel.getByTestId("connect-kinds").locator("[data-kind]")).toHaveCount(1);
      await expect(panel.locator('[data-after="list"] dd')).toHaveText(m.chatList);
      await expect(panel.locator('[data-after="next"] dd')).toHaveText(m.chatNext);
      await expect(panel.locator('[data-after="next"] dd [data-kind]')).toHaveCount(0);
    }
  });

  test(`core#43 F: the fallback ends, before and after creating, with the way back to Assistants and to the built-in assistant (${lang})`, async ({ page }) => {
    await openChoice(page, lang);
    const panel = page.locator('[role="tabpanel"][data-product="header"]');
    const ends = async (above: string) => {
      const back = panel.getByTestId("connect-back");
      const keep = panel.getByTestId("connect-keep");
      await expect(back).toHaveText(w.back);
      await expect(back).toHaveAttribute("href", "/assistants");
      await expect(keep).toHaveText(m.keep);
      await expect(keep).toHaveAttribute("href", "/");
      // One of each on the page (the one at the top of the page is another control), and both below what they end.
      await expect(page.getByTestId("connect-back")).toHaveCount(1);
      await expect(page.getByTestId("connect-keep")).toHaveCount(1);
      const body = (await page.getByTestId(above).boundingBox())!;
      expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(body.y + body.height - 1);
      expect((await keep.boundingBox())!.y).toBeGreaterThanOrEqual(body.y + body.height - 1);
    };
    await ends("header-form");
    const secret = await createOne(page, lang);
    await ends("header-made");
    // No question is asked on the way out: the page has said it is shown once. Going on with the built-in assistant
    // opens Today, and the credential went with the page.
    await panel.getByTestId("connect-keep").click();
    await expect(page).toHaveURL(/\/$/);
    expect(await page.content()).not.toContain(secret);
    expect(await keptAnywhere(page, secret)).toEqual([]);
  });
}

// ---------------------------------------------------------------- web#75, item A, the addition of 7347219501
// An iPhone's Safari leaves less of the screen than the phone's size says: on a 390 x 844 phone the page gets 390 x 699
// (measured by the local tester on the simulator: the tab bar's top edge at 625, and, on the first candidate, the address
// at 681 to 721, behind it). The Chinese address and its Copy have to be above the tab bar there as the page opens.
// On a narrow screen the address therefore comes straight after the choices; what stood between them follows it.

test("core#43 A: in the 390 x 699 an iPhone's Safari really leaves, the Chinese address and its Copy are above the tab bar, for every product", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 699 });
  await pickLang(page, "zh");
  await signIn(page, "/assistants/connect");
  for (const name of ["Claude", "ChatGPT", "Gemini", WORDS.zh.self]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await page.evaluate(() => scrollTo(0, 0));
    const bar = (await page.locator("nav.nav").boundingBox())!;
    const tabs = (await page.getByRole("tablist").boundingBox())!;
    const address = (await page.getByTestId("connect-address").boundingBox())!;
    const copy = (await page.getByTestId("connect-address-block").getByRole("button", { name: "复制" }).boundingBox())!;
    expect(bar.y, "the tab bar is where the tester measured it").toBeGreaterThan(620);
    expect(bar.y).toBeLessThan(630);
    // The choice still comes before the address.
    expect(tabs.y + tabs.height, name).toBeLessThanOrEqual(address.y);
    // Both wholly above the bar, with room to spare for a browser that sets the type a little taller.
    expect(address.y + address.height, name).toBeLessThanOrEqual(bar.y - 24);
    expect(copy.y + copy.height, name).toBeLessThanOrEqual(bar.y - 24);
    expect(copy.y, name).toBeGreaterThanOrEqual(0);
    // Straight after the address: the three things the product needs. What used to stand above the address is below them.
    const needs = (await page.getByTestId("connect-needs").boundingBox())!;
    expect(needs.y).toBeGreaterThanOrEqual(address.y + address.height);
    expect(needs.y - (address.y + address.height)).toBeLessThan(40);
    const unlisted = (await page.getByTestId("not-verified").boundingBox())!;
    expect(unlisted.y).toBeGreaterThan(needs.y + needs.height);
    expect(await fits(page)).toBe(true);
  }
  const first = (await page.getByTestId("connect-first").count()) ? await page.getByTestId("connect-first").boundingBox() : null;
  expect(first).toBeNull(); // the last product chosen is not the first choice; the line belongs to Claude
  await page.getByRole("tab", { name: "Claude" }).click();
  const needs = (await page.getByTestId("connect-needs").boundingBox())!;
  expect((await page.getByTestId("connect-first").boundingBox())!.y).toBeGreaterThan(needs.y + needs.height);
});

test("core#43 A: on a wide screen the connect page is laid out as it was — what is not listed under the choices, then the first-choice line, then the address", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await pickLang(page, "zh");
  await signIn(page, "/assistants/connect");
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  const tabs = (await page.getByRole("tablist").boundingBox())!;
  const order = [tabs.y, await y("not-verified"), await y("connect-first"), await y("connect-address"), await y("connect-needs")];
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(order).size).toBe(order.length);
});
