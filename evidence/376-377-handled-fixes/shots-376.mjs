// Scratch (not committed to main): the pictures for web#376 and web#377. PORT=8876 node dev/fake-core.mjs must be up.
// node shots-376.mjs <out dir> <before|after>
import { chromium } from "@playwright/test";
const BASE = "http://127.0.0.1:8876";
const OUT = process.argv[2];
const TAG = process.argv[3];
const H = 3600e3;
const A = (verdict, summary) => ({ verdict, summary });
const base = [
  { id: "it_1", title: "一份活只归一个人：认领、租约、重放", url: "https://blog.example.dev/leases", age_ms: 0.4 * H, analysis: A("worth_deep_dive", "讲清楚了认领和租约怎么配合，过期之后别人接着做也不出乱子。") },
  { id: "it_2", title: "十分钟看懂向量检索", url: "https://video.example.com/watch/vec", age_ms: 1.2 * H, analysis: A("good_to_know", "向量检索擅长意思相近，不擅长一字不差；数据少时直接全扫。") },
  { id: "it_3", title: "把评审意见写成可以执行的句子", url: "https://read.example.com/review", age_ms: 2.5 * H, expiry_days: 2, analysis: A("worth_deep_dive", "说哪里、说为什么、说怎么改，三句话一条意见。") },
  { id: "it_4", title: "某数据库发布了新的小版本", url: "https://db.example.com/release", age_ms: 3.1 * H, analysis: A("skippable", "一条简短的更新，没有需要跟进的地方。") },
  { id: "it_5", title: "A short history of keyboard layouts and why QWERTY stayed", url: "https://read.example.com/keys", age_ms: 5 * H, expiry_days: 2, analysis: A("good_to_know", "How the layout came about, in a few paragraphs.") },
];
// One left (it_2); the rest dealt with.
const oneLeft = base.map((b, n) => (n === 1 ? b : n === 2 ? { ...b, queued: true } : n === 3 ? { ...b, signal: "not_interested" } : { ...b, signal: "seen" }));
// Two left; two in the queue with two days left, one not interested.
const rows = base.map((b, n) => (n === 2 || n === 4 ? { ...b, queued: true } : n === 3 ? { ...b, signal: "not_interested" } : b));
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const browser = await chromium.launch();
async function start(lang, w, h, items) {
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
  await page.waitForLoadState("networkidle");
  return { ctx, page };
}
const read = {};
// web#376: the last card marked on a desktop; the tick while the notice stands, and after it has gone.
for (const lang of ["zh", "en"]) {
  const { ctx, page } = await start(lang, 1440, 900, oneLeft);
  await page.click('li[data-item="it_2"] a');
  await page.click('[data-act="seen"]:visible');
  await page.waitForSelector('[data-testid="said"]:visible');
  await page.waitForSelector('[data-testid="today-caught-up"]');
  await page.waitForTimeout(700);
  const y = () => page.locator(".tcaught-tick").evaluate((el) => Math.round(el.getBoundingClientRect().top * 10) / 10);
  const y1 = await y();
  await page.screenshot({ path: `${OUT}/376-${TAG}-1440x900-${lang}-1-notice-stands.png` });
  await page.waitForSelector('[data-testid="said"]:visible', { state: "detached", timeout: 20000 }).catch(() => page.waitForFunction(() => ![...document.querySelectorAll('[data-testid="said"]')].some((e) => e.offsetParent), null, { timeout: 20000 }));
  await page.waitForTimeout(400);
  const y2 = await y();
  await page.screenshot({ path: `${OUT}/376-${TAG}-1440x900-${lang}-2-notice-gone.png` });
  read[`376 ${lang} 1440x900`] = { tick_y_with_notice: y1, tick_y_after: y2, moved: Math.round((y2 - y1) * 10) / 10 };
  await ctx.close();
}
// web#377: the lines under "Handled" on a narrow phone.
for (const lang of ["zh", "en"]) {
  for (const [w, h] of [[360, 780], [390, 844]]) {
    const { ctx, page } = await start(lang, w, h, rows);
    await page.click('[data-testid="today-handled"] button');
    await page.waitForTimeout(500);
    await page.locator('[data-testid="today-handled"]').scrollIntoViewIfNeeded();
    read[`377 ${lang} ${w}`] = await page.locator("li.tdone-row").evaluateAll((lis) => lis.map((li) => {
      const a = li.querySelector(".tdone"), t = li.querySelector(".tdone-title"), m = li.querySelector(".tdone-mark");
      const r = (e) => Math.round(e.getBoundingClientRect().width * 10) / 10;
      return { id: li.dataset.item, row: r(a), title: r(t), share: Math.round((r(t) / r(a)) * 100) + "%", mark_cut: m.scrollWidth > m.clientWidth };
    }));
    await page.screenshot({ path: `${OUT}/377-${TAG}-${w}x${h}-${lang}-handled-open.png` });
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(read, null, 1));
