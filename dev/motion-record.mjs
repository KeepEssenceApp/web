// Records what moves (web#384), for a look by eye: one short film per case and a strip of its frames, 50ms apart.
//   node dev/motion-record.mjs <label> <checkout> <port> <out> [case ...]
// It starts the in-memory stand-in of the core of <checkout> (built: `npm run build` there first) on <port>, signs in
// once, and for each case opens a browser of that case's size, does the thing, and cuts the film from just before it.
// Run it for the checkout of `main` and for the one with the change, and the two folders are the before and the after.
// Nothing here is a check: what is checked is in e2e/web-384.spec.ts.
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [label, checkout, port, out, ...only] = process.argv.slice(2);
const BASE = `http://127.0.0.1:${port}`;
const H = 3600e3;
const A = (verdict) => ({ verdict, summary: "编的一句概述，说这一条讲了什么，够两行那么长，好看清卡片上的第二行。" });
const ITEMS = [
  { id: "m_a", title: "第一条没处理的", url: "https://one.example/a", age_ms: 0.3 * H, analysis: A("worth_deep_dive") },
  { id: "m_b", title: "第二条没处理的", url: "https://two.example/b", age_ms: 1 * H, analysis: A("good_to_know") },
  { id: "m_c", title: "第三条没处理的", url: "https://three.example/c", age_ms: 2 * H, analysis: A("good_to_know") },
  { id: "m_d", title: "第四条没处理的", url: "https://four.example/d", age_ms: 3 * H, analysis: A("skippable") },
  { id: "m_e", title: "第五条没处理的", url: "https://five.example/e", age_ms: 4 * H, analysis: A("worth_deep_dive") },
  { id: "m_f", title: "第六条没处理的", url: "https://six.example/f", age_ms: 5 * H, analysis: A("good_to_know") },
  { id: "m_g", title: "第七条没处理的", url: "https://seven.example/g", age_ms: 6 * H, analysis: A("good_to_know") },
  { id: "m_h", title: "看过了的一条", url: "https://eight.example/h", age_ms: 7 * H, analysis: A("good_to_know"), signal: "seen" },
];
const PHONE = { width: 360, height: 780 };
const DESK = { width: 1440, height: 900 };
const MID = { width: 900, height: 780 };
const wait = (ms) => new Promise((go) => setTimeout(go, ms));

const post = (p, data = {}) => fetch(`${BASE}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
// A reset signs every browser out, so it is done once, before the one sign-in; each case then only lays the list again.
const seed = () => post("/__test/today-items", { items: ITEMS });
const card = (page, id) => page.locator(`li[data-item="${id}"] a`).first();
const finger = async (page, x, y, dy, hold = 0) => {
  const cdp = await page.context().newCDPSession(page);
  const at = (yy) => [{ x, y: yy, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(y) });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(y + (dy * i) / 12) });
    await wait(16);
  }
  await wait(hold);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const emptyClipboard = (page) => page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: async () => [], readText: async () => "" } }));

/** Each case: its size, where it starts, and what is done; `mark()` is called just before what is to be seen. `crop`: the part of the screen the strip shows. */
const CASES = {
  "today-enter": { sizes: [PHONE, DESK], crop: { [DESK.width]: "480:900:0:0" }, run: async (page, mark) => { mark(); await page.goto("/"); await wait(1300); } },
  "digest-enter": { sizes: [PHONE, DESK], crop: { [DESK.width]: "720:900:0:0" }, run: async (page, mark) => { mark(); await page.goto("/digest"); await wait(1300); } },
  "notes-enter": { sizes: [PHONE, DESK], crop: { [DESK.width]: "480:900:0:0" }, run: async (page, mark) => { mark(); await page.goto("/notes"); await wait(1300); } },
  "press-card": {
    sizes: [PHONE, DESK], crop: { [DESK.width]: "480:400:0:60" },
    run: async (page, mark) => {
      await page.goto("/");
      const b = await card(page, "m_b").boundingBox();
      await wait(900);
      await page.evaluate(() => addEventListener("click", (ev) => ev.preventDefault(), true));
      mark();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await wait(300);
      await page.mouse.up();
      await wait(600);
    },
  },
  "press-plus": {
    sizes: [PHONE, DESK], crop: { [DESK.width]: "480:300:0:600" },
    run: async (page, mark) => {
      await page.goto("/");
      const b = await page.getByTestId("dock-plus").boundingBox();
      await wait(900);
      await emptyClipboard(page);
      mark();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await wait(250);
      await page.mouse.up();
      await wait(900);
    },
  },
  "plus-box": {
    sizes: [DESK], crop: { [DESK.width]: "600:520:0:380" },
    run: async (page, mark) => {
      await page.goto("/");
      await wait(900);
      await emptyClipboard(page);
      mark();
      await page.getByTestId("dock-plus").click();
      await wait(800);
      await page.keyboard.press("Escape");
      await wait(700);
    },
  },
  "bottom-card": {
    sizes: [PHONE],
    run: async (page, mark) => {
      await page.goto("/");
      await wait(900);
      mark();
      await card(page, "m_b").click();
      await wait(800);
      await page.getByTestId("sheet-handle").click();
      await wait(700);
    },
  },
  "bottom-card-pull": {
    sizes: [PHONE],
    run: async (page, mark) => {
      await page.goto("/");
      await wait(900);
      await card(page, "m_b").click();
      await wait(700);
      const b = await page.locator(".sheet").boundingBox();
      mark();
      // Pulled a little and let go: it goes back. Pulled far and let go: it closes from where it is.
      await finger(page, b.x + b.width / 2, b.y + 12, 60, 80);
      await wait(600);
      await finger(page, b.x + b.width / 2, b.y + 12, 160, 80);
      await wait(700);
    },
  },
  "slide-over": {
    sizes: [MID],
    run: async (page, mark) => {
      await page.goto("/");
      await wait(900);
      mark();
      await card(page, "m_b").click();
      await wait(800);
      await page.keyboard.press("Escape");
      await wait(700);
    },
  },
  "mark-seen": {
    sizes: [PHONE, DESK], crop: { [DESK.width]: "480:900:0:0" }, long: true,
    run: async (page, mark) => {
      await page.goto("/");
      await wait(900);
      await card(page, "m_b").click();
      await wait(600);
      mark();
      await page.locator('[data-act="seen"]:visible').click();
      await wait(1100);
      // The sentence is taken away (a tap on a phone; on a desktop its time is waited out), and the card goes under the line.
      if (page.viewportSize().width < 761) await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
      else await wait(8200);
      await wait(1100);
    },
  },
  "notice-wrong": {
    sizes: [PHONE, DESK], crop: { [DESK.width]: "1440:260:0:0" },
    run: async (page, mark) => {
      await page.goto("/assistants/rules");
      await page.locator("textarea").first().fill("先改一处。");
      await post("/__test/fail-next", { method: "PATCH", path: "^/v1/settings$" });
      await wait(500);
      mark();
      await page.getByRole("button", { name: "保存" }).click();
      await wait(1500);
    },
  },
  "loading": {
    sizes: [PHONE, DESK], crop: { [DESK.width]: "480:400:0:0" },
    run: async (page, mark) => {
      await page.goto("/notes");
      await wait(600);
      await post("/__test/delay", { ms: 1500 });
      mark();
      await page.goto("/");
      await wait(2300);
      await post("/__test/delay", { ms: 0 });
    },
  },
  "analysing-mark": {
    sizes: [PHONE], crop: { [PHONE.width]: "360:160:0:120" },
    run: async (page, mark) => {
      await post("/__test/today-items", { items: [{ id: "m_w", title: "正在解读的一条", url: "https://nine.example/w", age_ms: 60e3 }, ...ITEMS] });
      await post("/__test/item-working", { id: "m_w", working: true });
      await page.goto("/");
      await wait(900);
      mark();
      await wait(1500);
    },
  },
};

fs.mkdirSync(out, { recursive: true });
const core = spawn("node", ["dev/fake-core.mjs"], { cwd: checkout, env: { ...process.env, PORT: port }, stdio: "ignore" });
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${BASE}/v1/meta`).then((r) => r.ok, () => false)) break;
    await wait(200);
  }
  const browser = await chromium.launch();
  await post("/__test/reset", { no_digest_reason: "not_yet_time" });
  await seed();
  const first = await browser.newContext({ baseURL: BASE, locale: "zh-CN", timezoneId: "Asia/Shanghai" });
  const page0 = await first.newPage();
  await page0.goto("/");
  await page0.locator('input[type="email"]').fill("reader@example.com");
  await page0.locator('button[type="submit"]').click();
  await page0.locator('input[name="code"]').fill("246810");
  await page0.locator('button[type="submit"]').click();
  await page0.locator('[data-part="list"]').waitFor();
  const storageState = await first.storageState();
  await first.close();

  for (const [name, c] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    for (const size of c.sizes) {
      await seed();
      const dir = fs.mkdtempSync(path.join(out, "raw-"));
      const phone = size.width < 761;
      const context = await browser.newContext({ baseURL: BASE, locale: "zh-CN", timezoneId: "Asia/Shanghai", storageState, viewport: size, hasTouch: phone, isMobile: phone, deviceScaleFactor: 1, recordVideo: { dir, size } });
      const began = Date.now();
      const page = await context.newPage();
      let at = began;
      await c.run(page, () => (at = Date.now())).catch((e) => console.log(`${label} ${name} ${size.width}: ${String(e).split("\n")[0]}`));
      const length = (Date.now() - at) / 1000;
      await context.close();
      const film = path.join(dir, fs.readdirSync(dir)[0]);
      const stem = path.join(out, `${name}-${size.width}x${size.height}`);
      const from = Math.max(0, (at - began) / 1000 - 0.1).toFixed(2);
      const crop = c.crop?.[size.width];
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", from, "-i", film, "-t", length.toFixed(2), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${stem}.mp4`]);
      // The strip: a frame every 50ms (every 200ms for a long case), each at a third of its size, eight to a row.
      const every = c.long ? 5 : 20;
      const shape = `fps=${every}${crop ? `,crop=${crop}` : ""},scale=iw/${phone || crop ? 2 : 3}:-1,tile=8x${Math.ceil((Math.min(length, c.long ? 12 : 1.6) * every) / 8)}:padding=4:color=white`;
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", `${stem}.mp4`, "-t", String(c.long ? 12 : 1.6), "-vf", shape, "-frames:v", "1", `${stem}.png`]);
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(`${label} ${name} ${size.width}x${size.height}: ${length.toFixed(1)}s`);
    }
  }
  await browser.close();
} finally {
  core.kill();
}
