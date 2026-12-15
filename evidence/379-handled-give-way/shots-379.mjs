// Scratch: the pictures for web#379. PORT=8876 node dev/fake-core.mjs must be up.
// node shots-379.mjs <out dir>
import { chromium } from "@playwright/test";
const BASE = "http://127.0.0.1:8876";
const OUT = process.argv[2];
const H = 3600e3;
const A = (verdict, summary) => ({ verdict, summary });
const T = {
  zh: { short: ["短的一条", "评审意见", "新版本"], long: ["把评审意见写成可以执行的句子：说哪里、说为什么、说怎么改", "一份活只归一个人：认领、租约、重放，过期之后别人接着做", "某数据库发布了新的小版本，没有需要跟进的地方，只是例行更新"], left: "十分钟看懂向量检索" },
  en: { short: ["Short one", "Review notes", "New release"], long: ["Writing review comments as sentences someone can act on, three to a comment", "One job belongs to one worker: claims, leases and replays after they run out", "A database shipped a new minor version and there is nothing in it to follow up"], left: "Vector search in ten minutes" },
};
const seed = (lang, kind) => {
  const t = T[lang][kind];
  return [
    { id: "it_0", title: T[lang].left, url: "https://video.example.com/watch/vec", age_ms: 1 * H, analysis: A("good_to_know", "…") },
    { id: "it_1", title: t[0], url: "https://read.example.com/a", age_ms: 2 * H, expiry_days: 2, queued: true, analysis: A("worth_deep_dive", "…") },
    { id: "it_2", title: t[1], url: "https://read.example.com/b", age_ms: 3 * H, signal: "seen", analysis: A("good_to_know", "…") },
    { id: "it_3", title: t[2], url: "https://db.example.com/c", age_ms: 4 * H, signal: "not_interested", analysis: A("skippable", "…") },
  ];
};
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const browser = await chromium.launch();
const read = {};
for (const lang of ["zh", "en"]) for (const [w, h] of [[360, 780], [390, 844]]) for (const kind of ["short", "long"]) {
  await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: lang });
  await post("/__test/today-items", { items: seed(lang, kind) });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai", hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
  await page.goto(BASE + "/");
  await page.fill('input[type="email"]', "reader@example.com");
  await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810");
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-part="list"]');
  await page.waitForLoadState("networkidle");
  await page.click('[data-testid="today-handled"] button');
  await page.waitForTimeout(500);
  await page.locator('[data-testid="today-handled"]').scrollIntoViewIfNeeded();
  read[`${lang} ${w} ${kind}`] = await page.locator("li.tdone-row").evaluateAll((lis) => lis.map((li) => {
    const q = (s) => li.querySelector(s); const r = (e) => Math.round(e.getBoundingClientRect().width * 10) / 10;
    const cut = (e) => e.scrollWidth > e.clientWidth; const d = q('[data-testid="left"]');
    const t = q(".tdone-title"), n = q(".tdone-note"), m = q(".tdone-mark");
    return { id: li.dataset.item, row: r(li), title: r(t), title_cut: cut(t), note: r(n), mark_cut: cut(m), days_cut: d ? cut(d) : null, empty: Math.round((r(li) - r(t) - r(n)) * 10) / 10 };
  }));
  await page.screenshot({ path: `${OUT}/379-${w}x${h}-${lang}-${kind}-title.png` });
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(read, null, 1));
