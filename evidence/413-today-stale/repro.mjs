// web#413 read-only repro against a local core (Node) + web dist. Not part of the repo.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
const require = createRequire("/home/cheney/code/keepessence-v2/web-today-stale-413/");
const { chromium } = require("@playwright/test");

const DIR = "/tmp/ke413.CQNAQ8";
const BASE = "http://127.0.0.1:18413";
const env = Object.fromEntries(readFileSync(`${DIR}/app.env`, "utf8").split("\n").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const EMAIL = `probe${Date.now()}@example.com`;
const admin = (path, body) => fetch(BASE + path, { method: "POST", headers: { authorization: `Bearer ${env.ADMIN_SECRET}`, "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const db = new DatabaseSync(`${DIR}/data/core.sqlite`);
const out = (...a) => console.log(...a);

console.log("invite", (await admin("/admin/invites", { email: EMAIL })).status);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-AU", timezoneId: "Australia/Sydney" });
const page = await ctx.newPage();
const asks = [];
page.on("response", async (r) => {
  const u = new URL(r.url());
  if (u.pathname !== "/v1/items" || r.request().method() !== "GET") return;
  let ids = "?";
  try { ids = (await r.json()).items.map((i) => i.title).join(" | "); } catch {}
  asks.push(`GET ${u.pathname}${u.search} -> ${r.status()} cache-control=${r.headers()["cache-control"]} fromSW=${r.fromServiceWorker()} items=[${ids}]`);
});
await page.goto(BASE + "/");
await page.locator('input[type="email"]').fill(EMAIL);
await page.locator('button[type="submit"]').click();
await page.locator('input[name="code"]').waitFor();
const code = (await admin("/admin/login-codes", { email: EMAIL })).body.code;
await page.locator('input[name="code"]').fill(code);
await page.locator('button[type="submit"]').click();
await page.locator('input[name="code"]').waitFor({ state: "detached" });
const cred = await page.evaluate(() => localStorage.getItem("ke.credential"));
const user = db.prepare("SELECT id, timezone FROM users WHERE email = ?").get(EMAIL);
out("user tz", user.timezone);

const save = async (text) => {
  const r = await fetch(BASE + "/v1/items", { method: "POST", headers: { authorization: `Bearer ${cred}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify({ kind: "text", text, entry: "web" }) });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j));
  return j.item_id;
};
// What the built-in assistant's hand-in writes for an analysed item (work.ts): an `analyses` row and `analysed_at`.
const analyse = (id) => {
  const t = Date.now();
  db.prepare("INSERT OR REPLACE INTO analyses (item_id, user_id, unavailable, summary, key_fact, points, verdict, assistant_id, created_at) VALUES (?, ?, 0, 'A probe.', NULL, '[]', 'skippable', 'local', ?)").run(id, user.id, t);
  db.prepare("UPDATE items SET analysed_at = ?, triaged_at = COALESCE(triaged_at, ?) WHERE id = ?").run(t, t, id);
};
// What a digest hand-in writes (work.ts:654-673): the digest row done with its entries, and `digest_day` on what it covers.
const digest = (day, ids) => {
  const t = Date.now();
  const entries = ids.map((id) => ({ item_id: id, title: db.prepare("SELECT title FROM items WHERE id = ?").get(id).title, verdict: "skippable" }));
  db.prepare("INSERT INTO digests (user_id, day, status, summary, question, worth, entries, covers, assistant_id, created_at) VALUES (?, ?, 'done', 'Summary.', 'Question?', '[]', ?, ?, 'local', ?)").run(user.id, day, JSON.stringify(entries), JSON.stringify([day]), t);
  for (const id of ids) db.prepare("UPDATE items SET digest_day = ? WHERE user_id = ? AND digest_day IS NULL AND id = ?").run(day, user.id, id);
};
const look = async (label) => {
  await page.waitForTimeout(1500);
  const head = await page.getByTestId("today-list-head").innerText().catch(() => "(no head)");
  const cards = await page.locator("ul.today-list > li.today-row .tcard-title, ul.today-list > li.today-row h3").allInnerTexts().catch(() => []);
  const rows = cards.length ? cards : await page.locator("ul.today-list > li.today-row").evaluateAll((els) => els.map((e) => e.innerText.split("\n")[0]));
  out(`\n## ${label}\n  head: ${head.replace(/\s+/g, " ")}\n  cards: ${JSON.stringify(rows)}`);
  for (const a of asks.splice(0)) out("  " + a);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png` });
};

const A = await save("probe A 17:06");
analyse(A);
await page.goto(BASE + "/");
await look("1 open Today, A saved and analysed");

const day = new Intl.DateTimeFormat("en-CA", { timeZone: user.timezone }).format(new Date());
digest(day, [A]);
const B = await save("probe B 23:06");
analyse(B);
out("\n(digest of", day, "took A; B saved from another device and analysed)");

await page.waitForTimeout(20000);
await look("2 page left standing on Today, visible, 20 s later");

await page.locator('a[href="/notes"]').first().click();
await page.waitForTimeout(800);
asks.splice(0);
await page.locator('a[href="/"]').first().click();
await look("3 went to Notes and came back to Today (in the app)");

// Put the stale page back to test the other ways: a second digest takes B while the page stands, C comes in.
const C = await save("probe C");
analyse(C);
db.prepare("UPDATE items SET digest_day = ? WHERE id = ?").run(day, B);
out("\n(digest took B too; C saved from another device and analysed)");
await page.waitForTimeout(3000);
await look("4 page left standing on Today again");
await page.evaluate(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  document.dispatchEvent(new Event("visibilitychange"));
});
await look("5 tab went behind and came to the front");

const D = await save("probe D");
analyse(D);
db.prepare("UPDATE items SET digest_day = ? WHERE id = ?").run(day, C);
out("\n(digest took C; D saved from another device and analysed)");
await page.waitForTimeout(2000);
await look("6 page left standing on Today a third time");
await page.locator('a.nav-entry[data-entry="today"]').click();
await look("7 pressed Today in the foot row while on Today");
await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
await look("8 the window lost the keyboard and got it back (another window, no tab change)");
await page.getByTestId("dock-plus").click();
await page.locator(".inbox-box").fill("probe E saved in this page");
await page.getByTestId("inbox-save").click();
await look("9 saved a new one in this page");
await page.reload();
await look("10 reload");
await browser.close();
