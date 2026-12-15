// The pictures of the day that is done with the drawing of the desk (all clear). PORT=8871 node dev/fake-core.mjs must be up.
import { chromium } from "@playwright/test";
const BASE = "http://127.0.0.1:8871";
const OUT = process.argv[2];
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
  for (const scheme of ["light", "dark"]) {
    for (const [w, h] of [[360, 780], [1440, 900]]) {
      await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: lang });
      await post("/__test/today-items", { items: done });
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: scheme, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai", hasTouch: w < 500, isMobile: w < 500 });
      const page = await ctx.newPage();
      await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
      await page.goto(BASE + "/");
      await page.fill('input[type="email"]', "reader@example.com");
      await page.click('button[type="submit"]');
      await page.fill('input[name="code"]', "246810");
      await page.click('button[type="submit"]');
      await page.waitForSelector('[data-testid="today-caught-up"]');
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/${w}x${h}-${lang}-${scheme}.png` });
      await ctx.close();
    }
  }
}
await browser.close();
