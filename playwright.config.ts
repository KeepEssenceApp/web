import { hostname } from "node:os";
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

// On imac the runs in a browser take turns (web#433, dev/e2e-lock.sh, docs/e2e-lock.md): `npm run e2e -- …` waits
// for its turn, and so does any command with `bash dev/e2e-lock.sh` in front of it. `npx playwright test …` by
// itself does not, and is told so here; it is not stopped. Only on imac, not in CI, not for `--list`.
if (!process.env.TEST_WORKER_INDEX && !process.env.CI && !process.env.KE_E2E_LOCK_HELD && process.env.KE_E2E_LOCK !== "0" && hostname().split(".")[0] === "imac" && !process.argv.includes("--list"))
  console.error("[e2e-lock] this run did not take its turn on imac: start it with `npm run e2e -- …` or `bash dev/e2e-lock.sh npx playwright test …` (docs/e2e-lock.md)");

// KE_E2E_MOTION=1: the browser does not ask for less motion, so every case runs with what moves moving (web#386).
// What comes, goes, gives and closes up exists only then (the copy of a row that leaves, the press that gives, the
// rows that come in), and a case that is green with less motion says nothing about the page with them: a search
// that showed the wrong cards while a card's copy was going passed every case here. A pull request is held by the
// cases of e2e/web-384.spec.ts, which ask for motion themselves and so run in `install-e2e` every time; the wide
// run of every file with motion on is not a job of ci.yml: it runs every night against `main`, and by hand on
// any branch (.github/workflows/e2e-motion.yml, web#389), and holds no merge.
const motion = process.env.KE_E2E_MOTION === "1";

// The cases that run in WebKit, on a phone 390 wide, and nowhere else: the files named `*-webkit.spec.ts`. They are a
// project of their own, there only with KE_E2E_WEBKIT=1 (a step of ci.yml sets it and installs that browser), so no
// other run needs WebKit on its machine and no other file runs a second time. Playwright's WebKit on Linux is not
// Safari on an iPhone: what those cases hold and what they do not is said at the top of each file.
const WEBKIT_ONLY = /-webkit\.spec\.ts$/;
// And the cases that run in WebKit as well as in Chromium (web#586): files that run in every project.
const WEBKIT_TOO = /\/web-(574|586|604)-page\.spec\.ts$/;
// And the cases that run in WebKit on a desk as well, 1280 wide as `desktop` is (web#788): the column beside a list
// is there from 1024 wide, so `webkit-phone` never has it. A list of files by name, and a short one: the keyboard in
// that column, where WebKit and Chromium were seen to differ. A file is added here by its name, with the reason on
// the pull request.
const WEBKIT_WIDE = /\/column-keyboard\.spec\.ts$/;
// And two files of the keys on the devices page that run in WebKit on a phone as well as in Chromium (web#940): what
// is said when the clipboard never answers (web#547) and when the key cannot be had after the person left (web#545).
const WEBKIT_KEYS = /\/web-(545|547)\.spec\.ts$/;
// And the file of the column and the layers, for WebKit on a desk (web#940). The job of WebKit does not run the file:
// it names ten cases of it by their titles (ci.yml), the question that Delete asks while the item is being
// deleted (web#814, web#820, web#821). Every other case of the file is listed for the project and run by nobody.
const WEBKIT_DELETING = /\/web-286\.spec\.ts$/;
// And the second lot WebKit was owed, on a desk as well (web#946). The file of an item deleted after the person went
// elsewhere: as with the file above, the job of WebKit names fourteen cases of it by their titles (ci.yml), the ones
// of tickets 894 and 898, and the rest is listed for the project and run by nobody. And the file of the daily
// digest's days (web#904), whole.
const WEBKIT_AWAY = /\/web-827\.spec\.ts$/;
const WEBKIT_DAYS = /\/web-904\.spec\.ts$/;
// And the third lot (web#952). On a phone: the digest's days there, of which the job of WebKit names the cases of
// ticket 913 (the day in English); the notice of a saved text (ticket 926), the key that cannot be copied
// (ticket 546) and a key's record (ticket 919), whole. On a desk: two cases of a mark pressed twice (ticket 887) and one of the month turned
// (ticket 892), by their titles; the rest of those two files is listed and run by nobody. And six cases of the
// names over a number in English, each count its own (ticket 962), by their titles, the rest as those.
// And what tickets 957, 962 and 965 left owed (ticket 964), by their titles, the rest as those. On a phone: two
// cases of the list of keys, a rename refused as revoked and the list that is not read or is slow (ticket 965), and
// four of the line under Today's title (ticket 532). On a desk: one more of that file, the list's own column.
// And what ticket 970 left owed (ticket 980), by their describe: on a desk, six cases of a page scrolled to its end
// with nothing under the row at the foot (e2e/web-285-stage3.spec.ts; the rest of that file is listed and run by
// nobody); on a phone, five more of the line under Today's title.
// And what was skipped in WebKit for a reason that did not hold (ticket 993), by its describe: of
// e2e/web-532.spec.ts a line not called for any more, on a phone and on a desk. (Of e2e/web-904-phone.spec.ts a
// marked row with a long title and an assistant named by who it is can be run in WebKit since, and two more cases
// of e2e/web-547.spec.ts; no leg runs them yet.)
const WEBKIT_PHONE_MORE = /\/web-(434-list|532|546|904-phone|919|926)\.spec\.ts$/;
const WEBKIT_DESK_MORE = /\/web-(285-stage3|287|350|532|824)\.spec\.ts$/;
const webkit = process.env.KE_E2E_WEBKIT === "1";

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
  // With KE_E2E_MOTION=1 nothing asks for less: see above.
  use: { baseURL, locale: "zh-CN", timezoneId: "Asia/Shanghai", trace: "retain-on-failure", contextOptions: { reducedMotion: motion ? "no-preference" : "reduce" } },
  projects: [
    { name: "desktop", testIgnore: [...clipboard.ignore, WEBKIT_ONLY], use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    { name: "phone", testIgnore: [...clipboard.ignore, WEBKIT_ONLY], use: { ...devices["Pixel 7"] } },
    ...(webkit ? [{ name: "webkit-phone", testMatch: [WEBKIT_ONLY, WEBKIT_TOO, WEBKIT_KEYS, WEBKIT_PHONE_MORE], use: { ...devices["iPhone 14"] } }] : []),
    ...(webkit ? [{ name: "webkit-desktop", testMatch: [WEBKIT_WIDE, WEBKIT_DELETING, WEBKIT_AWAY, WEBKIT_DAYS, WEBKIT_DESK_MORE], use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 860 } } }] : []),
  ],
  webServer: fake
    ? { command: "npm run build && node dev/fake-core.mjs", url: `${baseURL}/v1/meta`, reuseExistingServer: !process.env.CI, timeout: 60000 }
    : undefined,
});
