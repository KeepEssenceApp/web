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
    await made.getByTestId("connect-back").click();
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
      await page.getByRole("tab", { name: "Claude" }).focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
      await expect.poll(async () => { const l = await line(page); return l.choices[4].focused && whole(l, l.choices[4]); }).toBe(true);
      // Reaching it does not choose it; Enter does.
      expect((await line(page)).choices[0].chosen).toBe(true);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("header-form")).toBeVisible();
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
