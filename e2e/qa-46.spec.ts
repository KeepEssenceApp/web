// web#46: a call that fails with no sentence of the core's in its answer showed the app's own code: 「没存入：server_error」,
// 「出错了：server_error」, and in three handlers the literal word "Error". Now it is one plain sentence in the interface's
// language. Read off the rendered page, in Chinese and in English:
//   1-4. the four places a save fails on a call of the app's own (the inbox's text item; in a share with an address and
//        a file: the request for an upload address, confirming the upload, the file's item), each answered by a
//        gateway's HTML 502, by the core's JSON 429 with its own sentence, and by the core's JSON 500 with the
//        sentence it has for a failure of its own;
//   5.   the sign-in page, both of its steps;
//   6-8. the three handlers that worded a failure themselves: signing out in both account views, and the device list's
//        permission and revoke.
// 5 to 8 are each answered four ways: a gateway's HTML 502, no answer at all, the core's JSON 429 with its sentence, and
// the core's JSON 500 with its sentence.
//   9-10. the core's JSON 429 whose `error.message` is itself only a code, a status or an exception's words: the same
//        plain sentence, on the sign-in page and in the inbox. A sentence with a figure and Latin words in it is shown
//        exactly as it came (ruled in web#46, comment 7249931287).
// The upload of the bytes itself is web#42's (e2e/qa-42.spec.ts).
// web#212: an answer of 500 or more shows the interface's sentence whatever sentence came in it. So the core's own
// sentence that is shown comes with a refusal, a 4xx (it was a 502 here before), and the 500 is answered the way the
// real core answers it, sentence and all: what is read off the page is that the sentence came and is not shown.
// Since web#49 the save itself (1 and 4) is worded apart when what comes back is not the core's answer: the page does
// not know that the save failed, and says that instead of "not saved" with a reason (e2e/qa-123.spec.ts has the rest).
import { expect, test, type APIRequestContext, type Locator, type Page, type Route } from "@playwright/test";
import { EMAIL, FAKE, credentialOf, loginCode, openInbox, reset, saidSentence, signIn, state } from "./helpers";

test.skip(!FAKE, "counts what was saved through the fake, and uses its seed and its set-tier hook");

type Lang = "zh" | "en";
/** The sentence the core gives with a request it turns down itself (429 `rate_limited`), in the language asked for. */
const CORE_SAYS = { zh: "请求太多，请稍后再试。", en: "Too many requests. Try again later." } as const;
/** What the real core answers when it fails itself (500 `server_error`), word for word, in the language asked for. Never shown. */
const CORE_FAILS = { zh: "核心出了问题。", en: "Something went wrong in the core." } as const;
const WORDS = {
  zh: { saved: "已存入。", plain: "出错了，请稍后再试。", offline: "连不上，请稍后再试。", core: CORE_SAYS.zh, notSaved: (reason: string) => `没存入：${reason}`, unsure: "不确定有没有存入，再存一次不会重复。" },
  en: { saved: "Saved.", plain: "Something went wrong. Try again later.", offline: "No connection. Try again later.", core: CORE_SAYS.en, notSaved: (reason: string) => `Not saved: ${reason}`, unsure: "Not sure whether this was saved. Saving it again will not add it twice." },
} as const;

const ADDRESS = "https://example.com/web-46";
const NOTE = "一段文字，作为文件分享。\n";
const TYPED = "一段文字，从收件区存入。";
/**
 * What the notice says once TYPED is saved from the inbox. A wide screen has the core's sentence. A phone names what
 * was saved, a piece of text and how many characters it has (web#283).
 */
const savedTyped = (lang: Lang, phone: boolean) =>
  !phone ? WORDS[lang].saved : lang === "zh" ? `已存入：一段文字（${[...TYPED].length} 字）` : `Saved: text (${[...TYPED].length} characters)`;
/** What a gateway in front of the core sends when it cannot reach it. */
const GATEWAY_PAGE = "<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n";
/**
 * A code, a status, the browser's own words for a request that failed or an answer it could not read, the word an error
 * turns into as text, anything of the gateway's page: none of them belongs on the page.
 */
const MACHINERY = /server_error|[a-z]+_[a-z]+|\b[1-5]\d\d\b|Failed to fetch|TypeError|SyntaxError|NetworkError|Load failed|Unexpected|JSON|Bad Gateway|nginx|\berror\b|\[object|undefined/i;

/**
 * How the failing request is answered. `json`: the core turns it down, 429 with its sentence. `failed`: the core fails
 * itself, 500 with its sentence. `message`: the core's JSON 429 with exactly this in `error.message`.
 */
type Answer = "html" | "json" | "failed" | "cut" | { message: string };
function answer(route: Route, how: Answer) {
  if (how === "cut") return route.abort("connectionreset");
  if (how === "html") return route.fulfill({ status: 502, contentType: "text/html", body: GATEWAY_PAGE });
  // The core's envelope, with its sentence in the language the page asked for.
  const asked: Lang = /^en/i.test(route.request().headers()["accept-language"] ?? "") ? "en" : "zh";
  if (how === "failed") return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: CORE_FAILS[asked] } }) });
  const message = how === "json" ? CORE_SAYS[asked] : how.message;
  return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited", message } }) });
}

/** What can come as the core's message and is only the machinery's own text: the six the ruling names. */
const ONLY_MACHINERY = ["server_error", "502", "HTTP 502", "TypeError: Failed to fetch", "SyntaxError: Unexpected token '<'", "Failed to fetch"];
/** Sentences with a figure and Latin words in them, and the core's own in each language: shown exactly as they came. */
const SENTENCES = ["文件超过 100 MB，请压缩后再试。", "Files over 100 MB can't be saved.", CORE_SAYS.zh, CORE_SAYS.en];
/**
 * The messages one after the other, a sentence between every two that are not: what is shown changes at every step, so
 * a sentence left over from the step before cannot pass for this one's.
 */
const MESSAGES: { message: string; kept: boolean }[] = ONLY_MACHINERY.flatMap((message, i) => [
  { message, kept: false },
  { message: SENTENCES[i % SENTENCES.length], kept: true },
]);

interface Target {
  url: RegExp;
  method: string;
  /** Only requests whose JSON body passes. */
  when?: (body: { kind?: string }) => boolean;
}
/** The four places a save fails on a call of the app's own. */
const POINTS = {
  text: { url: /\/v1\/items$/, method: "POST", when: (b) => b.kind === "text" },
  address: { url: /\/v1\/assets$/, method: "POST" },
  complete: { url: /\/v1\/assets\/[^/]+\/complete$/, method: "POST" },
  file: { url: /\/v1\/items$/, method: "POST", when: (b) => b.kind === "file" },
} satisfies Record<string, Target>;

/** The requests that match are answered `how` from now on, and counted. Everything else goes to the core. */
async function failing(page: Page, target: Target, how: Answer) {
  const tried = { n: 0 };
  await page.route(target.url, (route) => {
    const req = route.request();
    if (req.method() !== target.method) return route.fallback();
    if (target.when && !target.when(req.postDataJSON() ?? {})) return route.fallback();
    tried.n++;
    return answer(route, how);
  });
  return tried;
}

interface Held {
  link: number;
  text: number;
  file: number;
  entries: number;
  stored: number;
}
/** What the account holds now: the entries by kind, and the files stored. The fake's seed has entries of its own. */
async function held(page: Page, request: APIRequestContext): Promise<Held> {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const items = (await (await request.get("/v1/items?state=today&limit=100", { headers })).json()).items as { kind: string }[];
  const of = (kind: string) => items.filter((i) => i.kind === kind).length;
  return { link: of("link"), text: of("text"), file: of("file"), entries: items.length, stored: (await state(request)).counts.assets as number };
}
/** What the account gained since `before`. */
async function gained(page: Page, request: APIRequestContext, before: Held): Promise<Held> {
  const now = await held(page, request);
  return { link: now.link - before.link, text: now.text - before.text, file: now.file - before.file, entries: now.entries - before.entries, stored: now.stored - before.stored };
}

/** The system share sheet's POST, with an address and a text file, taken by the service worker. */
async function share(page: Page) {
  await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller)).toBe(true);
  await page.evaluate(
    ({ address, note }) => {
      const form = document.createElement("form");
      form.method = "post";
      form.action = "/share";
      form.enctype = "multipart/form-data";
      const text = document.createElement("input");
      text.name = "text";
      text.value = address;
      form.append(text);
      const file = document.createElement("input");
      file.type = "file";
      file.name = "files";
      const data = new DataTransfer();
      data.items.add(new File([note], "note.txt", { type: "text/plain" }));
      file.files = data.files;
      form.append(file);
      document.body.append(form);
      form.submit();
    },
    { address: ADDRESS, note: NOTE },
  );
}

/** The sentence is exactly this, it is marked as a refusal, and nothing of the machinery is anywhere in what is shown around it. */
async function says(sentence: Locator, around: Locator, text: string, lang: Lang) {
  await expect(sentence).toHaveText(text);
  await expect(sentence).toHaveClass(/\bbad\b/);
  expect(await around.innerText()).not.toMatch(MACHINERY);
  // A Chinese sentence about a failure has no Latin letter in it at all.
  if (lang === "zh") expect(await sentence.innerText()).not.toMatch(/[A-Za-z]/);
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  /** The four ways a request fails, and the reason each is to give. */
  const REASONS: [Answer, string][] = [
    ["html", w.plain],
    ["cut", w.offline],
    ["json", w.core],
    // The core's own failure, with its sentence: the same plain sentence as for a gateway's page (web#212).
    ["failed", w.plain],
  ];

  test.describe(`web#46 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    // The browser speaks the account's language, so the app is in it from the sign-in page on.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, { account_lang: lang }));

    const result = (page: Page) => page.getByTestId("share-result");
    const problem = (page: Page) => page.locator(".inbox-result");
    const sheet = (page: Page) => page.getByTestId("inbox-sheet");

    // `atTheSave`: what the save itself says (1 and 4). The core's own refusal is "not saved" with its reason, and its
    // own failure is "not saved" with the interface's reason (web#212). A gateway's page in its place leaves it not
    // known whether the save went through (web#49), in the inbox and on the share page alike.
    for (const [how, name, reason, atTheSave] of [
      ["html", "a gateway's HTML 502", w.plain, w.unsure],
      ["json", "the core's JSON 429 with its own sentence", w.core, w.notSaved(w.core)],
      ["failed", "the core's JSON 500 with the sentence it has for a failure of its own", w.plain, w.notSaved(w.plain)],
    ] as const) {
      test(`1. the inbox, text, creating the item answered by ${name}: what is known of it, nothing saved, and what was typed waits to be tried again`, async ({ page, request, isMobile }) => {
        await signIn(page);
        const before = await held(page, request);
        const tried = await failing(page, POINTS.text, how);
        await openInbox(page);
        await page.locator(".inbox-box").fill(TYPED);
        await page.getByTestId("inbox-save").click();
        await says(problem(page), sheet(page), atTheSave, lang);
        expect(tried.n).toBe(1);
        expect(await gained(page, request, before)).toEqual({ link: 0, text: 0, file: 0, entries: 0, stored: 0 });
        // The box is still open with the words in it. Once the core answers, Save saves them.
        await expect(page.locator(".inbox-box")).toHaveValue(TYPED);
        await page.unroute(POINTS.text.url);
        await page.getByTestId("inbox-save").click();
        await expect(saidSentence(page)).toHaveText(savedTyped(lang, isMobile));
        expect(await gained(page, request, before)).toEqual({ link: 0, text: 1, file: 0, entries: 1, stored: 0 });
      });

      // A share with an address and a file. The address is saved first and says so; the file fails on one of its three
      // calls. `stored`: the bytes are in storage only once the upload was confirmed.
      for (const [n, point, what, stored] of [
        [2, "address", "the request for an upload address", 0],
        [3, "complete", "confirming the upload", 0],
        [4, "file", "creating the file's item", 1],
      ] as const) {
        test(`${n}. a share with an address and a file, ${what} answered by ${name}: the link is still said to be saved, the file says what is known of it, one link and no file`, async ({ page, request }) => {
          await signIn(page);
          const before = await held(page, request);
          const tried = await failing(page, POINTS[point], how);
          await share(page);
          await says(result(page), page.locator("body"), `${w.saved} ${point === "file" ? atTheSave : w.notSaved(reason)}`, lang);
          expect(tried.n).toBe(1);
          expect(await gained(page, request, before)).toEqual({ link: 1, text: 0, file: 0, entries: 1, stored });
        });
      }
    }

    test("5. the sign-in page, asking for a code and signing in with it: a gateway's HTML 502, no answer, the core's own sentence for a refusal, and the core's own failure", async ({ page }) => {
      const alert = page.locator('[role="alert"]');
      const submit = page.locator('button[type="submit"]');
      const codes = /\/v1\/auth\/email-codes$/;
      const sessions = /\/v1\/auth\/sessions$/;

      // The first step, with each of the three ways a request fails.
      await page.goto("/");
      await page.locator('input[type="email"]').fill(EMAIL);
      for (const [how, reason] of REASONS) {
        const tried = await failing(page, { url: codes, method: "POST" }, how);
        await submit.click();
        await expect(alert).toHaveText(reason);
        expect(tried.n).toBe(1);
        if (how !== "json") expect(await page.locator("body").innerText()).not.toMatch(MACHINERY);
        if (how !== "json" && lang === "zh") expect(await alert.innerText()).not.toMatch(/[A-Za-z]/);
        // Still on the first step, with the address in the field: nothing was sent, and it can be asked again.
        await expect(page.locator('input[type="email"]')).toHaveValue(EMAIL);
        await expect(page.locator('input[name="code"]')).toHaveCount(0);
        await page.unroute(codes);
      }
      await submit.click();
      await expect(page.locator('input[name="code"]')).toBeVisible();
      await expect(alert).toHaveCount(0);

      // The second step.
      await page.locator('input[name="code"]').fill(await loginCode(page.request));
      for (const [how, reason] of REASONS) {
        const tried = await failing(page, { url: sessions, method: "POST" }, how);
        await submit.click();
        await expect(alert).toHaveText(reason);
        expect(tried.n).toBe(1);
        if (how !== "json") expect(await page.locator("body").innerText()).not.toMatch(MACHINERY);
        // Not signed in, and the code is still in the field.
        expect(await credentialOf(page)).toBe("");
        await expect(page.locator('input[name="code"]')).toHaveValue(/^\d{6}$/);
        await page.unroute(sessions);
      }
      await submit.click();
      await expect(page.locator('input[name="code"]')).toHaveCount(0);
      expect((await credentialOf(page)).length).toBeGreaterThan(10);
    });

    test("9. the sign-in page, the core's JSON 429 with a message that is only a code, a status or an exception's words: the plain sentence; a sentence with a figure and Latin words: as it came", async ({ page }) => {
      const alert = page.locator('[role="alert"]');
      const submit = page.locator('button[type="submit"]');
      const codes = /\/v1\/auth\/email-codes$/;
      await page.goto("/");
      await page.locator('input[type="email"]').fill(EMAIL);
      for (const { message, kept } of MESSAGES) {
        const tried = await failing(page, { url: codes, method: "POST" }, { message });
        await submit.click();
        await expect(alert).toHaveText(kept ? message : w.plain);
        expect(tried.n).toBe(1);
        if (!kept) {
          // Nothing of what came is on the page.
          const shown = await page.locator("body").innerText();
          expect(shown).not.toContain(message);
          expect(shown).not.toMatch(MACHINERY);
          if (lang === "zh") expect(await alert.innerText()).not.toMatch(/[A-Za-z]/);
        }
        // Still on the first step, with the address in the field.
        await expect(page.locator('input[type="email"]')).toHaveValue(EMAIL);
        await expect(page.locator('input[name="code"]')).toHaveCount(0);
        await page.unroute(codes);
      }
      // Once the core answers, the code is asked for.
      await submit.click();
      await expect(page.locator('input[name="code"]')).toBeVisible();
      await expect(alert).toHaveCount(0);
    });

    test("10. the inbox, text, the core's JSON 429 with a message that is only a code, a status or an exception's words: the plain sentence as the reason; a sentence with a figure and Latin words: as it came; nothing saved", async ({ page, request, isMobile }) => {
      await signIn(page);
      const before = await held(page, request);
      await openInbox(page);
      await page.locator(".inbox-box").fill(TYPED);
      for (const { message, kept } of MESSAGES) {
        const tried = await failing(page, POINTS.text, { message });
        await page.getByTestId("inbox-save").click();
        await expect(problem(page)).toHaveText(w.notSaved(kept ? message : w.plain));
        await expect(problem(page)).toHaveClass(/\bbad\b/);
        expect(tried.n).toBe(1);
        if (!kept) {
          const shown = await sheet(page).innerText();
          expect(shown).not.toContain(message);
          expect(shown).not.toMatch(MACHINERY);
          if (lang === "zh") expect(await problem(page).innerText()).not.toMatch(/[A-Za-z]/);
        }
        // What was typed waits to be tried again.
        await expect(page.locator(".inbox-box")).toHaveValue(TYPED);
        await page.unroute(POINTS.text.url);
      }
      expect(await gained(page, request, before)).toEqual({ link: 0, text: 0, file: 0, entries: 0, stored: 0 });
      // Once the core answers, Save saves the words: one text entry, once.
      await page.getByTestId("inbox-save").click();
      await expect(saidSentence(page)).toHaveText(savedTyped(lang, isMobile));
      expect(await gained(page, request, before)).toEqual({ link: 0, text: 1, file: 0, entries: 1, stored: 0 });
    });

    /** Signing out fails four ways, each said in its sentence and none of them signs the device out. Then it works. */
    async function signOutSays(page: Page, button: Locator, alert: Locator) {
      const out = /\/v1\/devices\/me$/;
      const cred = await credentialOf(page);
      for (const [how, reason] of REASONS) {
        const tried = await failing(page, { url: out, method: "DELETE" }, how);
        await button.click();
        await expect(alert).toHaveText(reason);
        expect(tried.n).toBe(1);
        if (how !== "json") expect(await alert.innerText()).not.toMatch(MACHINERY);
        if (how !== "json" && lang === "zh") expect(await alert.innerText()).not.toMatch(/[A-Za-z]/);
        // Still signed in, and the button can be pressed again.
        expect(await credentialOf(page)).toBe(cred);
        await expect(button).toBeEnabled();
        await page.unroute(out);
      }
      await button.click();
      await expect(page.locator('input[type="email"]')).toBeVisible();
      expect(await credentialOf(page)).toBe("");
    }

    test("6. signing out on a device without the manage tier: a gateway's HTML 502, no answer, the core's own sentence for a refusal, and the core's own failure", async ({ page, request }) => {
      await signIn(page);
      const lowered = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
      expect(lowered.ok()).toBe(true);
      await page.goto("/account");
      const view = page.getByTestId("device-account");
      await expect(view).toBeVisible();
      await signOutSays(page, page.getByTestId("sign-out"), view.locator('[role="alert"]'));
    });

    test("7. signing out in Assistants' account section: a gateway's HTML 502, no answer, the core's own sentence for a refusal, and the core's own failure", async ({ page }) => {
      await signIn(page, "/assistants/account");
      const part = page.getByTestId("account").locator('[data-part="session"]');
      await expect(part).toBeVisible();
      await signOutSays(page, part.locator("button"), part.locator('[role="alert"]'));
    });

    test("8. the device list, changing a permission and revoking: a gateway's HTML 502, no answer, the core's own sentence for a refusal, and the core's own failure", async ({ page }) => {
      await signIn(page, "/assistants/devices");
      const row = page.locator('[data-device="dev_ext"]');
      const alert = row.locator('[role="alert"]');
      const one = /\/v1\/devices\/dev_ext$/;
      await expect(row.locator("select")).toHaveValue("save");

      for (const [how, reason] of REASONS) {
        const tried = await failing(page, { url: one, method: "PATCH" }, how);
        await row.locator("select").selectOption("read");
        await expect(alert).toHaveText(reason);
        expect(tried.n).toBe(1);
        if (how !== "json") expect(await alert.innerText()).not.toMatch(MACHINERY);
        if (how !== "json" && lang === "zh") expect(await alert.innerText()).not.toMatch(/[A-Za-z]/);
        // The list is read again and shows what the core has: the permission did not change.
        await expect(row.locator("select")).toHaveValue("save");
        await page.unroute(one);
      }

      for (const [how, reason] of REASONS) {
        const tried = await failing(page, { url: one, method: "DELETE" }, how);
        await row.locator("button.link.danger").click();
        await row.locator(".confirm button.danger").click();
        await expect(alert).toHaveText(reason);
        expect(tried.n).toBe(1);
        if (how !== "json") expect(await alert.innerText()).not.toMatch(MACHINERY);
        // The device is still in the list.
        await expect(row).toHaveCount(1);
        await page.unroute(one);
      }

      // With the core answering, both go through.
      await row.locator("select").selectOption("read");
      await expect(row.locator("select")).toHaveValue("read");
      await expect(alert).toHaveCount(0);
      await row.locator("button.link.danger").click();
      await row.locator(".confirm button.danger").click();
      await expect(page.locator('[data-device="dev_ext"]')).toHaveCount(0);
    });
  });
}
