// Scratch: the pictures for web#415 (why nothing of an item was had; a link's pictures above its reading). Run from the
// web checkout that has the change, built (`npm run build`), with its fake up: PORT=8895 node dev/fake-core.mjs
// node shots-415.mjs <out dir>
// Everything drawn is made up: the post, its address, its pictures (the fake's coloured rectangles).
import { chromium } from "@playwright/test";
const BASE = "http://127.0.0.1:8895";
const OUT = process.argv[2];
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data ?? {}) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const ID = "p_made_up";
const item = (lang, more) => ({ id: ID, title: lang === "zh" ? "编的一条帖子" : "A made-up post", url: "https://posts.example/p/MadeUp0415", age_ms: 3 * 3600e3, ...more });
const notHad = (more = {}) => ({ content_unavailable: true, analysis: { unavailable: true }, ...more });
const had = (lang) => ({ analysis: { summary: lang === "zh" ? "编的一句概述，只为这张图。" : "A made-up summary, for this picture only.", points: [lang === "zh" ? "编的第一条要点。" : "A made-up first point."] } });
// name -> what the item is, and its pictures: [count, missing, sizes]
const STATES = {
  "reason-video_only": [(l) => notHad({ unavailable_reason: "video_only" })],
  "reason-app_only": [(l) => notHad({ unavailable_reason: "app_only" })],
  "reason-login": [(l) => notHad({ unavailable_reason: "login" })],
  "reason-not_found": [(l) => notHad({ unavailable_reason: "not_found" })],
  "fallback-no-key": [(l) => notHad()],
  "fallback-unknown-value": [(l) => notHad({ unavailable_reason: "paywall" })],
  "picture-one-tall": [had, [1, [], [[1080, 2250]]]],
  "picture-three": [had, [3, [], [[1080, 2250], [1600, 900], [1080, 1080]]]],
  "picture-gone": [had, [1, [1]]],
  "picture-none": [had],
};
const browser = await chromium.launch();
const measured = {};
for (const lang of ["zh", "en"]) for (const [w, h] of [[360, 780], [1440, 900]]) for (const scheme of ["light", "dark"]) {
  const phone = w < 761;
  await post("/__test/reset", lang === "en" ? { account_lang: "en" } : {});
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: scheme, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai", hasTouch: phone, isMobile: phone, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
  await page.goto(BASE + "/");
  await page.fill('input[type="email"]', "reader@example.com");
  await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810");
  await page.click('button[type="submit"]');
  await page.waitForSelector(".page.today");
  for (const [name, [what, pictures]] of Object.entries(STATES)) {
    await post("/__test/today-items", { items: [item(lang, what(lang))] });
    if (pictures) await post("/__test/attachments", { item_id: ID, count: pictures[0], missing: pictures[1], sizes: pictures[2] });
    await page.goto(`${BASE}/item/${ID}`);
    await page.waitForSelector(`[data-open-item="${ID}"] section.read`);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {}))));
    await page.waitForTimeout(300);
    measured[`${name} ${lang} ${w} ${scheme}`] = await page.evaluate((id) => {
      const root = document.querySelector(`[data-open-item="${id}"]`), box = (el) => el && (({ x, y, width, height }) => [x, y, width, height].map(Math.round))(el.getBoundingClientRect());
      return { heading: box(root.querySelector("section.read h2.label")), frames: [...root.querySelectorAll(".item-pictures .item-picture")].map(box), said: root.querySelector("section.read .summary, [data-testid=unavailable-said]")?.textContent, hint: root.querySelector("[data-testid=unavailable-hint]")?.textContent ?? null, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    }, ID);
    await page.screenshot({ path: `${OUT}/415-${name}-${w}x${h}-${lang}-${scheme}.png`, fullPage: phone });
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(measured, null, 1));
