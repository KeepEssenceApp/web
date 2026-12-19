// The conversation's page, for web#427 A2: node shots-chat.mjs <BASE_URL> <OUT_DIR>
// Two pictures a size: the seed's item (a title of one line) and one saved with a longer title (two lines on a phone).
import { chromium } from "@playwright/test";
import fs from "node:fs";
const BASE = process.argv[2], OUT = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const browser = await chromium.launch();
for (const [w, h] of [[360, 780], [1440, 900]]) {
  const phone = w < 500;
  for (const scheme of ["light", "dark"]) {
    await post("/__test/reset", { no_digest_reason: "not_yet_time", account_lang: "zh" });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, colorScheme: scheme, reducedMotion: "reduce", locale: "zh-CN", timezoneId: "Asia/Shanghai", hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem("ke.lang", "zh"));
    await page.goto(BASE + "/");
    await page.fill('input[type="email"]', "reader@example.com"); await page.click('button[type="submit"]');
    await page.fill('input[name="code"]', "246810"); await page.click('button[type="submit"]');
    await page.waitForSelector(".nav");
    for (const [id, name] of [["it_worth", "14-chat"], ["it_long", "15-chat-title-two-lines"]]) {
      if (id === "it_long") await post("/__test/today-items", { items: [{ id: "it_long", title: "一份活只归一个人：认领、租约和重放放在一起讲清楚，过期之后别人怎么接着做", url: "https://blog.example.dev/leases-long", age_ms: 3600e3, analysis: { verdict: "worth_deep_dive", summary: "讲清楚了认领和租约怎么配合，过期之后别人接着做也不出乱子。" } }] });
      await page.goto(BASE + `/item/${id}/chat`);
      await page.waitForSelector(".chat-header h1"); await page.waitForLoadState("networkidle"); await page.waitForTimeout(500);
      await page.waitForTimeout(700);
      const m = await page.evaluate(() => { const t = document.querySelector(".chat-header h1"); if (!t) return { gone: document.body.innerText.slice(0, 80) }; return { words: t.textContent, line: getComputedStyle(t).lineHeight, title: t.getBoundingClientRect().height, head: document.querySelector(".chat-header").getBoundingClientRect().height }; });
      console.log(w, scheme, name, JSON.stringify(m));
      await page.screenshot({ path: `${OUT}/${w}x${h}-${scheme}-${name}.png` });
    }
    await ctx.close();
  }
}
await browser.close();
