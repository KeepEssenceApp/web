// Rows that have a title and no analysis say in small words when their item could not be read: 「没读出来」 / "Couldn't read".
// An item without a title is named by its kind whether it was read or not (「你存的网页」, core#120), so on these rows the
// name alone no longer tells the two apart. Three places: a card of Today; a row of the deep-read queue (in Notes, and in
// the short list beside Notes on a wide screen); a line of a daily digest (worth a deep dive, and everything else).
//
// The first place was a line of "Handled today". Since web#245 Today has no such group: it is one list of like cards,
// and each card has one mark. A card whose item could not be read says 「没读出来」 in that mark for as long as nobody
// has handled it; once it is marked or in the deep-dive queue, the mark says what was done with it and no longer that it
// could not be read (ruled in web#245), and nothing on Today carries `unreadable-mark`. So the first case below holds
// what is left on Today: the name alone does not tell the two apart and the mark does, before the item is handled.
//
// Today's list carries the item, so its two fields decide (`content_unavailable`, `analysis.unavailable`) and nothing is
// asked of the core. A queue entry and a digest line carry the core's `unreadable` (spec#42): a core older than the field
// sends none, and such a row is drawn as it was before.
//
// Synthetic items only, made by `/__test/unreadable`: with a title and without one, and for each of the two ways an item
// comes out as not read (nothing was fetched; fetched, and the analysis failed three times), beside items that were read.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, digestRows } from "./helpers";

test.skip(!FAKE, "relies on the fake's hooks");

const WORDS = {
  zh: { mark: "没读出来", label: "没能解读", untitled: "你存的网页", known: "知道就行", seen: "看过了", notInterested: "不感兴趣", rest: (n: number) => `其余的 · ${n} 条`, deleted: "这一条已删除", worth: "值得深挖", queued: "在深挖队列里", youMarked: (what: string) => `你标的：${what}` },
  en: { mark: "Couldn’t read", label: "Couldn’t analyse", untitled: "A page you saved", known: "Good to know", seen: "Seen", notInterested: "Not interested", rest: (n: number) => `The rest · ${n}`, deleted: "This item was deleted", worth: "Worth a deep dive", queued: "In the deep-dive queue", youMarked: (what: string) => `You marked it: ${what}` },
};
type Lang = keyof typeof WORDS;
type How = "fetch" | "tries" | "read";

const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const mark = (row: Locator) => row.getByTestId("unreadable-mark");
/** The text of an element as it is laid out, with every run of blanks as one space. */
const textOf = async (el: Locator) => (await el.innerText()).replace(/\s+/g, " ").trim();
const colourOf = (el: Locator) => el.evaluate((n) => getComputedStyle(n).color);
/** One synthetic item in Today, analysed; `title` as the core gives it. Returns its id. */
async function make(request: APIRequestContext, how: How, title: string, worth = false): Promise<string> {
  const res = await request.post("/__test/unreadable", { data: { how, title, worth } });
  expect(res.ok()).toBe(true);
  return (await res.json()).id;
}
/** Today holds nothing but what the case makes; the queue is empty. */
async function emptyToday(request: APIRequestContext) {
  expect((await request.post("/__test/today-list", { data: { analysed: 0, waiting: 0 } })).ok()).toBe(true);
}
/** A core older than `unreadable`: neither a queue entry nor a digest line carries the field. */
async function olderCore(request: APIRequestContext) {
  expect((await request.post("/__test/unreadable-field", { data: { none: true } })).ok()).toBe(true);
}

/**
 * The six samples of a place: four that could not be read (with a title and without, for each of the two ways) and two that
 * were read (with a title and without). The two without a title carry the very same name, read or not.
 */
async function samples(request: APIRequestContext, lang: Lang, worth = false) {
  const w = WORDS[lang];
  const t = (s: string) => (worth ? `${s}（值得深挖的一行）` : s);
  return {
    fetchTitled: await make(request, "fetch", t("合成样本：有标题，什么也没取到"), worth),
    fetchUntitled: await make(request, "fetch", w.untitled, worth),
    // A line worth a deep dive needs an analysis with that verdict: "tries" has none (the fake refuses the pair).
    triesTitled: worth ? "" : await make(request, "tries", "合成样本：有标题，解读三回没成"),
    triesUntitled: worth ? "" : await make(request, "tries", w.untitled),
    readTitled: await make(request, "read", t("合成样本：有标题，读出来了"), worth),
    readUntitled: await make(request, "read", w.untitled, worth),
  };
}
const notRead = (s: Awaited<ReturnType<typeof samples>>) => [s.fetchTitled, s.fetchUntitled, s.triesTitled, s.triesUntitled].filter(Boolean);
const wasRead = (s: Awaited<ReturnType<typeof samples>>) => [s.readTitled, s.readUntitled];

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`rows that say "could not be read" (${lang})`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    test("Today: a card whose item could not be read says so in its mark until it is handled; one that was read does not; no field is asked of the core", async ({ page, request }) => {
      await signIn(page);
      await emptyToday(request);
      const s = await samples(request, lang);
      const headers = await auth(page);
      // Nothing of it was fetched, and its analysis says something. The real core does not make this pair (for such an
      // item it takes only an analysis that says "not read"). In "Handled today" either field alone marked the line. A
      // card has one label, and "couldn't analyse" comes before "analysed" (web#245, c7515332768: either field alone
      // makes it so), so this card says "couldn't analyse". `content_unavailable` counting on its own, with no analysis,
      // is held by e2e/today-unreadable.spec.ts (a card nobody has analysed whose content was not fetched).
      const fetchAnalysed = await make(request, "fetch", "合成样本：什么也没取到，解读却有内容", true);

      const card = (id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
      const said = (id: string) => card(id).getByTestId("mark");
      const order = () => page.locator(".page.today li.today-row").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item));
      const look = async () => {
        await page.goto("/");
        await expect(page.locator(".page.today li.today-row")).toHaveCount(7);
        for (const id of [...notRead(s), fetchAnalysed]) {
          await expect(card(id)).toHaveAttribute("data-mark", "unreadable");
          await expect(said(id)).toHaveText(w.label);
          await expect(said(id)).toBeVisible();
        }
        for (const id of wasRead(s)) {
          await expect(card(id)).toHaveAttribute("data-mark", "good_to_know");
          await expect(said(id)).toHaveText(w.known);
          expect(await textOf(card(id))).not.toContain(w.label);
        }
        // The small mark of the old line is not on Today any more: the card's own mark says it (web#245).
        await expect(page.locator(".page.today").getByTestId("unreadable-mark")).toHaveCount(0);
      };
      await look();
      // The two that have no title carry the same name: only the mark tells the one that was read from the one that was not.
      await expect(card(s.fetchUntitled).locator(".tcard-title")).toHaveText(w.untitled);
      await expect(card(s.readUntitled).locator(".tcard-title")).toHaveText(w.untitled);
      // web#245: "words, not a colour" was held here by the colour of the small mark beside the line's other words. A
      // card's mark is a shape and words now; that the marks are told apart without hue is e2e/web-245.spec.ts, gate 5.
      expect(await fits(page)).toBe(true);
      const before = await order();

      // A core older than the field: this place never asked for it, so the cards are the same.
      await olderCore(request);
      await look();

      // Handled in the three ways there are: seen, not interested, added to the deep-dive queue. Each is a line under
      // "handled" at the foot of the list (web#368) and says what was done with it; that it could not be read is no
      // longer said on Today (ruled in web#245: the old line of "Handled today" said both). The item's page still says it.
      const seen = (id: string, signal = "seen") => request.put(`/v1/items/${id}/signal`, { headers, data: { signal } });
      for (const id of [s.fetchTitled, s.triesTitled, s.readTitled]) expect((await seen(id)).ok()).toBe(true);
      for (const id of [s.fetchUntitled, s.readUntitled]) expect((await seen(id, "not_interested")).ok()).toBe(true);
      expect((await request.put(`/v1/deep-read-queue/${s.triesUntitled}`, { headers })).ok()).toBe(true);
      await page.goto("/");
      await expect(page.locator(".page.today li.today-row[data-handled]")).toHaveCount(6);
      for (const id of [s.fetchTitled, s.triesTitled, s.readTitled]) await expect(said(id)).toHaveText(w.youMarked(w.seen));
      for (const id of [s.fetchUntitled, s.readUntitled]) await expect(said(id)).toHaveText(w.youMarked(w.notInterested));
      await expect(said(s.triesUntitled)).toHaveText(w.youMarked(w.queued));
      // The one nobody handled still says it.
      await expect(page.locator('.page.today li.today-row[data-mark="unreadable"]')).toHaveCount(1);
      await expect(card(fetchAnalysed)).toHaveAttribute("data-mark", "unreadable");
      await expect(page.locator(".page.today").getByTestId("unreadable-mark")).toHaveCount(0);
      // The one card left is first; the six under "handled" are in the order they had.
      expect(await order()).toEqual([fetchAnalysed, ...before.filter((id) => id !== fetchAnalysed)]);
      await page.goto(`/item/${s.triesTitled}`);
      await expect(page.locator("section.read .summary")).toBeVisible();
      await expect(page.locator("section.read dt")).toHaveCount(0);
    });

    // web#286: the queue's entries are cards, and a card's label says how far the deep read got. An entry whose item
    // could not be read (and that has no deep read) says so there, in the label's own words ("没读成" / "Couldn’t be
    // read", user experience's), with the label's colour for a failure; the small words `unreadable-mark` are not on
    // it a second time. The short list beside Notes says the same word in the place of the state.
    test("the deep-read queue: an entry whose item could not be read says so in its label, on the queue's page and in the short list beside the notes", async ({ page, request }) => {
      await signIn(page);
      await emptyToday(request);
      const s = await samples(request, lang);
      const headers = await auth(page);
      for (const id of [...notRead(s), ...wasRead(s)]) expect((await request.put(`/v1/deep-read-queue/${id}`, { headers })).ok()).toBe(true);

      const row = (id: string) => page.locator(`li.queue-item[data-item="${id}"]`);
      const label = (id: string) => row(id).getByTestId("mark");
      const short = (id: string) => page.locator(`[data-testid="queue-summary"] .queue-line[data-item="${id}"]`);
      const wide = (page.viewportSize()?.width ?? 0) >= 1024;
      const [failed, waiting] = lang === "zh" ? ["没读成", "等着读"] : ["Couldn’t be read", "Waiting"];
      await page.goto("/notes/queue");
      await expect(page.locator("li.queue-item")).toHaveCount(6);
      for (const id of notRead(s)) {
        await expect(row(id)).toHaveAttribute("data-state", "failed");
        await expect(label(id)).toHaveText(failed);
        await expect(label(id)).toHaveAttribute("data-tone", "failed");
        await expect(label(id)).toBeVisible();
        await expect(mark(row(id))).toHaveCount(0);
      }
      for (const id of wasRead(s)) {
        await expect(row(id)).toHaveAttribute("data-state", "waiting");
        await expect(label(id)).toHaveText(waiting);
        await expect(mark(row(id))).toHaveCount(0);
      }
      await expect(row(s.triesUntitled).locator(".tcard-title")).toHaveText(w.untitled);
      await expect(row(s.readUntitled).locator(".tcard-title")).toHaveText(w.untitled);
      expect(await fits(page)).toBe(true);
      // The notes' own page has one line that leads to the queue, and no entry of it.
      await page.goto("/notes");
      await expect(page.getByTestId("notes-queue-row")).toBeVisible();
      await expect(page.locator("li.queue-item, .queue-row")).toHaveCount(0);
      if (wide) {
        // Beside Notes with nothing open: the queue in short. One run of small text: the state's word.
        // Since web#285 nothing is open there only for an account with no note: the notes are taken away.
        expect((await request.post("/__test/no-notes")).ok()).toBe(true);
        await page.reload();
        await expect(page.locator('[data-testid="queue-summary"] .queue-line')).toHaveCount(6);
        for (const id of notRead(s)) {
          await expect(mark(short(id))).toHaveCount(0);
          expect(await textOf(short(id).locator("a > span.small"))).toBe(failed);
        }
        for (const id of wasRead(s)) {
          await expect(mark(short(id))).toHaveCount(0);
          expect(await textOf(short(id).locator("a > span.small"))).toBe(waiting);
        }
        await expect(short(s.fetchUntitled).locator("b")).toHaveText(w.untitled);
        await expect(short(s.readUntitled).locator("b")).toHaveText(w.untitled);
      } else {
        await expect(page.getByTestId("queue-summary")).toHaveCount(0);
      }

      // A core older than the field: no entry says it could not be read, and every one is as one that waits.
      await olderCore(request);
      await page.reload();
      if (wide) {
        await expect(page.locator('[data-testid="queue-summary"] .queue-line')).toHaveCount(6);
        await expect(page.getByTestId("unreadable-mark")).toHaveCount(0);
        for (const id of [...notRead(s), ...wasRead(s)]) expect(await textOf(short(id).locator("a > span.small"))).toBe(waiting);
      }
      await page.goto("/notes/queue");
      await expect(page.locator("li.queue-item")).toHaveCount(6);
      await expect(page.getByTestId("unreadable-mark")).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(failed);
      for (const id of [...notRead(s), ...wasRead(s)]) await expect(label(id)).toHaveText(waiting);
    });


    // An entry that has a deep read, of an item that could not be read (the reader went by the address): its label
    // says the deep read is ready, so the small words say the rest, as they did on the queue's rows before web#286.
    test("the deep-read queue: an entry with a deep read of an item that could not be read keeps the small mark, after when it was added on its card and after the state in the short list, drawn like any quiet words", async ({ page, request }) => {
      await signIn(page);
      await emptyToday(request);
      const s = await samples(request, lang);
      const headers = await auth(page);
      for (const id of [s.fetchTitled, s.readTitled]) expect((await request.put(`/v1/deep-read-queue/${id}`, { headers })).ok()).toBe(true);
      // The core's own answer, with a deep read on the entry whose item could not be read.
      await page.route(/\/v1\/deep-read-queue$/, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const answer = await route.fetch();
        const body = await answer.json();
        for (const e of body.entries) if (e.item_id === s.fetchTitled) Object.assign(e, { deep_read: "ready", report: { read: "编的：照地址读到的。", found: "", questions: [], assistant: { id: "as_adu", name: "阿读" } } });
        await route.fulfill({ response: answer, json: body });
      });
      const row = (id: string) => page.locator(`li.queue-item[data-item="${id}"]`);
      const short = (id: string) => page.locator(`[data-testid="queue-summary"] .queue-line[data-item="${id}"]`);
      const ready = lang === "zh" ? "读好了" : "Ready";
      await page.goto("/notes/queue");
      await expect(page.locator("li.queue-item")).toHaveCount(2);
      await expect(row(s.fetchTitled)).toHaveAttribute("data-state", "ready");
      await expect(row(s.fetchTitled).getByTestId("mark")).toHaveText(ready);
      await expect(mark(row(s.fetchTitled))).toHaveCount(1);
      await expect(mark(row(s.fetchTitled))).toHaveText(w.mark);
      await expect(mark(row(s.fetchTitled))).toBeVisible();
      // On the card's last line, after when it was added.
      expect(await row(s.fetchTitled).locator(".tcard-meta").evaluate((p) => [...p.children].map((c) => c.getAttribute("data-testid") ?? c.className))).toEqual(["tcard-when", "tcard-sep", "unreadable-mark"]);
      await expect(mark(row(s.readTitled))).toHaveCount(0);
      // Words, not a colour: the mark is drawn like the quiet words beside it.
      const colour = (el: Locator) => el.evaluate((e) => getComputedStyle(e).color);
      expect(await colour(mark(row(s.fetchTitled)))).toBe(await colour(row(s.fetchTitled).locator(".tcard-when")));
      expect(await fits(page)).toBe(true);
      if ((page.viewportSize()?.width ?? 0) >= 1024) {
        expect((await request.post("/__test/no-notes")).ok()).toBe(true);
        await page.goto("/notes");
        await expect(page.locator('[data-testid="queue-summary"] .queue-line')).toHaveCount(2);
        await expect(mark(short(s.fetchTitled))).toHaveCount(1);
        expect(await textOf(short(s.fetchTitled).locator("a > span.small"))).toBe(`${ready} · ${w.mark}`);
        await expect(mark(short(s.readTitled))).toHaveCount(0);
      }
    });
    test("a daily digest: a line worth a deep dive and a line of the rest say when their item could not be read", async ({ page, request }) => {
      await signIn(page);
      await emptyToday(request);
      const worth = await samples(request, lang, true);
      const rest = await samples(request, lang);
      const headers = await auth(page);
      // Some of the rest were marked by the user: what the line says of that stays, after the mark.
      for (const id of [rest.fetchTitled, rest.readTitled]) expect((await request.put(`/v1/items/${id}/signal`, { headers, data: { signal: "seen" } })).ok()).toBe(true);
      expect((await request.post("/__test/digest-today")).ok()).toBe(true);
      // One of them is deleted afterwards: its line stays, and the core says nothing about reading for a line whose item is gone.
      expect((await request.delete(`/v1/items/${rest.triesTitled}`, { headers })).ok()).toBe(true);

      const card = (id: string) => page.locator(`.card.worth[data-item="${id}"]`);
      const line = (id: string) => page.locator(`[data-part="rest"] .rest-line[data-item="${id}"]`);
      const restStill = [rest.fetchTitled, rest.fetchUntitled, rest.triesUntitled];
      // From 761 px wide the digest is rows (web#350): a row has its item's title, then the mark, then what the user
      // did with the item. (The verdict and the digest's sentence about the item are not in a row.)
      if (digestRows(page)) {
        const row = (id: string) => page.locator(`[data-testid="digest-rows"] [data-item="${id}"]`);
        const inRow = (id: string) => row(id).evaluate((el) => [...el.children].map((c) => c.getAttribute("data-testid") ?? c.className));
        const openRows = async () => {
          await page.goto("/digest");
          await expect(page.locator('[data-part="worth"] a.drow')).toHaveCount(4);
          await expect(page.locator('[data-part="rest"] .drow')).toHaveCount(6);
          await expect(row(rest.triesTitled)).toContainText(w.deleted);
        };
        await openRows();
        for (const id of notRead(worth)) {
          await expect(mark(row(id))).toBeVisible();
          // The title, the mark, and at the row's end the site the item came from (ticket 904). That an item could
          // not be read is not something done with it: the site does not give way to it (user experience, c8240452883).
          expect(await inRow(id)).toEqual(["drow-title", "unreadable-mark", "row-site"]);
        }
        for (const id of wasRead(worth)) expect(await inRow(id)).toEqual(["drow-title", "row-site"]);
        await expect(row(worth.fetchUntitled).locator(".drow-title")).toHaveText(w.untitled);
        await expect(row(worth.readUntitled).locator(".drow-title")).toHaveText(w.untitled);
        for (const id of restStill) {
          await expect(mark(row(id))).toHaveText(w.mark);
          await expect(mark(row(id))).toBeVisible();
          expect((await inRow(id)).slice(0, 2)).toEqual(["drow-title", "unreadable-mark"]);
        }
        expect(await inRow(rest.fetchTitled)).toEqual(["drow-title", "unreadable-mark", "rest-state"]);
        for (const id of [...wasRead(rest), rest.triesTitled]) {
          await expect(mark(row(id))).toHaveCount(0);
          expect(await textOf(row(id))).not.toContain(w.mark);
        }
        await expect(row(rest.triesUntitled).locator(".drow-title")).toHaveText(w.untitled);
        expect(await colourOf(mark(row(rest.fetchTitled)))).toBe(await colourOf(row(rest.fetchTitled).getByTestId("rest-state")));
        expect(await fits(page)).toBe(true);
        // A core older than the field: no row is marked.
        await olderCore(request);
        await openRows();
        await expect(page.getByTestId("unreadable-mark")).toHaveCount(0);
        expect(await inRow(rest.fetchTitled)).toEqual(["drow-title", "rest-state"]);
        // Nothing was done with this one: its row ends with its site.
        expect(await inRow(rest.fetchUntitled)).toEqual(["drow-title", "row-site"]);
        return;
      }
      const open = async () => {
        await page.goto("/digest");
        await expect(page.locator(".card.worth")).toHaveCount(4);
        // The rest is open on a phone, under its heading (ticket 904).
        await expect(page.locator('[data-part="rest"] h3')).toHaveText(w.rest(6));
        await expect(line(rest.triesTitled)).toContainText(w.deleted);
      };
      await open();
      // Worth a deep dive: the small line over the title has the site the item came from (where the verdict stood
      // until ticket 904: the card is under "Worth a deep dive" already), and the mark after it.
      for (const id of notRead(worth)) {
        await expect(mark(card(id))).toHaveCount(1);
        await expect(mark(card(id))).toBeVisible();
        expect(await textOf(card(id).locator("p.quiet.small").first())).toMatch(new RegExp(`^[a-z0-9.-]+\\.[a-z]+ · ${w.mark}$`));
      }
      for (const id of wasRead(worth)) {
        await expect(mark(card(id))).toHaveCount(0);
        expect(await textOf(card(id).locator("p.quiet.small").first())).toMatch(/^[a-z0-9.-]+\.[a-z]+$/);
      }
      await expect(card(worth.fetchUntitled).locator("h3")).toHaveText(w.untitled);
      await expect(card(worth.readUntitled).locator("h3")).toHaveText(w.untitled);
      // The rest: after the title, before what the user did with the item.
      for (const id of restStill) {
        await expect(mark(line(id))).toHaveCount(1);
        await expect(mark(line(id))).toHaveText(w.mark);
        await expect(mark(line(id))).toBeVisible();
        // The line's words are in its row, which opens the item (ticket 904).
        expect(await line(id).evaluate((li) => [...li.querySelector(".rest-row")!.children].slice(0, 2).map((c) => c.getAttribute("data-testid") ?? c.getAttribute("class")))).toEqual(["rest-title", "unreadable-mark"]);
      }
      expect(await line(rest.fetchTitled).evaluate((li) => [...li.querySelector(".rest-row")!.children].slice(0, 3).map((c) => c.getAttribute("data-testid") ?? c.getAttribute("class")))).toEqual(["rest-title", "unreadable-mark", "rest-state"]);
      // After the row, the way to take the mark back.
      // (A marked row is one whose title has the room first, in either language: ticket 913 for English, ticket 985
      // for Chinese. A second class, the same row.)
      expect(await line(rest.fetchTitled).evaluate((li) => [...li.children].map((c) => c.getAttribute("class")))).toEqual(["rest-row title-first", "link rest-undo"]);
      for (const id of [...wasRead(rest), rest.triesTitled]) {
        await expect(mark(line(id))).toHaveCount(0);
        expect(await textOf(line(id))).not.toContain(w.mark);
      }
      await expect(line(rest.triesUntitled).locator(".rest-title")).toHaveText(w.untitled);
      await expect(line(rest.readUntitled).locator(".rest-title")).toHaveText(w.untitled);
      expect(await colourOf(mark(line(rest.fetchTitled)))).toBe(await colourOf(line(rest.fetchTitled).getByTestId("rest-state")));
      expect(await fits(page)).toBe(true);

      // A core older than the field: no line is marked, and cards and lines are as they were before.
      await olderCore(request);
      await open();
      await expect(page.getByTestId("unreadable-mark")).toHaveCount(0);
      await expect(page.locator("article[data-day]")).not.toContainText(w.mark);
      for (const id of [...notRead(worth), ...wasRead(worth)]) expect(await textOf(card(id).locator("p.quiet.small").first())).toMatch(/^[a-z0-9.-]+\.[a-z]+$/);
      expect(await line(rest.fetchTitled).evaluate((li) => [...li.querySelector(".rest-row")!.children].slice(0, 2).map((c) => c.getAttribute("data-testid") ?? c.getAttribute("class")))).toEqual(["rest-title", "rest-state"]);
      expect(await line(rest.fetchUntitled).evaluate((li) => [...li.querySelector(".rest-row")!.children].map((c) => c.getAttribute("data-testid") ?? c.getAttribute("class")).filter((n) => n !== "row-site" && n !== "icon"))).toEqual(["rest-title"]);
    });
  });
}
