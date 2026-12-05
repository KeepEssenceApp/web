// node shots.mjs BASE OUT   (fake core serving the build of web `main`; run from a web checkout so @playwright/test resolves)
// web#150 step 0: the approval page as it is today, phone width, Chinese. Nothing in the app is changed.
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";
const [BASE, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const NAME = "存入 KeepEssence";
const URL_SAVED = "https://www.chaguan.example.org/posts/second-cup";
const LONG = "为什么第二杯茶总比第一杯好喝：水温、时间和茶叶舒展开之后发生的事，以及我用了三年才弄明白的一件小事";
const post = (p, data, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data) });
const browser = await chromium.launch();
async function shot(name, title) {
  await post("/__test/reset", {});
  const { code } = await (await post("/__test/device-code", { device_name: "KeepEssence iPhone", client: "shortcut", requested_tier: "save" })).json();
  const ctx = await browser.newContext({ ...devices["iPhone 15"], colorScheme: "light", locale: "zh-CN", timezoneId: "Asia/Shanghai" });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
  await page.goto(`${BASE}/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await page.fill('input[type="email"]', "reader@example.com");
  await page.click('button[type="submit"]');
  await page.fill('input[name="code"]', "246810");
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="code"]', { state: "detached" });
  await page.getByRole("button", { name: "允许" }).click();
  await page.waitForSelector('[data-testid="shortcut-return"]');
  const cred = await page.evaluate(() => localStorage.getItem("ke.credential"));
  const saved = await post("/v1/items", { kind: "link", url: URL_SAVED, ...(title ? { title } : {}) }, { authorization: `Bearer ${cred}`, "idempotency-key": `shots-${Date.now()}-${Math.random()}` });
  if (!saved.ok) throw new Error(`save ${saved.status}`);
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForSelector('[data-testid="approve-saved"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const box = async (id) => { const b = await page.getByTestId(id).boundingBox(); return b && { top: Math.round(b.y), height: Math.round(b.height) }; };
  console.log(name, "|", await page.getByTestId("approve-saved-item").innerText(), "| name", JSON.stringify(await box("approve-saved-item")), "| button", JSON.stringify(await box("approve-see")));
  await ctx.close();
}
await shot("01-approve-zh-site-name", null);
await shot("02-approve-zh-long-title", LONG);
await browser.close();
