// Scratch (not committed): the pictures for web#368. PORT=8871 node dev/fake-core.mjs must be up.
import { chromium } from "@playwright/test";
const BASE = "http://127.0.0.1:8871";
const OUT = process.argv[2] ?? "../today-handled-368-report";
const H = 3600e3;
const A = (verdict, summary) => ({ verdict, summary });
const base = [
  { id: "it_1", title: "一份活只归一个人：认领、租约、重放", url: "https://blog.example.dev/leases", age_ms: 0.4 * H, analysis: A("worth_deep_dive", "讲清楚了认领和租约怎么配合，过期之后别人接着做也不出乱子。") },
  { id: "it_2", title: "十分钟看懂向量检索", url: "https://video.example.com/watch/vec", age_ms: 1.2 * H, analysis: A("good_to_know", "向量检索擅长意思相近，不擅长一字不差；数据少时直接全扫。") },
  { id: "it_3", title: "把评审意见写成可以执行的句子", url: "https://read.example.com/review", age_ms: 2.5 * H, expiry_days: 2, analysis: A("worth_deep_dive", "说哪里、说为什么、说怎么改，三句话一条意见。") },
  { id: "it_4", title: "某数据库发布了新的小版本", url: "https://db.example.com/release", age_ms: 3.1 * H, analysis: A("skippable", "一条简短的更新，没有需要跟进的地方。") },
  { id: "it_5", title: "A short history of keyboard layouts and why QWERTY stayed", url: "https://read.example.com/keys", age_ms: 5 * H, analysis: A("good_to_know", "How the layout came about, in a few paragraphs.") },
];
const left2 = base.map((b, n) => (n === 2 ? { ...b, queued: true } : n === 3 ? { ...b, signal: "not_interested" } : n === 4 ? { ...b, signal: "seen" } : b));
const done = base.map((b, n) => (n === 0 || n === 2 ? { ...b, queued: true } : n === 3 ? { ...b, signal: "not_interested" } : { ...b, signal: "seen" }));
const doneNoDive = base.map((b, n) => (n === 3 ? { ...b, signal: "not_interested" } : { ...b, signal: "seen" }));
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const browser = await chromium.launch();
for (const lang of ["zh", "en"]) {
  for (const [w, h] of [[360, 780], [1440, 900]]) {
    const shot = async (name, items, { open = false, readDigest = false, after } = {}) => {
      await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: lang });
      await post("/__test/today-items", { items });
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai", hasTouch: w < 500, isMobile: w < 500 });
      const page = await ctx.newPage();
      await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
      await page.goto(BASE + "/");
      await page.fill('input[type="email"]', "reader@example.com");
      await page.click('button[type="submit"]');
      await page.fill('input[name="code"]', "246810");
      await page.click('button[type="submit"]');
      await page.waitForSelector('[data-part="list"]');
      if (readDigest) {
        await page.goto(BASE + "/digest");
        await page.waitForLoadState("networkidle");
        await page.evaluate(async () => {
          const c = localStorage.getItem("ke.credential");
          const d = await (await fetch("/v1/digests?limit=5", { headers: { authorization: `Bearer ${c}` } })).json();
          for (const g of d.digests) if (!g.read) await fetch(`/v1/digests/${g.day}/read`, { method: "POST", headers: { authorization: `Bearer ${c}` } });
        });
        await page.goto(BASE + "/");
        await page.waitForSelector('[data-part="list"]');
      }
      await page.waitForLoadState("networkidle");
      if (open) await page.click('[data-testid="today-handled"] button');
      if (after) await after(page);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${OUT}/${w}x${h}-${lang}-${name}.png` });
      await ctx.close();
    };
    if (!process.env.ONLY7) {
    await shot("1-two-left-shut", left2);
    await shot("2-open", left2, { open: true });
    await shot("3-all-done", done);
    await shot("4-all-done-no-digest-no-dive", doneNoDive, { readDigest: true });
    await shot("5-all-done-open", done, { open: true });
    }
    await shot("7-just-marked-card-stays", left2, { after: async (p) => { await p.click('li[data-item="it_2"] a'); await p.click('[data-act="seen"]:visible'); await p.waitForSelector('[data-testid="said"]:visible'); } });
    if (!process.env.ONLY7) await shot("6-filter-finds-handled", left2, { after: async (p) => { await p.click('[data-testid="today-search-button"], .today-search-button, [aria-label="筛选"], [aria-label="Filter"]'); await p.keyboard.type(lang === "zh" ? "数据库" : "keyboard"); } });
  }
}
await browser.close();
