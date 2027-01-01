// Runs only against a real core (BASE_URL set): the paths the fake cannot prove, with the
// real authorization server, real short codes and a note saved by a real assistant credential.
import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import net from "node:net";
import { fileURLToPath } from "node:url";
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

// ---------------------------------------------------------------- the fake core beside this core (web#576)
// What the fake core (dev/fake-core.mjs) says when it refuses something about a key is held to what a real core
// says: each case below asks the two the same things in the same order and compares, answer by answer, the status,
// the error's code and its sentence (in Chinese and in English), and whether there is a `Retry-After`. Only keys
// (`/v1/keys` and what is under it, and a key's name through `/v1/devices`); what else the fake says is not compared
// here. A case that is red here says the fake has drifted: it is the fake that is changed, to what the core says.
//
// The fake is started here, on a port of its own, for the cases of this part, and stopped after them. Nothing goes
// through a browser. On the core each case has an account of its own, new in this run, made through the operator's
// interface; with LOGIN_CODE alone no account can be made and these cases are skipped.
test.describe("keys, the fake core against this core", () => {
  test.skip(!OWN, "needs the operator's secret: each case makes accounts of its own");

  interface Said { status: number; code: string | null; message: string | null; retry_after: boolean }
  type Lang = "zh" | "en";
  interface Side {
    name: "fake" | "real";
    base: string;
    /** An address that may sign in, and the code it signs in with. */
    invite(email: string): Promise<void>;
    codeFor(email: string): Promise<string>;
  }
  interface Account {
    side: Side;
    email: string;
    credential: string;
    /** One request as this account's first device; `as`: with another credential, or with none (`null`). */
    ask(method: string, path: string, body?: unknown, lang?: Lang, as?: string | null, more?: Record<string, string>): Promise<Said & { json: any }>;
    /** One more device of this account, signed in now and then given this tier: its id and its credential. */
    another(tier: "save" | "read"): Promise<{ id: string; credential: string }>;
    switches: { key_copy: boolean };
  }

  let fake: { child: ChildProcess; base: string } | null = null;
  async function fakeBase(): Promise<string> {
    if (fake) return fake.base;
    const port = await new Promise<number>((resolve, reject) => {
      const s = net.createServer();
      s.once("error", reject);
      s.listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); });
    });
    const child = spawn(process.execPath, [fileURLToPath(new URL("../dev/fake-core.mjs", import.meta.url))], { env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
    fake = { child, base: `http://127.0.0.1:${port}` };
    await expect.poll(async () => fetch(`${fake!.base}/v1/meta`).then((r) => r.status, () => 0), "the fake core is up beside the core").toBe(200);
    return fake.base;
  }
  test.afterAll(async () => {
    if (!fake) return;
    const gone = new Promise((resolve) => fake!.child.once("exit", resolve));
    fake.child.kill();
    await gone;
    fake = null;
  });

  const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  async function sides(baseURL: string): Promise<Side[]> {
    const admin = (process.env.ADMIN_URL || baseURL).replace(/\/$/, "");
    const operator = async (path: string, body: unknown) => {
      const init = json(body);
      const res = await fetch(`${admin}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${process.env.ADMIN_SECRET}` } });
      expect(res.ok, `the operator's interface answers ${path}`).toBe(true);
      return res.json();
    };
    return [
      { name: "fake", base: await fakeBase(), invite: async () => {}, codeFor: async () => "246810" },
      { name: "real", base: baseURL.replace(/\/$/, ""), invite: async (email) => { await operator("/admin/invites", { email }); }, codeFor: async (email) => (await operator("/admin/login-codes", { email })).code },
    ];
  }

  /** A new account on one side with no key at all, and the fake's switch for copying set as this core's is. */
  async function open(side: Side, email: string, copy: boolean | null): Promise<Account> {
    if (side.name === "fake") {
      expect((await fetch(`${side.base}/__test/reset`, json({}))).ok).toBe(true);
      expect((await fetch(`${side.base}/__test/keys`, json({ none: true, switches: { key_copy: copy } }))).ok).toBe(true);
    }
    await side.invite(email);
    const signIn = async (name: string) => {
      const res = await fetch(`${side.base}/v1/auth/sessions`, json({ email, code: await side.codeFor(email), device_name: name, client: "web", timezone: "Asia/Shanghai" }));
      expect(res.status, `${side.name}: signs in`).toBe(201);
      return res.json();
    };
    const first = await signIn("Made-up browser");
    const ask: Account["ask"] = async (method, path, body, lang = "zh", as = first.credential, more = {}) => {
      const res = await fetch(`${side.base}${path}`, {
        method,
        headers: { "accept-language": lang === "zh" ? "zh-CN" : "en-US", ...(as ? { Authorization: `Bearer ${as}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }), ...more },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      });
      const text = await res.text();
      let got: any = null;
      try { got = JSON.parse(text); } catch { /* no body, or not JSON */ }
      return { status: res.status, code: got?.error?.code ?? null, message: got?.error?.message ?? null, retry_after: res.headers.has("retry-after"), json: got };
    };
    const listed = await ask("GET", "/v1/keys");
    expect(listed.status, `${side.name}: the keys are listed`).toBe(200);
    expect(listed.json.keys, `${side.name}: a new account has no key`).toEqual([]);
    return {
      side, email, credential: first.credential, ask, switches: listed.json.switches,
      another: async (tier) => {
        const more = await signIn(`Made-up ${tier} device`);
        expect((await ask("PATCH", `/v1/devices/${more.device.id}`, { tier })).status, `${side.name}: the device gets the ${tier} tier`).toBe(200);
        return { id: more.device.id, credential: more.credential };
      },
    };
  }

  /** What one side said, in the order it was asked. */
  class Told {
    rows: { what: string; said: Said }[] = [];
    constructor(readonly a: Account) {}
    /** One request; `want`: the status the core is known to answer with, held on both sides. */
    async one(what: string, want: number, method: string, path: string, body?: unknown, lang: Lang = "zh", as?: string | null, more?: Record<string, string>) {
      const { json: got, ...said } = await this.a.ask(method, path, body, lang, as, more);
      expect.soft(said.status, `${this.a.side.name}: ${what}`).toBe(want);
      this.rows.push({ what: `${what} [${lang}]`, said });
      return got;
    }
    /** A refusal, asked for in both languages. `more`: headers the request has besides (an `Idempotency-Key`). */
    async refused(what: string, want: number, method: string, path: string, body?: unknown, as?: string | null, more?: Record<string, string>) {
      await this.one(what, want, method, path, body, "zh", as, more);
      await this.one(what, want, method, path, body, "en", as, more);
    }
  }

  let made = 0;
  /**
   * Runs one script against the fake and against this core, each with a new account, and compares what they said.
   * `script` gets the account and writes down every answer through `Told`.
   */
  async function compare(baseURL: string | undefined, script: (t: Told, a: Account) => Promise<void>) {
    const [fakeSide, real] = await sides(baseURL!);
    const email = EMAIL.replace("@", `-keys-${test.info().project.name}-${RUN}-${++made}@`);
    // The core first: whether its switch for copying is on is what the fake is then set to.
    const realAccount = await open(real, email, null);
    const realTold = new Told(realAccount);
    await script(realTold, realAccount);
    const fakeAccount = await open(fakeSide, email, realAccount.switches.key_copy);
    expect(fakeAccount.switches.key_copy, "the fake's switch for copying is as this core's").toBe(realAccount.switches.key_copy);
    const fakeTold = new Told(fakeAccount);
    await script(fakeTold, fakeAccount);
    expect(realTold.rows.length, "something was asked").toBeGreaterThan(0);
    expect(fakeTold.rows.map((r) => r.what), "both were asked the same things").toEqual(realTold.rows.map((r) => r.what));
    for (const [i, r] of realTold.rows.entries()) expect.soft(fakeTold.rows[i].said, `the fake core says what this core says: ${r.what}`).toEqual(r.said);
    // What was compared stays with the run: every answer of the core, in the order it was asked.
    await test.info().attach(`compared: ${realTold.rows.length} answers, copying ${realAccount.switches.key_copy ? "on" : "off"}`, { body: JSON.stringify(realTold.rows, null, 1), contentType: "application/json" });
  }

  const LONG = (n: number) => "名".repeat(n);
  const newKey = async (t: Told, name: string, kind = "writer") => (await t.one(`${kind === "analyzer" ? "an" : "a"} ${kind} key is made`, 201, "POST", "/v1/keys", { kind, name })).id as string;

  test("a new key: what its body is refused for, and who may not ask", async ({ baseURL }) => {
    await compare(baseURL, async (t, a) => {
      await t.refused("no credential", 401, "POST", "/v1/keys", { kind: "writer", name: "k" }, null);
      await t.refused("a credential that is none", 401, "GET", "/v1/keys", undefined, "kd_made-up-not-a-credential");
      const reader = await a.another("read");
      await t.refused("a device with the read tier lists", 403, "GET", "/v1/keys", undefined, reader.credential);
      await t.refused("a device with the read tier makes one", 403, "POST", "/v1/keys", { kind: "writer", name: "k" }, reader.credential);
      await t.refused("no body", 400, "POST", "/v1/keys");
      await t.refused("a body that is not JSON", 400, "POST", "/v1/keys", "{kind");
      await t.refused("a body that is a list", 400, "POST", "/v1/keys", []);
      await t.refused("nothing in the body", 400, "POST", "/v1/keys", {});
      await t.refused("no kind", 400, "POST", "/v1/keys", { name: "k" });
      await t.refused("no name", 400, "POST", "/v1/keys", { kind: "writer" });
      await t.refused("a kind there is not", 400, "POST", "/v1/keys", { kind: "owner", name: "k" });
      await t.refused("a kind that is a number", 400, "POST", "/v1/keys", { kind: 1, name: "k" });
      await t.refused("a name that is a number", 400, "POST", "/v1/keys", { kind: "writer", name: 7 });
      await t.refused("a field there is not", 400, "POST", "/v1/keys", { kind: "writer", name: "k", tier: "manage" });
      await t.refused("a field there is not, before a name that is too long", 400, "POST", "/v1/keys", { tier: "manage", kind: "writer", name: LONG(41) });
      await t.refused("an empty name", 400, "POST", "/v1/keys", { kind: "writer", name: "" });
      await t.refused("a name of nothing but blanks", 400, "POST", "/v1/keys", { kind: "writer", name: " \t " });
      await t.refused("a name of nothing to see", 400, "POST", "/v1/keys", { kind: "writer", name: "\u200b \u2060\u00ad" });
      await t.refused("a name with a tab inside it", 400, "POST", "/v1/keys", { kind: "writer", name: "Made-up\tkey" });
      await t.refused("a name with a newline inside it", 400, "POST", "/v1/keys", { kind: "writer", name: "Made-up\nkey" });
      await t.refused("a name with half a surrogate pair", 400, "POST", "/v1/keys", { kind: "writer", name: "Made-up \ud83d key" });
      await t.refused("a name of 41 characters", 400, "POST", "/v1/keys", { kind: "writer", name: LONG(41) });
      await t.refused("a name of 41 with blanks around it", 400, "POST", "/v1/keys", { kind: "analyzer", name: ` ${LONG(41)}\t` });
      // None of these was counted as a key made today. A name of 40 is taken, with blanks around it too: they are not
      // part of the name.
      await newKey(t, LONG(40));
      await newKey(t, ` ${LONG(40)}\t`, "analyzer");
    });
  });

  test("the twenty-first key of a day is refused with 429", async ({ baseURL }) => {
    await compare(baseURL, async (t) => {
      const ids: string[] = [];
      for (let i = 1; i <= 20; i++) ids.push(await newKey(t, `Made-up key ${i}`, i % 2 ? "writer" : "analyzer"));
      await t.refused("the twenty-first key of the day", 429, "POST", "/v1/keys", { kind: "writer", name: "Made-up key 21" });
      // What is wrong with the body is still said first; it is not counted.
      await t.refused("past the day's count, an empty name", 400, "POST", "/v1/keys", { kind: "writer", name: "" });
      await t.refused("past the day's count, a name of nothing but blanks", 400, "POST", "/v1/keys", { kind: "writer", name: "  " });
      // The count is of keys made, not of keys that work: revoking one makes no room.
      await t.one("one of today's keys is revoked", 204, "DELETE", `/v1/keys/${ids[0]}`);
      await t.refused("after one of today's was revoked", 429, "POST", "/v1/keys", { kind: "writer", name: "Made-up key 21" });
    });
  });

  test("the hundred and first key is refused with 409", async ({ baseURL }) => {
    test.setTimeout(180_000);
    await compare(baseURL, async (t, a) => {
      // A hundred keys that work, without making twenty-one in a day: devices with the save tier are keys too.
      const devices: string[] = [];
      for (let i = 1; i <= 100; i++) devices.push((await a.another("save")).id);
      const listed = await a.ask("GET", "/v1/keys");
      expect(listed.json.keys.filter((k: any) => !k.revoked_at).length, `${a.side.name}: a hundred keys work`).toBe(100);
      await t.refused("a key more than a hundred", 409, "POST", "/v1/keys", { kind: "writer", name: "Made-up key 101" });
      await t.one("one of the hundred is revoked", 204, "DELETE", `/v1/keys/${devices[0]}`);
      await newKey(t, "Made-up key 100");
      await t.refused("a hundred again", 409, "POST", "/v1/keys", { kind: "analyzer", name: "Made-up key 101" });
    });
  });

  // The order of the two limits, and what is counted (core#200, web#608). The day's count is of keys made: a request
  // refused at the hundred is not counted, so the room made by revoking can be used the same day; and the day is
  // looked at before the hundred, so who has reached both is told 429. Neither is held by the two cases above: each
  // of them reaches one limit alone. As the case above, this one makes one new account with a hundred and one
  // devices on the core under test, and twenty keys in it.
  test("a key refused at the hundred is not counted against the day; with both limits reached it is the day that is said", async ({ baseURL }) => {
    test.setTimeout(180_000);
    await compare(baseURL, async (t, a) => {
      // A hundred keys that work and none made today: devices with the save tier, as above.
      const devices: string[] = [];
      for (let i = 1; i <= 100; i++) devices.push((await a.another("save")).id);
      const working = async () => (await a.ask("GET", "/v1/keys")).json.keys.filter((k: any) => !k.revoked_at).length;
      expect(await working(), `${a.side.name}: a hundred keys work`).toBe(100);
      // Refused more times than a day has keys (eleven times in each language). Were a refusal counted, the day
      // would be used up at the twentieth and the last of these would be told 429.
      for (let i = 1; i <= 11; i++) await t.refused(`a key more than a hundred, asked for the ${i}. time`, 409, "POST", "/v1/keys", { kind: "writer", name: "Made-up key 101" });
      // So the whole day is still there: twenty keys, each in the place of a device that is revoked.
      for (let i = 1; i <= 20; i++) {
        await t.one(`device ${i} of the hundred is revoked`, 204, "DELETE", `/v1/keys/${devices[i - 1]}`);
        await newKey(t, `Made-up key ${i}`);
      }
      // A hundred work again and today's twenty are made. Both limits are reached, and the day is said first.
      expect(await working(), `${a.side.name}: a hundred keys work again`).toBe(100);
      await t.refused("the twenty-first key of the day, with a hundred that work", 429, "POST", "/v1/keys", { kind: "writer", name: "Made-up key 21" });
    });
  });

  test("a key's new name: what it is refused for, through the keys and through the devices", async ({ baseURL }) => {
    await compare(baseURL, async (t, a) => {
      const writer = await newKey(t, "Made-up writer");
      const analyzer = await t.one("an analyzer key is made", 201, "POST", "/v1/keys", { kind: "analyzer", name: "Made-up analyzer" });
      const device = (await a.another("save")).id;
      for (const [what, id] of [["a key that was made", writer], ["a device connected earlier", device]] as const) {
        const path = `/v1/keys/${id}`;
        await t.refused(`${what}: no body`, 400, "PATCH", path);
        await t.refused(`${what}: nothing in the body`, 400, "PATCH", path, {});
        await t.refused(`${what}: a name that is a number`, 400, "PATCH", path, { name: 5 });
        await t.refused(`${what}: a field there is not`, 400, "PATCH", path, { name: "k", kind: "analyzer" });
        await t.refused(`${what}: an empty name`, 400, "PATCH", path, { name: "" });
        await t.refused(`${what}: a name of nothing but blanks`, 400, "PATCH", path, { name: " \t " });
        await t.refused(`${what}: a name of nothing to see`, 400, "PATCH", path, { name: "\u200b \u2060" });
        await t.refused(`${what}: a name with a tab inside it`, 400, "PATCH", path, { name: "Made-up\tname" });
        await t.refused(`${what}: a name of 61 characters`, 400, "PATCH", path, { name: LONG(61) });
        await t.refused(`${what}: a name of 61 with blanks around it`, 400, "PATCH", path, { name: ` ${LONG(61)} ` });
      }
      // A key's name has at most 40 characters; a device's may have 60.
      await t.refused("a key that was made: a name of 41 characters", 400, "PATCH", `/v1/keys/${writer}`, { name: LONG(41) });
      await t.refused("an analyzer key: a name of 41 characters", 400, "PATCH", `/v1/keys/${analyzer.id}`, { name: LONG(41) });
      await t.one("a key that was made: a name of 40", 200, "PATCH", `/v1/keys/${writer}`, { name: LONG(40) });
      await t.one("a device connected earlier: a name of 60 with blanks around it", 200, "PATCH", `/v1/keys/${device}`, { name: ` ${LONG(60)} ` });
      await t.refused("a key there never was", 404, "PATCH", "/v1/keys/key_madeupnotakey00", { name: "k" });
      await t.refused("a key there never was, with a body that does not fit", 400, "PATCH", "/v1/keys/key_madeupnotakey00", { name: "" });
      // The same key's name through the list of devices: the limit is a key's there too.
      await t.refused("through the devices, a writer key: a name of 41", 400, "PATCH", `/v1/devices/${writer}`, { name: LONG(41) });
      await t.refused("through the devices, a writer key: a name of nothing but blanks", 400, "PATCH", `/v1/devices/${writer}`, { name: "  " });
      await t.refused("through the devices, a writer key: a name with a tab inside it", 400, "PATCH", `/v1/devices/${writer}`, { name: "Made-up\tname" });
      await t.refused("through the devices, an analyzer key's assistant: a name of 41", 400, "PATCH", `/v1/devices/${analyzer.assistant_id}`, { name: LONG(41) });
      await t.refused("through the devices, an analyzer key's assistant: a name of nothing but blanks", 400, "PATCH", `/v1/devices/${analyzer.assistant_id}`, { name: "  " });
      // Revoked: a key that was made says so after its name was looked at, a device before.
      await t.one("the key that was made is revoked", 204, "DELETE", `/v1/keys/${writer}`);
      await t.one("the device is revoked", 204, "DELETE", `/v1/keys/${device}`);
      await t.refused("a revoked key: a new name", 409, "PATCH", `/v1/keys/${writer}`, { name: "Made-up again" });
      await t.refused("a revoked key: a name of 41", 400, "PATCH", `/v1/keys/${writer}`, { name: LONG(41) });
      await t.refused("a revoked key: a name of nothing but blanks", 400, "PATCH", `/v1/keys/${writer}`, { name: "  " });
      await t.refused("a revoked device: a new name", 409, "PATCH", `/v1/keys/${device}`, { name: "Made-up again" });
      await t.refused("a revoked device: a name of nothing but blanks", 409, "PATCH", `/v1/keys/${device}`, { name: "  " });
      await t.refused("a revoked device: an empty name", 400, "PATCH", `/v1/keys/${device}`, { name: "" });
    });
  });

  test("revoking twice, copying, and the record of a key's use", async ({ baseURL }) => {
    await compare(baseURL, async (t, a) => {
      const NEVER = "key_madeupnotakey00";
      const writer = await newKey(t, "Made-up writer");
      const other = await newKey(t, "Made-up other", "analyzer");
      const device = (await a.another("save")).id;
      const later = (await a.another("save")).id;
      await t.refused("revoking a key there never was", 404, "DELETE", `/v1/keys/${NEVER}`);
      await t.refused("the record of a key there never was", 404, "GET", `/v1/keys/${NEVER}/activity`);
      await t.refused("clearing the record of a key there never was", 404, "DELETE", `/v1/keys/${NEVER}/activity`);
      await t.refused("clearing a line of a key there never was", 404, "DELETE", `/v1/keys/${NEVER}/activity/ka_madeup`);
      await t.refused("clearing a line there is not, of a key that was made", 404, "DELETE", `/v1/keys/${writer}/activity/ka_madeup`);
      await t.refused("clearing a line there is not, of a device connected earlier", 404, "DELETE", `/v1/keys/${device}/activity/ka_madeup`);
      // Copying, while this core's switch is as it is: off, nothing can be copied and nothing is looked up.
      const on = a.switches.key_copy;
      await t.refused("copying a key there never was", on ? 404 : 409, "POST", `/v1/keys/${NEVER}/copy`);
      await t.refused("copying a device connected earlier", 409, "POST", `/v1/keys/${device}/copy`);
      await t.one("copying a key that was made", on ? 200 : 409, "POST", `/v1/keys/${writer}/copy`);
      await t.one("copying a key that was made", on ? 200 : 409, "POST", `/v1/keys/${writer}/copy`, undefined, "en");
      // Revoked twice: the second time is answered as the first, for a key that was made and for a device.
      await t.one("a key that was made is revoked", 204, "DELETE", `/v1/keys/${writer}`);
      await t.one("and revoked again", 204, "DELETE", `/v1/keys/${writer}`);
      await t.one("a device connected earlier is revoked", 204, "DELETE", `/v1/keys/${device}`);
      await t.one("and revoked again", 204, "DELETE", `/v1/keys/${device}`);
      await t.one("a device connected earlier is revoked as a device", 204, "DELETE", `/v1/devices/${later}`);
      await t.one("and revoked again as a key", 204, "DELETE", `/v1/keys/${later}`);
      await t.refused("copying a revoked key", 409, "POST", `/v1/keys/${writer}/copy`);
      await t.refused("copying a revoked device", 409, "POST", `/v1/keys/${device}/copy`);
      await t.one("the record of a revoked key", 200, "GET", `/v1/keys/${writer}/activity`);
      await t.one("the record of a revoked device", 200, "GET", `/v1/keys/${device}/activity`);
      await t.one("clearing the record of a revoked device", 204, "DELETE", `/v1/keys/${device}/activity`);
      await t.refused("clearing a line there is not, of a revoked device", 404, "DELETE", `/v1/keys/${device}/activity/ka_madeup`);
      if (!on) return;
      // The thirty-first copy of an hour. Every call above that found its key was counted, also the refused ones.
      const before = t.rows.filter((r) => /^copying (a device|a key that was made|a revoked)/.test(r.what)).length;
      for (let i = before + 1; i <= 30; i++) await t.one(`copy ${i} of the hour`, 200, "POST", `/v1/keys/${other}/copy`);
      await t.refused("the thirty-first copy of the hour", 429, "POST", `/v1/keys/${other}/copy`);
      await t.refused("past the hour's count, a key there never was", 404, "POST", `/v1/keys/${NEVER}/copy`);
    });
  });

  // web#608: outside the keys too, a refusal that has no sentence of its own is said in the sentence of its code
  // (the core's `DEFAULT_TEXTS`, the fake's `ERRORS`). Asked here are three that a request reaches and that the core
  // refuses outright, before it writes anything: no credential and one the core does not know (401), a thing that
  // is not there (404), saving with no `Idempotency-Key` (400). The seven requests write nothing and come near no
  // limit. The case itself does write, as every case of this group does: `compare` first makes one new account
  // with one device on the real core it is run against (an invitation and a sign-in code through the operator's
  // interface, then a sign-in). The nightly run of this file is against a real core that is started on the
  // machine for that run and thrown away after it, not against the one that is online.
  test("the sentence of a code alone, outside the keys", async ({ baseURL }) => {
    await compare(baseURL, async (t) => {
      await t.refused("the items are asked for with no credential", 401, "GET", "/v1/items?state=today", undefined, null);
      await t.refused("the items are asked for with a credential the core does not know", 401, "GET", "/v1/items?state=today", undefined, "made-up-not-a-credential");
      await t.refused("an item that is not there is read", 404, "GET", "/v1/items/itm_made-up-not-there");
      await t.refused("a note that is not there is read", 404, "GET", "/v1/notes/note_made-up-not-there");
      await t.refused("a device that is not there is revoked", 404, "DELETE", "/v1/devices/dev_made-up-not-there");
      await t.refused("a path the core does not have is asked for", 404, "GET", "/v1/nope");
      await t.refused("something is saved with no Idempotency-Key", 400, "POST", "/v1/items", { kind: "text", text: "Made-up words." });
    });
  });

  // web#613: what the core refuses of a request before the handler of its operation runs, held against the
  // contract: a parameter out of range, of the wrong type or missing, a body that is no object, is not JSON or is
  // missing, a field of the body that is wrong. The fake holds its requests against the same table
  // (dev/fake-core-contract.json) and says the same sentences. Every request here is refused on both sides and
  // writes nothing; the case itself makes one new account on the core, as every case of this group does.
  test("a request the contract refuses, outside the keys", async ({ baseURL }) => {
    await compare(baseURL, async (t) => {
      for (const list of ["/v1/items?state=today&", "/v1/items/search?q=made-up&", "/v1/digests?", "/v1/notes?"]) {
        await t.refused(`${list} more than a hundred at once`, 400, "GET", `${list}limit=101`);
        await t.refused(`${list} none at once`, 400, "GET", `${list}limit=0`);
        await t.refused(`${list} a number that is no number`, 400, "GET", `${list}limit=many`);
      }
      await t.refused("the items are asked for without saying which", 400, "GET", "/v1/items");
      await t.refused("the items are asked for in a state there is not", 400, "GET", "/v1/items?state=made-up");
      await t.refused("more days of figures than a year has", 400, "GET", "/v1/stats?days=367");
      await t.refused("the usage of no days", 400, "GET", "/v1/usage?days=0");
      await t.refused("a month that is not written as one", 400, "GET", "/v1/calendar?month=made-up");
      for (const [what, body] of [["an array", "[1]"], ["a string", "\"words\""], ["a number", "7"], ["null", "null"]]) await t.refused(`feedback whose body is ${what}`, 400, "POST", "/v1/feedback", body);
      await t.refused("feedback whose body is not JSON", 400, "POST", "/v1/feedback", "{");
      await t.refused("the settings changed with no body", 400, "PATCH", "/v1/settings");
      await t.refused("feedback from a place there is not", 400, "POST", "/v1/feedback", { wrong: "Made-up words.", where: "desk" });
      await t.refused("feedback with a field there is not", 400, "POST", "/v1/feedback", { wrong: "Made-up words.", no_such_field: 1 });
      await t.refused("feedback that does not say what went wrong", 400, "POST", "/v1/feedback", { wish: "Made-up words." });
      // web#987: this one has no `Idempotency-Key`, and the core asks for the key before it reads the body (core
      // main fe47cb48, src/app.ts:388-:396): what is said is that the key is missing. The fake held the body first.
      await t.refused("a note whose attachments are no list", 400, "POST", "/v1/notes", { title: "Made-up title", body: "Made-up words.", asset_ids: "one" });
      // The same note with the key: now it is the field that is named.
      await t.refused("a note whose attachments are no list, with an Idempotency-Key", 400, "POST", "/v1/notes", { title: "Made-up title", body: "Made-up words.", asset_ids: "one" }, undefined, { "idempotency-key": "made-up-key-0987-note" });
      // The two other operations of a device that take the key: the same order (read from the core's code, not yet
      // asked of a core when this was written).
      await t.refused("something of a kind there is not is saved with no Idempotency-Key", 400, "POST", "/v1/items", { kind: "made-up" });
      await t.refused("something of a kind there is not is saved, with an Idempotency-Key", 400, "POST", "/v1/items", { kind: "made-up" }, undefined, { "idempotency-key": "made-up-key-0987-item" });
      await t.refused("a picture with nothing in its body is added with no Idempotency-Key", 400, "POST", "/v1/items/itm_made-up-not-there/attachments", {});
      await t.refused("the settings given a field there is not", 400, "PATCH", "/v1/settings", { no_such_field: 1 });
    });
  });
});
