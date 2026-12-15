// Scratch: the pictures for web#382 (the short version of a daily digest). Run from the web checkout that has the
// change, with its fake up: PORT=8892 node dev/fake-core.mjs
// node shots-382.mjs <out dir>
import { chromium } from "@playwright/test";
const BASE = "http://127.0.0.1:8892";
const OUT = process.argv[2];
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data ?? {}) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const browser = await chromium.launch();
const read = {};
for (const lang of ["zh", "en"]) for (const [w, h] of [[360, 780], [1440, 900]]) for (const scheme of ["light", "dark"]) {
  await post("/__test/reset", {});
  // The first item worth a deep dive has no key fact: its card is the title alone.
  await post("/__test/digest-short", { lang, no_fact: true });
  const phone = w < 761;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: scheme, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai", hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
  await page.goto(BASE + "/digest");
  await page.fill('input[type="email"]', "reader@example.com");
  await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810");
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-testid="digest-byline"]');
  await page.waitForLoadState("networkidle");
  if (phone) await page.locator("details.rest summary").click();
  await page.waitForTimeout(400);
  read[`${lang} ${w} ${scheme}`] = await page.evaluate(() => {
    const by = document.querySelector('[data-testid="digest-byline"]'), s = getComputedStyle(by);
    return { byline: by.textContent, color: s.color, size: s.fontSize, parts: [...document.querySelectorAll("[data-part]")].map((e) => e.dataset.part), header: document.querySelector('[data-testid="digest-header"]')?.textContent, cards: document.querySelectorAll('[data-part="worth"] .card').length, rest: document.querySelectorAll(".rest-line").length, rows: document.querySelectorAll("a.drow[data-item]").length };
  });
  await page.screenshot({ path: `${OUT}/382-${w}x${h}-${lang}-${scheme}.png`, fullPage: phone });
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(read, null, 1));
