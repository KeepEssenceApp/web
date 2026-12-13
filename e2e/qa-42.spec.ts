// web#42: a file whose upload fails says why in the interface's language. The upload goes to a signed address outside
// the app's own calls, and what came back there was shown as it was: 「已存入。 没存入：server_error」. Four groups, each in
// Chinese and in English, read off the rendered page: a share with an address and a file whose upload goes through; the
// same share with the upload answering 503; the inbox with a file only and the upload answering 503; and the request for
// the upload address failing in the core (500, with the core's sentence), whose reason is the interface's own sentence
// and not the one that came (web#212). Then the upload that gets no answer at all.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, openInbox, reset, saidSentence, saveControl, signIn, state } from "./helpers";

test.skip(!FAKE, "counts what was saved through the fake, and uses its fail-next hook");

type Lang = "zh" | "en";
const WORDS = {
  zh: {
    saved: "已存入。",
    upload: "没存入：文件没传上去",
    offline: "没存入：连不上，请稍后再试。",
    // The fake core fails a request with its own sentence, as the real one does (`ERRORS.server_error` in
    // dev/fake-core.mjs: 「核心出了问题。」). The page says the interface's sentence for a 500 and not that one (web#212).
    core: "没存入：出错了，请稍后再试。",
  },
  en: {
    saved: "Saved.",
    upload: "Not saved: The file could not be uploaded",
    offline: "Not saved: No connection. Try again later.",
    core: "Not saved: Something went wrong. Try again later.",
  },
} as const;

const ADDRESS = "https://example.com/web-42";
const NOTE = "一段文字，作为文件分享。\n";
const UPLOAD = /\/v1\/assets\/[^/]+\/upload/;
/** A code, a status or the browser's own words for a failed request: none of them belongs on the page. */
const MACHINERY = /server_error|[a-z]+_[a-z]+|\b[1-5]\d\d\b|Failed to fetch|TypeError|NetworkError|Load failed/i;

interface Held {
  link: number;
  file: number;
  entries: number;
  stored: number;
}
/** What the account holds now: the entries by kind, and the files stored. The fake's seed has entries of its own. */
async function held(page: Page, request: APIRequestContext): Promise<Held> {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const items = (await (await request.get("/v1/items?state=today&limit=100", { headers })).json()).items as { kind: string }[];
  const of = (kind: string) => items.filter((i) => i.kind === kind).length;
  return { link: of("link"), file: of("file"), entries: items.length, stored: (await state(request)).counts.assets as number };
}
/** What the account gained since `before`. */
async function gained(page: Page, request: APIRequestContext, before: Held): Promise<Held> {
  const now = await held(page, request);
  return { link: now.link - before.link, file: now.file - before.file, entries: now.entries - before.entries, stored: now.stored - before.stored };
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

/** A text file chosen in the inbox, nothing typed, and Save pressed. */
async function saveFromInbox(page: Page) {
  // Today is there to save from first: right after a load a phone's row at the foot is not drawn yet (web#283).
  await expect(saveControl(page)).toBeVisible();
  await openInbox(page);
  await page.getByTestId("inbox-file").setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from(NOTE) });
  await expect(page.locator(".inbox-files li")).toHaveCount(1);
  await page.getByTestId("inbox-save").click();
}

/** The upload is answered by something that is not the core, the way a gateway in front of it answers. Returns how many uploads were tried. */
async function uploadAnswers(page: Page, status: number) {
  const tried = { n: 0 };
  await page.route(UPLOAD, (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    tried.n++;
    return route.fulfill({ status, contentType: "text/html", body: `<h1>${status} Service Unavailable</h1>` });
  });
  return tried;
}
/** The upload gets no answer: the connection goes while the bytes are on their way. */
async function uploadIsCut(page: Page) {
  const tried = { n: 0 };
  await page.route(UPLOAD, (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    tried.n++;
    return route.abort("connectionreset");
  });
  return tried;
}
/** The core fails on the request for an upload address, once: a 500 with its own sentence. */
const refuseAddress = async (request: APIRequestContext) =>
  expect((await request.post("/__test/fail-next", { data: { method: "POST", path: "^/v1/assets$" } })).ok()).toBe(true);

/** The sentence is exactly this, it is marked as a refusal or not, and nothing of the machinery is anywhere in what is shown around it. */
async function says(sentence: Locator, around: Locator, text: string, lang: Lang, bad: boolean) {
  await expect(sentence).toHaveText(text);
  if (bad) await expect(sentence).toHaveClass(/\bbad\b/);
  else await expect(sentence).not.toHaveClass(/\bbad\b/);
  const shown = await around.innerText();
  expect(shown).not.toMatch(MACHINERY);
  // A Chinese sentence about a save has no Latin letter in it at all.
  if (lang === "zh") expect(await sentence.innerText()).not.toMatch(/[A-Za-z]/);
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`web#42 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    // The browser speaks the account's language, so the app is in it from the sign-in page on.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, { account_lang: lang }));

    const result = (page: Page) => page.getByTestId("share-result");
    const problem = (page: Page) => page.locator(".inbox-result");
    const sheet = (page: Page) => page.getByTestId("inbox-sheet");

    test("1. a share with an address and a file, the upload goes through: one sentence, one link and one file", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      await share(page);
      await says(result(page), page.locator("body"), w.saved, lang, false);
      expect(await gained(page, request, before)).toEqual({ link: 1, file: 1, entries: 2, stored: 1 });
    });

    test("2. the same share, the upload answers 503: the link is still said to be saved, the file says why, one link and no file", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const tried = await uploadAnswers(page, 503);
      await share(page);
      await says(result(page), page.locator("body"), `${w.saved} ${w.upload}`, lang, true);
      expect(tried.n).toBe(1);
      expect(await gained(page, request, before)).toEqual({ link: 1, file: 0, entries: 1, stored: 0 });
    });

    test("3. the inbox with a file only, the upload answers 503: the reason, nothing saved, and the file waits to be tried again", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const tried = await uploadAnswers(page, 503);
      await saveFromInbox(page);
      await says(problem(page), sheet(page), w.upload, lang, true);
      expect(tried.n).toBe(1);
      expect(await gained(page, request, before)).toEqual({ link: 0, file: 0, entries: 0, stored: 0 });
      // The box is still open with the file in it. Once the upload can go through, Save saves it.
      await expect(page.locator(".inbox-files li")).toHaveCount(1);
      await page.unroute(UPLOAD);
      await page.getByTestId("inbox-save").click();
      // A file keeps the core's sentence on a phone too; there the notice also holds what can be pressed (web#283).
      await expect(saidSentence(page)).toHaveText(w.saved);
      expect(await gained(page, request, before)).toEqual({ link: 0, file: 1, entries: 1, stored: 1 });
    });

    test("4. the request for the upload address fails in the core, which says so in its own sentence (500): not saved, with the interface's reason and not the core's, in a share and in the inbox", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      // No upload is to be tried at all: the page never got an address.
      const tried = await uploadAnswers(page, 503);
      await refuseAddress(request);
      await share(page);
      await says(result(page), page.locator("body"), `${w.saved} ${w.core}`, lang, true);
      expect(await gained(page, request, before)).toEqual({ link: 1, file: 0, entries: 1, stored: 0 });

      await page.goto("/");
      await refuseAddress(request);
      await saveFromInbox(page);
      await says(problem(page), sheet(page), w.core, lang, true);
      expect(tried.n).toBe(0);
      expect(await gained(page, request, before)).toEqual({ link: 1, file: 0, entries: 1, stored: 0 });
    });

    test("the upload gets no answer at all: the sentence for no connection, in a share and in the inbox", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const tried = await uploadIsCut(page);
      await share(page);
      await says(result(page), page.locator("body"), `${w.saved} ${w.offline}`, lang, true);
      expect(tried.n).toBe(1);
      expect(await gained(page, request, before)).toEqual({ link: 1, file: 0, entries: 1, stored: 0 });

      await page.goto("/");
      await saveFromInbox(page);
      await says(problem(page), sheet(page), w.offline, lang, true);
      expect(tried.n).toBe(2);
      expect(await gained(page, request, before)).toEqual({ link: 1, file: 0, entries: 1, stored: 0 });
    });
  });
}
