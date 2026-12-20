// web#523 (core#206): a program on the person's own machine asks to connect with a loopback redirect address, and
// the core hands its host on as it is: `localhost:50250`, another port every time. The allow page and the list of
// assistants in Settings say a sentence instead and show neither the address nor the port; every other host is shown
// as it was, and so is a name that only looks like loopback. In Chinese and in English.
//
// The requests are made at the stand-in's authorization endpoint, which takes the host from the redirect address the
// way the core does (`new URL(...).host`); allowing one makes the assistant the list then shows. Nothing is stubbed.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the stand-in's authorization endpoint and its list of assistants");
test.beforeEach(async ({ request }) => reset(request));

// The four sentences as the user-experience review wrote them (web#523): put here by a program, not typed.
const WORDS = {
  zh: {
    allow: "这个助手运行在这台电脑上，内容会被送到这里。",
    list: "内容送到你的电脑上",
    allowHost: (host: string) => `内容会被送到这个助手运行的地方：${host}`,
    listHost: (host: string) => `内容送到 ${host}`,
    step: "深挖",
    allowButton: "允许",
  },
  en: {
    allow: "This assistant runs on this computer. Your content will be sent here.",
    list: "Content is sent to your computer",
    allowHost: (host: string) => `Your content will be sent to where this assistant runs: ${host}`,
    listHost: (host: string) => `Content is sent to ${host}`,
    step: "Deep dive",
    allowButton: "Allow",
  },
} as const;
type Lang = keyof typeof WORDS;

/** A signed-in page in the language asked for. */
async function open(browser: Browser, baseURL: string | undefined, lang: Lang): Promise<Page> {
  const ctx = await browser.newContext({ locale: lang === "zh" ? "zh-CN" : "en-US", baseURL });
  const page = await ctx.newPage();
  await signIn(page);
  return page;
}

/** The assistant's side asks: the browser is sent to the authorization endpoint and from there to the allow page. */
async function ask(page: Page, name: string, redirect: string) {
  await page.goto(`/oauth/authorize?response_type=code&client_id=${encodeURIComponent(name)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=abc&code_challenge_method=S256&state=xyz&scope=deep_dive`);
  await expect(page).toHaveURL(/\/authorize\?request=/);
  await expect(page.locator(".who")).toContainText(name);
}

/** Allows what is asked, then opens the assistant's row in Settings. */
async function allowAndFind(page: Page, name: string, lang: Lang) {
  await page.getByRole("button", { name: WORDS[lang].allowButton, exact: true }).click();
  await expect(page).toHaveURL(/\/__test\/oauth-done\?allowed=1/);
  await page.goto("/assistants");
  const row = page.locator("[data-assistant]", { hasText: name });
  await expect(row).toHaveCount(1);
  return row;
}

// What of an address may not be on the page when it is loopback: the host in any of its writings, and the port.
const ADDRESS = /localhost|127\.0\.0\.1|::1|50250|8443|\d{4,5}/i;

for (const lang of ["zh", "en"] as const) {
  const W = WORDS[lang];

  for (const [name, redirect] of [
    ["Desk Agent L", "http://localhost:50250/callback"],
    ["Desk Agent F", "http://127.0.0.1:50250/callback"],
    ["Desk Agent S", "http://[::1]:50250/callback"],
  ] as const) {
    test(`${lang}: ${redirect} is said in a sentence on the allow page and in the list, with no address and no port`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, lang);
      await ask(page, name, redirect);
      // The allow page: the whole sentence, and nothing of the address anywhere on the page.
      await expect(page.getByTestId("sent-to")).toHaveText(W.allow);
      await expect(page.locator(".standalone-box")).not.toContainText(ADDRESS);

      // The list: the row's line under the name, and the same sentence in what the row opens to.
      const row = await allowAndFind(page, name, lang);
      await expect(row.locator("summary .quiet.small").last()).toHaveText(`${W.step} — ${W.list}`);
      await row.locator("summary").click();
      await expect(row.locator('[data-about="sent"] dd')).toHaveText(W.list);
      await expect(row).not.toContainText(ADDRESS);
      await page.context().close();
    });
  }

  test(`${lang}: a loopback address without a port (the scheme's own port) is said in the same sentence`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, lang);
    await ask(page, "Desk Agent P", "http://localhost/callback");
    await expect(page.getByTestId("sent-to")).toHaveText(W.allow);
    const row = await allowAndFind(page, "Desk Agent P", lang);
    await expect(row.locator("summary .quiet.small").last()).toHaveText(`${W.step} — ${W.list}`);
    await page.context().close();
  });

  test(`${lang}: a host that is not loopback is shown as it was, with a port that is not the scheme's own`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, lang);
    for (const [name, redirect, host] of [
      ["Far Agent A", "https://agent.example.com/cb", "agent.example.com"],
      ["Far Agent B", "https://agent.example.com:8443/cb", "agent.example.com:8443"],
    ] as const) {
      await ask(page, name, redirect);
      await expect(page.getByTestId("sent-to")).toHaveText(W.allowHost(host));
      const row = await allowAndFind(page, name, lang);
      await expect(row.locator("summary .quiet.small").last()).toHaveText(`${W.step} — ${W.listHost(host)}`);
      await row.locator("summary").click();
      await expect(row.locator('[data-about="sent"] dd')).toHaveText(W.listHost(host));
    }
    // The assistants that were there before read as they did.
    await expect(page.locator('[data-assistant="as_ashen"] summary .quiet.small').last()).toHaveText(`${W.step} — ${W.listHost("chat.example.com")}`);
    await page.context().close();
  });

  test(`${lang}: a host that only looks like loopback, or is not one of the three, is shown as it is`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, lang);
    for (const [name, redirect, host] of [
      ["Sly Agent A", "https://localhost.evil.com/cb", "localhost.evil.com"],
      ["Sly Agent B", "https://127.0.0.1.evil.com:8443/cb", "127.0.0.1.evil.com:8443"],
      ["Sly Agent C", "https://localhost.evil.com:50250/cb", "localhost.evil.com:50250"],
      ["Sly Agent D", "https://localhost.:8443/cb", "localhost.:8443"],
      ["Sly Agent E", "https://127.0.0.2:9000/cb", "127.0.0.2:9000"],
      ["Sly Agent F", "http://localhost:0/cb", "localhost:0"],
    ] as const) {
      await ask(page, name, redirect);
      await expect(page.getByTestId("sent-to")).toHaveText(W.allowHost(host));
      const row = await allowAndFind(page, name, lang);
      await expect(row.locator("summary .quiet.small").last()).toHaveText(`${W.step} — ${W.listHost(host)}`);
      await row.locator("summary").click();
      await expect(row.locator('[data-about="sent"] dd')).toHaveText(W.listHost(host));
      await expect(row).not.toContainText(W.list);
    }
    await page.context().close();
  });
}
