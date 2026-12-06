// node shots4.mjs BASE OUT   (fake core serving the build of the branch; run from a web checkout so @playwright/test resolves)
// web#150, after the UX's reading of the first recordings: the card about the trial item follows the title too; the
// name is a shade lighter only while it is being read. Each run is recorded; a still before and after the change,
// and where the parts stand before and after. The recordings are cut to the part from "saved" on (ffmpeg).
import { chromium, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const [BASE, OUT, ONLY] = process.argv.slice(2);
/** `node shots4.mjs BASE OUT 07,08` runs only those. */
const wanted = (n) => !ONLY || ONLY.split(",").includes(n);
fs.mkdirSync(OUT, { recursive: true });
const NAME = "存入 KeepEssence";
const URL_SAVED = "https://www.chaguan.example.org/posts/second-cup";
const TWO = "为什么第二杯茶总比第一杯好喝：水温、时间和茶叶舒展开之后的事";
const AFTER_MS = 6000;
const post = (p, data, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data) });
const browser = await chromium.launch();
const phone = (dir) => browser.newContext({ ...devices["iPhone 15"], colorScheme: "light", locale: "zh-CN", timezoneId: "Asia/Shanghai", recordVideo: { dir, size: devices["iPhone 15"].viewport } });
const tops = (page, sels) => page.evaluate((ss) => Object.fromEntries(ss.map((s) => { const e = document.querySelector(s); const r = e?.getBoundingClientRect(); return [s, r ? { top: r.top, height: r.height } : null]; })), sels);
const save = async (page, data = { url: URL_SAVED }) => {
  const cred = await page.evaluate(() => localStorage.getItem("ke.credential"));
  const saved = await post("/v1/items", { kind: "link", ...data }, { authorization: `Bearer ${cred}`, "idempotency-key": `shots-${Date.now()}-${Math.random()}` });
  if (!saved.ok) throw new Error(`save ${saved.status}`);
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
};
const signIn = async (page) => {
  await page.fill('input[type="email"]', "reader@example.com");
  await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810");
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="code"]', { state: "detached" });
};
/** The recording from a second before "saved" to `until`, as a GIF that plays in a comment and as the webm itself. */
function cut(video, name, from, until) {
  const ss = Math.max(0, from / 1000 - 1).toFixed(2);
  const t = ((until - from) / 1000 + 1).toFixed(2);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", ss, "-t", t, "-i", video, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", `${OUT}/${name}.webm`]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", ss, "-t", t, "-i", video, "-vf", "fps=8,scale=393:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse", `${OUT}/${name}.gif`]);
}
const TRIAL = "https://www.keepessence.app/";
const TRIAL_TITLE = "KeepEssence：看到想留的，点一下就存进来，过后有人替你读";
const colour = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).color : null; }, sel);
const auth = async (page) => `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential"))}`;
/** A new user's account: what the seed put in Today is deleted. */
async function empty(page) {
  const authorization = await auth(page);
  const list = await (await fetch(BASE + "/v1/items?state=today&limit=100", { headers: { authorization } })).json();
  for (const item of list.items) await fetch(`${BASE}/v1/items/${item.id}`, { method: "DELETE", headers: { authorization } });
}
async function open(name, ending, title) {
  await post("/__test/reset", {});
  await post("/__test/link-title", ending === "title" ? { ending, after_ms: AFTER_MS, title } : { ending, after_ms: AFTER_MS });
  const dir = `${OUT}/.video-${name}`;
  const ctx = await phone(dir);
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
  return { dir, ctx, page, began: Date.now() };
}
async function close({ dir, ctx, page }, name, from, until) {
  const video = page.video();
  await ctx.close();
  if (until) cut(await video.path(), name, from, until);
  fs.rmSync(dir, { recursive: true, force: true });
}
async function today(page, { fresh }) {
  await page.goto(BASE + "/");
  await signIn(page);
  await page.waitForSelector('[data-testid="install-card"]');
  if (fresh) { await empty(page); await page.reload(); await page.waitForSelector('[data-testid="install-card"]'); }
}
async function approve(page) {
  const { code } = await (await post("/__test/device-code", { device_name: "KeepEssence iPhone", client: "shortcut", requested_tier: "save" })).json();
  await page.goto(`${BASE}/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await signIn(page);
  await page.getByRole("button", { name: "允许" }).click();
  await page.waitForSelector('[data-testid="shortcut-return"]');
}
/** From the name being there to its change (or to the core having said none will come), with stills and what stood where. */
async function watch(run, name, parts, nameSel, rowSel, ending, title, usualSel) {
  const { page, began } = run;
  await page.waitForSelector(nameSel);
  const savedAt = Date.now() - began;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}-1-before.png` });
  const before = await tops(page, parts);
  const said = { name: await page.textContent(nameSel), row: rowSel ? await page.textContent(rowSel) : undefined, colour: await colour(page, nameSel), usual: await colour(page, usualSel) };
  if (ending === "title") await page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent === t, [nameSel, title], { timeout: 20000 });
  else await page.waitForFunction((s) => !document.querySelector(s)?.classList.contains("by-site"), nameSel, { timeout: 20000 });
  const changedAt = Date.now() - began;
  const now = { name: await page.textContent(nameSel), row: rowSel ? await page.textContent(rowSel) : undefined, colour: await colour(page, nameSel) };
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}-2-after.png` });
  const after = await tops(page, parts);
  const state = await (await fetch(BASE + "/__test/state")).json();
  console.log(name, JSON.stringify({ said, now, same: JSON.stringify(before) === JSON.stringify(after), before, after, reads: Object.values(state.item_requests), loading: await page.locator("[aria-busy='true']").count() }));
  await close(run, name, savedAt, changedAt + 2500);
}
/** The card about the trial item, in a new user's account. */
async function trial(name, ending) {
  const run = await open(name, ending, TRIAL_TITLE);
  const { page } = run;
  await today(page, { fresh: true });
  await Promise.all([page.waitForEvent("download"), page.getByTestId("install-card").getByTestId("install-main").click()]);
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await page.getByTestId("install-try").click();
  await page.waitForFunction(() => !!localStorage.getItem("ke.install.tried"));
  await save(page, { url: TRIAL });
  await watch(run, name, ['[data-testid="install-trial"]', '[data-testid="install-trial-item"]', '[data-testid="install-trial-remove"]', '[data-testid="install-trial-keep"]', ".page.today .waiting", ".page.today .waiting .title-clip"],
    '[data-testid="install-trial-item"]', ".page.today .waiting .title-clip", ending, TRIAL_TITLE, '[data-testid="install-trial"] .install-saved');
}
const APPROVE = [".standalone-logo", '[data-testid="approve-saved"] h1', '[data-testid="approve-saved-item"]', '[data-testid="approve-see"]'];
if (wanted("04")) await trial("04-trial-title-comes", "title");
if (wanted("05")) await trial("05-trial-cannot-be-read", "unavailable");
if (wanted("06")) {
  // The approval page again, the page cannot be read: the name is lighter only until the core has said so.
  const name = "06-approve-cannot-be-read-usual-colour";
  const run = await open(name, "unavailable");
  await approve(run.page);
  await save(run.page);
  await watch(run, name, APPROVE, '[data-testid="approve-saved-item"]', undefined, "unavailable", undefined, '[data-testid="approve-saved"] h1');
}
if (wanted("07")) {
  // Today with several items nobody has read yet, the new one among them: what moves when its title comes.
  const name = "07-today-several-waiting";
  const run = await open(name, "title", TWO);
  const { page } = run;
  await today(page, { fresh: true });
  // These come with titles of their own; the hook leaves them be.
  for (const [i, title] of ["周末去哪儿买菜：三个早市的比较", "一口铸铁锅用十年是什么样子", "给阳台上的薄荷换盆"].entries()) await save(page, { url: `https://example.org/waiting-${i}`, title });
  // Saved a quarter of an hour ago, so that none of them is taken for the first save after the button was pressed.
  const authorization = await auth(page);
  for (const item of (await (await fetch(BASE + "/v1/items?state=today&limit=100", { headers: { authorization } })).json()).items) await post("/__test/item-age", { item_id: item.id, days: 0.01 });
  await page.reload();
  await page.waitForSelector('[data-testid="install-card"]');
  await Promise.all([page.waitForEvent("download"), page.getByTestId("install-card").getByTestId("install-main").click()]);
  await save(page);
  const rows = () => page.evaluate(() => [...document.querySelectorAll(".page.today .waiting")].map((e) => { const r = e.getBoundingClientRect(); return { name: e.querySelector(".title-clip")?.textContent, small: e.querySelector("p.small")?.textContent, top: r.top, height: r.height }; }));
  await page.waitForSelector('[data-testid="install-moment-item"]');
  const savedAt = Date.now() - run.began;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}-1-before.png` });
  const before = { card: await tops(page, ['[data-testid="install-moment"]']), rows: await rows(), foot: await tops(page, ["footer", ".page.today"]) };
  await page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent === t, ['[data-testid="install-moment-item"]', TWO], { timeout: 20000 });
  const changedAt = Date.now() - run.began;
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}-2-after.png` });
  console.log(name, JSON.stringify({ before, after: { card: await tops(page, ['[data-testid="install-moment"]']), rows: await rows(), foot: await tops(page, ["footer", ".page.today"]) } }));
  await close(run, name, savedAt, changedAt + 2500);
}
if (wanted("08")) {
  // Nothing ever comes: lighter for the minute it is read in, the usual colour after it. Stills only.
  const name = "08-approve-nothing-comes";
  const run = await open(name, "stays");
  const { page } = run;
  await approve(page);
  await save(page);
  const sel = '[data-testid="approve-saved-item"]';
  await page.waitForSelector(sel);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}-1-in-the-minute.png` });
  const during = { colour: await colour(page, sel), cls: await page.getAttribute(sel, "class") };
  await page.waitForFunction((s) => !document.querySelector(s)?.classList.contains("by-site"), sel, { timeout: 80000 });
  const at = Date.now() - run.began;
  await page.screenshot({ path: `${OUT}/${name}-2-after-the-minute.png` });
  console.log(name, JSON.stringify({ during, after: { colour: await colour(page, sel), cls: await page.getAttribute(sel, "class") }, usual: await colour(page, '[data-testid="approve-saved"] h1'), msFromOpen: at }));
  await close(run, name);
}
await browser.close();
