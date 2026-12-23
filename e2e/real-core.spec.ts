// Runs only against a real core (BASE_URL set): the paths the fake cannot prove, with the
// real authorization server, real short codes and a note saved by a real assistant credential.
import { expect, test, type Page } from "@playwright/test";
import crypto from "node:crypto";
import { EMAIL, FAKE, credentialOf, saidSentence, signIn as signInShared, openInbox, pressCard } from "./helpers";

test.skip(FAKE, "needs a real core");

// Each screen signs in to an account of its own, made here through the core's operator interface (ADMIN_SECRET,
// ADMIN_URL as in helpers.ts): what one screen's cases leave in their account is not there for the other screen's.
// The account is also new for every run (every worker), so a run finds none of what an earlier run left on the same
// core. Its address is LOGIN_EMAIL's with the screen and the moment before the "@".
// With LOGIN_CODE and no operator's secret no account can be made: the cases then sign in to the one account that
// code is for, both screens to the same, as helpers.ts does.
const OWN = !!process.env.ADMIN_SECRET && !process.env.LOGIN_CODE;
const RUN = Date.now().toString(36);
const emailOf = (screen: string) => EMAIL.replace("@", `-${screen}-${RUN}@`);
async function signIn(page: Page, path = "/") {
  if (!OWN) return signInShared(page, path);
  const email = emailOf(test.info().project.name);
  const headers = { Authorization: `Bearer ${process.env.ADMIN_SECRET}` };
  const admin = (process.env.ADMIN_URL ?? "").replace(/\/$/, "");
  // Inviting an address that is invited already changes nothing: the screen's later cases come back to its account.
  expect((await page.request.post(`${admin}/admin/invites`, { headers, data: { email } })).ok(), "the operator's interface invites this screen's account").toBe(true);
  await page.goto(path);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('button[type="submit"]').click();
  // As in helpers.ts: the page's own request makes a code; the operator's is fetched after it has answered.
  await expect(page.locator('input[name="code"]')).toBeVisible();
  const code = await page.request.post(`${admin}/admin/login-codes`, { headers, data: { email } });
  expect(code.ok(), "the operator's interface mints a sign-in code for this screen's account").toBe(true);
  await page.locator('input[name="code"]').fill((await code.json()).code);
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toHaveCount(0);
}

const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

test("real core: save, see it in Today, no status bar, the calendar's icon", async ({ page }) => {
  await signIn(page);
  const url = `https://example.com/real/${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await openInbox(page);
  await page.locator(".inbox-box").fill(url);
  await page.getByTestId("inbox-save").click();
  // The notice says what was saved, a link by its host (web#283 on a phone, web#285 at every width).
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  // Not analysed yet: the first card of Today's one list, newest saved first (web#245).
  await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
  // No screen has a status bar or the faint month (web#282 a phone, web#285 every other width): the count is the one
  // above the list, and the way to the month is an icon.
  await expect(page.locator(".page-head .status")).toHaveCount(0);
  // The whole sentence of `today.list_n`: the order, and how many are left to deal with (the one just saved is one).
  await expect(page.getByTestId("today-list-head")).toHaveText(/^新的在前 · 还有 [1-9]\d* 条$/);
  await expect(page.locator("a.today-cal.today-cal-icon svg")).toBeVisible();
  await expect(page.locator(".today-cal .cal-day")).toHaveCount(0);
  // To the item's whole page: on a phone the card first brings the item's sheet up over the list, at `/?item=…`.
  await pressCard(page, page.locator(".page.today li.today-row a.tcard").first());
  await expect(page).toHaveURL(/\/item\//);
  await expect(page.locator(".item-title")).toBeVisible();
  await page.goto("/digest");
  await expect(page.getByTestId("digest-none").or(page.getByTestId("digest-header"))).toBeVisible();
});

test("real core: an assistant connects through the allow page and saves a note", async ({ page, request, baseURL }) => {
  await signIn(page);
  const redirect = `${baseURL}/__assistant-callback`;
  // The assistant's side: register, then send the browser to the authorization endpoint.
  const client = await (await request.post("/oauth/register", { data: { client_name: "E2E Chat", redirect_uris: [redirect] } })).json();
  expect(client.client_id).toBeTruthy();
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  await page.route("**/__assistant-callback*", (route) => route.fulfill({ contentType: "text/plain", body: "back at the assistant" }));
  const q = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: "S256", state: "s1", scope: "deep_dive" });
  await page.goto(`/oauth/authorize?${q}`);

  // The core redirected the browser to the app's allow page.
  await expect(page).toHaveURL(/\/authorize\?request=/);
  await expect(page.locator(".who")).toHaveText("E2E Chat 想接入");
  // Where the content will go is the redirect address's host, which here is the address under test. A core on this
  // machine (BASE_URL at a loopback address) is said in a sentence, with no address and no port (web#523).
  const host = new URL(baseURL!).hostname;
  if (["localhost", "127.0.0.1", "[::1]"].includes(host)) await expect(page.getByTestId("sent-to")).toHaveText("这个助手运行在这台电脑上，内容会被送到这里。");
  else await expect(page.getByTestId("sent-to")).toContainText(host);
  await expect(page.locator('input[name="kind"][value="chat"]')).toBeChecked();
  const name = `阿聊${Date.now() % 100000}`;
  await page.locator('.standalone-box input[type="text"]').fill(name);
  await page.getByRole("button", { name: "允许" }).click();
  await page.waitForURL(/__assistant-callback\?/);
  const back = new URL(page.url());
  expect(back.searchParams.get("state")).toBe("s1");
  const code = back.searchParams.get("code")!;
  expect(code).toBeTruthy();

  const token = await (
    await request.post("/oauth/token", { form: { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirect, client_id: client.client_id } })
  ).json();
  expect(token.access_token).toBeTruthy();

  // The assistant saves a note (the user said so in the conversation).
  const title = `租约笔记 ${Date.now()}`;
  const saved = await request.post("/v1/assistant/notes", {
    headers: { Authorization: `Bearer ${token.access_token}`, "Idempotency-Key": crypto.randomUUID() },
    data: { title, body: "## 结论\n\n- 认领要带期限。\n- 交回要能重放。", sources: [{ title: "Leases", url: "https://example.com/leases" }] },
  });
  expect(saved.status()).toBe(201);

  await page.goto("/assistants");
  await expect(page.locator("[data-assistant]", { hasText: name })).toContainText("对话型");
  await page.goto("/notes");
  await page.locator(".find").fill(title);
  // Quick find matches by words, newest first.
  await expect(page.locator("li.note-item .tcard-title").first()).toHaveText(title);
  await page.locator("li.note-item a.tcard").first().click();
  await expect(page.locator(".note-title")).toHaveText(title);
  await expect(page.locator(".prose li")).toHaveCount(2);
  await expect(page.locator("article header")).toContainText(name);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "下载" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  // The day turned gold in the calendar.
  await page.goto("/calendar");
  await expect(page.locator(".cal-large .is-today.mark-note")).toHaveCount(1);

  // Revoke it again from Assistants.
  await page.goto("/assistants");
  const row = page.locator("[data-assistant]", { hasText: name });
  await row.getByRole("button", { name: "撤掉" }).click();
  await row.locator(".confirm").getByRole("button", { name: "撤掉" }).click();
  await expect(page.locator("[data-assistant]", { hasText: name })).toHaveCount(0);
});

test("real core: a client connects with a short code approved on the approve page", async ({ page, request }) => {
  const made = await (await request.post("/v1/device-codes", { data: { device_name: "E2E 扩展", client: "extension", requested_tier: "save" } })).json();
  expect(made.approve_url).toContain("/approve");
  await signIn(page, `/approve?code=${made.code}`);
  await expect(page.locator(".who")).toHaveText("E2E 扩展 想接入");
  await expect(page.getByTestId("short-code")).toHaveText(made.code);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText("已允许。E2E 扩展 可以用了。");
  const poll = await (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();
  expect(poll.status).toBe("approved");
  expect(poll.grant.device.tier).toBe("save");
  expect(await page.content()).not.toContain(poll.grant.credential);

  await page.goto("/assistants/devices");
  // A device that may only save is a key: it is in the list of keys, and is revoked there after the card asks.
  const row = page.getByTestId("keys-list").locator(".key-row", { hasText: "E2E 扩展" }).first();
  await row.locator(".key-row-head").click();
  await row.getByTestId("key-revoke-open").click();
  await page.getByTestId("key-revoke-do").click();
  // The page's own request has to reach the core first; from then on the credential is dead.
  await expect.poll(async () => (await request.get("/v1/devices/me", { headers: { Authorization: `Bearer ${poll.grant.credential}` } })).status()).toBe(401);
});

test("real core: settings pages load and save; my calendar image is public once on", async ({ page }) => {
  await signIn(page, "/assistants");
  await expect(page.locator("[data-assistant]").first()).toBeVisible();
  await expect(page.locator('select[data-role="analysis"]')).toBeVisible();
  await page.goto("/assistants/connect");
  await expect(page.getByTestId("connect-address")).toHaveText(/\/mcp$/);
  await page.goto("/assistants/rules");
  // This screen's account is new in this run, so the sentence is not the one it holds already and there is
  // something to save.
  const rule = "讲数据库的保留 90 天。";
  await page.locator("textarea").fill(rule);
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.locator(".said")).toContainText("已保存。");
  // Read again from the core, it is this sentence.
  await page.reload();
  await expect(page.locator("textarea")).toHaveValue(rule);
  await page.goto("/assistants/calendar");
  const sw = page.getByRole("switch", { name: "图片地址" });
  if ((await sw.getAttribute("aria-checked")) === "false") await sw.click();
  const address = await page.getByTestId("calendar-address").innerText();
  const img = await page.request.get(address);
  expect(img.ok()).toBe(true);
  expect(img.headers()["content-type"]).toContain("image/svg+xml");
  await sw.click();
  await expect.poll(async () => (await page.request.get(address)).status()).toBe(404);
  await page.goto("/assistants/notify");
  await expect(page.getByTestId("notify-state")).toBeVisible();
  expect((await credentialOf(page)).length).toBeGreaterThan(10);
});
