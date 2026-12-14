// The built page behind the fake core, in Chrome on an Android emulator, driven over Chrome's own debugging socket;
// the finger is Android's (`adb shell input swipe` with no travel), as in internal-qa#200.
// Usage (cwd = a checkout with node_modules): node emu-app.mjs <serial> <port> <label> [holdMs]
import { createRequire } from "node:module";
import { execFileSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(process.cwd() + "/");
const { chromium } = require("playwright-core");
const [serial, port, label, holdArg = "9900"] = process.argv.slice(2);
const holdMs = Number(holdArg);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "emu");
const adb = (...args) => execFileSync("adb", ["-s", serial, ...args], { encoding: "buffer", maxBuffer: 64 << 20 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => writeFileSync(path.join(out, `${label}-${name}.png`), adb("exec-out", "screencap", "-p"));

const LINK = "https://mp.example.org/s/MMAOkaBWHBrWBwxGsF4GXQ?from=share#top";
await fetch(`http://127.0.0.1:${port}/__test/reset`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const browser = await chromium.connectOverCDP("http://127.0.0.1:9338");
const context = browser.contexts()[0];
const page = await context.newPage();
await page.bringToFront();
// A stand-in for the clipboard, as in e2e/web-283.spec.ts: the emulator's own is never read.
await page.addInitScript((text) => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { standIn: true, read: () => Promise.resolve([{ types: ["text/plain"], getType: async (type) => new Blob([text], { type }) }]), readText: () => Promise.resolve(text) },
  });
}, LINK);
await page.goto(`http://localhost:${port}/`);
await page.locator('input[type="email"]').fill("reader@example.com");
await page.locator('button[type="submit"]').click();
await page.locator('input[name="code"]').waitFor();
await page.locator('input[name="code"]').fill("246810");
await page.locator('button[type="submit"]').click();
await page.locator(".page.today li.today-row").first().waitFor();
await sleep(1500);

// Where the page's top left corner is on the screen, in the screen's own pixels.
let web = null;
for (let i = 0; i < 6 && !web; i++) {
  if (i) await sleep(1000);
  adb("shell", "uiautomator", "dump", "/sdcard/ke338.xml");
  const xml = adb("shell", "cat", "/sdcard/ke338.xml").toString();
  web = /class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml);
  if (!web) console.log(label, "the screen's tree has no WebView yet:", [...xml.matchAll(/class="([^"]+)"/g)].map((m) => m[1].split(".").pop()).join(" ").slice(0, 300));
}
if (!web) throw new Error("no WebView in the screen's tree");
const [left, top] = [Number(web[1]), Number(web[2])];
const facts = await page.evaluate(() => ({ ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, lang: document.documentElement.lang, asset: [...document.scripts].map((s) => s.src).filter((s) => /assets\/index/.test(s)).join() }));
console.log(label, JSON.stringify({ ...facts, webview: web.slice(1).map(Number) }));

await page.getByTestId("dock-plus").click();
const said = page.getByTestId("said");
await said.waitFor();
const t0 = Date.now();
// It has come down: nothing of it is measured while it slides.
while (await said.evaluate((el) => el.getAnimations().length)) await sleep(50);
const at = await page.evaluate((onUndo) => {
  const el = document.querySelector('[data-testid="said"]');
  const w = window;
  w.__ev = [];
  const began = performance.now();
  for (const name of ["pointerdown", "pointerup", "pointercancel", "pointerleave", "touchstart", "touchend", "touchcancel", "contextmenu", "click"])
    el.addEventListener(name, (ev) => w.__ev.push({ ms: Math.round(performance.now() - began), event: name, type: ev.pointerType ?? null, tag: ev.target.tagName, prevented: ev.defaultPrevented, sel: getSelection().type }), true);
  document.addEventListener("selectionchange", () => w.__ev.push({ ms: Math.round(performance.now() - began), event: "selectionchange", sel: getSelection().type, text: String(getSelection()) }));
  // The middle of the first run of Latin letters in the sentence: a word a long press can select.
  const span = el.querySelector(":scope > span");
  const node = [...span.childNodes].find((n) => n.nodeType === 3);
  const m = /[A-Za-z]{4,}/.exec(node.data);
  const r = document.createRange();
  r.setStart(node, m.index);
  r.setEnd(node, m.index + m[0].length);
  const b = r.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const u = el.querySelector('[data-testid="said-undo"]').getBoundingClientRect();
  if (onUndo) return { x: u.x + u.width / 2, y: u.y + u.height / 2, word: "(the Undo button)", text: span.textContent, notice: [box.left, box.top, box.right, box.bottom], userSelect: getComputedStyle(el).userSelect };
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, word: m[0], text: span.textContent, notice: [box.left, box.top, box.right, box.bottom], userSelect: getComputedStyle(el).userSelect };
}, process.env.AT === "undo");
let deletes = 0;
page.on("request", (r) => r.method() === "DELETE" && deletes++);
const X = Math.round(left + at.x * facts.dpr);
const Y = Math.round(top + at.y * facts.dpr);
console.log(label, "notice", JSON.stringify(at), "finger at", X, Y);
shot("1-before-hold");
const lifted = new Promise((done) => spawn("adb", ["-s", serial, "shell", "input", "swipe", String(X), String(Y), String(X), String(Y), String(holdMs)]).on("exit", done));
const held = Date.now();
const samples = [];
const sample = async (name) => samples.push({ name, sinceFinger: Date.now() - held, notice: await said.count(), selection: await page.evaluate(() => getSelection().type) });
await sleep(2000);
await sample("held 2 s");
await sleep(Math.max(0, holdMs - 1600 - (Date.now() - held)));
await sample(`held, ${holdMs - 1600} ms asked`);
shot("2-still-held");
await lifted;
const up = Date.now();
await sample("lifted");
await sleep(3000);
await sample("3 s after the lift");
shot("3-after-lift-3s");
await sleep(4500);
await sample("7.5 s after the lift");
shot("4-after-lift-7s");
const events = await page.evaluate(() => window.__ev);
console.log(label, "sinceSave->finger ms", held - t0, "hold as run ms", up - held, "deletes sent", deletes);
for (const e of events) console.log(label, "  ", JSON.stringify(e));
for (const s of samples) console.log(label, "  ", JSON.stringify(s));
writeFileSync(path.join(out, `${label}.json`), JSON.stringify({ label, facts, at, finger: [X, Y], holdMs, events, samples }, null, 2));
await page.close();
await browser.close();
