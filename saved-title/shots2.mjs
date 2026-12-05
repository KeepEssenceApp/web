// node shots2.mjs BASE OUT   (fake core serving the build of the branch; run from a web checkout so @playwright/test resolves)
// web#150: the name's block two lines high. One address in four states on the approval page, and Today's card with the list under it.
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";
const [BASE, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const NAME = "存入 KeepEssence";
const URL_SAVED = "https://www.chaguan.example.org/posts/second-cup";
const ONE = "第二杯茶为什么更好喝";
const TWO = "为什么第二杯茶总比第一杯好喝：水温、时间和茶叶舒展开之后的事";
const LONG = "为什么第二杯茶总比第一杯好喝：水温、时间和茶叶舒展开之后发生的事，以及我用了三年才弄明白的一件小事";
const post = (p, data, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data) });
const browser = await chromium.launch();
const phone = () => browser.newContext({ ...devices["iPhone 15"], colorScheme: "light", locale: "zh-CN", timezoneId: "Asia/Shanghai" });
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, height: r.height }; }, sel);
const save = async (page, title) => {
  const cred = await page.evaluate(() => localStorage.getItem("ke.credential"));
  const saved = await post("/v1/items", { kind: "link", url: URL_SAVED, ...(title ? { title } : {}) }, { authorization: `Bearer ${cred}`, "idempotency-key": `shots-${Date.now()}-${Math.random()}` });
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
async function approve(name, title) {
  await post("/__test/reset", {});
  const { code } = await (await post("/__test/device-code", { device_name: "KeepEssence iPhone", client: "shortcut", requested_tier: "save" })).json();
  const ctx = await phone();
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
  await page.goto(`${BASE}/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await signIn(page);
  await page.getByRole("button", { name: "允许" }).click();
  await page.waitForSelector('[data-testid="shortcut-return"]');
  await save(page, title);
  await page.waitForSelector('[data-testid="approve-saved"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const m = { saved: await rect(page, '[data-testid="approve-saved"] h1'), name: await rect(page, '[data-testid="approve-saved-item"]'), button: await rect(page, '[data-testid="approve-see"]') };
  m.above = await page.evaluate(() => { const h = document.querySelector('[data-testid="approve-saved"]'); return [...document.querySelectorAll("img, svg")].filter((e) => e.getBoundingClientRect().top < h.getBoundingClientRect().top && e.getBoundingClientRect().height > 0).map((e) => ({ tag: e.tagName, top: e.getBoundingClientRect().top, height: e.getBoundingClientRect().height })); });
  m.lineHeight = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="approve-saved-item"]')).lineHeight);
  console.log(name, JSON.stringify(m));
  await ctx.close();
}
async function today(name, title, empty = false) {
  await post("/__test/reset", {});
  const ctx = await phone();
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
  await page.goto(BASE + "/");
  await signIn(page);
  await page.waitForSelector('[data-testid="install-card"]');
  if (empty) {
    // An account that has nothing yet, as a new user's: what the seed put in Today is deleted, as the user would.
    const authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential"))}`;
    const list = await (await fetch(BASE + "/v1/items?state=today&limit=100", { headers: { authorization } })).json();
    for (const item of list.items) await fetch(`${BASE}/v1/items/${item.id}`, { method: "DELETE", headers: { authorization } });
    await page.reload();
    await page.waitForSelector('[data-testid="install-card"]');
  }
  await Promise.all([page.waitForEvent("download"), page.getByTestId("install-card").getByTestId("install-main").click()]);
  await save(page, title);
  await page.waitForSelector('[data-testid="install-moment"][data-kind="saved"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(name, JSON.stringify({ row: await rect(page, ".today .title-clip"), card: await rect(page, '[data-testid="install-moment"]'), name: await rect(page, '[data-testid="install-moment-item"]'), see: await rect(page, '[data-testid="install-see"]') }));
  await ctx.close();
}
await approve("01-approve-site-name-one-line", null);
await approve("02-approve-title-one-line", ONE);
await approve("03-approve-title-two-lines", TWO);
await approve("04-approve-title-cut", LONG);
await today("05-today-card-and-list-site-name", null);
await today("06-today-card-and-list-title-two-lines", TWO);
await today("07-today-new-account-site-name", null, true);
await today("08-today-new-account-title-two-lines", TWO, true);
await browser.close();
