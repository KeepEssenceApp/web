// node shots3.mjs BASE OUT   (fake core serving the build of the branch; run from a web checkout so @playwright/test resolves)
// web#150: the name under "saved" follows the page's title. Each run is recorded; a still before and after the change,
// and where the parts stand before and after. The recordings are cut to the part from "saved" on (ffmpeg).
import { chromium, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const [BASE, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const NAME = "存入 KeepEssence";
const URL_SAVED = "https://www.chaguan.example.org/posts/second-cup";
const TWO = "为什么第二杯茶总比第一杯好喝：水温、时间和茶叶舒展开之后的事";
const AFTER_MS = 6000;
const post = (p, data, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data) });
const browser = await chromium.launch();
const phone = (dir) => browser.newContext({ ...devices["iPhone 15"], colorScheme: "light", locale: "zh-CN", timezoneId: "Asia/Shanghai", recordVideo: { dir, size: devices["iPhone 15"].viewport } });
const tops = (page, sels) => page.evaluate((ss) => Object.fromEntries(ss.map((s) => { const e = document.querySelector(s); const r = e?.getBoundingClientRect(); return [s, r ? { top: r.top, height: r.height } : null]; })), sels);
const save = async (page) => {
  const cred = await page.evaluate(() => localStorage.getItem("ke.credential"));
  const saved = await post("/v1/items", { kind: "link", url: URL_SAVED }, { authorization: `Bearer ${cred}`, "idempotency-key": `shots-${Date.now()}-${Math.random()}` });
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
async function run(name, where, ending, parts, nameSel, rowSel) {
  await post("/__test/reset", {});
  await post("/__test/link-title", ending === "title" ? { ending, after_ms: AFTER_MS, title: TWO } : { ending, after_ms: AFTER_MS });
  const dir = `${OUT}/.video-${name}`;
  const ctx = await phone(dir);
  const began = Date.now();
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
  if (where === "approve") {
    const { code } = await (await post("/__test/device-code", { device_name: "KeepEssence iPhone", client: "shortcut", requested_tier: "save" })).json();
    await page.goto(`${BASE}/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await signIn(page);
    await page.getByRole("button", { name: "允许" }).click();
    await page.waitForSelector('[data-testid="shortcut-return"]');
  } else {
    await page.goto(BASE + "/");
    await signIn(page);
    await page.waitForSelector('[data-testid="install-card"]');
    // A new user's account: what the seed put in Today is deleted, so the card and the item's row are on one screen.
    const authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential"))}`;
    const list = await (await fetch(BASE + "/v1/items?state=today&limit=100", { headers: { authorization } })).json();
    for (const item of list.items) await fetch(`${BASE}/v1/items/${item.id}`, { method: "DELETE", headers: { authorization } });
    await page.reload();
    await page.waitForSelector('[data-testid="install-card"]');
    await Promise.all([page.waitForEvent("download"), page.getByTestId("install-card").getByTestId("install-main").click()]);
  }
  await save(page);
  await page.waitForSelector(nameSel);
  const savedAt = Date.now() - began;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}-1-before.png` });
  const before = await tops(page, parts);
  const said = { name: await page.textContent(nameSel), row: rowSel ? await page.textContent(rowSel) : undefined };
  if (ending === "title") await page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent === t, [nameSel, TWO], { timeout: 20000 });
  else await page.waitForTimeout(AFTER_MS + 6000);
  const changedAt = Date.now() - began;
  // What the row says in the same moment, before anything else could have asked.
  const now = { name: await page.textContent(nameSel), row: rowSel ? await page.textContent(rowSel) : undefined };
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}-2-after.png` });
  const after = await tops(page, parts);
  const state = await (await fetch(BASE + "/__test/state")).json();
  console.log(name, JSON.stringify({ said, now, same: JSON.stringify(before) === JSON.stringify(after), before, after, reads: Object.values(state.item_requests), loading: await page.locator("[aria-busy='true']").count() }));
  const video = page.video();
  await ctx.close();
  cut(await video.path(), name, savedAt, changedAt + 2500);
  fs.rmSync(dir, { recursive: true, force: true });
}
const APPROVE = [".standalone-logo", '[data-testid="approve-saved"] h1', '[data-testid="approve-saved-item"]', '[data-testid="approve-see"]'];
const TODAY = ['[data-testid="install-moment"]', '[data-testid="install-moment-item"]', '[data-testid="install-see"]', ".page.today .waiting", ".page.today .waiting .title-clip"];
await run("01-approve-title-comes", "approve", "title", APPROVE, '[data-testid="approve-saved-item"]');
await run("02-today-title-comes", "today", "title", TODAY, '[data-testid="install-moment-item"]', ".page.today .waiting .title-clip");
await run("03-approve-cannot-be-read", "approve", "unavailable", APPROVE, '[data-testid="approve-saved-item"]');
await browser.close();
