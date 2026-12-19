// The pictures for web#427's part B, before and after. A stand-in core must be up: PORT=<n> node dev/fake-core.mjs
//   node shots-427b.mjs <BASE_URL> <OUT_DIR> <controls|width> [only: a size like 1440x900] [only: light|dark]
import { chromium } from "@playwright/test";
import fs from "node:fs";
const BASE = process.argv[2];
const OUT = process.argv[3];
const SET = process.argv[4];
const ONLY_SIZE = process.argv[5] || "";
const ONLY_SCHEME = process.argv[6] || "";
fs.mkdirSync(OUT, { recursive: true });
const H = 3600e3;
const A = (verdict, summary) => ({ verdict, summary });
const base = [
  { id: "it_1", title: "一份活只归一个人：认领、租约、重放", url: "https://blog.example.dev/leases", age_ms: 0.4 * H, analysis: A("worth_deep_dive", "讲清楚了认领和租约怎么配合，过期之后别人接着做也不出乱子。") },
  { id: "it_2", title: "十分钟看懂向量检索", url: "https://video.example.com/watch/vec", age_ms: 1.2 * H, analysis: A("good_to_know", "向量检索擅长意思相近，不擅长一字不差；数据少时直接全扫。") },
  { id: "it_3", title: "把评审意见写成可以执行的句子", url: "https://read.example.com/review", age_ms: 2.5 * H, expiry_days: 2, analysis: A("worth_deep_dive", "说哪里、说为什么、说怎么改，三句话一条意见。") },
  { id: "it_4", title: "某数据库发布了新的小版本", url: "https://db.example.com/release", age_ms: 3.1 * H, analysis: A("skippable", "一条简短的更新，没有需要跟进的地方。") },
  { id: "it_5", title: "键盘布局小史：为什么留下来的是 QWERTY", url: "https://read.example.com/keys", age_ms: 5 * H, analysis: A("good_to_know", "几段话讲完这套布局是怎么来的，又为什么没被换掉。") },
  { id: "it_6", title: "给远程团队的周会减到二十分钟", url: "https://read.example.com/weekly", age_ms: 6 * H, analysis: A("good_to_know", "先写后说：每人会前写三行，会上只谈有分歧的。") },
];
const many = base.map((b, n) => (n === 3 ? { ...b, signal: "not_interested" } : n === 4 ? { ...b, signal: "seen" } : b));
const done = base.map((b, n) => (n === 0 || n === 2 ? { ...b, queued: true } : n === 3 ? { ...b, signal: "not_interested" } : { ...b, signal: "seen" }));
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const ALL = SET === "width" ? [[360, 780], [1024, 768], [1280, 800], [1440, 900], [1680, 1050], [1920, 1080]] : [[360, 780], [390, 844], [1024, 768], [1440, 900], [1920, 1080]];
const SIZES = ALL.filter(([w, h]) => !ONLY_SIZE || ONLY_SIZE === `${w}x${h}`);
const SCHEMES = ["light", "dark"].filter((s) => !ONLY_SCHEME || ONLY_SCHEME === s);
const browser = await chromium.launch();
const enter = async (page) => {
  await page.fill('input[type="email"]', "reader@example.com");
  await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810");
  await page.click('button[type="submit"]');
  await page.waitForSelector(".nav");
};
const settle = async (page) => { await page.waitForLoadState("networkidle"); await page.waitForTimeout(500); };
for (const [w, h] of SIZES) {
  const phone = w < 500;
  for (const scheme of SCHEMES) {
    const name = (n) => `${OUT}/${w}x${h}-${scheme}-${n}.png`;
    const shot = async (page, n) => { await settle(page); await page.screenshot({ path: name(n) }); };
    const go = async (page, path) => { await page.goto(BASE + path); await settle(page); };
    const open = async (items, door) => {
      await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: "zh" });
      if (items) await post("/__test/today-items", { items });
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, colorScheme: scheme, reducedMotion: "reduce", locale: "zh-CN", timezoneId: "Asia/Shanghai", hasTouch: phone, isMobile: phone });
      const page = await ctx.newPage();
      await page.addInitScript(() => { localStorage.setItem("ke.lang", "zh"); localStorage.setItem("ke.install.closed", "1"); });
      await page.goto(BASE + "/");
      await page.waitForSelector('input[type="email"]');
      if (door) await shot(page, door);
      await enter(page);
      return { ctx, page };
    };
    const foot = (page) => page.evaluate(() => { const el = document.querySelector(".split-panel") ?? document.scrollingElement; el.scrollTo(0, el.scrollHeight); });

    if (SET === "width") {
      const { ctx, page } = await open(null);
      await go(page, "/item/it_worth");
      await shot(page, phone ? "01-item-top" : "01-item-panel-top");
      await page.locator("details.original > summary").click();
      await foot(page);
      await shot(page, phone ? "02-item-original-open-foot" : "02-item-panel-original-open-foot");
      await go(page, "/item/it_triaged");
      if (await page.locator("details.original").count()) { if ((await page.locator("details.original").getAttribute("open")) === null) await page.locator("details.original > summary").click(); }
      await shot(page, "03-text-item-original");
      await go(page, "/notes/n1");
      await shot(page, "04-note");
      await foot(page);
      await shot(page, "05-note-foot");
      await go(page, "/digest");
      await shot(page, "06-digest");
      await go(page, "/assistants");
      await shot(page, "07-settings");
      await go(page, "/assistants/account");
      await shot(page, "08-settings-account");
      await go(page, "/assistants/rules");
      await shot(page, "09-settings-rules");
      await ctx.close();
      console.log(`${w}x${h} ${scheme} done`);
      continue;
    }

    // The fake's own seed: an item with everything on its page, the settings, the notes, Feedback.
    {
      const { ctx, page } = await open(null, "16-door");
      await go(page, "/item/it_worth");
      await shot(page, phone ? "02-item-top" : "02-item-panel-top");
      await foot(page);
      await shot(page, phone ? "03-item-foot" : "03-item-panel-foot");
      await go(page, "/item/it_know");
      await page.click('[data-act="seen"]');
      await go(page, "/item/it_know");
      await foot(page);
      await shot(page, phone ? "04-item-handled-foot" : "04-item-panel-handled-foot");
      await go(page, "/notes");
      await shot(page, "07-notes");
      await go(page, "/notes/n1");
      await shot(page, "07b-note");
      await go(page, "/notes/queue?read=d2_q1");
      await shot(page, "07c-deep-read");
      await go(page, "/digest");
      await shot(page, "18-digest-foot");
      await go(page, "/assistants");
      await shot(page, "08-settings");
      await go(page, "/assistants/account");
      await shot(page, "09-settings-account");
      await go(page, "/feedback");
      await shot(page, "15-feedback-select-and-box");
      await go(page, "/calendar");
      await shot(page, "17-calendar");
      await ctx.close();
    }
    // Today with cards: the list, one card open, the bottom card, what was handled, a notice, the "+", the search.
    {
      const { ctx, page } = await open(many);
      await page.waitForSelector('[data-part="list"]');
      if (phone) {
        await shot(page, "01-today");
        await page.click('li[data-item="it_2"] a');
        await page.waitForSelector(".sheet");
        await shot(page, "05-bottom-card");
        await page.click('.sheet [data-act="seen"]');
        await page.waitForSelector('[data-testid="said"]:visible');
        await shot(page, "12-notice-over-cards");
      } else {
        await page.click('li[data-item="it_1"] a');
        await page.waitForSelector('[data-testid="panel-foot"]');
        await shot(page, "01-today-one-open");
        await page.click('.panel-row [data-act="deep_dive"]');
        await page.waitForSelector(".sheet");
        await shot(page, "05-deep-dive-card");
        await page.keyboard.press("Escape");
        await page.click('li[data-item="it_2"] a');
        await page.click('.panel-row [data-act="seen"]');
        await page.waitForSelector('[data-testid="said"]:visible');
        await shot(page, "12-notice");
      }
      await ctx.close();
    }
    {
      const { ctx, page } = await open(many);
      await page.waitForSelector('[data-part="list"]');
      await settle(page);
      await page.click('[data-testid="today-search-open"]');
      await page.waitForSelector(".today-search input");
      await shot(page, "14-search-open");
      await ctx.close();
    }
    {
      const { ctx, page } = await open(many);
      await page.waitForSelector('[data-part="list"]');
      await settle(page);
      await page.click(".dock-plus");
      await page.waitForTimeout(500);
      await shot(page, "13-plus-box");
      await ctx.close();
    }
    {
      const { ctx, page } = await open(many);
      await page.waitForSelector('[data-part="list"]');
      await settle(page);
      await page.evaluate(() => { const el = document.querySelector(".split-list") ?? document.scrollingElement; el.scrollTo(0, el.scrollHeight); });
      await shot(page, "10-handled-shut");
      await page.click('[data-testid="today-handled"] button');
      await page.evaluate(() => { const el = document.querySelector(".split-list") ?? document.scrollingElement; el.scrollTo(0, el.scrollHeight); });
      await shot(page, "10b-handled-open");
      await ctx.close();
    }
    {
      const { ctx, page } = await open(done);
      await page.waitForSelector('[data-testid="today-caught-up"]');
      await shot(page, "11-all-clear");
      await ctx.close();
    }
    console.log(`${w}x${h} ${scheme} done`);
  }
}
await browser.close();
