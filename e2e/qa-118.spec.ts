// Internal QA #118: connecting an assistant for the first time, from the address to a result you can confirm.
//
// What the page has to do (Project's defaults, open.md #66; product/connect.md):
//   1. beside the entry: the built-in assistant already does the analysis and the daily digest, so
//      nothing has to be connected; an outside assistant is for deep dives and your own scheduled one;
//   2. the product first, then the address, and under the address what that product needs: which
//      account, which end starts the connection, which box the address goes into;
//   3. after Allow: how each end shows it worked, what to do when the request lapsed, was refused or
//      came from a device without the Manage permission, and the way back to Assistants and to the
//      built-in assistant;
//   4. Claude first; nothing says "verified"; Muse stays unverified.
//
// The sentences of 3 quote the interface's own labels; the tests that follow Allow through the fake
// core check that those labels are what the list and the allow page really show. No real third-party
// account is used (none is approved): this is the fake core, so it proves the page, not any vendor's menu.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
const SELF: Record<Lang, string> = { zh: "自己部署的 agent", en: "An agent you run yourself" };
const PRODUCTS = ["Claude", "ChatGPT", "Gemini"] as const;

/** How far down the page the first match starts. */
const y =async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.y;

test("#118: the entry says the built-in assistant already does the analysis and the daily digest", async ({ page }) => {
  await signIn(page, "/assistants");
  const intro = page.getByTestId("connect-intro");
  await expect(intro).toHaveText("内置助手已经在做解读和每日摘要，不接也能用。要和助手聊着深挖，或要自己的定时助手，才需要接入一个。");
  // Beside the entry: right under the link that opens the connect page, not elsewhere on the page.
  const link = (await page.getByRole("link", { name: "接入一个助手" }).boundingBox())!;
  const note = (await intro.boundingBox())!;
  expect(note.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
  expect(note.y - (link.y + link.height)).toBeLessThan(40);
});

test("#118: the same entry line in English", async ({ page }) => {
  await pickLang(page, "en");
  await signIn(page, "/assistants");
  await expect(page.getByTestId("connect-intro")).toHaveText(
    "The built-in assistant already does the analysis and the daily digest, so nothing has to be connected. Connect one only to talk a deep dive through with an assistant, or to have a scheduled assistant of your own.",
  );
});

test("#118: the product comes first, then the address, and under it what that product needs", async ({ page }) => {
  await signIn(page, "/assistants/connect");
  const tabs = page.getByRole("tablist");
  await expect(page.getByRole("tab", { name: "Claude" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("connect-first")).toHaveText("首推：各套餐都能接，免费套餐也行。");
  // Order down the page: the product choice, the address, the three needs, the steps, what comes after.
  const order = [
    (await tabs.boundingBox())!.y,
    await y(page, '[data-testid="connect-address"]'),
    await y(page, '[data-testid="connect-needs"]'),
    await y(page, ".guide-steps"),
    await y(page, '[data-testid="connect-after"]'),
  ];
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(new Set(order).size).toBe(order.length);
  // The three needs are the ones the ticket names, in this order.
  await expect(page.locator('[data-testid="connect-needs"] dt')).toHaveText(["适用于", "谁发起连接", "地址粘贴到"]);

  const seen = new Map<string, string[]>();
  for (const name of [...PRODUCTS, SELF.zh]) {
    await page.getByRole("tab", { name, exact: true }).click();
    const rows = await page.locator('[data-testid="connect-needs"] dd').allInnerTexts();
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.trim().length).toBeGreaterThan(8);
    seen.set(name, rows);
    // The address is the same everywhere, and not a credential.
    await expect(page.getByTestId("connect-address")).toHaveText(/\/mcp$/);
    await expect(page.getByTestId("connect-first")).toHaveCount(name === "Claude" ? 1 : 0);
  }
  // Each product says its own thing: no two products share a "works with", a "who starts" or a "paste into".
  for (let i = 0; i < 3; i++) expect(new Set([...seen.values()].map((r) => r[i])).size).toBe(4);
  expect(seen.get("Claude")![0]).toContain("个人账号");
  expect(seen.get("Claude")![0]).toContain("Owner");
  expect(seen.get("Claude")![1]).toContain("在电脑上的 Claude 里");
  expect(seen.get("Claude")![2]).toContain("remote MCP server URL");
  expect(seen.get("ChatGPT")![2]).toContain("Server URL");
  expect(seen.get("Gemini")![0]).toContain("美国");
  expect(seen.get("Gemini")![0]).toContain("History");
  expect(seen.get(SELF.zh)![1]).toContain("不是在 KeepEssence 里点");
  expect(seen.get(SELF.zh)![2]).toContain("KEEPESSENCE_MCP_URL");
});

test("#118: Claude's steps carry the Customize and the authentication branch", async ({ page }) => {
  await signIn(page, "/assistants/connect");
  const steps = page.locator(".guide-steps li");
  await expect(steps).toHaveCount(5);
  await expect(steps.nth(0)).toContainText("Customize → Connectors");
  await expect(steps.nth(0)).toContainText("Add custom connector");
  await expect(steps.nth(2)).toContainText("Sign in now");
  await expect(steps.nth(2)).toContainText("Request headers 留空");
  await expect(steps.nth(3)).toContainText("Connect");
  await expect(steps.nth(4)).toContainText("允许页登录（要用管理档）");
  // The branch for a team or an enterprise plan, and the one for the conversation, are stated beside the steps.
  await expect(page.locator(".guide")).toContainText("Organization settings → Connectors");
  await expect(page.locator(".guide")).toContainText("成员再到 Customize → Connectors");
  await expect(page.getByTestId("connect-after").locator('[data-after="product"]')).toContainText("点输入框左下角的「+」→ Connectors");
  // Nothing in the page asks for a fixed credential.
  await expect(page.locator(".guide")).not.toContainText(/API key|token|令牌/i);
});

test("#118: after Allow, both ends are named, and the three ways it does not connect say where to start again", async ({ page }) => {
  await signIn(page, "/assistants/connect");
  for (const name of [...PRODUCTS, SELF.zh]) {
    await page.getByRole("tab", { name, exact: true }).click();
    const chat = name !== SELF.zh;
    const after = page.getByTestId("connect-after");
    await expect(after.locator("[data-after]")).toHaveCount(3);
    await expect(after.locator('[data-after="product"] dt')).toHaveText(chat ? `在 ${name}` : "在 你的 agent");
    await expect(after.locator('[data-after="list"] dt')).toHaveText("在「助手」");
    // An agent the user runs themselves is whichever kind was picked on the allow page: the page says both (web#75, E).
    await expect(after.locator('[data-after="list"] dd')).toContainText(`写着${chat ? "「对话型」" : "你在允许页选的「定时型」或「对话型」"}和它能干的步骤，状态是「还没来过」`);
    await expect(after.locator('[data-after="list"] dd')).toContainText("名字出现，只说明你点过「允许」");
    await expect(after.locator('[data-after="next"] dd')).toContainText("「谁做哪一步」里把「缺省深挖助手」选成它");
    if (!chat) {
      await expect(after.locator('[data-after="next"] dd')).toContainText("定时型：在「谁做哪一步」里把它选作解读、每日摘要或精读的助手");
      await expect(after.locator('[data-after="next"] dd')).toContainText("对话型：要让「深挖」缺省找它");
    } else {
      await expect(after.locator('[data-after="next"] dd')).not.toContainText("选作解读、每日摘要或精读的助手");
    }

    const failed = page.getByTestId("connect-failed");
    await expect(failed.locator("li")).toHaveCount(3);
    await expect(failed.locator("li").nth(0)).toContainText("它已经不在了");
    await expect(failed.locator("li").nth(1)).toHaveText(`你点了「拒绝」：${chat ? name : "你的 agent"} 不会连上。`);
    await expect(failed.locator("li").nth(2)).toContainText("这台设备不是管理档，不能允许助手接入。");
    await expect(failed).toContainText(`回到 ${chat ? name : "你的 agent"} 重新发起连接`);
    await expect(failed).toContainText("在 KeepEssence 里没有什么要做的");
  }
  await page.getByRole("tab", { name: "Claude" }).click();
  await expect(page.getByTestId("connect-failed")).toContainText("在 Customize → Connectors 里点 KeepEssence 的 Connect；找不到 Connect，就先 Remove，再从第 1 步添加一遍");
});

// What counts as working is a call that succeeds, not a list that has items. The core's candidate list
// (list_deep_dive_candidates, core v1.12.2) takes items from the deep-dive queue, from the latest daily
// digest's worth list and from analysed items that are not in a digest yet, so with no digest it can hold
// items, and it is empty when all three are. QA measured 0, 1 (today) and 1 (queue) with no digest row at all.
//
// And a reply is not a call: an assistant can answer "there are none" in words without asking KeepEssence
// at all, and the two answers look the same. So the page counts the call as working only when the product
// shows that KeepEssence returned the list (an empty one included), and says a reply alone leaves it
// unconfirmed. It does not say "failed", and it does not send anyone to look for call details, because not
// every product shows them (Project's ruling on internal-qa #118, comment 7247842606).
const OLD_CHECK =
  /还没有每日摘要时|它会说没有|它列出条目就通了|no daily digest yet, it says|If it lists items, it works|真的来取过|really come for|它答复了，没有报错|也没有说连不上或要重新授权|answers without an error|does not say it cannot connect/;
// Sentences the ruling rules out for the reply-only case.
const NOT_SAID = /调用失败|调用详情|the call failed|call details/i;
const RESULT: Record<Lang, { shown: string; empty: string; unconfirmed: string; parts: string[]; came: string }> = {
  zh: {
    shown: "如果产品显示 KeepEssence 已成功返回候选列表，这次调用就成功了。",
    empty: "返回空列表也算成功。",
    unconfirmed: "只看到助手的文字答复时，这次调用仍未确认。",
    parts: ["深挖队列", "最近一份每日摘要里值得深挖的", "已解读、还没进每日摘要的条目"],
    came: "这只说明它连上过，不说明某一次调用成功",
  },
  en: {
    shown: "If the product shows that KeepEssence returned a candidate list successfully, the call worked.",
    empty: "An empty list counts.",
    unconfirmed: "If all you see is the assistant's reply, the call is still unconfirmed.",
    parts: ["the deep-dive queue", "what is worth a deep dive in the latest daily digest", "analysed items that are not in a daily digest yet"],
    came: "which only says it connected, not that a call worked",
  },
};
for (const lang of ["zh", "en"] as const) {
  test(`#118: the call counts only when the product shows the list came back, an empty list included; a reply alone is unconfirmed (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, "/assistants/connect");
    const after = page.getByTestId("connect-after");
    const { shown, empty, unconfirmed, parts, came } = RESULT[lang];
    // The three sentences follow one another, in this order.
    const call = [shown, empty, unconfirmed].join(lang === "zh" ? "" : " ");
    for (const name of [...PRODUCTS, SELF[lang]]) {
      await page.getByRole("tab", { name, exact: true }).click();
      const chat = name !== SELF[lang];
      const product = after.locator('[data-after="product"] dd');
      if (chat) {
        await expect(product).toContainText(call);
        for (const part of parts) await expect(product).toContainText(part);
        // The check is on its own line under the product's own sentence, not joined to it with a space
        // (in Chinese that left a gap in the middle of a line).
        expect(await product.innerText()).toContain("\n" + call);
      } else {
        // The scheduled assistant has no question to ask: its program reports, and nothing here is about a list.
        for (const sentence of [shown, empty, unconfirmed]) await expect(product).not.toContainText(sentence);
      }
      await expect(after.locator('[data-after="list"] dd')).toContainText(came);
      const text = await page.locator(".connect").innerText();
      expect(text).not.toMatch(OLD_CHECK);
      expect(text).not.toMatch(NOT_SAID);
    }
  });
}

test("#118: the labels the page quotes are the ones the allow page and the list really show", async ({ page, request }) => {
  await signIn(page, "/assistants/connect");
  await page.getByRole("tab", { name: "Claude" }).click();
  const listText = await page.getByTestId("connect-after").locator('[data-after="list"] dd').innerText();
  const nextText = await page.getByTestId("connect-after").locator('[data-after="next"] dd').innerText();

  // Allow a chat assistant the way the core hands the browser over, then look at the list.
  await page.goto("/authorize?request=req_demo");
  await page.locator('.standalone-box input[type="text"]').fill("阿聊");
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page).toHaveURL(/\/__test\/oauth-done\?allowed=1/);
  await page.goto("/assistants");
  const row = page.locator("[data-assistant]", { hasText: "阿聊" });
  await expect(row).toContainText("对话型");
  await expect(row).toContainText("深挖");
  await expect(row).toContainText("还没来过");
  expect(listText).toContain("「对话型」");
  expect(listText).toContain("「还没来过」");
  // The role the next step names, under the heading it names, exists, and can be set to it.
  await expect(page.getByRole("heading", { name: "谁做哪一步" })).toBeVisible();
  expect(nextText).toContain("「缺省深挖助手」");
  await expect(page.locator('[data-role="deep_dive"]')).toBeVisible();
  await expect(page.locator("label.role", { hasText: "缺省深挖助手" })).toBeVisible();
  await expect(page.locator('select[data-role="deep_dive"] option', { hasText: "阿聊" })).toHaveCount(1);

  // The request that was just used is gone, and the allow page says what the first failure line says.
  await page.goto("/authorize?request=req_demo");
  await expect(page.locator('[role="alert"]')).toHaveText("它已经不在了。");

  // A device without the Manage permission is told what the third failure line quotes.
  await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  await page.goto("/authorize?request=req_agent");
  await expect(page.locator(".standalone-box .sentence")).toHaveText("这台设备不是管理档，不能允许助手接入。");
});

test("#118: every product can go back to Assistants and to the built-in assistant; nothing says verified; Muse stays unverified", async ({ page }) => {
  await signIn(page, "/assistants/connect");
  await expect(page.getByTestId("not-verified")).toHaveText("另外这些产品还没验证过接入步骤，所以没有列出：Muse。");
  await expect(page.getByRole("tab", { name: "Muse" })).toHaveCount(0);
  // One at the top of the page, and one at the foot of every product.
  await expect(page.getByTestId("connect-built-in").getByRole("link", { name: "继续用内置助手" })).toHaveAttribute("href", "/");
  for (const name of [...PRODUCTS, SELF.zh]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await expect(page.getByTestId("connect-keep")).toHaveAttribute("href", "/");
    await expect(page.getByTestId("connect-back")).toHaveAttribute("href", "/assistants");
    const body = (await page.locator(".connect").innerText()).replace(await page.getByTestId("not-verified").innerText(), "");
    expect(body).not.toMatch(/已验证|验证过了|已经验证/);
  }
  await page.getByTestId("connect-keep").click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/assistants/connect");
  await page.getByTestId("connect-back").click();
  await expect(page).toHaveURL(/\/assistants$/);
  // The built-in assistant is still the one doing the analysis: connecting nothing changed anything.
  await expect(page.locator('select[data-role="analysis"]')).toHaveValue("as_builtin");
});

test("#118: the English page uses the English labels", async ({ page }) => {
  await pickLang(page, "en");
  await signIn(page, "/assistants/connect");
  await expect(page.getByRole("tab")).toHaveText(["Claude", "ChatGPT", "Gemini", SELF.en, "An agent you run yourself (fixed header only)"]);
  await expect(page.getByTestId("connect-first")).toHaveText("Suggested first: every plan can connect, the free plan too.");
  await expect(page.locator('[data-testid="connect-needs"] dt')).toHaveText(["Works with", "Who starts the connection", "Paste the address into"]);
  await expect(page.locator('[data-testid="connect-needs"] dd').nth(2)).toContainText("remote MCP server URL");
  const after = page.getByTestId("connect-after");
  await expect(after.locator('[data-after="product"] dt')).toHaveText("In Claude");
  await expect(after.locator('[data-after="list"] dt')).toHaveText("In “Assistants”");
  await expect(after.locator('[data-after="list"] dd')).toContainText("marked “Chat” and the steps it may do, and its status reads “has not come yet”");
  await expect(after.locator('[data-after="next"] dd')).toContainText("choose it as “Default assistant for a deep dive” under “Who does which step”");
  const failed = page.getByTestId("connect-failed");
  await expect(failed.locator("li").nth(1)).toHaveText("You pressed “Refuse”: Claude does not connect.");
  await expect(failed.locator("li").nth(2)).toContainText("This device does not have the Manage permission, so it cannot allow an assistant.");
  await expect(page.getByTestId("connect-keep")).toHaveText("Keep using the built-in assistant");
  await expect(page.getByTestId("connect-back")).toHaveText("Back to Assistants");
  await page.getByRole("tab", { name: SELF.en, exact: true }).click();
  await expect(after.locator('[data-after="product"] dt')).toHaveText("In your agent");
  await expect(after.locator('[data-after="list"] dd')).toContainText("marked “Scheduled” or “Chat” as you chose on the allow page, with the steps it may do");
  // Nothing says verified, apart from the one line that says it is not.
  const body = (await page.locator(".connect").innerText()).replace(await page.getByTestId("not-verified").innerText(), "");
  expect(body).not.toMatch(/verified/i);
});

for (const width of [390, 320]) {
  for (const lang of ["zh", "en"] as const) {
    test(`#118: at ${width} px nothing is wider than the screen (${lang}, every product)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await pickLang(page, lang);
      await signIn(page, "/assistants/connect");
      for (const name of [...PRODUCTS, SELF[lang]]) {
        await page.getByRole("tab", { name, exact: true }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} ${name}`).toBe(true);
      }
    });
  }
}

// Where the address is on a 390 x 844 screen, measured against the tab bar that covers the foot of the
// page. Chinese (the shorter text): the address and "Copy" sit above the tab bar, on the first screen.
// English (the longer intro and tab line): the address is 790-830 px down, behind the tab bar, so it takes one
// small scroll. The bound for English is the measured one, there so that it does not drift further down.
for (const lang of ["zh", "en"] as const) {
  test(`#118: on a 390 px screen the product choice comes before the address, and where the address is (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await pickLang(page, lang);
    await signIn(page, "/assistants/connect");
    const tabs = (await page.getByRole("tablist").boundingBox())!;
    const address = (await page.getByTestId("connect-address").boundingBox())!;
    const copy = (await page.locator(".connect").getByRole("button", { name: lang === "zh" ? "复制" : "Copy" }).boundingBox())!;
    const bar = (await page.locator("nav.nav").boundingBox())!;
    expect(tabs.y).toBeLessThan(address.y);
    if (lang === "zh") {
      expect(tabs.y + tabs.height).toBeLessThan(bar.y);
      expect(address.y + address.height).toBeLessThanOrEqual(bar.y);
      expect(copy.y + copy.height).toBeLessThanOrEqual(bar.y);
    } else {
      expect(address.y).toBeLessThan(844);
      expect(address.y + address.height).toBeLessThan(900);
    }
  });
}
