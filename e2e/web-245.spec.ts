// Since web#368 what the user dealt with (seen, not interested, in the deep-dive queue) is not a card among the others:
// it is a short line under "handled" at the foot of the list (`e2e/web-368.spec.ts`). The cards here are those not dealt
// with; a card just marked stays a card, fainter, for as long as the sentence about it stands.
// web#245: Today is one list. Every item of today is a card of the same size, newest saved first, whatever was done
// with it; nothing is grouped, nothing is folded away, and the three actions are on the item's own page.
// A card (four blocks since web#281, which goes before the layout of c7515332768): the title, one line; what it is about,
// two lines high; and the last line, the time of saving and the site at the left and at the right one label (received,
// analysing, couldn't analyse, the verdict alone when the analysis has one and "analysed" when it has none (user
// experience on web#249), or how the user handled it). Five labels have a colour, an icon and a faint fill.
// The look, the words and the gates are KE v2 用户体验's (web#245, 2026-12-08, as re-set that evening in c7515332768,
// which goes before the earlier comments); which field each part reads is KE v2 cto's (same comment). "Analysing" is
// the item's own `working` (core#129), which the fake core gives and `/__test/item-working` sets. The gates are named
// in the titles below.
// Gate 9 (the pictures, and a walk on a test phone after it is live) is not a case.
// Synthetic data only: the fake core's `/__test/today-items` makes the list, a save "from elsewhere" is a POST made with
// the page's own credential, and `/__test/analyse` does what an assistant does.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, cameIn, credentialOf, reset, signIn, swipe } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items and analyse hooks");

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
type Lang = "zh" | "en";
type Seed = Record<string, unknown> & { id: string };

const WORDS = {
  zh: {
    head: (n: number) => `新的在前 · 还有 ${n} 条`, youMarked: (what: string) => `你标的：${what}`,
    mark: { received: "已收到", working: "解读中", analysed: "已解读", unreadable: "没能解读", worth_deep_dive: "值得深挖", good_to_know: "知道就行", skippable: "可以略过", seen: "看过了", not_interested: "不感兴趣", queued: "在深挖队列里" },
    untitled: { link: "你存的网页", text: "你存的文字", image: "你存的图片", file: "你存的文件" },
    about: { received: "已收到，正在处理。", working: "已收到，正在解读。", unreadable: "没读出来。点开看看存下了什么。" },
    video: "正在读视频里的话，读好了会接着解读。",
    justNow: "刚刚", minutes: (n: number) => `${n} 分钟前`, today: /^今天 \d\d:\d\d$/, yesterday: /^昨天 \d\d:\d\d$/, date: /^\d{1,2}月\d{1,2}日$/, dateYear: /^\d{4}年\d{1,2}月\d{1,2}日$/,
    daysLeft: (n: number) => `还剩 ${n} 天`, lastDay: "今天到期",
    allDone: "都清空了。", notInterested: "标了不感兴趣。", queued: "已加入深挖队列。", restore: "挽回", seenButton: "看过了",
  },
  en: {
    head: (n: number) => `Newest first · ${n} left`, youMarked: (what: string) => `You marked it: ${what}`,
    mark: { received: "Received", working: "Analysing", analysed: "Analysed", unreadable: "Couldn't analyse", worth_deep_dive: "Worth a deep dive", good_to_know: "Good to know", skippable: "Skippable", seen: "Seen", not_interested: "Not interested", queued: "In the deep-dive queue" },
    untitled: { link: "A page you saved", text: "Text you saved", image: "An image you saved", file: "A file you saved" },
    about: { received: "Received. Working on it.", working: "Received. Reading it now.", unreadable: "Couldn’t read this one. Open it to see what was kept." },
    video: "Reading what is said in the video. The analysis follows when it is done.",
    justNow: "just now", minutes: (n: number) => `${n} min ago`, today: /^Today \d\d:\d\d$/, yesterday: /^Yesterday \d\d:\d\d$/, date: /^\d{1,2} [A-Z][a-z]{2}$/, dateYear: /^\d{1,2} [A-Z][a-z]{2} \d{4}$/,
    daysLeft: (n: number) => `${n} day${n === 1 ? "" : "s"} left`, lastDay: "Ends today",
    allDone: "All clear.", notInterested: "Marked not interested.", queued: "Added to the deep-dive queue.", restore: "Restore", seenButton: "Seen",
  },
} as const;
/** What the list must not say (gate 8), with the names of the fake's three assistants. */
const NOT_SAID = /分派|初筛|triage|dispatch|内置助手|阿读|阿深|Built-in assistant/i;

/** One of each: every label, every kind of line 3, a title that only stands in for one, long titles in both scripts. */
const mixed = (lang: Lang): Seed[] => [
  { id: "m_new", title: lang === "zh" ? "为什么越来越多的小团队不再开周会" : "Why more small teams have stopped holding a weekly meeting", url: "https://longform.example/essays/no-weekly-meetings", age_ms: 2 * MIN, stage: "saved" },
  { id: "m_wait", title: lang === "zh" ? "一台旧平板改成墨水屏终端的全过程，附接线图和踩过的坑，还有一份很长很长的清单" : "Turning an old tablet into an e-ink terminal, with the wiring diagram and every mistake made on the way", url: "https://makerlog.example/posts/eink-terminal-build", age_ms: 80 * MIN },
  { id: "m_work", title: lang === "zh" ? "正有人在读的一条" : "The one being read right now", url: "https://slow.example/long-read", age_ms: 100 * MIN, working: true },
  { id: "m_video", title: "video.example", url: "https://video.example/watch?v=8fK2mQx71&t=42s", age_ms: 3 * HOUR, video_state: "reading" },
  { id: "m_text", kind: "text", title: lang === "zh" ? "下周跟物业确认：车位续租要在 15 号之前交表" : "Ask the building manager next week about the parking form", age_ms: 5 * HOUR },
  { id: "m_miss", title: "members.example", url: "https://members.example/article/2291", age_ms: 7 * HOUR, content_unavailable: true, analysis: { unavailable: true } },
  { id: "m_image", kind: "image", title: lang === "zh" ? "图片" : "Image", age_ms: 9 * HOUR },
  { id: "m_file", kind: "file", title: lang === "zh" ? "文件" : "File", age_ms: 10 * HOUR },
  { id: "m_worth", title: "Three ways to run a large model locally 本地跑大模型的三种省内存办法", url: "https://devnotes.example/llm-memory", age_ms: 26 * HOUR, analysis: { verdict: "worth_deep_dive", summary: "比较了三种做法各省多少内存、慢多少，附可照抄的参数。Compares three ways, with settings to copy." } },
  { id: "m_know", title: "某手机系统下个月的更新里有什么", url: "https://technews.example/os-update", age_ms: 34 * HOUR, analysis: { verdict: "good_to_know", summary: "主要是界面小改动和两处隐私开关。" } },
  { id: "m_seen", title: "周末徒步路线：海边那一段怎么走", url: "https://trails.example/coast", age_ms: 3 * DAY, signal: "seen", analysis: { verdict: "good_to_know", summary: "全程 11 公里，中段没有补水点。" } },
  { id: "m_skip", title: "十个你可能不知道的键盘快捷键", url: "https://tips.example/shortcuts", age_ms: 4 * DAY, analysis: { verdict: "skippable", summary: "常见的十条，没有新东西。" } },
  { id: "m_queue", title: "一个人维护开源项目十年的复盘", url: "https://blog.example/ten-years", age_ms: 5 * DAY, queued: true, analysis: { verdict: "worth_deep_dive", summary: "讲了三次差点放弃的原因。" } },
  { id: "m_no", title: "从来没人看的周报，后来怎么改的", url: "https://work.example/weekly", age_ms: 6 * DAY, signal: "not_interested", analysis: { verdict: "skippable", summary: "把周报改成三行。" } },
  { id: "m_two", title: "租房合同里最容易漏看的五条", url: "https://renting.example/guide/contract-checklist", age_ms: 28 * DAY },
  { id: "m_last", title: "明天就到期的一条", url: "https://last.example/one", age_ms: 30 * DAY },
  { id: "m_held", title: "队列压着的一条", url: "https://held.example/one", age_ms: 31 * DAY, queued: true, analysis: { verdict: "worth_deep_dive", summary: "队列压着它不收。" } },
];
const MIXED_MARKS: Record<string, keyof (typeof WORDS)["zh"]["mark"]> = {
  m_new: "received", m_wait: "received", m_work: "working", m_video: "received", m_text: "received", m_miss: "unreadable", m_image: "received", m_file: "received", m_worth: "worth_deep_dive", m_know: "good_to_know",
  m_seen: "seen", m_skip: "skippable", m_queue: "queued", m_no: "not_interested", m_two: "received", m_last: "received", m_held: "queued",
};
/** Gate 1: thirty items and no analysis at all; among them links without a title, pages nothing was fetched of, text, images, files. */
const noneAnalysed = (): Seed[] =>
  Array.from({ length: 30 }, (_, n) => {
    const id = `n_${String(n).padStart(2, "0")}`, age_ms = n === 0 ? 3 * MIN : (n * 47 + 20) * MIN, k = n % 6;
    if (k === 1) return { id, title: `site${n}.example`, url: `https://site${n}.example/watch?v=${n}8fK2mQx71&t=42s`, age_ms };
    if (k === 2) return { id, kind: "text", title: `记一下第 ${n} 件事：周五之前把表交上去`, age_ms };
    if (k === 3) return { id, title: `members${n}.example`, url: `https://members${n}.example/article/${2291 + n}`, age_ms, content_unavailable: true };
    if (k === 4) return { id, kind: "image", title: "图片", age_ms };
    if (k === 5) return { id, kind: "file", title: "文件", age_ms };
    return { id, title: `还没人读的第 ${n + 1} 篇：标题有时候很长很长，一行放不下就省略`, url: `https://read${n}.example/posts/${n}`, age_ms, ...(n === 0 ? { stage: "saved" } : {}) };
  });

async function seed(request: APIRequestContext, lang: Lang, items: Seed[]) {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
}
const list = (page: Page) => page.locator('.page.today [data-part="list"]');
/** The cards: what was not dealt with (and, for a moment, the one just marked). */
const cards = (page: Page) => list(page).locator("ul.today-list > li.today-row");
/** What was dealt with: one line each under "handled" (web#368). */
const handledLines = (page: Page) => list(page).locator(".tfold-list > li.today-row");
const IS_HANDLED = (id: string) => ["seen", "not_interested", "queued"].includes(MIXED_MARKS[id]);
/** Of the seventeen of `mixed`, thirteen are cards and four are under "handled". */
const MIXED_CARDS = 13;
const card = (page: Page, id: string) => list(page).locator(`li.today-row[data-item="${id}"]`);
const ids = (page: Page) => cards(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item));
/** The card's three lines of words, by the numbers the cases have always called them: 1 the title; 2 the time and the site (the last line, the label beside it); 3 what it is about (between the two). */
const LINES = { 1: ".tcard-title", 2: ".tcard-meta", 3: ".tcard-about" } as const;
/** How high every card is, whatever its state (web#281: 118; web#427: 126, with 16 above and below its words where 12 were). */
const CARD_HEIGHT = 126;
const line = (c: Locator, n: 1 | 2 | 3) => c.locator(LINES[n]);
const NOT_ANALYSED = (id: string) => MIXED_MARKS[id] === "received" || MIXED_MARKS[id] === "working";
const markOf = (c: Locator) => c.getByTestId("mark");
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
async function saveElsewhere(page: Page, request: APIRequestContext, title: string) {
  const headers = { ...(await auth(page)), "Idempotency-Key": `web-245-${Date.now()}-${Math.random()}` };
  const saved = await request.post("/v1/items", { headers, data: { kind: "link", url: `https://example.org/web-245/${encodeURIComponent(title)}`, title } });
  expect(saved.ok()).toBe(true);
  return (await saved.json()).item_id as string;
}
/** The page goes behind another app and comes back, as the browser tells it. */
async function comeBack(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  }
}
/** A mark a reload of the page would wipe. */
const stamp = (page: Page) => page.evaluate(() => ((window as unknown as { web245: boolean }).web245 = true));
const stamped = (page: Page) => page.evaluate(() => (window as unknown as { web245?: boolean }).web245 === true);
/** The heights of every card, as the browser lays them out. */
const heights = (page: Page) => cards(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
/**
 * How many cards stand whole on a phone's first screen: below the top, above what lies over the foot of the page.
 * Since web#283 that is the one floating row (the entries and the round button that saves); the bar the two ways to
 * save were on is gone from a phone.
 */
const wholeOnScreen = (page: Page) =>
  page.evaluate(() => {
    const limit = Math.min(innerHeight, document.querySelector("nav.nav")!.getBoundingClientRect().top);
    return [...document.querySelectorAll('.page.today [data-part="list"] ul.today-list > li.today-row')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= limit;
    }).length;
  });
const closeInstallCard = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.closed", "1"));

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`web#245 (${lang})`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test("gates 3 and 5: one of every label: each card is its three lines with words in each, all the same height, each label its words at the right end of line 1 and never cut, and the line above says how many", async ({ page, request }) => {
      const items = mixed(lang);
      await seed(request, lang, items);
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(MIXED_CARDS);
      await expect(handledLines(page)).toHaveCount(items.length - MIXED_CARDS);
      await expect(page.getByTestId("today-list-head")).toHaveText(w.head(MIXED_CARDS));
      // With motion on a row is still on its way up when it is first there, and a height measured then is off by a
      // hair (40.00001525878906 for 40, web#407): measure the rows where they stand.
      await cameIn(page);
      // Gate 3: one height, to the pixel, whatever the mark, the script and the length of the title.
      const hs = await heights(page);
      expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
      // web#281: that height is the drawings', in every state.
      expect(Math.abs(hs[0] - CARD_HEIGHT)).toBeLessThanOrEqual(1);
      // Gate 7: a finger has at least 44 px of it.
      expect(Math.min(...hs)).toBeGreaterThanOrEqual(44);
      for (const it of items) {
        const c = card(page, it.id);
        await expect(c).toHaveAttribute("data-mark", MIXED_MARKS[it.id]);
        // Dealt with: a line under "handled" that says how, and not a card (web#368).
        if (IS_HANDLED(it.id)) {
          await expect(markOf(c)).toHaveText(w.youMarked(w.mark[MIXED_MARKS[it.id]]));
          await expect(c.locator("a.tcard")).toHaveCount(0);
          continue;
        }
        await expect(markOf(c)).toHaveText(w.mark[MIXED_MARKS[it.id]]);
        // Each of the three lines says something.
        for (const n of [1, 2, 3] as const) await expect(line(c, n)).not.toHaveText(/^\s*$/);
        const laid = await c.evaluate((el) => {
          const q = (sel: string) => el.querySelector(sel) as HTMLElement;
          const title = q(".tcard-title"), label = q(".tlabel"), meta = q(".tcard-meta"), about = q(".tcard-about"), link = q("a.tcard");
          const r = (n: Element) => n.getBoundingClientRect();
          return {
            titleOneLine: getComputedStyle(title).whiteSpace === "nowrap" && r(title).height <= 26,
            metaOneLine: getComputedStyle(meta).whiteSpace === "nowrap" && r(meta).height <= 22,
            // Line 3 keeps two lines' height whether it fills them or not, and shows no third.
            aboutHeight: r(about).height, aboutLine: parseFloat(getComputedStyle(about).lineHeight),
            // The label is whole, inside the card, at the right end of the last line, level with the time and the site.
            labelWhole: label.scrollWidth <= label.clientWidth && r(label).right <= r(link).right - 8 && r(label).left >= r(meta).right && r(label).bottom <= r(link).bottom - 4,
            labelOnLastLine: Math.abs((r(label).top + r(label).bottom) / 2 - (r(meta).top + r(meta).bottom) / 2) <= 1,
            // The four blocks, from the top: the title, what it is about, then the time and the site.
            order: r(title).bottom <= r(about).top + 1 && r(about).bottom <= r(meta).top + 1,
            // Nothing on the card is pressed but the card.
            nothingElse: el.querySelectorAll("button, a").length === 1,
          };
        });
        expect(laid, it.id).toMatchObject({ titleOneLine: true, metaOneLine: true, labelWhole: true, labelOnLastLine: true, order: true, nothingElse: true });
        expect(laid.aboutHeight, it.id).toBe(2 * laid.aboutLine);
      }
      // The long titles are cut, not wrapped: the title gives way to the label.
      expect(await card(page, "m_wait").locator(".tcard-title").evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis")).toBe(true);
      // The old page is gone: no groups, no large card, no button on a card. The one thing to press beside the cards
      // is the line that holds what was dealt with (web#368).
      await expect(page.locator(".page.today .card.analysis, .page.today li.waiting, .page.today details, .page.today [data-part='waiting'], .page.today [data-part='handled'], .page.today [data-part='unreadable']")).toHaveCount(0);
      await expect(list(page).locator("ul.today-list button")).toHaveCount(0);
      await expect(list(page).locator("button")).toHaveCount(1);
      // Nothing runs off the page to the side.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });

    test("the three lines: a title that only stands in for one is said as a notification says it, and is the address on a link that waits or could not be read; line 2 is the site (or the days left) and when, the time alone for an item without a site; line 3 is the summary, or the sentence of a card labelled received, analysing or couldn't analyse", async ({ page, request }) => {
      await seed(request, lang, mixed(lang));
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(MIXED_CARDS);
      // Line 1.
      // A link with no title of its own that waits or could not be read: its address, no scheme, cut on one line.
      await expect(card(page, "m_video").locator(".tcard-title")).toHaveText("video.example/watch?v=8fK2mQx71&t=42s");
      await expect(card(page, "m_miss").locator(".tcard-title")).toHaveText("members.example/article/2291");
      await expect(card(page, "m_miss").locator(".tcard-title")).toHaveAttribute("data-title", "address");
      expect(await card(page, "m_miss").locator(".tcard-title").evaluate((el) => getComputedStyle(el).whiteSpace === "nowrap" && getComputedStyle(el).textOverflow === "ellipsis")).toBe(true);
      await expect(card(page, "m_image").locator(".tcard-title")).toHaveText(w.untitled.image);
      await expect(card(page, "m_file").locator(".tcard-title")).toHaveText(w.untitled.file);
      await expect(card(page, "m_know").locator(".tcard-title")).toHaveText("某手机系统下个月的更新里有什么");
      // Line 3.
      await expect(line(card(page, "m_know"), 3)).toHaveText("主要是界面小改动和两处隐私开关。");
      // Received, analysing, couldn't analyse: one sentence each, whatever the kind (web#281). The video being read
      // keeps the core's own sentence.
      for (const id of ["m_new", "m_text", "m_image", "m_file"]) await expect(line(card(page, id), 3)).toHaveText(w.about.received);
      await expect(line(card(page, "m_work"), 3)).toHaveText(w.about.working);
      await expect(line(card(page, "m_video"), 3)).toHaveText(w.video);
      await expect(line(card(page, "m_miss"), 3)).toHaveText(w.about.unreadable);
      // What was dealt with is a line under "handled": its title, and no summary (web#368).
      await expect(card(page, "m_seen").locator(".tdone-title")).toHaveText("周末徒步路线：海边那一段怎么走");
      await expect(card(page, "m_seen").locator(".tcard-about")).toHaveCount(0);
      // Line 2: the time, then the site (web#281). Text, images and files have no site: the time alone, with no dot after it.
      await expect(card(page, "m_new").locator(".tcard-where")).toHaveText("longform.example");
      await expect(line(card(page, "m_new"), 2)).toHaveText(`${w.minutes(2)}·longform.example`);
      for (const id of ["m_text", "m_image", "m_file"]) {
        await expect(card(page, id).locator(".tcard-where")).toHaveCount(0);
        await expect(line(card(page, id), 2)).toHaveText(await card(page, id).locator(".tcard-when").innerText());
      }
      // Fewer than three days left: the days stand in the site's place; on the last day, "ends today".
      await expect(card(page, "m_two").locator(".tcard-where")).toHaveText(w.daysLeft(2));
      await expect(card(page, "m_last").locator(".tcard-where")).toHaveText(w.lastDay);
      // In the deep-dive queue with no days left (web#82): it is under "handled", where no line says days or a site.
      await expect(card(page, "m_held").locator(".tcard-where")).toHaveCount(0);
      await expect(card(page, "m_worth").locator(".tcard-where")).toHaveText("devnotes.example");
      // When: minutes within the hour; the date for what is days old. "Today" and "yesterday" depend on the hour the
      // case runs at, so those two cards are held to one of the two forms; `tests/today-list.test.ts` has the exact turns.
      await expect(card(page, "m_new").locator(".tcard-when")).toHaveText(w.minutes(2));
      for (const id of ["m_wait", "m_video", "m_text"]) expect(await card(page, id).locator(".tcard-when").innerText()).toMatch(new RegExp(`${w.today.source}|${w.yesterday.source}`));
      for (const id of ["m_skip", "m_two"]) {
        const when = await card(page, id).locator(".tcard-when").innerText();
        expect(w.date.test(when) || w.dateYear.test(when), `${id}: ${when}`).toBe(true);
      }
    });

    test("gate 8: the line above the list and the cards say neither 分派 nor 初筛 nor an assistant's name", async ({ page, request }) => {
      await seed(request, lang, [...mixed(lang), ...noneAnalysed()]);
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(MIXED_CARDS + 30);
      const said = await list(page).innerText();
      expect(said).not.toMatch(NOT_SAID);
      // The names are the fake's, and the page does know them: the status line above may say one (not in this gate).
      expect((await page.request.get("/v1/assistants", { headers: await auth(page) }).then((r) => r.text()))).toMatch(/内置助手/);
    });

    test("gate 1: thirty items and not one analysed: every card has its three lines, none is empty, none is larger, every label says received or couldn't analyse, and line 3 is the sentence of that label", async ({ page, request }) => {
      const items = noneAnalysed();
      await seed(request, lang, items);
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(30);
      await expect(page.getByTestId("today-list-head")).toHaveText(w.head(30));
      // The heights are measured where the rows stand, not on their way up (web#407).
      await cameIn(page);
      const lines = await cards(page).evaluateAll((els, sels) => els.map((el) => sels.map((sel) => (el.querySelector(sel) as HTMLElement).innerText.trim())), Object.values(LINES));
      for (const [n, three] of lines.entries()) for (const text of three) expect(text, `card ${n}`).not.toBe("");
      const hs = await heights(page);
      expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
      // The first is the one saved last. The pages nothing was fetched of say so; the rest are "received", every one:
      // nobody holds any of them, so not one says "analysing" and nothing on the page moves.
      expect(await ids(page)).toEqual(items.map((i) => i.id));
      await expect(card(page, "n_00")).toHaveAttribute("data-mark", "received");
      await expect(list(page).locator('li[data-mark="unreadable"]')).toHaveCount(5);
      await expect(list(page).locator('li[data-mark="received"]')).toHaveCount(25);
      await expect(list(page).locator('li[data-mark="working"], .tlabel-run')).toHaveCount(0);
      // Line 3 goes by the label (web#281): the same sentence on every "received" card, another on every "couldn't
      // analyse" one. The ten links without a title are told apart by their addresses on line 1.
      await expect(list(page).locator('li[data-mark="received"] .tcard-about')).toHaveText(Array(25).fill(w.about.received));
      await expect(list(page).locator('li[data-mark="unreadable"] .tcard-about')).toHaveText(Array(5).fill(w.about.unreadable));
      await expect(list(page).locator(".tcard-title", { hasText: new RegExp(`^${w.untitled.link}$`) })).toHaveCount(0);
      const addresses = await list(page).locator('.tcard-title[data-title="address"]').allInnerTexts();
      expect(addresses).toHaveLength(10);
      expect(new Set(addresses).size).toBe(10);
      for (const a of addresses) expect(a).toMatch(/^(site|members)\d+\.example\//);
    });

    test("gate 4: an analysis lands and a card is marked: each card changes its label where it stands, the order is the same, and the page was not loaded again", async ({ page, request }) => {
      await page.clock.install();
      const items = mixed(lang);
      await seed(request, lang, items);
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(MIXED_CARDS);
      const before = await ids(page);
      expect(before).toEqual(items.map((i) => i.id).filter((id) => !IS_HANDLED(id)));
      await stamp(page);
      // An assistant hands in the analysis of an item in the middle of the list; the page's own quiet ask finds it.
      expect((await request.post("/__test/analyse", { data: { item_id: "m_text" } })).ok()).toBe(true);
      await page.clock.fastForward(16_000);
      await expect(card(page, "m_text")).toHaveAttribute("data-mark", "good_to_know");
      await expect(markOf(card(page, "m_text"))).toHaveText(w.mark.good_to_know);
      await expect(line(card(page, "m_text"), 3)).toHaveText("这是一份刚交回的解读，内容是编的。");
      expect(await ids(page)).toEqual(before);
      // The same when the mark is the user's, set from another device.
      const headers = await auth(page);
      expect((await request.put("/v1/items/m_know/signal", { headers, data: { signal: "seen" } })).ok()).toBe(true);
      await page.clock.fastForward(16_000);
      // Marked elsewhere, no sentence about it stands here: it is under "handled" (web#368), and no other card moved.
      await expect(card(page, "m_know")).toHaveAttribute("data-mark", "seen");
      await expect(handledLines(page)).toHaveCount(items.length - MIXED_CARDS + 1);
      expect(await ids(page)).toEqual(before.filter((id) => id !== "m_know"));
      await expect(page.getByTestId("today-list-head")).toHaveText(w.head(MIXED_CARDS - 1));
      expect(await stamped(page)).toBe(true);
    });

    test("gate 6: Today is open, an item is saved from elsewhere, the page comes back to the front: it is the first card and says “received”; taken up for reading, it says “analysing” in the same place; and the page was not loaded again", async ({ page, request }) => {
      await page.clock.install();
      await seed(request, lang, mixed(lang).filter((i) => !NOT_ANALYSED(i.id)));
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(4);
      await page.waitForLoadState("networkidle");
      await stamp(page);
      const title = lang === "zh" ? "刚从别处存进来的一条" : "The one just saved from elsewhere";
      const id = await saveElsewhere(page, request, title);
      await comeBack(page);
      await expect(cards(page)).toHaveCount(5);
      expect((await ids(page))[0]).toBe(id);
      await expect(card(page, id).locator(".tcard-title")).toHaveText(title);
      await expect(markOf(card(page, id))).toHaveText(w.mark.received);
      await expect(card(page, id).locator(".tlabel-run")).toHaveCount(0);
      await expect(card(page, id).locator(".tcard-when")).toHaveText(w.justNow);
      await expect(page.getByTestId("today-list-head")).toHaveText(w.head(5));
      // Ten minutes on nobody has taken it: still "received". Time alone never makes it "analysing".
      await page.clock.fastForward(10 * MIN + 30_000);
      await expect(markOf(card(page, id))).toHaveText(w.mark.received);
      await expect(card(page, id).locator(".tcard-when")).toHaveText(w.minutes(10));
      // It is taken up for reading: the page's own quiet ask finds that, and the label says so with its moving mark.
      expect((await request.post("/__test/item-working", { data: { id, working: true } })).ok()).toBe(true);
      await page.clock.fastForward(16_000);
      await expect(card(page, id)).toHaveAttribute("data-mark", "working");
      await expect(markOf(card(page, id))).toHaveText(w.mark.working);
      await expect(card(page, id).locator(".tlabel-run")).toHaveCount(1);
      // Let go of without an analysis: "received" again.
      expect((await request.post("/__test/item-working", { data: { id, working: false } })).ok()).toBe(true);
      await page.clock.fastForward(16_000);
      await expect(markOf(card(page, id))).toHaveText(w.mark.received);
      // Taken again and the analysis handed in: "analysed", with its verdict.
      expect((await request.post("/__test/item-working", { data: { id, working: true } })).ok()).toBe(true);
      expect((await request.post("/__test/analyse", { data: { item_id: id } })).ok()).toBe(true);
      await page.clock.fastForward(16_000);
      await expect(markOf(card(page, id))).toHaveText(w.mark.good_to_know);
      await expect(card(page, id).locator(".tlabel-run")).toHaveCount(0);
      expect((await ids(page))[0]).toBe(id);
      expect(await stamped(page)).toBe(true);
    });

    test("only handled items are left: the place of the cards says the day is done, and they are under the line below it, fainter", async ({ page, request }) => {
      await seed(request, lang, mixed(lang).filter((i) => ["seen", "not_interested", "queued"].includes(MIXED_MARKS[i.id])));
      await closeInstallCard(page);
      await signIn(page);
      await expect(handledLines(page)).toHaveCount(4);
      await expect(cards(page)).toHaveCount(0);
      await expect(page.getByTestId("today-caught-up").locator("h2")).toHaveText(w.allDone);
      await expect(page.getByTestId("today-list-head")).toHaveCount(0);
      await expect(list(page).locator("li.today-row[data-handled]")).toHaveCount(4);
      // From 1024 px the line is open by itself when the day is done (web#368); on a phone it is pressed.
      const line = page.getByTestId("today-handled").locator("button");
      if ((await line.getAttribute("aria-expanded")) === "false") await line.click();
      await expect(card(page, "m_seen")).toBeVisible();
      // Fainter is a grey, not opacity: the words keep their contrast.
      expect(await card(page, "m_seen").evaluate((el) => [el, ...el.querySelectorAll("*")].every((n) => getComputedStyle(n).opacity === "1"))).toBe(true);
      expect(await card(page, "m_seen").locator(".tdone-title").evaluate((el) => getComputedStyle(el).fontWeight)).toBe("400");
    });

    test("“analysing” is the item's own field and nothing else: a core that does not send it has every item not analysed as “received”, whatever its stage and whoever it was given to", async ({ page, request }) => {
      await seed(request, lang, mixed(lang));
      await closeInstallCard(page);
      // The core before core#129: the same answers without the field.
      await page.route(/\/v1\/items(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        const answer = await route.fetch();
        const body = await answer.json();
        for (const it of body.items ?? []) delete it.working;
        await route.fulfill({ response: answer, json: body });
      });
      await signIn(page);
      await expect(cards(page)).toHaveCount(MIXED_CARDS);
      for (const it of mixed(lang).filter((i) => NOT_ANALYSED(i.id))) {
        await expect(card(page, it.id)).toHaveAttribute("data-mark", "received");
        await expect(markOf(card(page, it.id))).toHaveText(w.mark.received);
      }
      await expect(list(page).locator(".tlabel-run")).toHaveCount(0);
      // The fake's status line says an assistant is at work meanwhile; the cards do not follow it.
      await expect(markOf(card(page, "m_know"))).toHaveText(w.mark.good_to_know);
    });

    test("an analysis without a verdict says analysed and no more; nothing fetched goes before an analysis that says something", async ({ page, request }) => {
      await seed(request, lang, [
        { id: "v_none", title: "A", url: "https://a.example/1", age_ms: HOUR, analysis: { verdict: null, summary: "一句概述。" } },
        { id: "v_both", title: "B", url: "https://b.example/2", age_ms: 2 * HOUR, content_unavailable: true, analysis: { verdict: "worth_deep_dive", summary: "另一句概述。" } },
      ]);
      await closeInstallCard(page);
      await signIn(page);
      await expect(cards(page)).toHaveCount(2);
      await expect(card(page, "v_none")).toHaveAttribute("data-mark", "analysed");
      await expect(markOf(card(page, "v_none"))).toHaveText(w.mark.analysed);
      await expect(line(card(page, "v_none"), 3)).toHaveText("一句概述。");
      await expect(card(page, "v_both")).toHaveAttribute("data-mark", "unreadable");
      await expect(markOf(card(page, "v_both"))).toHaveText(w.mark.unreadable);
      await expect(line(card(page, "v_both"), 3)).toHaveText(w.about.unreadable);
    });
  });
}

for (const [width, height] of [[390, 844], [360, 800]] as const) {
  test.describe(`web#245 on a phone, gate 2 at ${width}×${height}`, () => {
  test.use({ viewport: { width, height } });
  // web#281: the card is four blocks, 126 high (web#427; 118 with web#281, where it was 106: Cheney, 2026-12-12), under the page's head and above
  // the two bars as they still are: at 360×800 three whole cards stand on the first screen, at 390×844 four. The head
  // (web#282) and the one floating bar (web#283) give the room back; the line they are held to is theirs (three whole
  // cards at 360×600).
  // What these two cases open has an unread daily digest and a last save to tell of: the row under the title
  // (web#282) and the line about the last save are both above the list. The row is 48 high, 25 more than the status
  // line it took the place of, and at 390×844 the fourth card ended 17 px under the bar that saves (found by the
  // nightly run of 2026-12-14, internal-qa#195; the gate stood at three for a day). The line about the last save
  // stood 34 above the list where the style sheet has 16 between blocks; that is put right and Today's blocks are 16
  // apart on a phone (KE v2 用户体验, web#282 c7676437849), and the fourth card ended 2.7 px above the bar that saves:
  // four again, as measured on our own machines and in CI (ci.yml runs these).
  // Since web#283 the bar that saves is gone from a phone and the foot is one row, 56 high and 12 from the foot: at
  // 390×844 it begins at 776 and the fourth card ends at 699.3, so the four no longer hang on 2.7 px. They stay four
  // (用户体验, web#283 c7676164194); at 360×800 the same four cards are whole above a row that begins at 732, and the
  // gate there stays at the three it was set to. Printed: where the fourth card ends and where the foot begins.
  const WHOLE = width === 360 ? 3 : 4;
  /** Where the fourth card ends and where the foot begins (the one row of web#283; the bar that saves too, where a page still has one). */
  const fourthAndFoot = (page: Page) =>
    page.evaluate(() => {
      const tenth = (n: number) => Math.round(n * 10) / 10;
      const foot = [...document.querySelectorAll(".savebar, nav.nav")].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top);
      return { fourthEnds: tenth(document.querySelectorAll('.page.today [data-part="list"] ul.today-list > li.today-row')[3].getBoundingClientRect().bottom), footBegins: tenth(Math.min(innerHeight, ...foot)) };
    });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen and its touch"));

  test("gate 2, no install card: the first screen holds its whole cards (four, three at 360 wide), with the line about the last save above them, and the first is the one saved last", async ({ page, request }) => {
    await seed(request, "zh", mixed("zh"));
    expect((await request.post("/__test/last-save", { data: { last_save: { result: "saved", kind: "link" }, ago_ms: 2 * MIN } })).ok()).toBe(true);
    await closeInstallCard(page);
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    await expect(page.getByTestId("last-save")).toBeVisible();
    await expect(page.getByTestId("install-card")).toHaveCount(0);
    // A card on its way up stands 8 px lower than it will: the cards are counted where they stand (web#407).
    await cameIn(page);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    console.log(`web#245 gate 2 at ${width}x${height}, no install card: ${JSON.stringify({ whole: await wholeOnScreen(page), ...(await fourthAndFoot(page)) })}`);
    expect(await wholeOnScreen(page)).toBeGreaterThanOrEqual(WHOLE);
    expect((await ids(page))[0]).toBe("m_new");
    expect(await cards(page).first().evaluate((el) => el.getBoundingClientRect().top < innerHeight / 2)).toBe(true);
  });

  test("gate 2, with the install card: the list stands above the card, so the first screen still holds as many whole cards and the one saved last is first", async ({ page, request }) => {
    await seed(request, "zh", mixed("zh"));
    expect((await request.post("/__test/last-save", { data: { last_save: { result: "saved", kind: "link" }, ago_ms: 2 * MIN } })).ok()).toBe(true);
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    const install = page.getByTestId("install-card");
    await expect(install).toHaveCount(1);
    // As above: the cards are counted where they stand (web#407).
    await cameIn(page);
    console.log(`web#245 gate 2 at ${width}x${height}, with the install card: ${JSON.stringify({ whole: await wholeOnScreen(page), ...(await fourthAndFoot(page)) })}`);
    expect(await wholeOnScreen(page)).toBeGreaterThanOrEqual(WHOLE);
    expect((await ids(page))[0]).toBe("m_new");
    // The card is still on the page, below the last card of the list.
    const tops = await page.evaluate(() => [document.querySelector('.page.today [data-part="list"]')!.getBoundingClientRect().bottom, document.querySelector('[data-testid="install-card"]')!.getBoundingClientRect().top]);
    expect(tops[1]).toBeGreaterThanOrEqual(tops[0]);
  });
  });
}

test.describe("web#245 on a phone, 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen and its touch"));

  test("an empty list: the install card and the sentence of an empty list are where they were, the card first", async ({ page, request }) => {
    await seed(request, "zh", []);
    await signIn(page);
    await expect(page.getByTestId("today-empty")).toBeVisible();
    await expect(list(page)).toHaveCount(0);
    await expect(page.getByTestId("today-list-head")).toHaveCount(0);
    const tops = await page.evaluate(() => ["install-card", "today-empty"].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
    expect(tops[0]).toBeLessThan(tops[1]);
  });

  test("gate 7: the whole card is pressed, wherever the finger lands on it, and opens the item, where the three actions are", async ({ page, request }) => {
    await seed(request, "zh", mixed("zh"));
    await closeInstallCard(page);
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    // The card is measured, and its points are asked for, where it stands (web#407).
    await cameIn(page);
    // Every point of the card belongs to its one link.
    const hit = await card(page, "m_know").evaluate((el) => {
      // Brought to the upper part of the screen, clear of the bar the two ways to save are on.
      scrollTo(0, scrollY + el.getBoundingClientRect().top - 120);
      const r = el.getBoundingClientRect(), link = el.querySelector("a.tcard")!;
      const points = [0.03, 0.5, 0.97].flatMap((x) => [0.08, 0.5, 0.92].map((y) => [r.left + r.width * x, r.top + r.height * y]));
      return { height: link.getBoundingClientRect().height, all: points.every(([x, y]) => link.contains(document.elementFromPoint(x, y))) };
    });
    expect(hit.height).toBeGreaterThanOrEqual(44);
    expect(hit.all).toBe(true);
    // Pressed at its far right end, on the label.
    await markOf(card(page, "m_know")).tap();
    // web#284: on a phone the item comes up as a sheet over the list, with the three actions in it; its last row
    // leads on to the item's page, where they are too.
    await expect(page).toHaveURL(/\/\?item=m_know$/);
    const sheet = page.getByTestId("item-sheet");
    for (const name of ["不感兴趣", "看过了", "深挖"]) await expect(sheet.getByRole("button", { name, exact: true })).toBeVisible();
    await page.getByTestId("item-sheet-full").tap();
    await expect(page).toHaveURL(/\/item\/m_know$/);
    for (const name of ["不感兴趣", "看过了", "深挖"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  });

  test("a swipe is as before on a card with an analysis nobody handled: left is not interested, right is the deep-dive queue; the card stays where it is while its sentence stands and only its label changes, and the sentence names no group", async ({ page, request }) => {
    await seed(request, "zh", mixed("zh"));
    await closeInstallCard(page);
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    const before = await ids(page);
    await swipe(page, 'li.today-row[data-item="m_skip"] .swipe-top', -160);
    await expect(card(page, "m_skip")).toHaveAttribute("data-mark", "not_interested");
    const said = page.locator(".said");
    await expect(said.locator("span").first()).toHaveText(WORDS.zh.notInterested);
    await expect(said.getByTestId("said-place")).toHaveCount(0);
    await expect(said.getByRole("button", { name: WORDS.zh.restore })).toBeVisible();
    await swipe(page, 'li.today-row[data-item="m_worth"] .swipe-top', 160);
    await expect(card(page, "m_worth")).toHaveAttribute("data-mark", "queued");
    await expect(said.locator("span").first()).toHaveText(WORDS.zh.queued);
    // The sentence about the first card has gone (the second took its place): that card is under "handled" now
    // (web#368). The one just swiped is where it was, and no other card moved.
    const left = before.filter((id) => id !== "m_skip");
    expect(await ids(page)).toEqual(left);
    await expect(handledLines(page).locator(`:scope[data-item="m_skip"]`)).toHaveCount(1);
    // The way back is in the sentence: the card says its verdict again, in the same place.
    await said.getByRole("button", { name: WORDS.zh.restore }).click();
    await expect(card(page, "m_worth")).toHaveAttribute("data-mark", "worth_deep_dive");
    expect(await ids(page)).toEqual(left);
    // A card nobody has analysed, and a handled one, are not swiped.
    await expect(card(page, "m_wait").locator(".swipe")).toHaveCount(0);
    await expect(card(page, "m_seen").locator(".swipe")).toHaveCount(0);
    await expect(card(page, "m_skip").locator(".swipe")).toHaveCount(0);
  });

  test("the notification “N could not be read” is pressed: Today opens at the newest card that says so", async ({ page, request }) => {
    const items: Seed[] = [
      ...Array.from({ length: 12 }, (_, n) => ({ id: `p_${n}`, title: `读过的第 ${n} 条`, url: `https://p.example/${n}`, age_ms: (n + 1) * HOUR, analysis: { verdict: "good_to_know" } })),
      { id: "u_new", title: "没读出来的新的一条", url: "https://u.example/new", age_ms: 13 * HOUR, content_unavailable: true, analysis: { unavailable: true } },
      { id: "u_old", title: "没读出来的旧的一条", url: "https://u.example/old", age_ms: 14 * HOUR, content_unavailable: true, analysis: { unavailable: true } },
    ];
    await seed(request, "zh", items);
    await closeInstallCard(page);
    await signIn(page);
    await expect(cards(page)).toHaveCount(14);
    await page.goto("/?part=unreadable");
    await expect(page).toHaveURL(/\/$/);
    await expect(card(page, "u_new")).toHaveAttribute("data-found", "");
    await expect(card(page, "u_old")).not.toHaveAttribute("data-found", "");
    await expect(card(page, "u_new")).toBeInViewport();
    expect(await page.evaluate(() => document.activeElement?.closest("[data-item]")?.getAttribute("data-item"))).toBe("u_new");
  });
});

test.describe("web#245 beside the panel (a wide screen)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the two-column layout"));

  test("a card pressed opens the item in the panel beside the list, and the card is the marked one", async ({ page, request }) => {
    await seed(request, "zh", mixed("zh"));
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    await card(page, "m_know").locator(".tcard-about").click();
    await expect(page).toHaveURL(/\/item\/m_know$/);
    await expect(page.getByTestId("panel").getByRole("button", { name: "看过了", exact: true })).toBeVisible();
    await expect(card(page, "m_know").locator("a.tcard")).toHaveAttribute("aria-current", "true");
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    // The down key goes to the next card on the screen: what was dealt with is under the shut line (web#368).
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/\/item\/m_skip$/);
    await expect(card(page, "m_skip").locator("a.tcard")).toHaveAttribute("aria-current", "true");
  });

  test("gate 4: “Seen” pressed in the panel: the card beside it changes its mark at that moment and does not go back to the old one while the core has not answered, though the list is read meanwhile", async ({ page, request }) => {
    await seed(request, "zh", mixed("zh").filter((i) => !NOT_ANALYSED(i.id)));
    await signIn(page, "/item/m_know");
    await expect(cards(page)).toHaveCount(4);
    await expect(card(page, "m_know")).toHaveAttribute("data-mark", "good_to_know");
    await page.waitForLoadState("networkidle");
    const before = await ids(page);
    // Every mark the card shows from now on is written down.
    await card(page, "m_know").evaluate((el) => {
      const seen: string[] = [];
      (window as unknown as { marks: string[] }).marks = seen;
      new MutationObserver(() => seen.push((el as HTMLElement).dataset.mark ?? "")).observe(el, { attributes: true, attributeFilter: ["data-mark"] });
    });
    // The core is slow to take the mark; the list is read while the write is on its way.
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/v1/items/m_know/signal", async (route) => {
      await held;
      await route.continue();
    });
    await page.getByTestId("panel").getByRole("button", { name: "看过了", exact: true }).click();
    await expect(card(page, "m_know")).toHaveAttribute("data-mark", "seen");
    const read = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items" && r.request().method() === "GET");
    await comeBack(page);
    await read;
    await page.waitForTimeout(300);
    await expect(card(page, "m_know")).toHaveAttribute("data-mark", "seen");
    release();
    await page.waitForLoadState("networkidle");
    await expect(card(page, "m_know")).toHaveAttribute("data-mark", "seen");
    expect(await page.evaluate(() => (window as unknown as { marks: string[] }).marks)).toEqual(["seen"]);
    expect(await ids(page)).toEqual(before);
    expect((await (await request.get("/v1/items/m_know", { headers: await auth(page) })).json()).signal).toBe("seen");
  });
});

// Gate 5, as web#281 has it: every label has words. Five have a colour (received, analysing, good to know, worth a deep
// dive, couldn't analyse): the words in it on its faint fill, both from the tokens, and an icon of its own, so read in
// grey they are still told apart by the icon and the words. "Skippable", "analysed" and the handled ones are words
// alone (the handled ones with a tick). The card has no colour of its own; "worth a deep dive" has the thin gold line
// at its left edge and nothing else has. Every word keeps 4.5:1 against what is behind it.
const TONES: Record<string, string> = { received: "received", working: "working", unreadable: "failed", good_to_know: "known", worth_deep_dive: "worth" };
for (const scheme of ["light", "dark"] as const) {
  test(`gate 5 (${scheme}): five labels have their colour, a faint fill and an icon each, the rest are words alone; no two look alike without the hue; the card has no colour of its own; only “worth a deep dive” has the gold line; and every line of every card has a contrast of 4.5:1 or more`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await seed(request, "zh", mixed("zh"));
    await closeInstallCard(page);
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    const read = await cards(page).evaluateAll((els) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = (c: number[]) => {
        const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const clear = (c: string) => rgb(c).length === 4 && rgb(c)[3] === 0;
      const solid = (el: Element): number[] => {
        for (let n: Element | null = el; n; n = n.parentElement) {
          const c = getComputedStyle(n).backgroundColor;
          if (!clear(c)) return rgb(c);
        }
        return [255, 255, 255];
      };
      const ratio = (el: Element) => {
        const a = lum(rgb(getComputedStyle(el).color)), b = lum(solid(el));
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const token = (name: string) => {
        const probe = document.createElement("i");
        probe.style.backgroundColor = `var(${name})`;
        document.body.append(probe);
        const c = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return c;
      };
      return els.map((el) => {
        const label = el.querySelector(".tlabel") as HTMLElement, s = getComputedStyle(label), tick = el.querySelector(".tlabel-done"), link = el.querySelector("a.tcard")!;
        const tone = label.dataset.tone ?? "";
        const edge = getComputedStyle(link, "::before");
        return {
          mark: (el as HTMLElement).dataset.mark!,
          handled: el.hasAttribute("data-handled"),
          words: label.innerText.trim(),
          tone,
          // The label's own colours, as the browser has them, and what the tokens say they are.
          fill: s.backgroundColor,
          empty: clear(s.backgroundColor),
          ink: s.color,
          tokens: tone ? [token(`--ke-st-${tone}`), token(`--ke-st-${tone}-bg`)] : [],
          // What the label is drawn with besides its words: the turning mark, an icon (its outline), a tick.
          shape: label.querySelector(".tlabel-run") ? "turning" : (label.querySelector("svg.tlabel-icon path")?.getAttribute("d") ?? (tick && getComputedStyle(tick, "::before").content !== "none" ? "tick" : "")),
          weight: s.fontWeight,
          cardIsCard: getComputedStyle(link).backgroundColor === token("--ke-card"),
          goldLine: edge.content !== "none" && edge.backgroundColor === token("--ke-gold") && parseFloat(edge.width) === 2,
          contrast: [".tcard-title", ".tcard-about", ".tlabel", ".tcard-when", ".tcard-where"].map((q) => el.querySelector(q)).filter((n): n is Element => !!n).map(ratio),
        };
      });
    });
    // Words on every label, and no two kinds of label say the same.
    for (const c of read) expect(c.words, c.mark).not.toBe("");
    const wordsOf = new Map(read.map((c) => [c.mark, c.words]));
    // What was dealt with is not a card (web#368): its lines are in `e2e/web-368.spec.ts`.
    expect([...wordsOf.keys()].sort()).toEqual(["good_to_know", "received", "skippable", "unreadable", "working", "worth_deep_dive"]);
    expect(new Set(wordsOf.values()).size).toBe(wordsOf.size);
    // The five with a colour: the words and the fill are the tokens', the fill is there, and each has an icon.
    const live = read.filter((c) => !c.handled);
    for (const c of live.filter((c) => TONES[c.mark])) {
      expect(c.tone, c.mark).toBe(TONES[c.mark]);
      expect([c.ink, c.fill], c.mark).toEqual(c.tokens);
      expect(c.empty, c.mark).toBe(false);
      expect(c.shape, c.mark).not.toBe("");
    }
    const coloured = new Map(live.filter((c) => TONES[c.mark]).map((c) => [c.mark, c]));
    expect([...coloured.keys()].sort()).toEqual(Object.keys(TONES).sort());
    // Five fills, and without the hue five shapes: no two of them are told apart by colour alone.
    expect(new Set([...coloured.values()].map((c) => c.fill)).size).toBe(5);
    expect(new Set([...coloured.values()].map((c) => c.shape)).size).toBe(5);
    expect(coloured.get("working")!.shape).toBe("turning");
    // "Skippable" has no colour: words alone, no fill, no icon.
    for (const c of live.filter((c) => !TONES[c.mark])) expect([c.tone, c.empty, c.shape], c.mark).toEqual(["", true, ""]);
    expect(live.some((c) => c.mark === "skippable")).toBe(true);
    // A card just marked (it stays a card while its sentence stands): a tick, no fill.
    for (const c of read.filter((c) => c.handled)) expect([c.tone, c.empty, c.shape], c.mark).toEqual(["", true, "tick"]);
    // The label's words are medium, on every card (web#427: 600 was one bold too many on a card).
    for (const c of read) expect(c.weight, c.mark).toBe("500");
    // No colour of the card's own: every card has the card's surface, whatever its state.
    for (const c of read) expect(c.cardIsCard, c.mark).toBe(true);
    // The thin gold line is "worth a deep dive" and nothing else: not what is in the queue, not what was handled.
    for (const c of read) expect(c.goldLine, c.mark).toBe(c.mark === "worth_deep_dive");
    // 4.5:1 for the title, what it is about, the label's words, the time and the site, on every card.
    for (const c of read) for (const r of c.contrast) expect(r, `${c.mark}: ${c.contrast.map((x) => x.toFixed(2)).join(" ")}`).toBeGreaterThanOrEqual(4.5);
  });
}

// web#281: the card open beside the list has a dark frame, 2 px, not gold; on "worth a deep dive" the frame and the gold
// line are there together.
test("the card open beside the list has a 2 px frame in the frame's colour (web#427: `--ke-frame`), never gold, and “worth a deep dive” keeps its gold line under it", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "the list and the panel side by side");
  await seed(request, "zh", mixed("zh"));
  await closeInstallCard(page);
  await signIn(page);
  await expect(cards(page)).toHaveCount(MIXED_CARDS);
  await card(page, "m_worth").locator("a.tcard").click();
  await expect(card(page, "m_worth").locator("a.tcard")).toHaveAttribute("aria-current", "true");
  // The pointer and the keyboard leave the card: what is read is the frame of the open card, not a ring of focus.
  await page.locator(".split-panel").first().click({ position: { x: 5, y: 5 } });
  const frame = (id: string) =>
    card(page, id).locator("a.tcard").evaluate((el) => {
      const probe = document.createElement("i");
      probe.style.color = "var(--ke-frame)";
      document.body.append(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      const s = getComputedStyle(el), edge = getComputedStyle(el, "::before");
      return { framed: s.outlineStyle === "solid" && s.outlineWidth === "2px" && s.outlineColor === text, inside: parseFloat(s.outlineOffset) < 0, goldLine: edge.content !== "none" };
    });
  expect(await frame("m_worth")).toEqual({ framed: true, inside: true, goldLine: true });
  expect((await frame("m_know")).framed).toBe(false);
  // The frame does not change the card's size. The rows are measured where they stand, not on their way up (web#407).
  await cameIn(page);
  const hs = await heights(page);
  expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
});

// New with c7515332768: the mark on “analysing” moves, and stands still when the system asks for less motion; the words stay.
for (const motion of ["no-preference", "reduce"] as const) {
  test(`the moving mark of “analysing”, with the system's reduce-motion ${motion === "reduce" ? "on: it is still, and the words are there" : "off: it turns without end"}`, async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await seed(request, "zh", mixed("zh"));
    await closeInstallCard(page);
    await signIn(page);
    await expect(cards(page)).toHaveCount(MIXED_CARDS);
    const c = card(page, "m_work");
    await expect(markOf(c)).toHaveText(WORDS.zh.mark.working);
    const run = c.locator(".tlabel-run");
    await expect(run).toBeVisible();
    // The mark is the two lines of Today's icon (web#384): each goes to and fro, the one against the other.
    const moves = await run.evaluate((el) => {
      const lines = [...el.children].map((line) => getComputedStyle(line));
      return { names: lines.map((s) => s.animationName), count: lines.map((s) => s.animationIterationCount), running: el.getAnimations({ subtree: true }).length };
    });
    if (motion === "reduce") expect(moves).toEqual({ names: ["none", "none"], count: expect.any(Array), running: 0 });
    else expect(moves).toEqual({ names: ["ke-wait-line", "ke-wait-line-back"], count: ["infinite", "infinite"], running: 2 });
    // It is the only thing on the list that moves, and only this card has it (once the cards have come in).
    await expect(list(page).locator(".tlabel-run")).toHaveCount(1);
    await expect.poll(() => list(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(motion === "reduce" ? 0 : 2);
  });
}
