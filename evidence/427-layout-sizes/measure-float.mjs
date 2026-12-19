// How far what floats (the row at the foot, a notice) stands out from a card under it: the colours just outside its edge.
import { chromium } from "@playwright/test";
import fs from "node:fs";
const OUT = process.argv[3]; fs.mkdirSync(OUT, { recursive: true }); const rows = [];
const BASE = process.argv[2];
const H = 3600e3;
const items = Array.from({ length: 12 }, (_, n) => ({ id: `it_${n + 1}`, title: `第 ${n + 1} 条：一份活只归一个人`, url: "https://blog.example.dev/x", age_ms: (n + 1) * 0.3 * H, analysis: { verdict: "good_to_know", summary: "讲清楚了认领和租约怎么配合，过期之后别人接着做也不出乱子。讲清楚了认领和租约怎么配合。" } }));
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 1000) / 1000; };
const hex = (c) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
const browser = await chromium.launch();
for (const [w, h] of [[390, 844], [1440, 900]]) {
  for (const scheme of ["light", "dark"]) {
    await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: "zh" });
    await post("/__test/today-items", { items });
    const phone = w < 500;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: "reduce", locale: "zh-CN", hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    await page.goto(BASE + "/");
    await page.fill('input[type="email"]', "reader@example.com"); await page.click('button[type="submit"]');
    await page.fill('input[name="code"]', "246810"); await page.click('button[type="submit"]');
    await page.waitForSelector('[data-part="list"]'); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
    const sample = async (selector, label) => {
      // Scroll the list so that a card lies under the thing's upper edge, with the card's own edge well away from it.
      const at = await page.evaluate((sel) => {
        const el = document.querySelector(sel); if (!el) return null;
        const r = el.getBoundingClientRect();
        const scroller = document.querySelector(".split-list") ?? document.scrollingElement;
        const cards = [...document.querySelectorAll("a.tcard")];
        const c = cards.find((k) => k.getBoundingClientRect().top > r.top - 60) ?? cards.at(-1);
        scroller.scrollBy(0, c.getBoundingClientRect().top - (r.top - 60));
        const x = Math.round(r.left + r.width * 0.3);
        const under = document.elementsFromPoint(x, r.top - 6).some((e) => e.classList?.contains("tcard"));
        return { top: Math.round(r.top), x, under, shadow: getComputedStyle(el).boxShadow, border: getComputedStyle(el).borderTopColor, bg: getComputedStyle(el).backgroundColor };
      }, selector);
      if (!at) return console.log(w, scheme, label, "not there");
      await page.waitForTimeout(300);
      const top = await page.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().top), selector);
      const file = `${OUT}/${w}-${scheme}-${label.replace(/\W+/g, "_")}.png`;
      await page.screenshot({ path: file });
      rows.push({ w, scheme, label, file, x: at.x, edge: top, dir: -1, overCard: at.under, css: at.shadow });
    };
    await sample(".nav", "row at the foot");
    await sample(".dock-plus", "+");
    // A notice: mark one seen.
    if (phone) { await page.locator("a.tcard").nth(3).click(); await page.waitForSelector(".sheet"); await page.click('.sheet [data-act="seen"]'); }
    else { await page.locator("a.tcard").nth(3).click(); await page.click('.panel-row [data-act="seen"]'); }
    await page.waitForSelector('[data-testid="said"]:visible'); await page.waitForTimeout(500);
    const said = await page.evaluate(() => { const el = [...document.querySelectorAll('[data-testid="said"]')].find((e) => e.getBoundingClientRect().width > 0); const r = el.getBoundingClientRect(); const x = Math.round(r.left + 40); const below = document.elementsFromPoint(x, r.bottom + 6).map((e) => e.className).slice(0, 3); return { bottom: Math.round(r.bottom), top: Math.round(r.top), x, below, at: el.dataset.at, shadow: getComputedStyle(el).boxShadow, bg: getComputedStyle(el).backgroundColor }; });
    const file = `${OUT}/${w}-${scheme}-notice.png`;
    await page.screenshot({ path: file });
    rows.push({ w, scheme, label: "notice", file, x: said.x, edge: said.bottom - 1, dir: 1, under: said.below, at: said.at, css: said.shadow });
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows, null, 1));
