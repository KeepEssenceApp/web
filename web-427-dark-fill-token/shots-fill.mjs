// shots-fill.mjs <out dir> <label>=<port> …: web#427, the dark fill read from the token.
// Each label is a build of one checkout served by its own dev/fake-core.mjs on its port (this machine only), made-up
// content. Every kind of picture is taken for each label in turn, within one minute of the clock: the pages say the
// minute a thing was saved at, and two pictures a minute apart differ by that digit.
// Emulated: Playwright's "Galaxy S24" descriptor (360x780, DPR 3, touch, Android UA; this Playwright has no
// "Galaxy S23", the same choice as internal-qa#194 c8104249023) and a 1280x860 desktop. NOT a real device.
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";
const [OUT, ...pairs] = process.argv.slice(2);
const LABELS = pairs.map((p) => p.split("="));
let label, BASE, out, numbers;
const post = async (path, body = {}) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`);
  return r.json();
};
const MIN = 60e3;
const an = (verdict, summary) => ({ verdict, summary, points: ["编的要点一。", "编的要点二。"] });
// The same five and the same three as internal-qa#194 c8104249023 (its s23.mjs), so the pictures can be laid beside its.
const FIVE = [
  { kind: "link", title: "Example Domain", url: "https://example.org/", age_ms: 3 * MIN, analysis: an("skippable", "The standard placeholder page for Example Domain, reserved for use in documentation examples without prior coordination.") },
  { kind: "text", title: "【测试数据】学英语：每天听十分钟播客，把听不懂的句子抄下来，周末再集中复习", age_ms: 3 * MIN + 1000, analysis: an("skippable", "一条英语学习备忘：每天听十分钟播客，抄下难句，周末集中复习。") },
  { kind: "text", title: "【测试数据】旅行计划：春天去看樱花，提前两个月订房，行李只带一个登机箱", age_ms: 3 * MIN + 2000, analysis: an("good_to_know", "一条关于春季赏樱的旅行备忘，含提前订房和轻装出行的安排。") },
  { kind: "text", title: "【测试数据】家务安排：周三换床单，周六擦窗户，月底清理一次冰箱", age_ms: 3 * MIN + 3000, analysis: an("good_to_know", "一条简短的家务安排备忘，涉及换床单、擦窗户和清理冰箱。") },
  { kind: "text", title: "【测试数据】手冲咖啡：水温九十二度，粉水比一比十六，闷蒸三十秒", age_ms: 3 * MIN + 4000, analysis: an("good_to_know", "一条关于手冲咖啡水温、粉水比和闷蒸时间的简短备忘。") },
];
const THREE = [1, 2, 3].map((n) => ({ kind: "text", title: `【测试数据】进摘要的第 ${n} 条`, age_ms: 20 * MIN + n * 1000, analysis: an("good_to_know", "编的一句概述。") }));
const seed = async () => { await post("/__test/reset"); await post("/__test/today-items", { items: THREE }); await post("/__test/digest-today"); return post("/__test/today-items", { items: FIVE }); };

const browser = await chromium.launch({ headless: true });
const emulated = { emulated: `Playwright Chromium ${browser.version()} headless; phone = descriptor "Galaxy S24" (no "Galaxy S23" in this Playwright), desktop = 1280x860; NOT a real device` };
const all = Object.fromEntries(LABELS.map(([l]) => [l, { label: l, ...emulated, runs: {}, pageErrors: [] }]));

async function signedIn(options) {
  const ctx = await browser.newContext({ locale: "zh-CN", timezoneId: "Asia/Shanghai", reducedMotion: "reduce", serviceWorkers: "block", ...options });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => numbers.pageErrors.push(String(e.message).slice(0, 160)));
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').fill("reader@example.com");
  await page.locator('button[type="submit"]').click();
  await page.locator('input[name="code"]').waitFor();
  await page.locator('input[name="code"]').fill("246810"); // the fake core's fixed code
  await page.locator('button[type="submit"]').click();
  await page.locator('input[name="code"]').waitFor({ state: "detached" });
  return { ctx, page };
}
// What stands still: fonts in, nothing animating, and the same boxes 1.2 s apart.
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity).length === 0);
}
// The fill as the page has it: the token on the root, and a probe painted with it.
const fill = (page) => page.evaluate(() => {
  const probe = document.createElement("i"); probe.style.backgroundColor = "var(--ke-fill)"; document.body.append(probe);
  const said = { token: getComputedStyle(document.documentElement).getPropertyValue("--ke-fill").trim(), probe: getComputedStyle(probe).backgroundColor };
  probe.remove(); return said;
});
const quiet = (page) => page.evaluate(() => [...document.querySelectorAll(".btn.quiet")].filter((b) => b.getClientRects().length).map((b) => {
  const s = getComputedStyle(b);
  return { words: b.textContent.trim().slice(0, 16), act: b.dataset.act ?? b.dataset.testid ?? null, backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage, borderColor: s.borderTopColor, color: s.color };
}));

async function today(scheme) {
  await seed();
  const { ctx, page } = await signedIn({ ...devices["Galaxy S24"], colorScheme: scheme });
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.locator("li.today-row").nth(4).waitFor({ state: "attached" });
  await page.locator('[data-testid="today-line"]').waitFor();
  await settle(page);
  const measure = () => page.evaluate(() => {
    const r1 = (n) => Math.round(n * 10) / 10, vh = window.innerHeight;
    const cards = [...document.querySelectorAll("li.today-row")].map((row) => { const b = row.getBoundingClientRect(); return { top: r1(b.top), bottom: r1(b.bottom) }; });
    const fixed = [...document.querySelectorAll("body *")].filter((e) => { const p = getComputedStyle(e).position; if (p !== "fixed" && p !== "sticky") return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < vh; }).map((e) => r1(e.getBoundingClientRect().top)).filter((t) => t > vh / 2);
    const foot = fixed.length ? Math.min(...fixed) : vh;
    const whole = cards.filter((c) => c.top >= 0 && c.bottom <= foot);
    const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : null; };
    return { viewport: { w: window.innerWidth, h: vh, dpr: devicePixelRatio }, prefersDark: matchMedia("(prefers-color-scheme: dark)").matches, cards, foot, wholeCards: whole.length, margin: whole.length ? r1(foot - whole[whole.length - 1].bottom) : null,
      line: document.querySelector('[data-testid="today-line"]')?.textContent.trim() ?? null,
      colours: { page: getComputedStyle(document.body).backgroundColor, card: bg("li.today-row .tcard") ?? bg("li.today-row"), line: bg('[data-testid="today-line"]'), nav: bg("nav.nav"), plus: bg('[data-testid="dock-plus"]'), text: getComputedStyle(document.body).color } };
  });
  const m1 = await measure(); await page.waitForTimeout(1200); const m = await measure();
  m.stable = JSON.stringify(m1) === JSON.stringify(m);
  m.fill = await fill(page);
  await page.screenshot({ path: `${out}/today-${scheme}.png` });
  numbers.runs[`today-${scheme} (S23 size)`] = m;
  await ctx.close();
}

// The item's page on the phone, dark: its buttons that are not the main one.
async function itemPage() {
  const seeded = await seed();
  const { ctx, page } = await signedIn({ ...devices["Galaxy S24"], colorScheme: "dark" });
  await page.goto(`${BASE}/item/${seeded.ids[2]}`, { waitUntil: "domcontentloaded" });
  await page.locator(".btn.quiet").first().waitFor();
  await settle(page);
  const m = { fill: await fill(page), quiet: await quiet(page) };
  await page.screenshot({ path: `${out}/item-dark.png` });
  await page.locator('.btn.quiet[data-act="seen"]').screenshot({ path: `${out}/item-dark-quiet-button.png` });
  // The other way the dark ground is chosen (the app's own switch, the system light): what is said, no picture.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  m.bySwitch = { fill: await fill(page), quiet: await quiet(page) };
  // And the light ground, which this change leaves alone.
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  m.light = { fill: await fill(page) };
  numbers.runs["item page, dark (S23 size)"] = m;
  await ctx.close();
}

// A desktop, dark: Today with one card open beside the list (the card that is chosen: the fill and the 2 px frame).
async function chosen() {
  await seed();
  const { ctx, page } = await signedIn({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, colorScheme: "dark" });
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.locator("li.today-row").nth(4).waitFor({ state: "attached" });
  await page.locator("li.today-row").nth(2).locator("[data-open]").first().click();
  const card = page.locator('.tcard[aria-current="true"]');
  await card.waitFor();
  await page.locator(".btn.quiet").first().waitFor();
  await settle(page);
  const m = { fill: await fill(page), quiet: await quiet(page), card: await card.evaluate((el) => { const s = getComputedStyle(el); return { backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage, outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`, outlineOffset: s.outlineOffset, border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}` }; }),
    notChosen: await page.locator("li.today-row .tcard:not([aria-current])").first().evaluate((el) => { const s = getComputedStyle(el); return { backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage, border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}` }; }) };
  await page.screenshot({ path: `${out}/desk-chosen-dark.png` });
  await card.screenshot({ path: `${out}/desk-chosen-dark-card.png` });
  await page.locator('.btn.quiet[data-act="seen"]').screenshot({ path: `${out}/desk-chosen-dark-quiet-button.png` });
  numbers.runs["desktop 1280x860, dark, a card chosen"] = m;
  await ctx.close();
}

// One kind of picture for every label, all inside one minute of the clock.
async function each(kind) {
  while (new Date().getSeconds() > 15 || new Date().getSeconds() < 2) await new Promise((r) => setTimeout(r, 500));
  const from = new Date();
  for (const [l, port] of LABELS) { label = l; BASE = `http://127.0.0.1:${port}`; out = `${OUT}/${l}`; numbers = all[l]; fs.mkdirSync(out, { recursive: true }); await kind(); }
  const to = new Date();
  console.log(`${kind.name || "today"}: ${from.toTimeString().slice(0, 8)} to ${to.toTimeString().slice(0, 8)}${from.getMinutes() === to.getMinutes() ? "" : " NOT WITHIN ONE MINUTE"}`);
}
try {
  await each(() => today("light"));
  await each(() => today("dark"));
  await each(itemPage);
  await each(chosen);
} finally {
  for (const [l, port] of LABELS) { fs.writeFileSync(`${OUT}/${l}/numbers.json`, JSON.stringify(all[l], null, 1) + "\n"); await fetch(`http://127.0.0.1:${port}/__test/reset`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {}); }
  await browser.close();
}
for (const [l] of LABELS) console.log(`${l}: ` + Object.entries(all[l].runs).map(([k, v]) => `${k}: ${v.wholeCards !== undefined ? `whole ${v.wholeCards} margin ${v.margin} stable ${v.stable} ` : ""}fill ${v.fill.token} -> ${v.fill.probe}`).join(" | ") + ` | page errors ${all[l].pageErrors.length}`);
