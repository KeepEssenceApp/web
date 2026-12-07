// web#190: reads the settings' tab bar on a running build, for the pull request's numbers and pictures.
//   node measure.mjs <base url> <out dir> <tag>         (run from the worktree: its own @playwright/test is used)
// For Chinese and English: a Pixel 7 (412) and 320; a computer at 1280, 1099, 900, 800 and 761; each of the six pages
// opened by its address. Writes <out>/<tag>.json, a picture of the screen per page on the phone, and a small picture
// of what is drawn under the current page's tab (read row by row by pixels.py).
// Made-up data only (the fake core's seed). Nothing here is a test: the cases are e2e/web-190.spec.ts.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(process.cwd() + "/");
const { chromium, devices, request } = require("@playwright/test");

const [baseURL, out, tag] = process.argv.slice(2);
if (!baseURL || !out || !tag) { console.error("usage: measure.mjs <base url> <out dir> <tag>"); process.exit(64); }
fs.mkdirSync(path.join(out, tag), { recursive: true });

const PAGES = [
  { path: "/assistants", id: "assistants", zh: "助手", en: "Assistants" },
  { path: "/assistants/rules", id: "rules", zh: "规则", en: "Rules" },
  { path: "/assistants/devices", id: "devices", zh: "设备", en: "Devices" },
  { path: "/assistants/calendar", id: "calendar", zh: "我的月历", en: "My calendar" },
  { path: "/assistants/notify", id: "notify", zh: "通知", en: "Notifications" },
  { path: "/assistants/account", id: "account", zh: "账户", en: "Account" },
];

const read = () => {
  const bar = document.querySelector("nav.tabs");
  const r = bar.getBoundingClientRect();
  const cs = getComputedStyle(bar);
  const links = [...bar.querySelectorAll("a")];
  const tops = [...new Set(links.map((a) => Math.round(a.getBoundingClientRect().top)))].sort((a, b) => a - b);
  const n = (v) => Math.round(v * 100) / 100;
  const before = bar.scrollLeft; bar.scrollLeft = 240; const moved = bar.scrollLeft; bar.scrollLeft = before;
  const beforeY = bar.scrollTop; bar.scrollTop = 5; const movedY = bar.scrollTop; bar.scrollTop = beforeY;
  return {
    window: [innerWidth, innerHeight],
    doc: document.documentElement.scrollWidth,
    bar: { left: n(r.left), right: n(r.right), top: n(r.top), bottom: n(r.bottom), width: n(r.width), height: n(r.height),
      scrollWidth: bar.scrollWidth, clientWidth: bar.clientWidth, scrollHeight: bar.scrollHeight, clientHeight: bar.clientHeight,
      moved, movedY, overflow: `${cs.overflowX} ${cs.overflowY}`, wrap: cs.flexWrap, gap: `${cs.rowGap} ${cs.columnGap}`, direction: cs.flexDirection },
    tabs: links.map((a) => {
      const b = a.getBoundingClientRect();
      const c = getComputedStyle(a);
      return { text: a.textContent, current: a.getAttribute("aria-current") === "page", line: tops.indexOf(Math.round(b.top)),
        left: n(b.left), right: n(b.right), top: n(b.top), bottom: n(b.bottom), width: n(b.width), height: n(b.height),
        weight: c.fontWeight, color: c.color, under: `${c.borderBottomWidth} ${c.borderBottomStyle} ${c.borderBottomColor}` };
    }),
  };
};

async function signIn(page) {
  await page.goto("/assistants");
  await page.locator('input[type="email"]').fill("reader@example.com");
  await page.locator('button[type="submit"]').click();
  await page.locator('input[name="code"]').waitFor();
  await page.locator('input[name="code"]').fill("246810");
  await page.locator('button[type="submit"]').click();
  await page.locator("nav.tabs a").first().waitFor();
}

async function open(page, p, lang) {
  await page.goto(p.path);
  await page.locator('nav.tabs a[aria-current="page"]', { hasText: p[lang] }).waitFor();
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => { await document.fonts.ready; await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))); });
}

/** The typefaces the browser really drew a tab's letters with. */
async function facesOf(page, selector) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  await cdp.detach();
  return fonts.map((f) => `${f.familyName} (${f.glyphCount})`).join(", ");
}

const browser = await chromium.launch();
const all = { tag, baseURL, browser: browser.version(), at: new Date().toISOString(), runs: [] };
for (const lang of ["zh", "en"]) {
  const api = await request.newContext({ baseURL });
  const res = await api.post("/__test/reset", { data: lang === "en" ? { account_lang: "en" } : {} });
  if (!res.ok()) throw new Error(`reset ${res.status()}`);
  const common = { baseURL, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai" };
  const phone = await browser.newContext({ ...devices["Pixel 7"], ...common });
  const page = await phone.newPage();
  await signIn(page);
  const state = await phone.storageState();
  for (const width of [412, 320]) {
    if (width !== 412) await page.setViewportSize({ width, height: 720 });
    for (const p of PAGES) {
      await open(page, p, lang);
      const l = await page.evaluate(read);
      const run = { lang, kind: "phone", width, page: p.id, ...l };
      if (p.id === "notify") run.faces = { current: await facesOf(page, 'nav.tabs a[aria-current="page"]'), other: await facesOf(page, "nav.tabs a:not([aria-current])") };
      all.runs.push(run);
      await page.screenshot({ path: path.join(out, tag, `${lang}-${width}-${p.id}.png`) });
      // What is drawn under the current page's tab: 10 px above its lower edge to 6 px below, a little wider than the tab.
      const t = l.tabs.find((x) => x.current);
      // A tab that is off the screen (the row that scrolled sideways) has no such picture.
      if (t.right <= width) await page.screenshot({ path: path.join(out, tag, `under-${lang}-${width}-${p.id}.png`), clip: { x: Math.max(0, t.left - 6), y: t.bottom - 10, width: t.width + 12, height: 16 } });
    }
  }
  await phone.close();
  const desk = await browser.newContext({ ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 }, ...common, storageState: state });
  const dpage = await desk.newPage();
  for (const width of [1280, 1099, 900, 800, 761]) {
    await dpage.setViewportSize({ width, height: 860 });
    for (const p of PAGES) {
      await open(dpage, p, lang);
      all.runs.push({ lang, kind: "computer", width, page: p.id, ...(await dpage.evaluate(read)) });
      if (p.id === "notify" && (width === 1280 || width === 800 || width === 761)) await dpage.screenshot({ path: path.join(out, tag, `${lang}-${width}-${p.id}.png`) });
    }
  }
  await desk.close();
  await api.dispose();
}
await browser.close();
fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(all, null, 1) + "\n");
console.log(`${tag}: ${all.runs.length} readings from ${baseURL}, Chromium ${all.browser}`);
