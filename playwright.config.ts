import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { clipboardGuard } from "./e2e/clipboard-files";

// Without BASE_URL the tests build the app and run it behind the in-memory fake of the
// contract (dev/fake-core.mjs), which serves dist/ the way production does.
// With BASE_URL they run against whatever is there (a real core); tests that need the
// fake's seed and hooks are skipped.
const fake = !process.env.BASE_URL;
const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:8803";

// The case files that name the clipboard are worked out now (e2e/clipboard-files.ts; no list is kept). On a Mac
// they are left out, so that a run cannot put its words on the clipboard of the person at that Mac;
// KE_E2E_CLIPBOARD=1 takes them, =0 leaves them out on any machine. Everywhere else they are taken as before.
// A file that is left out and is named on the command line has no cases: Playwright says so and fails.
// A configuration of your own (another port) carries this only if it spreads this one whole.
const clipboard = clipboardGuard(fileURLToPath(new URL("e2e", import.meta.url)), process.platform, process.env.KE_E2E_CLIPBOARD);
// Said once, by the process that starts the run: the workers load this file too.
if (!process.env.TEST_WORKER_INDEX) console.error(clipboard.line);

export default defineConfig({
  testDir: "e2e",
  testIgnore: clipboard.ignore,
  // One backend with one user's state: tests take turns.
  workers: 1,
  fullyParallel: false,
  // A deployed core is farther away than the fake on this machine.
  timeout: fake ? 30000 : 60000,
  expect: { timeout: fake ? 7000 : 15000 },
  reporter: [["list"]],
  // The browser asks for less motion (web#384): what comes and goes then only fades, within 120ms, and nothing moves,
  // so a case that measures where something stands the moment it is on the page measures where it stays. The cases
  // about the motion itself ask for it: `page.emulateMedia({ reducedMotion: "no-preference" })`, or for a whole
  // file `test.use({ contextOptions: { reducedMotion: "no-preference" } })` (e2e/web-384.spec.ts).
  use: { baseURL, locale: "zh-CN", timezoneId: "Asia/Shanghai", trace: "retain-on-failure", contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: fake
    ? { command: "npm run build && node dev/fake-core.mjs", url: `${baseURL}/v1/meta`, reuseExistingServer: !process.env.CI, timeout: 60000 }
    : undefined,
});
