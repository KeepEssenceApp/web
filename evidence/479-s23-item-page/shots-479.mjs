// The pictures for web#479, before and after: a phone 360 wide (732 of the page showing, as the tester's S23), light and dark.
//   node shots-479.mjs <BASE_URL> <OUT_DIR>      (a stand-in core must be up: PORT=<n> node dev/fake-core.mjs)
import { chromium } from "@playwright/test";
import fs from "node:fs";
const [BASE, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const post = (path, data) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); });
const browser = await chromium.launch();
for (const scheme of ["light", "dark"]) {
  await post("/__test/reset", { account_lang: "zh" });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 732 }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce", locale: "zh-CN", timezoneId: "Asia/Shanghai", hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(BASE + "/");
  await page.fill('input[type="email"]', "reader@example.com"); await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810"); await page.click('button[type="submit"]');
  await page.waitForSelector(".nav");
  await page.goto(BASE + "/item/it_worth");
  await page.waitForSelector(".actionbar"); await page.waitForLoadState("networkidle"); await page.waitForTimeout(400);
  const shot = (n) => page.screenshot({ path: `${OUT}/360-${scheme}-${n}.png` });
  // What is pressed is outlined for the picture only: the box of the way back and of the address.
  const outline = (on) => page.evaluate((v) => { for (const el of document.querySelectorAll('.item-top a.back, details.original a.link.break')) el.style.outline = v ? "1px dashed currentColor" : ""; }, on);
  await outline(true); await shot("1-back-pressed-box"); await outline(false);
  await page.evaluate(() => { document.querySelector("details.original").open = true; });
  await page.locator("details.original a.link.break").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  await shot("2-original-address");
  await outline(true); await shot("1-address-pressed-box"); await outline(false);
  await page.evaluate(() => { document.querySelector("details.original").open = false; });
  // Where the tester saw the actions over "聊聊这一条": the page scrolled by hand to 612.
  await page.evaluate(() => scrollTo(0, 612)); await page.waitForTimeout(200);
  await shot("4-scrolled-by-hand-to-612");
  // Brought into view by the page itself.
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('[data-testid="chat-open"]').evaluate((el) => el.scrollIntoView({ block: "end" })); await page.waitForTimeout(200);
  await shot("4-chat-brought-into-view");
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator(".btn.quiet.danger").evaluate((el) => el.scrollIntoView({ block: "end" })); await page.waitForTimeout(200);
  await shot("4-last-row-brought-into-view");
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(200);
  await shot("4-end-of-page");
  // The list a select opens. Before, it is the system's and a headless browser draws none of it.
  await page.locator('[data-testid="kept-for"]').click(); await page.waitForTimeout(400);
  await shot("3-select-open");
  await page.keyboard.press("Escape");
  // The page says it is light while the system is dark (and the other way round): what the tester's phone had.
  await page.evaluate((s) => { document.documentElement.dataset.theme = s; }, scheme === "dark" ? "light" : "dark");
  await page.locator('[data-testid="kept-for"]').click(); await page.waitForTimeout(400);
  await shot(`3-select-open-page-${scheme === "dark" ? "light" : "dark"}-system-${scheme}`);
  await ctx.close();
}
await browser.close();
