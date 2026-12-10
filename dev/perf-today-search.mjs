// Measures web#247's gate 5: how long a key pressed in Today's search takes to show in the list, on a slowed phone.
// Not a case and not run by CI: a clock is not a case. Run by hand, with nothing else heavy running on the machine:
//
//   npm run build
//   PORT=8948 node dev/fake-core.mjs &
//   node dev/perf-today-search.mjs http://127.0.0.1:8948
//
// The gate (KE v2 cto, web#256): 300 items, every key ≤ 100 ms; 1000 items, every key ≤ 150 ms. The phone project's
// device (Pixel 7), CPU slowed 4×, from the key to the frame after the list has changed. ("1000 items, every key
// ≤ 100 ms" is web#248's gate; this script is what measures it there too.)
//
// What is measured: the time from the box's `input` event to the end of the frame in which the line above the list
// ("n of total") changed, which is the drawing that also marks the rows left out. A key that changes nothing in the
// list (a space at the end of the words) has no such frame and is printed as "–".
//
//   SIZES=300,1000   the lengths of list to measure (the fake makes them: 40 % analysed, 50 % waiting, 10 % unreadable)
//   RUNS=3           how many times each is measured; the table gives the least and the most of them
//   RATE=4           how many times slower the CPU is made
//
// The last line says whether every key was within the gate; the script ends with 1 when one was not.
import { chromium, devices } from "@playwright/test";

const BASE = process.argv[2] ?? process.env.BASE_URL ?? "http://127.0.0.1:8803";
const SIZES = (process.env.SIZES ?? "300,1000").split(",").map(Number);
const RUNS = Number(process.env.RUNS ?? 3);
const RATE = Number(process.env.RATE ?? 4);
/** The gate, by the length of the list: ms a key may take. A length that is not named has none. */
const GATE = { 300: 100, 1000: 150 };
// The fake's titles are "已解读的第 n 条", "待解读的第 n 条", "没读出来的第 n 条" on synthetic.example. The keys go from the
// whole list to about a third of it and back (the keys that change the most rows at once), then a word of the site
// that everything has, then a word nothing has.
const KEYS = ["第", " ", "1", "7", "Backspace", "Backspace", "Backspace", "Backspace", "s", "y", "n", "Backspace", "Backspace", "Backspace", "无", "Backspace"];

const post = async (path, data) => {
  const answer = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
};

async function measure(browser, size) {
  const unreadable = Math.round(size / 10), analysed = Math.round(size * 0.4);
  await post("/__test/reset", {});
  await post("/__test/today-list", { analysed, waiting: size - analysed - unreadable, unreadable });
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "zh-CN", timezoneId: "Asia/Shanghai" });
  const page = await context.newPage();
  await page.goto(BASE + "/");
  await page.locator('input[type="email"]').fill("reader@example.com");
  await page.locator('button[type="submit"]').click();
  await page.locator('input[name="code"]').fill("246810");
  await page.locator('button[type="submit"]').click();
  await page.locator(".today-list .today-row").first().waitFor();
  await page.waitForLoadState("networkidle");
  const rows = await page.locator(".today-list .today-row").count();
  if (rows !== size) throw new Error(`the list has ${rows} rows, not ${size}`);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
  await page.getByTestId("today-search-open").click();
  await page.evaluate(() => {
    const input = document.querySelector('[data-testid="today-search"]');
    const head = document.querySelector('[data-testid="today-list-head"]');
    // The rows the words leave: none when the list itself is put away (`data-none`), else those not marked `data-out`.
    const left = () => document.querySelectorAll(".today-list:not([data-none]) > .today-row:not([data-out])").length;
    window.__key = null;
    let at = 0;
    input.addEventListener("input", () => ((at = performance.now()), (window.__key = null)), true);
    new MutationObserver(() => {
      if (!at) return;
      const from = at;
      at = 0;
      // The frame the change is drawn in, and then its end.
      requestAnimationFrame(() => setTimeout(() => (window.__key = { ms: Math.round(performance.now() - from), rows: left() }), 0));
    }).observe(head, { characterData: true, childList: true, subtree: true });
  });
  const steps = [];
  let before = rows;
  for (const key of KEYS) {
    if (key.length === 1) await page.keyboard.insertText(key);
    else await page.keyboard.press(key);
    await page.waitForTimeout(700);
    const got = await page.evaluate(() => ({ key: window.__key, words: document.querySelector('[data-testid="today-search"]').value }));
    steps.push({ words: got.words, before, after: got.key?.rows ?? before, ms: got.key?.ms ?? null });
    before = got.key?.rows ?? before;
  }
  await context.close();
  return steps;
}

const browser = await chromium.launch();
let within = true;
for (const size of SIZES) {
  const runs = [];
  for (let n = 0; n < RUNS; n++) runs.push(await measure(browser, size));
  const gate = GATE[size];
  console.log(`\n${size} items, Pixel 7, CPU ${RATE}× slower, ${RUNS} runs${gate ? ` (gate: every key ≤ ${gate} ms)` : ""}\n`);
  console.log("| Words after the key | Rows shown, before → after | ms (least – most) |");
  console.log("|---|---|---|");
  let worst = 0;
  runs[0].forEach((step, k) => {
    const ms = runs.map((run) => run[k].ms).filter((v) => v !== null);
    if (ms.length) worst = Math.max(worst, ...ms);
    console.log(`| 「${step.words}」 | ${step.before} → ${step.after} | ${ms.length ? `${Math.min(...ms)} – ${Math.max(...ms)}` : "–"} |`);
  });
  console.log(`\nslowest key: ${worst} ms${gate ? (worst <= gate ? `, within ${gate} ms` : `, OVER ${gate} ms`) : ""}`);
  if (gate && worst > gate) within = false;
}
await browser.close();
console.log(within ? "\nGate 5: every key within the gate." : "\nGate 5: NOT held.");
process.exit(within ? 0 : 1);
