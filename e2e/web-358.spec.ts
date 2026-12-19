// web#358: what an automatic lookup found for an item (`auto_lookup`), on the item's page. How it looks and what is
// held was set on the issue (c7705804949): a card of its own under the reading and above the way into the
// conversation, never inside "Original"; always open, under the core's own title and sentence
// (`shared_rules.auto_lookup`); each entry four lines (the title, which is the link; where it was found; why it is
// related; how it begins); three entries at first and one line that shows them all in place.
// Two things were changed after the pictures were looked at (web#360, PR #359 c7707252737): where it was found is not
// drawn when the link says the same words, and on a phone a title of one line stands as close to where it was found
// as a title of two, the finger's height taken above it.
//
// Four items (none, one entry, three long ones with fields missing, five) x Chinese and English x 360, 390, 1024 and
// 1440 wide. The two narrow widths are run as a phone, the two wide ones as a desktop, where the item stands in the
// column beside Today's list. Each case prints the eight readings the issue asks for ("[web#358] ..."), and with
// KE_SHOTS=<folder> it also leaves a picture and the readings there.
import fs from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

// The title and the sentence, read from the contract itself: what the page says is held to them word for word.
const CONTRACT = fs.readFileSync(new URL("../contract/openapi.yaml", import.meta.url), "utf8");
const rule = (name: "label" | "note"): Record<Lang, string> => {
  const block = CONTRACT.slice(CONTRACT.indexOf("\n  auto_lookup:\n"));
  const m = new RegExp(`\\n    ${name}: \\{ zh: ("(?:[^"\\\\]|\\\\.)*"), en: ("(?:[^"\\\\]|\\\\.)*") \\}`).exec(block);
  if (!m) throw new Error(`contract/openapi.yaml has no shared_rules.auto_lookup.${name}`);
  return { zh: JSON.parse(m[1]), en: JSON.parse(m[2]) };
};
const LABEL = rule("label");
const NOTE = rule("note");
const ALL: Record<Lang, (n: number) => string> = { zh: (n) => `看全部 ${n} 项`, en: (n) => `See all ${n}` };
// The way into the conversation. Beside a list narrower than 1440 the English row says "Chat" (web#510; up to 1179
// before web#427, which gave the three actions beside it their pictures, then up to 1679).
const CHAT: Record<Lang, string> = { zh: "聊聊这一条", en: "Chat about this item" };

// An item with a reading, the author's words and what its video says, so that each of the three can be seen in a
// block of its own.
const ITEM = "it_worth";
const BODY = "任务队列里，一份活同时只该有一个人在做。";
const HEARD = "大家好，今天说一说租约。";

const LONG_TITLE = "durable-harness-for-replayable-tool-calls-and-leases：一套让工具调用可以重放、让一份活在任何时候只归一个人的做法，连同它的测试台、它的说明和三年来每一次改动的记录";
const LONG_REASON = "帖子的文案里提到了这个项目的名字，作者的主页上也挂着同一个仓库的地址，话题里的两个词和仓库说明的头一句对得上，所以把它当作这条帖子在说的那个项目，虽然视频里并没有把名字念出来。";
const LONG_SUMMARY = "A_harness_that_records_every_tool_call_with_its_inputs_and_outputs_so_that_a_run_can_be_replayed_exactly. It keeps a lease on each piece of work, renews it while the worker is alive, and hands the work to someone else when the lease runs out; the README walks through the three failure cases it was built for, and the notes at the end list what it still gets wrong.";
const LONG_URL = "https://code.example.com/example/durable-harness/tree/main/docs/a-very-long-path-that-goes-on-and-on/and-on/leases-and-claims-explained-in-full?ref=found-automatically&from=a-post-that-says-little-about-itself";

const ONE = [{ kind: "repository", title: "example/durable-harness", url: "https://code.example.com/example/durable-harness", source: "code.example.com", reason: "帖子的文案里提到了这个项目的名字。", confidence: 0.8731, summary: "可重放的工具调用：每一次调用连同输入和输出都记下来，出了错能原样再跑一遍。" }];
const THREE = [
  // Everything long, and a kind no client knows.
  { kind: "podcast_episode", title: LONG_TITLE, url: LONG_URL, source: "code.example.com 上的一个公开仓库（作者主页挂的那一个）", reason: LONG_REASON, confidence: 0.8731, summary: LONG_SUMMARY },
  // No title.
  { kind: "author_article", url: "https://blog.example.dev/2026/leases-and-claims", source: "blog.example.dev", reason: LONG_REASON, confidence: 0.6124, summary: LONG_SUMMARY },
  // Only an address.
  { url: "https://mp.example.net/s/Zx81kQ0aLmN2pR7tUvW3yA" },
];
const FIVE = [
  ...ONE,
  { kind: "author_article", title: "租约到期以后：谁来接手", url: "https://blog.example.dev/2026/after-the-lease", source: "blog.example.dev", reason: "作者自己的文章，题目和帖子的话题对得上。", confidence: 0.7412, summary: "租约到期不等于活没人管：先看上一位做到了哪一步。" },
  { kind: "repository", title: "example/claim-queue", url: "https://code.example.com/example/claim-queue", source: "code.example.com", reason: "同一位作者的另一个仓库。", confidence: 0.6124, summary: "A small queue where a job is claimed before it is worked on." },
  { kind: "author_article", title: "Why a job should have one owner", url: "https://blog.example.dev/2025/one-owner", source: "blog.example.dev", reason: "作者早先的一篇，说的是同一件事。", confidence: 0.5533, summary: "Two workers on one job is the bug that looks like a feature." },
  { kind: "repository", title: "example/lease-bench", url: "https://code.example.com/example/lease-bench", source: "code.example.com", reason: "仓库说明里引用了这条帖子的标题。", confidence: 0.5021, summary: "量一量租约续期要花多少时间。" },
];
const KINDS = { none: null, one: ONE, three: THREE, five: FIVE } as const;
type Kind = keyof typeof KINDS;

const give = async (request: APIRequestContext, body: Record<string, unknown>) => expect((await request.post("/__test/auto-lookup", { data: body })).ok()).toBe(true);
const card = (page: Page) => page.getByTestId("auto-lookup");
const entries = (page: Page) => card(page).getByTestId("auto-lookup-entry");
const all = (page: Page) => page.getByTestId("auto-lookup-all");

/** The item with its three kinds of words: the author's, what the video says, and (when given) what a lookup found. */
async function open(page: Page, request: APIRequestContext, lang: Lang, size: { width: number; height: number }, items: readonly object[] | null, id = ITEM) {
  if (id === ITEM) expect((await request.post("/__test/video", { data: { item_id: ITEM, state: "recognized", body: BODY, recognized_text: HEARD } })).ok()).toBe(true);
  await give(request, { item_id: id, items });
  await pickLang(page, lang);
  await page.setViewportSize(size);
  await signIn(page, `/item/${id}`);
  await expect(page.locator(`[data-open-item="${id}"] .read`)).toBeVisible();
}

/** How many lines an element's words take. */
const linesOf = (page: Page, selector: string) =>
  card(page).locator(selector).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))));

/**
 * For each entry, how many lines its title takes and how far it is from the bottom of the last line's words to the top
 * of the words of where it was found; null for an entry without that line. The words themselves are measured, not
 * their boxes, and a line that the two-line limit cut away is not counted.
 */
const gaps = (page: Page) =>
  card(page).locator("li").evaluateAll((lis) =>
    lis.map((li) => {
      const title = li.querySelector("a > .title-clip")!, source = li.querySelector(".lookup-source");
      if (!source) return null;
      const rects = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const edge = el.getBoundingClientRect().bottom;
        return [...range.getClientRects()].filter((r) => r.height > 0 && r.top < edge - 1);
      };
      const t = rects(title), s = rects(source);
      return { lines: new Set(t.map((r) => Math.round(r.top))).size, gap: Math.min(...s.map((r) => r.top)) - Math.max(...t.map((r) => r.bottom)) };
    }),
  );

/** What a reader sees of the page, as words. */
const seen = (page: Page) => page.evaluate(() => document.body.innerText);

const SIZES = [
  { width: 360, height: 800, project: "phone" },
  { width: 390, height: 844, project: "phone" },
  { width: 1024, height: 768, project: "desktop" },
  { width: 1440, height: 900, project: "desktop" },
] as const;

const SHOTS = process.env.KE_SHOTS;

for (const size of SIZES)
  for (const lang of ["zh", "en"] as const)
    for (const kind of Object.keys(KINDS) as Kind[])
      test(`${size.width} wide, ${lang}, ${kind}: the card, where it stands and what it holds`, async ({ page, request }, info) => {
        test.skip(info.project.name !== size.project, `${size.width} wide is run as a ${size.project}`);
        const given = KINDS[kind];
        await open(page, request, lang, size, given);
        const phone = size.width <= 760;
        const got: Record<string, unknown> = { width: size.width, lang, kind };

        // 1. Nothing is wider than the page: a long address or a long English word is broken, not pushed out.
        const sideways = await page.evaluate(() => {
          const boxes = [document.documentElement, ...document.querySelectorAll<HTMLElement>(".split-panel, .slide, [data-testid='auto-lookup']")];
          return boxes.map((el) => [el.scrollWidth, el.clientWidth]);
        });
        for (const [scroll, client] of sideways) expect(scroll).toBeLessThanOrEqual(client);
        got["1 scrollWidth<=clientWidth"] = sideways.map(([s, c]) => `${s}<=${c}`).join(", ");

        // 6. No word for a tag anywhere a reader looks, and nothing of how sure the lookup was or of what kind it found.
        const words = await seen(page);
        expect(words).not.toContain("标签");
        expect(words).not.toMatch(/\btags?\b/i);
        expect(words).not.toMatch(/0\.\d{2}|\d{2}\s?%|8731|6124|7412|5533|5021/);
        expect(words).not.toMatch(/repository|author_article|podcast_episode/);
        got["6 no tag word, no number of how sure"] = true;

        if (!given) {
          // No lookup for this item: no card at all, and nothing of its words.
          await expect(card(page)).toHaveCount(0);
          expect(await page.locator("[data-testid^='auto-lookup']").count()).toBe(0);
          expect(words).not.toContain(LABEL[lang]);
          expect(words).not.toContain(NOTE[lang]);
          got["card in the DOM"] = 0;
        } else {
          await expect(card(page)).toHaveCount(1);
          // 2. The title and the sentence are the contract's, word for word, and the sentence is whole: not cut, not shut.
          await expect(card(page).locator("h2.label")).toHaveText(LABEL[lang]);
          const note = page.getByTestId("auto-lookup-note");
          await expect(note).toHaveText(NOTE[lang]);
          await expect(note).toBeVisible();
          const whole = await note.evaluate((el) => {
            const cs = getComputedStyle(el);
            return { fits: el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth, clamp: cs.webkitLineClamp, overflow: cs.overflow, lines: Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight)) };
          });
          expect(whole).toMatchObject({ fits: true, clamp: "none", overflow: "visible" });
          expect(await card(page).evaluate((el) => !el.closest("details") && !el.querySelector("details, summary"))).toBe(true);
          got["2 label, note = contract; note lines"] = whole.lines;

          // 3. Under the reading and above the way into the conversation; the author's words, what the video says and
          //    this card are three blocks, none inside another. Beside a list the way into the conversation is in the
          //    row at the column's foot, which stays while the column scrolls: it is measured with the column at its end.
          const chat = page.getByTestId("chat-open");
          await expect(chat).toHaveText(!phone && lang === "en" && size.width < 1440 ? "Chat" : CHAT[lang]);
          const place = await page.evaluate((id) => {
            const root = document.querySelector(`[data-open-item="${id}"]`)!;
            const q = (s: string) => root.querySelector<HTMLElement>(s)!;
            const [read, box, chat, original, body, heard] = [q(".read"), q("[data-testid='auto-lookup']"), q("[data-testid='chat-open']"), q("details.original"), q(".original > .stack > .original-body"), q("[data-testid='recognized-text']")];
            let scroller: HTMLElement | null = box.parentElement;
            while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
            const was = scroller ? scroller.scrollTop : window.scrollY;
            if (scroller) scroller.scrollTop = scroller.scrollHeight;
            else window.scrollTo(0, document.documentElement.scrollHeight);
            const r = (el: Element) => el.getBoundingClientRect();
            const out = {
              readBottom: r(read).bottom, top: r(box).top, bottom: r(box).bottom, chatTop: r(chat).top,
              before: !!(box.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING), after: !!(read.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING),
              apart: !read.contains(box) && !original.contains(box) && !box.contains(body) && !box.contains(heard) && !body.contains(heard) && !heard.contains(body) && !box.querySelector(".original-body"),
              inOriginal: original.contains(body) && original.contains(heard),
            };
            if (scroller) scroller.scrollTop = was;
            else window.scrollTo(0, was);
            return out;
          }, ITEM);
          expect(place.top).toBeGreaterThanOrEqual(place.readBottom);
          expect(place.bottom).toBeLessThanOrEqual(place.chatTop);
          expect(place).toMatchObject({ before: true, after: true, apart: true, inOriginal: true });
          got["3 read.bottom <= card.top, card.bottom <= chat.top; three blocks apart"] = `${place.readBottom.toFixed(1)} <= ${place.top.toFixed(1)}, ${place.bottom.toFixed(1)} <= ${place.chatTop.toFixed(1)}; true`;

          // The card has the border of "Original", and none of its lines has the bar at the left of the original's words.
          const look = await card(page).evaluate((el) => {
            const cs = getComputedStyle(el), o = getComputedStyle(document.querySelector("details.original")!);
            const bars = [...el.querySelectorAll("*")].filter((x) => parseFloat(getComputedStyle(x).borderLeftWidth) > 0).length;
            const read = document.querySelector<HTMLElement>(".read")!;
            return { same: cs.borderTopWidth === o.borderTopWidth && cs.borderTopColor === o.borderTopColor && cs.borderRadius === o.borderRadius, bars, width: el.getBoundingClientRect().width, readWidth: read.getBoundingClientRect().width, columns: new Set([...el.querySelectorAll("li")].map((li) => Math.round(li.getBoundingClientRect().left))).size };
          });
          expect(look).toMatchObject({ same: true, bars: 0, columns: 1 });
          expect(look.width).toBeCloseTo(look.readWidth, 0);

          // The entries: three at first, in the core's order; each title is a link that opens in a new tab.
          const first = Math.min(given.length, 3);
          await expect(entries(page)).toHaveCount(first);
          const links = card(page).locator("li > a");
          expect(await links.evaluateAll((as) => as.map((a) => [a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")]))).toEqual(given.slice(0, first).map((e) => [(e as { url: string }).url, "_blank", "noopener noreferrer"]));

          // 5. How many lines each title, reason and beginning takes: two, two, and two (three from 761 wide) at most.
          const count = async () => ({ title: await linesOf(page, "li > a > .title-clip"), reason: await linesOf(page, ".lookup-reason"), summary: await linesOf(page, ".lookup-summary"), source: await linesOf(page, ".lookup-source") });
          let lines = await count();
          const held = (l: typeof lines) => {
            for (const n of l.title) expect(n).toBeLessThanOrEqual(2);
            for (const n of l.reason) expect(n).toBeLessThanOrEqual(2);
            for (const n of l.summary) expect(n).toBeLessThanOrEqual(phone ? 2 : 3);
          };
          held(lines);
          if (kind === "three") {
            // The long ones reach their limits and stop there.
            expect(lines.title[0]).toBe(2);
            expect(lines.reason).toEqual([2, 2]);
            expect(lines.summary).toEqual(phone ? [2, 2] : [3, 3]);
            // A title of its own: where it was found is under it, as before.
            await expect(entries(page).nth(0).locator(".lookup-source")).toHaveText(THREE[0].source!);
            // No title: the host is the link, and the source, which is the host too, is not drawn under it (web#360).
            // Only an address: the link, and no other line. The host is read once in each.
            await expect(links.nth(1)).toHaveText("blog.example.dev");
            await expect(links.nth(2)).toHaveText("mp.example.net");
            for (const [i, host] of [[1, "blog.example.dev"], [2, "mp.example.net"]] as const) {
              await expect(entries(page).nth(i).locator(".lookup-source")).toHaveCount(0);
              expect((await entries(page).nth(i).evaluate((el) => (el as HTMLElement).innerText)).split(host).length - 1).toBe(1);
            }
            expect(await entries(page).nth(1).locator(":scope > *").count()).toBe(3);
            expect(await entries(page).nth(2).locator(":scope > *").count()).toBe(1);
            got["360 source lines of entries 2, 3; host read"] = "0, 0; once, once";
          }
          if (kind === "one") expect(await entries(page).first().locator(":scope > *").count()).toBe(4);

          // A finger's height for every link on a phone.
          const tall = await links.evaluateAll((as) => as.map((a) => a.getBoundingClientRect().height));
          if (phone) for (const h of tall) expect(h).toBeGreaterThanOrEqual(44);
          else {
            // Beside the list nothing of web#360's second change: the link is as high as its words and the room it had.
            const box = await links.evaluateAll((as) => as.map((a) => { const cs = getComputedStyle(a); return [cs.padding, cs.marginTop, cs.minHeight, cs.alignItems].join(" | "); }));
            for (const b of box) expect(b).toBe("6px 0px 2px | 0px | auto | center");
          }
          got["360 link heights"] = tall.map((h) => Number(h.toFixed(1))).join(", ");
          // From the last line of a title's words down to the words of where it was found (web#360).
          const gap = await gaps(page);
          got["360 title lines:gap to source"] = gap.map((g) => (g ? `${g.lines}:${g.gap.toFixed(1)}` : "-")).join(", ");

          // 4. How high the card is. At 390 wide in Chinese, one entry: no more than 300.
          const height = (await card(page).boundingBox())!.height;
          //    Since web#360 no more than it was before the finger's height went above the title: 246.3.
          if (kind === "one" && lang === "zh" && size.width === 390) expect(Number(height.toFixed(1))).toBeLessThanOrEqual(246.3);
          got["4 card height"] = Number(height.toFixed(1));

          // 7. The keyboard goes to each link in turn, then to the line that shows them all.
          //    It starts from whatever can be reached just before the card.
          await card(page).evaluate((el) => {
            const reach = [...document.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea, summary, [tabindex]:not([tabindex='-1'])")].filter((x) => x.getClientRects().length > 0);
            const at = reach.indexOf(el.querySelector("a")!);
            if (at < 1) throw new Error("nothing can be reached before the card");
            reach[at - 1].focus();
          });
          const walked: string[] = [];
          for (let i = 0; i < 40 && walked.length < first + (given.length > 3 ? 1 : 0); i++) {
            await page.keyboard.press("Tab");
            const at = await page.evaluate(() => {
              const el = document.activeElement as HTMLElement | null;
              return el?.closest("[data-testid='auto-lookup']") ? (el.getAttribute("href") ?? el.getAttribute("data-testid")) : null;
            });
            if (at) walked.push(at);
            else if (walked.length) break;
          }
          expect(walked).toEqual([...given.slice(0, first).map((e) => (e as { url: string }).url), ...(given.length > 3 ? ["auto-lookup-all"] : [])]);
          got["7 Tab reaches"] = `${first} links${given.length > 3 ? " + see all" : ""}`;

          if (given.length > 3) {
            // More than three: one line says how many there are; pressed, they are all there, in place.
            await expect(all(page)).toHaveText(ALL[lang](given.length));
            if (phone) expect((await all(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
            if (SHOTS) await shot(page, `${kind}-${lang}-${size.width}`);
            const before = { url: page.url(), top: (await card(page).boundingBox())!.y };
            await all(page).focus();
            await page.keyboard.press("Enter");
            await expect(entries(page)).toHaveCount(given.length);
            await expect(all(page)).toHaveCount(0);
            expect(page.url()).toBe(before.url);
            expect((await card(page).boundingBox())!.y).toBeCloseTo(before.top, 0);
            // The keyboard is on the first entry that came, and goes on from there.
            await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe((given[3] as { url: string }).url);
            await page.keyboard.press("Tab");
            expect(await page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe((given[4] as { url: string }).url);
            lines = await count();
            held(lines);
            got["4 card height, all shown"] = Number((await card(page).boundingBox())!.height.toFixed(1));
            if (SHOTS) await shot(page, `${kind}-all-${lang}-${size.width}`, 3);
          } else await expect(all(page)).toHaveCount(0);
          got["5 lines: title / reason / beginning"] = `${lines.title.join(",")} / ${lines.reason.join(",") || "-"} / ${lines.summary.join(",") || "-"}`;
        }
        if (SHOTS && !(given && given.length > 3)) await shot(page, `${kind}-${lang}-${size.width}`);
        console.log(`[web#358] ${JSON.stringify(got)}`);
        if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${kind}-${lang}-${size.width}.json`), JSON.stringify(got, null, 2));
      });

/**
 * A picture of the item as it stands on the screen: the end of the reading, the card, and what follows it. `from` is
 * the entry brought to the top instead (the ones that came with the line that shows them all).
 */
async function shot(page: Page, name: string, from?: number) {
  fs.mkdirSync(SHOTS!, { recursive: true });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.evaluate((n) => {
    const box = document.querySelector<HTMLElement>("[data-testid='auto-lookup']");
    const el = (n === undefined ? box : box?.querySelectorAll<HTMLElement>("li")[n]) ?? document.querySelector<HTMLElement>("[data-open-item] .read > :last-child")!;
    el.style.scrollMarginTop = "72px";
    el.scrollIntoView({ block: "start" });
    el.style.scrollMarginTop = "";
  }, from);
  await page.screenshot({ path: path.join(SHOTS!, `${name}.png`) });
}

// web#360, the second change: on a phone a title of one line and a title of two are as far from where it was found.
// Before, the one line stood in the middle of a finger's height, some 10 px over the place a title of two ends at.
for (const size of SIZES.filter((s) => s.project === "phone"))
  for (const lang of ["zh", "en"] as const)
    test(`${size.width} wide, ${lang}: a title of one line is as close to where it was found as a title of two (web#360)`, async ({ page, request }, info) => {
      test.skip(info.project.name !== "phone", "a phone's own");
      await open(page, request, lang, size, ONE);
      const one = (await gaps(page))[0]!;
      const oneTall = await card(page).locator("li > a").evaluateAll((as) => as.map((a) => a.getBoundingClientRect().height));
      await give(request, { item_id: ITEM, items: THREE });
      await page.reload();
      await expect(entries(page)).toHaveCount(3);
      const [two, ...rest] = await gaps(page);
      const threeTall = await card(page).locator("li > a").evaluateAll((as) => as.map((a) => a.getBoundingClientRect().height));
      expect(one.lines).toBe(1);
      expect(two!.lines).toBe(2);
      expect(rest).toEqual([null, null]);
      expect(Math.abs(one.gap - two!.gap)).toBeLessThanOrEqual(2);
      // Close: nearer than the lines under it are to each other, where it used to be farther.
      expect(one.gap).toBeLessThan(12);
      for (const h of [...oneTall, ...threeTall]) expect(h).toBeGreaterThanOrEqual(44);
      // The room over a title is the same too, whether it has one line or two: the height goes up, into what was empty.
      const over = await card(page).locator("li").evaluateAll((lis) =>
        lis.map((li) => {
          const range = document.createRange();
          range.selectNodeContents(li.querySelector("a > .title-clip")!);
          return Math.min(...[...range.getClientRects()].map((r) => r.top)) - li.getBoundingClientRect().top;
        }),
      );
      expect(Math.max(...over) - Math.min(...over)).toBeLessThanOrEqual(2);
      console.log(`[web#360] ${JSON.stringify({ width: size.width, lang, "one line: gap": Number(one.gap.toFixed(1)), "two lines: gap": Number(two!.gap.toFixed(1)), "link heights, 1 entry": oneTall, "link heights, 3 entries": threeTall, "words' top under the entry's top": over.map((v) => Number(v.toFixed(1))) })}`);
    });

// The line that shows them all is gone the moment it is pressed, and the focus it had goes with it. The first entry
// that came takes it before the page is drawn again: read from inside the page as soon as the entries are there,
// sooner than a frame, the focus is never on nothing (a screen reader would say it was lost).
for (const size of [SIZES[1], SIZES[2]])
  test(`${size.width} wide: the moment "see all" has brought the rest, the keyboard is on the first of them`, async ({ page, request }, info) => {
    test.skip(info.project.name !== size.project, `${size.width} wide is run as a ${size.project}`);
    await open(page, request, "zh", size, FIVE);
    await expect(entries(page)).toHaveCount(3);
    await page.evaluate(() => {
      new MutationObserver((_, watch) => {
        if (document.querySelectorAll("[data-testid='auto-lookup-entry']").length <= 3) return;
        watch.disconnect();
        const el = document.activeElement;
        (window as unknown as { web358: string }).web358 = el?.getAttribute("href") ?? el?.tagName ?? "nothing";
      }).observe(document.body, { childList: true, subtree: true });
    });
    await all(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => (window as unknown as { web358?: string }).web358 ?? null)).not.toBeNull();
    expect(await page.evaluate(() => (window as unknown as { web358?: string }).web358)).toBe(FIVE[3].url);
    // And it stays there, and goes on from there.
    expect(await page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe(FIVE[3].url);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe(FIVE[4].url);
  });

test.describe("web#358: when the card is not there, and what never gets into it", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "one size is enough for these"));

  // 8. An older core: its shared rules have no `auto_lookup`, so there is no title and no sentence to stand over
  //    the entries. Then they are not shown at all.
  for (const lang of ["zh", "en"] as const)
    test(`a core without shared_rules.auto_lookup: the item has entries and the page shows none of them (${lang})`, async ({ page, request }) => {
      await give(request, { rules: false });
      const meta = await (await request.get("/v1/meta")).json();
      expect("auto_lookup" in meta.shared_rules).toBe(false);
      await open(page, request, lang, { width: 390, height: 844 }, FIVE);
      // The item did come with them.
      const detail = await page.evaluate(async (id) => (await fetch(`/v1/items/${id}`, { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json(), ITEM);
      expect(detail.auto_lookup.items).toHaveLength(5);
      await expect(page.getByTestId("chat-open")).toBeVisible();
      expect(await page.locator("[data-testid^='auto-lookup']").count()).toBe(0);
      const words = await seen(page);
      for (const e of FIVE) expect(words).not.toContain(e.title);
      expect(words).not.toContain("example/durable-harness");
    });

  test("only http and https addresses become entries: the others are left out, the rest keep the core's order, and the line that shows them all counts what can be shown", async ({ page, request }) => {
    const bad = [
      { title: "不该出现的一项 javascript", url: "javascript:alert(document.domain)", source: "evil.example", reason: "x", summary: "x" },
      { title: "不该出现的一项 data", url: "data:text/html,<script>alert(1)</script>" },
      { title: "不该出现的一项 vbscript", url: " vbscript:msgbox(1)" },
      { title: "不该出现的一项 file", url: "file:///etc/passwd" },
      { title: "不该出现的一项 ftp", url: "ftp://files.example.com/a" },
      { title: "不该出现的一项 relative", url: "/item/it_skip" },
      { title: "不该出现的一项 no scheme", url: "code.example.com/example" },
      { title: "不该出现的一项 empty", url: "" },
      { title: "不该出现的一项 no address" },
    ];
    await open(page, request, "zh", { width: 390, height: 844 }, [bad[0], FIVE[0], bad[1], bad[2], FIVE[1], bad[3], bad[4], FIVE[2], bad[5], bad[6], FIVE[3], bad[7], bad[8]]);
    await expect(entries(page)).toHaveCount(3);
    await expect(all(page)).toHaveText(ALL.zh(4));
    await all(page).click();
    await expect(entries(page)).toHaveCount(4);
    const hrefs = await page.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    expect(hrefs.filter((h) => !/^(https?:\/\/|\/)/.test(h))).toEqual([]);
    expect(await card(page).locator("li > a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(FIVE.slice(0, 4).map((e) => e.url));
    expect(await seen(page)).not.toContain("不该出现的一项");
    let alerted = false;
    page.on("dialog", (d) => ((alerted = true), d.dismiss()));
    expect(alerted).toBe(false);
  });

  test("no entry with an http or https address: no card, as for an item without a lookup", async ({ page, request }) => {
    await open(page, request, "zh", { width: 390, height: 844 }, [{ title: "不该出现的一项", url: "javascript:alert(1)" }, { title: "不该出现的一项", url: "data:text/html,x" }, { title: "不该出现的一项" }]);
    await expect(page.getByTestId("chat-open")).toBeVisible();
    expect(await page.locator("[data-testid^='auto-lookup']").count()).toBe(0);
    const words = await seen(page);
    expect(words).not.toContain("不该出现的一项");
    expect(words).not.toContain(LABEL.zh);
    expect(words).not.toContain(NOTE.zh);
  });

  test("an item nobody has read yet, and one whose content could not be fetched: the card is in the same place", async ({ page, request }) => {
    for (const id of ["it_saved", "it_unavail"]) {
      await give(request, { item_id: id, items: ONE });
    }
    await pickLang(page, "zh");
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "/item/it_saved");
    for (const id of ["it_saved", "it_unavail"]) {
      await page.goto(`/item/${id}`);
      const root = page.locator(`[data-open-item="${id}"]`);
      await expect(root.getByTestId("auto-lookup")).toHaveCount(1);
      await expect(root.getByTestId("auto-lookup").locator("h2.label")).toHaveText(LABEL.zh);
      const order = await root.evaluate((el) => {
        const [read, box, original] = [el.querySelector(".read")!, el.querySelector("[data-testid='auto-lookup']")!, el.querySelector("details.original")!];
        return [read.getBoundingClientRect().bottom <= box.getBoundingClientRect().top, box.getBoundingClientRect().bottom <= original.getBoundingClientRect().top, original.contains(box)];
      });
      expect(order).toEqual([true, true, false]);
    }
  });

  test("slid in over Today (900 wide): the card is under the reading, one column, nothing wider than the layer", async ({ page, request }) => {
    await open(page, request, "en", { width: 900, height: 800 }, THREE);
    await expect(card(page)).toHaveCount(1);
    const m = await card(page).evaluate((el) => {
      const read = document.querySelector(`[data-open-item] .read`)!;
      return { under: read.getBoundingClientRect().bottom <= el.getBoundingClientRect().top, fits: el.scrollWidth <= el.clientWidth, page: document.documentElement.scrollWidth <= document.documentElement.clientWidth, columns: new Set([...el.querySelectorAll("li")].map((li) => Math.round(li.getBoundingClientRect().left))).size };
    });
    expect(m).toEqual({ under: true, fits: true, page: true, columns: 1 });
    expect(await linesOf(page, ".lookup-summary")).toEqual([3, 3]);
  });
});
