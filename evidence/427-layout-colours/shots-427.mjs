// The pictures for web#427, before and after. A stand-in core must be up: PORT=<n> node dev/fake-core.mjs
//   node shots-427.mjs <BASE_URL> <OUT_DIR> [only: a size like 1440x900] [only: light|dark]
import { chromium } from "@playwright/test";
import fs from "node:fs";
const BASE = process.argv[2];
const OUT = process.argv[3];
const ONLY_SIZE = process.argv[4] || "";
const ONLY_SCHEME = process.argv[5] || "";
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
  { id: "it_7", title: "SQLite 的 WAL 模式到底快在哪里", url: "https://db.example.com/wal", age_ms: 7 * H, analysis: A("worth_deep_dive", "读不挡写、写不挡读；检查点什么时候做决定了尾延迟。") },
  { id: "it_8", title: "一张图看懂字体的字重", url: "https://type.example.com/weights", age_ms: 8 * H, analysis: A("skippable", "从 100 到 900 各叫什么，中文字体常缺中间几级。") },
];
const many = base.map((b, n) => (n === 3 ? { ...b, signal: "not_interested" } : n === 4 ? { ...b, signal: "seen" } : n === 7 ? { ...b, queued: true } : b));
const done = base.map((b, n) => (n === 0 || n === 2 ? { ...b, queued: true } : n === 3 ? { ...b, signal: "not_interested" } : { ...b, signal: "seen" }));
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const SIZES = [[360, 780], [390, 844], [1024, 768], [1440, 900], [1920, 1080]].filter(([w, h]) => !ONLY_SIZE || ONLY_SIZE === `${w}x${h}`);
const SCHEMES = ["light", "dark"].filter((s) => !ONLY_SCHEME || ONLY_SCHEME === s);
const browser = await chromium.launch();
const signIn = async (page) => {
  await page.goto(BASE + "/");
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
    const open = async (items) => {
      await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: "zh" });
      if (items) await post("/__test/today-items", { items });
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, colorScheme: scheme, reducedMotion: "reduce", locale: "zh-CN", timezoneId: "Asia/Shanghai", hasTouch: phone, isMobile: phone });
      const page = await ctx.newPage();
      await page.addInitScript(() => localStorage.setItem("ke.lang", "zh"));
      await signIn(page);
      return { ctx, page };
    };
    const name = (n) => `${OUT}/${w}x${h}-${scheme}-${n}.png`;
    const shot = async (page, n) => { await settle(page); await page.screenshot({ path: name(n) }); };
    const go = async (page, path) => { await page.goto(BASE + path); await settle(page); };

    // The fake's own seed: the daily digest, the notes, the settings, an item with everything on its page.
    {
      const { ctx, page } = await open(null);
      await go(page, "/item/it_worth");
      await shot(page, phone ? "02-item-top" : "02-item-panel-top");
      await page.evaluate(() => { const el = document.querySelector(".split-panel") ?? document.scrollingElement; el.scrollTo(0, el.scrollHeight); });
      await shot(page, phone ? "03-item-foot" : "03-item-panel-foot");
      const grid = page.locator(".form-grid").first();
      if (await grid.count()) { await grid.scrollIntoViewIfNeeded(); await grid.screenshot({ path: name("04-selects-close") }); }
      await go(page, "/digest");
      await shot(page, "06-digest");
      await go(page, "/notes");
      await shot(page, "07-notes");
      await go(page, "/assistants");
      await shot(page, "08-settings");
      await go(page, "/assistants/account");
      await shot(page, "09-settings-account");
      await ctx.close();
    }
    // Today with cards: the list, one card open, the bottom card, what was handled, a notice, the "+".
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
        await page.click('.panel-row [data-act="deep_dive"], .panel-row .actions .btn:not(.quiet)');
        await page.waitForSelector(".sheet");
        await shot(page, "05-deep-dive-card");
        await page.keyboard.press("Escape");
        await page.click('li[data-item="it_2"] a');
        await page.click('.panel-row [data-act="seen"]');
        await page.waitForSelector('[data-testid="said"]:visible');
        await shot(page, "12-notice");
        await page.click(".dock-plus");
        await page.waitForTimeout(400);
        await shot(page, "13-plus-box");
        await page.keyboard.press("Escape");
      }
      await ctx.close();
    }
    {
      const { ctx, page } = await open(many);
      await page.waitForSelector('[data-part="list"]');
      await settle(page);
      await page.click('[data-testid="today-handled"] button');
      await page.evaluate(() => { const el = document.querySelector(".split-list") ?? document.scrollingElement; el.scrollTo(0, el.scrollHeight); });
      await shot(page, "10-handled-open");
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
