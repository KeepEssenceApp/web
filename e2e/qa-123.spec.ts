// QA #123 (web#49): the core had saved, the page got something else back than the core's answer, said 「没存入」, and
// saving the same thing again added a second entry. Now the page says that it does not know whether the save went
// through, keeps what is not confirmed where it can be sent again, and sends it under the same Idempotency-Key, so the
// core adds nothing the second time. Read off the rendered page, in Chinese and in English, on both screen sizes.
//
// The inbox:
//   1. a text whose answer is lost after the core wrote it: as a page under 200, and as a connection that breaks;
//   2. the control: the same page comes back before the core wrote anything;
//   3. a Markdown file whose answer is lost after the core wrote it;
//   4. a text saved (the genuine answer: the box clears and closes), and saved again on purpose: a new key, and the
//      core's sentence for a thing saved before;
//   5. JSON under 200 that is not a save's answer (`{}`, only a message, an error object) confirms nothing;
//   6. no connection at all (the browser says so) is still "not saved", with its reason;
//   7. after an answer was lost, a try with no connection does not turn the entry that is there into "not saved";
//   8. a text and a file together (Project's item 7): what was confirmed leaves the box, what was not waits in it and
//      is the only thing Save sends again; (a) the file's answer lost, (b) the text's answer lost, (c) both confirmed.
//   12. two files with equal bytes and other names in one press (Project's comment 7250728149): each is a save of its
//       own; the one whose answer was lost goes again under its own key, and the list ends with one of each.
// The share page (Project's item 8), which has "Try again" for what is not confirmed:
//   9.  (a) a text and a picture, the picture's answer lost after the write;
//   10. (b) an address alone, its answer lost after the write, and the button held back while the save runs;
//   11. (c) everything confirmed, a share with nothing in it, and a share whose only loss is a file that never reached
//       the page (QA #120): no button.
//   13. a share with two files of equal bytes and other names: as 12, with "Try again".
// The core's own refusal of a save is e2e/qa-46.spec.ts (1 and 4, the JSON 502).
import { expect, test, type APIRequestContext, type Page, type Route } from "@playwright/test";
import { FAKE, credentialOf, openInbox, reset, saidSentence, signIn, state } from "./helpers";

test.skip(!FAKE, "counts what was saved through the fake, and uses its seed");

// `saved` and `duplicate` are the core's sentences. `text` and `before` are what a phone's notice says in their place
// when one text was saved from the inbox, where it names what was saved (web#283).
const WORDS = {
  zh: {
    saved: "已存入。",
    duplicate: "之前存过了，没有重复存。",
    text: (n: number) => `已存入：一段文字（${n} 字）`,
    before: "这个之前已经存过了。",
    unsure: "不确定有没有存入，再存一次不会重复。", offline: "没存入：连不上，请稍后再试。", again: "再试一次",
    nothing: "没有收到可以存入的东西。",
    fileLost: "没存入：文件没有传过来",
  },
  en: {
    saved: "Saved.",
    duplicate: "Already saved. Nothing was added.",
    text: (n: number) => `Saved: text (${n} characters)`,
    before: "You saved this before.",
    unsure: "Not sure whether this was saved. Saving it again will not add it twice.",
    offline: "Not saved: No connection. Try again later.",
    again: "Try again",
    nothing: "Nothing to save was received.",
    fileLost: "Not saved: The file did not arrive",
  },
} as const;

const TYPED = "一段合成的文字，从收件区存入。Synthetic note.";
const SHARED = "一段合成的文字，从别的应用分享过来。Synthetic share.";
const ADDRESS = "https://example.com/web-49/shared";
const MARKDOWN = "# 合成的 Markdown\n\n一段文字，作为文件存入。\n";
/** What stands where the core's answer should be: a page, answered as a success. */
const PAGE = '<!doctype html>\n<html><head><meta charset="utf-8"><title>Synthetic page</title></head><body><p>synthetic gateway page</p></body></html>\n';
/** JSON under 200 that parses and is not a save's answer (web#49, comment 7250339616). */
const NOT_AN_ANSWER = ["{}", '{"message":"Synthetic receipt"}', '{"error":{"code":"synthetic","message":"Test refusal"}}'];
/** A code, a status, the browser's own words, anything of what came back: none of them belongs on the page. */
const MACHINERY = /[a-z]+_[a-z]+|\b[1-5]\d\d\b|Failed to fetch|TypeError|SyntaxError|NetworkError|Load failed|Unexpected|JSON|doctype|gateway|Synthetic receipt|Test refusal|\berror\b|\[object|undefined/i;

type Kind = "text" | "link" | "file" | "image";
/** What comes back in place of the core's answer: a page under 200, a broken connection, or this body as JSON under 200. */
type Instead = "page" | "cut" | { json: string };
interface Lost {
  /** The `Idempotency-Key` of every save of this kind the page sent, in order. */
  keys: string[];
  /** The item the core named in each answer that did not reach the page, `""` when the request did not reach the core. */
  items: string[];
  /** Until it is called, a save of this kind that is let through waits here. */
  release: () => void;
}
/**
 * Saves of this kind that do not bring the core's answer back: `times` of them (one unless said), after the first
 * `skip` (none unless said). `after`: the core carries the request out first. `before`: the request does not reach the
 * core. Every other save goes through, the later ones once `hold` (if given) lets them.
 */
async function lose(page: Page, kind: Kind, when: "after" | "before", instead: Instead, { times = 1, skip = 0, hold = false } = {}): Promise<Lost> {
  let release = () => {};
  const gate = hold ? new Promise<void>((done) => (release = done)) : Promise.resolve();
  const lost: Lost = { keys: [], items: [], release: () => release() };
  /** Carries the request to the core, and keeps the item its answer names. */
  const reach = async (route: Route) => {
    const res = await route.fetch();
    lost.items.push(((await res.json().catch(() => null)) as { item_id?: string } | null)?.item_id ?? "");
    return res;
  };
  await page.route(/\/v1\/items$/, async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || (req.postDataJSON() ?? {}).kind !== kind) return route.fallback();
    lost.keys.push(req.headers()["idempotency-key"] ?? "");
    // Let through by the browser itself, so that a browser with no connection still fails it.
    if (lost.keys.length <= skip) return route.fallback();
    if (lost.keys.length > skip + times) {
      await gate;
      return route.fallback();
    }
    if (when === "after") expect((await reach(route)).status()).toBe(201);
    else lost.items.push("");
    if (instead === "cut") return route.abort("connectionreset");
    if (instead === "page") return route.fulfill({ status: 200, contentType: "text/html", body: PAGE });
    return route.fulfill({ status: 200, contentType: "application/json", body: instead.json });
  });
  return lost;
}

const KINDS = ["text", "link", "file", "image"] as const;
interface Entry {
  id: string;
  title: string;
}
interface Held {
  /** The entries, by kind. */
  entries: Record<Kind, Entry[]>;
  /** The files stored. */
  stored: number;
}
/** What the account holds now. The fake's seed has entries of its own. */
async function held(page: Page, request: APIRequestContext): Promise<Held> {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const items = (await (await request.get("/v1/items?state=today&limit=100", { headers })).json()).items as (Entry & { kind: string })[];
  const of = (kind: Kind) => items.filter((i) => i.kind === kind).map(({ id, title }) => ({ id, title }));
  return { entries: { text: of("text"), link: of("link"), file: of("file"), image: of("image") }, stored: (await state(request)).counts.assets as number };
}
/** How many entries of each kind, and how many stored files, the account gained since `before`, leaving out what did not change. */
async function gained(page: Page, request: APIRequestContext, before: Held): Promise<Partial<Record<Kind | "stored", number>>> {
  const now = await held(page, request);
  const out: Partial<Record<Kind | "stored", number>> = {};
  for (const k of KINDS) if (now.entries[k].length !== before.entries[k].length) out[k] = now.entries[k].length - before.entries[k].length;
  if (now.stored !== before.stored) out.stored = now.stored - before.stored;
  return out;
}
/** The entries of this kind the account has now and did not have at `before`, in the order of their titles. */
async function addedEntries(page: Page, request: APIRequestContext, before: Held, kind: Kind): Promise<Entry[]> {
  const had = new Set(before.entries[kind].map((e) => e.id));
  return (await held(page, request)).entries[kind].filter((e) => !had.has(e.id)).sort((a, b) => a.title.localeCompare(b.title));
}
/** Their ids. */
async function added(page: Page, request: APIRequestContext, before: Held, kind: Kind): Promise<string[]> {
  return (await addedEntries(page, request, before, kind)).map((e) => e.id);
}

/** A file a share carries: a picture drawn here, or a Markdown file with these words. */
type Shared = { name: string; picture: true } | { name: string; markdown: string };
/** The share sheet's POST, taken by the service worker: a text if given, and the files. */
async function share(page: Page, shape: { text?: string; files: Shared[] }) {
  await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller)).toBe(true);
  await page.evaluate(async (shape) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/share";
    form.enctype = "multipart/form-data";
    if (shape.text) {
      const field = document.createElement("input");
      field.type = "hidden";
      field.name = "text";
      field.value = shape.text;
      form.append(field);
    }
    const input = document.createElement("input");
    input.type = "file";
    input.name = "files";
    const data = new DataTransfer();
    for (const f of shape.files) {
      if ("picture" in f) {
        const canvas = document.createElement("canvas");
        canvas.width = 384;
        canvas.height = 256;
        canvas.getContext("2d")!.fillRect(40, 40, 200, 120);
        const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/png"));
        data.items.add(new File([blob], f.name, { type: "image/png" }));
      } else data.items.add(new File([f.markdown], f.name, { type: "text/markdown" }));
    }
    input.files = data.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  }, shape);
}
const PICTURE: Shared = { name: "synthetic-picture.png", picture: true };
/** Two files as a user picks them together: equal bytes, other names. */
const PART_A = "part-a.md";
const PART_B = "part-b.md";

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];

  test.describe(`QA #123 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    // The browser speaks the account's language, so the app is in it from the sign-in page on.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, { account_lang: lang }));

    const problem = (page: Page) => page.locator(".inbox-result");
    const sheet = (page: Page) => page.getByTestId("inbox-sheet");
    const box = (page: Page) => page.locator(".inbox-box");
    const files = (page: Page) => page.locator(".inbox-files li");
    const saveButton = (page: Page) => page.getByTestId("inbox-save");
    const said = (page: Page) => page.locator(".said");
    /**
     * The notice's sentence once this text alone was saved from the inbox: the core's on a wide screen, and on a phone
     * what was saved, a piece of text and how many characters it has (web#283). A file, or a text and a file together,
     * keeps the core's sentence on a phone too.
     */
    const savedText = (words: string) => (test.info().project.name === "phone" ? w.text([...words].length) : w.saved);
    /** The same for a text the core had already: the core's sentence for it, or the phone's. */
    const savedBefore = () => (test.info().project.name === "phone" ? w.before : w.duplicate);
    const result = (page: Page) => page.getByTestId("share-result");
    const again = (page: Page) => page.getByTestId("share-again");
    const chooseMarkdown = (page: Page) => page.getByTestId("inbox-file").setInputFiles({ name: "note.md", mimeType: "text/markdown", buffer: Buffer.from(MARKDOWN) });

    /** The box shows exactly this, marked as a problem, with nothing of what came back in it. */
    async function boxSays(page: Page, sentence: string) {
      await expect(problem(page)).toHaveText(sentence);
      await expect(problem(page)).toHaveClass(/\bbad\b/);
      expect(await sheet(page).innerText()).not.toMatch(MACHINERY);
      if (lang === "zh") expect(await problem(page).innerText()).not.toMatch(/[A-Za-z]/);
    }
    /** The share page shows exactly this, with nothing of what came back in it. */
    async function shareSays(page: Page, sentence: string, ok: boolean) {
      await expect(result(page)).toHaveText(sentence);
      if (ok) await expect(result(page)).not.toHaveClass(/\bbad\b/);
      else await expect(result(page)).toHaveClass(/\bbad\b/);
      expect(await page.locator("main").innerText()).not.toMatch(MACHINERY);
      if (lang === "zh") expect(await result(page).innerText()).not.toMatch(/[A-Za-z]/);
    }

    for (const [instead, name] of [
      ["page", "a page under 200 comes back"],
      ["cut", "the connection breaks"],
    ] as const) {
      test(`1. a text, the core saves it and ${name}: not known, what was typed waits, Save again says saved, one entry, the same key`, async ({ page, request }) => {
        await signIn(page);
        const before = await held(page, request);
        const lost = await lose(page, "text", "after", instead);
        await openInbox(page);
        await box(page).fill(TYPED);
        await saveButton(page).click();
        await boxSays(page, w.unsure);
        // The core has it. The box still holds the words and Save can be pressed.
        expect(await gained(page, request, before)).toEqual({ text: 1 });
        await expect(box(page)).toHaveValue(TYPED);
        await expect(saveButton(page)).toBeEnabled();

        await saveButton(page).click();
        await expect(saidSentence(page)).toHaveText(savedText(TYPED));
        await expect(sheet(page)).toHaveCount(0);
        expect(await gained(page, request, before)).toEqual({ text: 1 });
        expect(lost.keys).toHaveLength(2);
        expect(lost.keys[0].length).toBeGreaterThanOrEqual(8);
        expect(lost.keys[1]).toBe(lost.keys[0]);
        // The one entry there is, is the one the core named in the answer that was lost.
        expect(lost.items[0]).toMatch(/^it_/);
        expect(await added(page, request, before, "text")).toEqual([lost.items[0]]);
      });
    }

    test("2. a text, the same page comes back before the core wrote anything: not known, nothing saved yet, Save again saves it once, the same key", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "text", "before", "page");
      await openInbox(page);
      await box(page).fill(TYPED);
      await saveButton(page).click();
      await boxSays(page, w.unsure);
      expect(await gained(page, request, before)).toEqual({});
      await expect(box(page)).toHaveValue(TYPED);

      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(savedText(TYPED));
      expect(await gained(page, request, before)).toEqual({ text: 1 });
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).toBe(lost.keys[0]);
      expect(lost.items).toEqual([""]);
      expect(await added(page, request, before, "text")).toHaveLength(1);
    });

    test("3. a Markdown file, the core saves it and a page under 200 comes back: not known, the file waits, Save again says saved, one entry, one stored file, the same key", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "file", "after", "page");
      await openInbox(page);
      await chooseMarkdown(page);
      await expect(files(page)).toHaveCount(1);
      await saveButton(page).click();
      await boxSays(page, w.unsure);
      expect(await gained(page, request, before)).toEqual({ file: 1, stored: 1 });
      await expect(files(page)).toHaveCount(1);

      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(w.saved);
      expect(await gained(page, request, before)).toEqual({ file: 1, stored: 1 });
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).toBe(lost.keys[0]);
      expect(await added(page, request, before, "file")).toEqual([lost.items[0]]);
    });

    test("4. a text saved with the core's own answer: the box clears and closes; the same text saved again on purpose: a new key, the core's sentence for a thing saved before, and no second entry", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      // Nothing is lost here: the keys are read off the requests.
      const lost = await lose(page, "text", "after", "page", { times: 0 });
      for (const n of [1, 2]) {
        await openInbox(page);
        await expect(box(page)).toHaveValue("");
        await expect(saveButton(page)).toBeDisabled();
        await box(page).fill(TYPED);
        await saveButton(page).click();
        // The second time the core says that it has these words already, and adds nothing: the contract swallows a text
        // saved again with the same words (`POST /v1/items`), the core does, and so does the fake core. That sentence is
        // the answer to a save of its own. Under the first key the core would give its first answer again, "saved": so
        // the sentence shows on the page what the keys below show on the wire, that the second save had a new key. A
        // phone says both in its own words (web#283): what was saved, and then that it was saved before.
        await expect(saidSentence(page)).toHaveText(n === 1 ? savedText(TYPED) : savedBefore());
        await expect(sheet(page)).toHaveCount(0);
        expect(await gained(page, request, before)).toEqual({ text: 1 });
      }
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).not.toBe(lost.keys[0]);
      expect(await added(page, request, before, "text")).toHaveLength(1);
    });

    test("5. JSON under 200 that is not a save's answer, before the core wrote anything: not known, nothing of it shown, the box stays with the words, and Save again saves them once under the same key", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      await openInbox(page);
      for (const [i, json] of NOT_AN_ANSWER.entries()) {
        const words = `${TYPED} ${["一", "二", "三"][i]}`;
        const lost = await lose(page, "text", "before", { json });
        await box(page).fill(words);
        await saveButton(page).click();
        await boxSays(page, w.unsure);
        // Not taken for a success: the box is open with the words in it, Save can be pressed, and nothing was saved.
        await expect(sheet(page)).toBeVisible();
        await expect(box(page)).toHaveValue(words);
        await expect(saveButton(page)).toBeEnabled();
        await expect(said(page)).toHaveCount(0);
        expect(await gained(page, request, before)).toEqual(i ? { text: i } : {});

        await saveButton(page).click();
        await expect(saidSentence(page)).toHaveText(savedText(words));
        await expect(sheet(page)).toHaveCount(0);
        expect(await gained(page, request, before)).toEqual({ text: i + 1 });
        expect(lost.keys).toHaveLength(2);
        expect(lost.keys[1]).toBe(lost.keys[0]);
        await page.unroute(/\/v1\/items$/);
        // The sentence of this save goes before the next one, so that the next one's is not taken for it.
        await openInbox(page);
        await expect(problem(page)).toHaveText("");
      }
    });

    test("6. no connection at all: not saved, with that reason, nothing saved, and Save saves it once when the connection is back", async ({ page, request, context }) => {
      await signIn(page);
      const before = await held(page, request);
      await openInbox(page);
      await box(page).fill(TYPED);
      await context.setOffline(true);
      await saveButton(page).click();
      await boxSays(page, w.offline);
      await expect(box(page)).toHaveValue(TYPED);
      await context.setOffline(false);
      expect(await gained(page, request, before)).toEqual({});

      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(savedText(TYPED));
      expect(await gained(page, request, before)).toEqual({ text: 1 });
    });

    test("7. the core saves a text and the answer is lost, then a try with no connection at all: still not known, never not saved, and one entry in the end", async ({ page, request, context }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "text", "after", "page");
      await openInbox(page);
      await box(page).fill(TYPED);
      await saveButton(page).click();
      await boxSays(page, w.unsure);
      expect(await gained(page, request, before)).toEqual({ text: 1 });

      // The entry is in the core. A try that cannot leave says nothing new about it.
      await context.setOffline(true);
      await saveButton(page).click();
      await expect(saveButton(page)).toBeEnabled();
      await boxSays(page, w.unsure);
      await context.setOffline(false);

      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(savedText(TYPED));
      expect(await gained(page, request, before)).toEqual({ text: 1 });
      expect(new Set(lost.keys).size).toBe(1);
    });

    test("8a. a text and a Markdown file together, the file's answer is lost after the write: both are said, only the file waits in the box, Save again sends only the file under its key, one of each", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const text = await lose(page, "text", "after", "page", { times: 0 });
      const file = await lose(page, "file", "after", "page");
      await openInbox(page);
      await box(page).fill(TYPED);
      await chooseMarkdown(page);
      await saveButton(page).click();
      await boxSays(page, `${w.saved} ${w.unsure}`);
      // The core has both. The confirmed text has left the box, and the file is still in it.
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 1, stored: 1 });
      await expect(box(page)).toHaveValue("");
      await expect(files(page)).toHaveCount(1);
      await expect(saveButton(page)).toBeEnabled();

      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(w.saved);
      await expect(sheet(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 1, stored: 1 });
      expect(text.keys).toHaveLength(1);
      expect(file.keys).toHaveLength(2);
      expect(file.keys[1]).toBe(file.keys[0]);
      expect(await added(page, request, before, "file")).toEqual([file.items[0]]);
    });

    test("8b. a text and a Markdown file together, the text's answer is lost after the write: both are said, only the text waits in the box, Save again sends only the text under its key, one of each", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const text = await lose(page, "text", "after", "page");
      const file = await lose(page, "file", "after", "page", { times: 0 });
      await openInbox(page);
      await box(page).fill(TYPED);
      await chooseMarkdown(page);
      await saveButton(page).click();
      await boxSays(page, `${w.unsure} ${w.saved}`);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 1, stored: 1 });
      await expect(box(page)).toHaveValue(TYPED);
      await expect(files(page)).toHaveCount(0);

      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(savedText(TYPED));
      await expect(sheet(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 1, stored: 1 });
      expect(file.keys).toHaveLength(1);
      expect(text.keys).toHaveLength(2);
      expect(text.keys[1]).toBe(text.keys[0]);
      expect(await added(page, request, before, "text")).toEqual([text.items[0]]);
    });

    test("8c. a text and a Markdown file together, both confirmed: one sentence, the box clears and closes, one of each", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      await openInbox(page);
      await box(page).fill(TYPED);
      await chooseMarkdown(page);
      await saveButton(page).click();
      await expect(saidSentence(page)).toHaveText(w.saved);
      await expect(sheet(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 1, stored: 1 });
      await openInbox(page);
      await expect(box(page)).toHaveValue("");
      await expect(files(page)).toHaveCount(0);
      await expect(saveButton(page)).toBeDisabled();
    });

    test("9. a share with a text and a picture, the picture's answer is lost after the write: saved and not known, Try again sends only the picture under its key, one of each", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const text = await lose(page, "text", "after", "page", { times: 0 });
      const picture = await lose(page, "image", "after", "page");
      await share(page, { text: SHARED, files: [PICTURE] });
      await shareSays(page, `${w.saved} ${w.unsure}`, false);
      expect(await gained(page, request, before)).toEqual({ text: 1, image: 1, stored: 1 });
      await expect(again(page)).toHaveText(w.again);
      await expect(again(page)).toBeEnabled();
      // The button is as tall as anything else that is pressed.
      expect((await again(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);

      await again(page).click();
      // The text that was confirmed is still said to be saved, and nothing is left to try.
      await shareSays(page, w.saved, true);
      await expect(again(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ text: 1, image: 1, stored: 1 });
      expect(text.keys).toHaveLength(1);
      expect(picture.keys).toHaveLength(2);
      expect(picture.keys[1]).toBe(picture.keys[0]);
      expect(await added(page, request, before, "image")).toEqual([picture.items[0]]);
    });

    test("10. a share of an address alone, its answer is lost after the write: not known, Try again is held back while it runs, then saved, one entry, the same key", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "link", "after", "page", { hold: true });
      await page.goto(`/share?url=${encodeURIComponent(ADDRESS)}`);
      await shareSays(page, w.unsure, false);
      expect(await gained(page, request, before)).toEqual({ link: 1 });
      await expect(again(page)).toBeEnabled();

      await again(page).click();
      // The save is on its way: the button cannot be pressed a second time.
      await expect(again(page)).toBeDisabled();
      await expect.poll(() => lost.keys.length).toBe(2);
      lost.release();
      // The same save under the same key: the core gives its first answer again, the sentence for a save.
      await shareSays(page, w.saved, true);
      await expect(again(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ link: 1 });
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).toBe(lost.keys[0]);
      // The one entry is the one the core named in the answer that was lost, and the sentence is the one for a save:
      // the sentence for an address that was there already belongs to a new save of it under a new key, which this is not.
      expect(lost.items[0]).toMatch(/^it_/);
      expect(await added(page, request, before, "link")).toEqual([lost.items[0]]);
    });

    test("11. nothing to try again: everything confirmed, a share with nothing in it, and a share that only lost a file on the way", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      await share(page, { text: SHARED, files: [PICTURE] });
      await shareSays(page, w.saved, true);
      await expect(again(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ text: 1, image: 1, stored: 1 });

      await page.goto("/share");
      await shareSays(page, w.nothing, false);
      await expect(again(page)).toHaveCount(0);

      // A file that came with the share and never reached the page is not in hand: there is nothing of it to send again.
      await page.goto(`/share?url=${encodeURIComponent(ADDRESS)}&lost=1`);
      await shareSays(page, `${w.saved} ${w.fileLost}`, false);
      await expect(again(page)).toHaveCount(0);
      expect(await gained(page, request, before)).toEqual({ text: 1, link: 1, image: 1, stored: 1 });
    });

    // Which of the two loses its answer: the first file's save (A) or the second (B).
    for (const [which, skip, firstSentence] of [
      ["A", 0, `${w.unsure} ${w.saved}`],
      ["B", 1, `${w.saved} ${w.unsure}`],
    ] as const) {
      const lostName = which === "A" ? PART_A : PART_B;
      /** The keys on the wire: A's, B's, and again the key of the one that was sent again. The entries: one of each, each with its own id. */
      async function oneOfEach(page: Page, request: APIRequestContext, before: Held, lost: Lost) {
        expect(lost.keys).toHaveLength(3);
        expect(lost.keys[1]).not.toBe(lost.keys[0]);
        expect(lost.keys[2]).toBe(lost.keys[skip]);
        const entries = await addedEntries(page, request, before, "file");
        expect(entries.map((e) => e.title)).toEqual([PART_A, PART_B]);
        expect(entries[0].id).not.toBe(entries[1].id);
        // The one whose answer was lost is the item the core named in that answer.
        expect(entries[skip].id).toBe(lost.items[0]);
        expect(await gained(page, request, before)).toEqual({ file: 2, stored: 1 });
      }

      test(`12${which.toLowerCase()}. the inbox, two files with equal bytes and other names, ${which}'s answer is lost after the write: the other is an entry of its own, only ${which} waits and goes again under its own key, one of each`, async ({ page, request }) => {
        await signIn(page);
        const before = await held(page, request);
        const lost = await lose(page, "file", "after", "page", { skip });
        await openInbox(page);
        await page.getByTestId("inbox-file").setInputFiles([
          { name: PART_A, mimeType: "text/markdown", buffer: Buffer.from(MARKDOWN) },
          { name: PART_B, mimeType: "text/markdown", buffer: Buffer.from(MARKDOWN) },
        ]);
        await expect(files(page)).toHaveCount(2);
        await saveButton(page).click();
        await boxSays(page, firstSentence);
        // Both are in the core, each as its own entry. Only the one that is not confirmed is left in the box.
        expect(await gained(page, request, before)).toEqual({ file: 2, stored: 1 });
        await expect(files(page)).toHaveCount(1);
        await expect(files(page)).toContainText(lostName);

        await saveButton(page).click();
        await expect(saidSentence(page)).toHaveText(w.saved);
        await expect(sheet(page)).toHaveCount(0);
        await oneOfEach(page, request, before, lost);
      });

      test(`13${which.toLowerCase()}. a share with two files of equal bytes and other names, ${which}'s answer is lost after the write: the other is an entry of its own, Try again sends only ${which} under its own key, one of each`, async ({ page, request }) => {
        await signIn(page);
        const before = await held(page, request);
        const lost = await lose(page, "file", "after", "page", { skip });
        await share(page, {
          files: [
            { name: PART_A, markdown: MARKDOWN },
            { name: PART_B, markdown: MARKDOWN },
          ],
        });
        await shareSays(page, firstSentence, false);
        expect(await gained(page, request, before)).toEqual({ file: 2, stored: 1 });
        await expect(again(page)).toBeEnabled();

        await again(page).click();
        await shareSays(page, w.saved, true);
        await expect(again(page)).toHaveCount(0);
        await oneOfEach(page, request, before, lost);
      });
    }
  });
}
