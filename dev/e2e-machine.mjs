// What a machine sets the pages in, printed into the log of a run in a browser (web#406), so that two machines whose
// runs differ can be laid side by side: Playwright's version, its Chromium's own version, the font that browser
// takes for Chinese words under the app's font stack (`--ke-font` of design/tokens.css), and how wide ten Chinese
// characters are at 16 px. With a Chinese font that is 160; without one each is drawn as the missing-glyph box of a
// Latin font, 12 px wide, and a Chinese sentence is a quarter narrower: what should take two lines takes one.
// It says what it finds and holds nothing: nothing here makes a run red but a browser that does not start.
//
//   node dev/e2e-machine.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

const stack = /--ke-font:\s*([^;]+);/.exec(readFileSync(new URL("../design/tokens.css", import.meta.url), "utf8"))[1];
console.log(`Playwright ${createRequire(import.meta.url)("@playwright/test/package.json").version}`);
const browser = await chromium.launch();
try {
  console.log(`Chromium ${browser.version()}`);
  // The locale is the one every case runs in (playwright.config.ts).
  const page = await (await browser.newContext({ locale: "zh-CN" })).newPage();
  await page.setContent(`<html lang="zh-CN"><body><span id="words">今天的都看过了今天的</span></body></html>`);
  await page.locator("#words").evaluate((el, font) => Object.assign(el.style, { fontFamily: font, fontSize: "16px" }), stack);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#words" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  const width = await page.locator("#words").evaluate((el) => el.getBoundingClientRect().width);
  console.log(`Chinese words are set in: ${fonts.map((f) => `${f.familyName} (${f.postScriptName}, ${f.glyphCount} glyphs)`).join(", ") || "nothing"}`);
  console.log(`ten Chinese characters at 16 px: ${width} px wide`);
} finally {
  await browser.close();
}
