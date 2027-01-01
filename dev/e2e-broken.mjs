// The app broken on purpose, one place at a time, and the cases that have to go red for it (web#550). The tool of
// .github/workflows/e2e-broken.yml: that workflow runs every sample of a list on machines of GitHub's, so that none
// of it waits for the one browser at a time that imac gives (docs/e2e-lock.md).
//
// A sample is one change to one commit and the case files that are to notice it. The list is JSON:
//
//   { "samples": [ { "id":     "L1-revoked-not-last",            a name of your own: letters, digits, . _ -
//                    "note":   "what is broken, in a line",      optional; it stands in the table
//                    "boundary": true,                           optional: a sample of the short batch (see below)
//                    "edits":  [ { "file":    "src/keys.ts",     a file of the commit
//                                  "find":    "the text that is there now",    in the file exactly once
//                                  "replace": "what stands there instead" } ], "" takes the text out
//                    "specs":  [ "e2e/web-434-list.spec.ts" ],   the case files to run, both projects
//                    "grep":   "only the cases named so",        optional: Playwright's -g
//                    "project": "webkit-desktop",                optional: the one project the cases run in (web#949):
//                                                                desktop, phone, webkit-desktop or webkit-phone.
//                                                                Left out: both projects of Chromium, as ever
//                    "expect": "red" } ] }                       optional: "red" (as when left out) or "green"
//
// Beside "samples" the list may say what it is, in "about": that is for whoever reads the file, nothing reads it here.
// A sample marked "boundary" is run here as any other, with its list. The mark is for dev/e2e-broken-dispatch.mjs,
// which starts the marked samples of a commit's lists in a run of their own before every list (web#626).
//
// A place is told by its text, not by its line, so a list still fits a commit whose lines have moved; a text that
// is in its file twice or not at all stops the run before a browser is started, and the list says which.
//
// Which sample runs in which job (web#722, `jobsOf`). A sample that names its cases ("grep") is short: it runs
// those cases and not its files whole, a few seconds to a minute. The short samples of a list run one after
// another in one job, in the list's order, GROUP_MOST of them at the most (more are spread evenly over as many jobs
// as that takes): the machine is set up once for them, and a minute is begun once. A sample that runs its files
// whole has a job of its own, as every sample had; so has a short sample that is the only one of its list. In a job
// of several every sample is on the commit as it was checked out and nothing more: its change is taken back, what
// its build and its cases left is taken away, and git is asked whether the checkout is as it was before the first
// of them. When it is not, the samples after it are not run and have no result. A sample has SAMPLE_MINUTES there:
// at the end of them everything it started is stopped, it has no result, and the next one goes on.
//
//   node dev/e2e-broken.mjs plan <list.json> <app> <out>
//     Reads the list and lays it on the checkout at <app>: every text is in its file exactly once, every case file
//     is there. Writes <out>/list.json (the list as it was read) and <out>/plan.md (what is to run, for the run's
//     summary), and prints the jobs' matrix: for every job its number, its name, the minutes it is given and its browsers. Ends
//     with 1, having said every fault, when the list does not fit.
//   node dev/e2e-broken.mjs job <list.json> <n> <app> <results>
//     Runs the samples of the n-th job in the checkout at <app>, one after another: the change, the cases, the
//     change taken back. Writes every sample's <results>/<id>.json as soon as its cases are over. Ends with 0 when
//     every sample of the job came out as the list expects, with 1 when one did not or has no result.
//   node dev/e2e-broken.mjs apply <list.json> <id> <app>
//     Makes the change of sample <id> in the checkout at <app>.
//   node dev/e2e-broken.mjs run <list.json> <id> <app> <result.json>
//     Runs that sample's case files there: one worker, no retry. A red case does not stop the rest, the tenth
//     does: the sample is red by then, and every red case more may cost its half minute of waiting. Writes when it
//     began and ended, how many cases ran and how many were red. Ends with 0 when the sample came out as the list
//     expects, with 1 when it did not or when no case ran at all (the app did not build, say).
//   node dev/e2e-broken.mjs since <merge base> <head> <app>
//     What a pull request broke of the lists of dev/e2e-broken (ticket 909, the `check` job of ci.yml): every edit
//     whose text was in its file exactly once at the merge base and is not there exactly once at the head, both
//     read from git in the checkout at <app>. Names the list, the sample, which edit and how many times, and ends
//     with 1; with 0 when there is none. A list that did not fit before the pull request is not its matter.
//   node dev/e2e-broken.mjs report <list.json> <jobs> <results> <table.md>
//     The table of the whole run, as Markdown: for every sample red or green, when its cases began and ended and
//     the job it ran in; for every job how long it stood in the queue, when it left it and how long it took.
//     <jobs> is what GitHub says of the run's jobs (`gh api …/jobs --paginate`), <results> the folder with every
//     sample's <id>.json. What the samples wrote is read as data and nothing of it is passed on as it came: a count
//     is a count, a time is a time, or it is left out. Ends with 2 when a sample left no result, with 1 when every
//     sample has one and one did not come out as expected.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** How many samples one run takes: a matrix of GitHub's has 256 jobs at most, and a table has to be read. */
export const MOST = 100;
/** A sample is stopped at its tenth red case: it is red, and a red case more may wait out its 30 s. */
export const STOP_AT = 10;
/** How many short samples one job runs at the most, one after another (web#722). */
export const GROUP_MOST = 10;
/** The minutes of a job that has one sample: what a sample's job always had. */
export const ALONE_MINUTES = 15;
/**
 * The minutes of a job that has several: SETUP_MINUTES for the machine and SAMPLE_MINUTES for each sample, which
 * is all a sample is given there. A sample whose every case is red is stopped at the tenth, five minutes of
 * waiting at the most; so a sample that is cut off was stuck, and it takes none of the others' time with it.
 */
export const SETUP_MINUTES = 5;
export const SAMPLE_MINUTES = 8;
/** The name of the job of a sample that has one to itself: the table finds the sample's job by it. */
export const jobName = (id) => `broken: ${id}`;
/**
 * The name of a job that has several samples: which of the run's jobs of samples it is and how many of those there
 * are (a sample's own job counted), then its first sample and how many more. dev/e2e-broken-dispatch.mjs reads in
 * it how many jobs of samples a run is to have (`GROUP` there).
 */
export const groupName = (k, n, ids) => `broken: ${k} of ${n}, ${ids[0]} and ${ids.length - 1} more`;
/** A sample is short when it names its cases: it runs those, not its files whole. */
export const isShort = (sample) => Boolean(sample.grep);

/**
 * The jobs of a list's samples, in the order of each one's first sample: [{ job, ids, name, minutes }], `job`
 * counted from 1. The short samples together, GROUP_MOST to a job at the most and evenly when that takes more than
 * one job; every other sample alone, and a short one that is the only one.
 */
export function jobsOf(list) {
  const groups = [];
  // The short samples of one browser together, never with those of the other (web#956): a job of WebKit's runs in
  // the image that has WebKit and a job of Chromium's on the runner itself, so a job has one browser. A list whose
  // samples name no project is all Chromium's, and is cut as it always was.
  for (const browser of ["chromium", "webkit"]) {
    const short = list.samples.filter((s) => isShort(s) && browserOf(s) === browser);
    if (short.length < 2) continue;
    const n = Math.ceil(short.length / GROUP_MOST);
    for (let g = 0, from = 0; g < n; g++) {
      const to = from + Math.floor(short.length / n) + (g < short.length % n ? 1 : 0);
      groups.push(short.slice(from, to));
      from = to;
    }
  }
  const groupOf = new Map(groups.flatMap((group) => group.map((s) => [s, group])));
  const jobs = [];
  for (const s of list.samples) {
    const group = groupOf.get(s);
    if (!group) jobs.push([s]);
    else if (group[0] === s) jobs.push(group);
  }
  return jobs.map((samples, i) => {
    const ids = samples.map((s) => s.id);
    const several = ids.length > 1;
    return { job: i + 1, ids, name: several ? groupName(i + 1, jobs.length, ids) : jobName(ids[0]), minutes: several ? SETUP_MINUTES + SAMPLE_MINUTES * ids.length : ALONE_MINUTES };
  });
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
const CASE_FILE = /^e2e\/[A-Za-z0-9._-]+\.spec\.ts$/;
// A file of the app: no folder that starts with a dot (.github, .git), nothing above the checkout, no packages.
const APP_FILE = /^(?!node_modules\/)[A-Za-z0-9_][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;
const KEYS = ["id", "note", "boundary", "edits", "specs", "grep", "project", "expect"];
/**
 * The projects a sample may name (web#949), and the browser each runs in. The two of WebKit are in
 * playwright.config.ts only when KE_E2E_WEBKIT=1, so a sample that names one has its cases started with that.
 */
export const PROJECTS = { desktop: "chromium", phone: "chromium", "webkit-desktop": "webkit", "webkit-phone": "webkit" };
/** The browser a sample's cases run in: Chromium when it names no project. */
export const browserOf = (sample) => (sample.project ? PROJECTS[sample.project] : "chromium");
/**
 * The browser the samples of a job need, as the workflow reads it: "chromium" or "webkit". `jobsOf` puts no
 * sample of one with a sample of the other; of samples that were put together all the same it names both.
 */
export const browsersOf = (samples) => ["chromium", "webkit"].filter((b) => samples.some((s) => browserOf(s) === b)).join(" ");
/**
 * The image a job of WebKit's runs in (web#956): the one the job of WebKit of ci.yml runs in, Playwright's own for
 * the version of @playwright/test the commit's lock file holds. It has WebKit and what WebKit needs of the system,
 * so nothing is installed: on the runner itself `playwright install --with-deps webkit` asked a package mirror
 * for them every time (once for 707 s), and the fonts there laid a line out otherwise than the image's do.
 * "" for a job of Chromium's, which runs on the runner as it always did. Throws when the lock file does not say.
 */
export function imageOf(browsers, lockText) {
  if (!browsers.split(" ").includes("webkit")) return "";
  let version;
  try {
    version = JSON.parse(lockText).packages["node_modules/@playwright/test"].version;
  } catch {
    version = null;
  }
  if (typeof version !== "string" || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) throw new Error("the commit's package-lock.json does not say which version of @playwright/test it has: the image of WebKit cannot be named");
  return `mcr.microsoft.com/playwright:v${version}-resolute`;
}
const EDIT_KEYS = ["file", "find", "replace"];

/** The list, read from its text: checked for its shape and returned as it is used. Throws with every fault. */
export function readList(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch (e) {
    throw new Error(`the list is not JSON: ${e.message}`);
  }
  const faults = [];
  const samples = Array.isArray(list?.samples) ? list.samples : null;
  if (!samples) throw new Error('the list has no "samples": [ … ]');
  if (!samples.length) faults.push("the list has no sample");
  if (samples.length > MOST) faults.push(`the list has ${samples.length} samples: one run takes ${MOST} at most`);
  const seen = new Set();
  const read = samples.map((s, i) => {
    const at = `sample ${i + 1}${typeof s?.id === "string" ? ` (${s.id.slice(0, 60)})` : ""}`;
    const say = (what) => faults.push(`${at}: ${what}`);
    if (!s || typeof s !== "object" || Array.isArray(s)) return say("is not { … }"), null;
    for (const k of Object.keys(s)) if (!KEYS.includes(k)) say(`"${k}" is not a word of the list (${KEYS.join(", ")})`);
    if (typeof s.id !== "string" || !ID.test(s.id)) say('"id" is to be 1 to 60 of letters, digits, . _ - and not start with one of the last three');
    else if (seen.has(s.id)) say("its id is another sample's too");
    else seen.add(s.id);
    if (s.note !== undefined && typeof s.note !== "string") say('"note" is to be text');
    if (s.boundary !== undefined && typeof s.boundary !== "boolean") say('"boundary" is true or false');
    if (s.grep !== undefined && (typeof s.grep !== "string" || !s.grep)) say('"grep" is to be text');
    if (s.project !== undefined && !(typeof s.project === "string" && Object.hasOwn(PROJECTS, s.project))) say(`"project" is to be one of ${Object.keys(PROJECTS).join(", ")}, or left out for both projects of Chromium`);
    if (s.expect !== undefined && s.expect !== "red" && s.expect !== "green") say('"expect" is "red" or "green"');
    if (!Array.isArray(s.edits) || !s.edits.length) say('"edits" is to be [ { "file", "find", "replace" } ], one at least');
    else
      s.edits.forEach((e, n) => {
        const where = `edit ${n + 1}`;
        if (!e || typeof e !== "object" || Array.isArray(e)) return say(`${where} is not { … }`);
        for (const k of Object.keys(e)) if (!EDIT_KEYS.includes(k)) say(`${where}: "${k}" is not a word of an edit (${EDIT_KEYS.join(", ")})`);
        if (typeof e.file !== "string" || !APP_FILE.test(e.file)) say(`${where}: "file" is to be a file of the app, from the top of the repository`);
        if (typeof e.find !== "string" || !e.find) say(`${where}: "find" is to be the text that is there now`);
        if (typeof e.replace !== "string") say(`${where}: "replace" is to be text ("" takes the text out)`);
        else if (e.replace === e.find) say(`${where}: "replace" is the same as "find": nothing would be broken`);
      });
    if (!Array.isArray(s.specs) || !s.specs.length) say('"specs" is to be [ "e2e/….spec.ts" ], one at least');
    else for (const f of s.specs) if (typeof f !== "string" || !CASE_FILE.test(f)) say(`"specs": ${JSON.stringify(f)} is not e2e/<name>.spec.ts`);
    return { id: s.id, note: s.note ?? "", ...(s.boundary === true ? { boundary: true } : {}), edits: s.edits, specs: s.specs, ...(s.grep ? { grep: s.grep } : {}), ...(s.project ? { project: s.project } : {}), expect: s.expect ?? "red" };
  });
  if (faults.length) throw new Error(faults.join("\n"));
  return { samples: read };
}

/** A file of the checkout by its path in the repository; null when it is not a plain file inside the checkout. */
function fileOf(app, rel) {
  const root = realpathSync(app);
  const full = resolve(root, rel);
  if (!existsSync(full)) return null;
  const real = realpathSync(full);
  return real.startsWith(root + sep) && statSync(real).isFile() ? real : null;
}

/**
 * How the files of a commit are read: from the checkout at `app`, or, when `app` is a function, by that function,
 * which gives a file's text by its path in the repository and null when the commit has no such file (web#859: the
 * tool that starts the runs reads the commit on GitHub and has no checkout of it). Gives { key, text } or null;
 * `key` is the file's full path in a checkout, and its path in the repository otherwise.
 */
function readerOf(app) {
  if (typeof app === "function") {
    return (rel) => {
      const text = app(rel);
      return typeof text === "string" ? { key: rel, text } : null;
    };
  }
  return (rel) => {
    const full = fileOf(app, rel);
    return full ? { key: full, text: readFileSync(full, "utf8") } : null;
  };
}

/**
 * A sample's change, worked out without writing: { files: path -> new text } or the faults. `app` is the checkout,
 * or a function that reads a file of the commit (`readerOf`).
 */
export function changeOf(sample, app) {
  const read = readerOf(app);
  const files = new Map();
  const faults = [];
  for (const [n, e] of sample.edits.entries()) {
    const file = read(e.file);
    if (!file) {
      faults.push(`${sample.id}, edit ${n + 1}: ${e.file} is not a file of this commit`);
      continue;
    }
    const text = files.get(file.key) ?? file.text;
    const times = text.split(e.find).length - 1;
    if (times !== 1) faults.push(`${sample.id}, edit ${n + 1}: the text to find is in ${e.file} ${times} times, not once`);
    else files.set(file.key, text.replace(e.find, () => e.replace));
  }
  return { files, faults };
}

/**
 * Every fault of the list against the commit: a text not in its file exactly once, a file that is not there.
 * `app` is the checkout, or a function that reads a file of the commit (`readerOf`).
 */
export function faultsAgainst(list, app) {
  const read = readerOf(app);
  const faults = [];
  for (const s of list.samples) {
    faults.push(...changeOf(s, app).faults);
    for (const f of s.specs) if (!read(f)) faults.push(`${s.id}: ${f} is not a file of this commit`);
  }
  return faults;
}

/**
 * How many times the text of each edit of a sample is in its file, one edit after the other as `changeOf` makes
 * them: a number for each edit, null where the commit has no such file. `app` as for `changeOf`.
 */
export function timesOf(sample, app) {
  const read = readerOf(app);
  const files = new Map();
  return sample.edits.map((e) => {
    const file = read(e.file);
    if (!file) return null;
    const text = files.get(file.key) ?? file.text;
    const times = text.split(e.find).length - 1;
    if (times === 1) files.set(file.key, text.replace(e.find, () => e.replace));
    return times;
  });
}

/**
 * What a pull request broke of the lists (ticket 909): every edit whose text was in its file exactly once at the
 * merge base, the list of the merge base laid on the files of the merge base, and is not there exactly once at the
 * head, the list of the head laid on the files of the head. A sample is the same sample by its list's path and its
 * id, an edit by its place in the sample. Only that: an edit that did not fit before is an old list's and is left
 * alone, as is a list, a sample or an edit that the merge base does not have, and one the head no longer has.
 * `lists` are the paths of the lists at the head; `base` and `head` give a file's text by its path, null when the
 * commit has none. Gives the lines to say, none when nothing was broken.
 */
export function brokenSince(lists, base, head) {
  const said = [];
  const listAt = (read, path) => {
    const text = read(path);
    if (typeof text !== "string") return null;
    try {
      return readList(text);
    } catch {
      return undefined;
    }
  };
  const many = (file, n) => (n === null ? `${file} is not a file of the head` : `is in ${file} ${n} times at the head`);
  for (const path of lists) {
    const was = listAt(base, path);
    if (!was) continue;
    const now = listAt(head, path);
    if (now === null) continue;
    if (now === undefined) {
      said.push(`${path}: the list could be read at the merge base and cannot be read at the head`);
      continue;
    }
    for (const s of now.samples) {
      const old = was.samples.find((x) => x.id === s.id);
      if (!old) continue;
      const before = timesOf(old, base);
      const after = timesOf(s, head);
      after.forEach((n, i) => {
        if (before[i] === 1 && n !== 1) said.push(`${path}, ${s.id}, edit ${i + 1}: the text to find was in ${old.edits[i].file} once at the merge base, and ${many(s.edits[i].file, n)}`);
      });
    }
  }
  return said;
}

/**
 * Makes a sample's change in the checkout and keeps what was there: { changed, undo }, `undo()` writes every
 * changed file back as it was, byte for byte. Throws, with nothing written, when the change does not fit.
 */
export function change(sample, app) {
  const { files, faults } = changeOf(sample, app);
  if (faults.length) throw new Error(faults.join("\n"));
  const was = new Map([...files.keys()].map((full) => [full, readFileSync(full)]));
  for (const [full, text] of files) writeFileSync(full, text);
  return {
    changed: [...new Set(sample.edits.map((e) => e.file))],
    undo() {
      for (const [full, bytes] of was) writeFileSync(full, bytes);
    },
  };
}

/** Makes a sample's change in the checkout. Throws, with nothing written, when it does not fit. */
export const apply = (sample, app) => change(sample, app).changed;

/** What a run of Playwright came to, from its `json` report: how many cases ran, how many were red. */
export function outcomeOf(report) {
  const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const stats = report?.stats ?? {};
  // No retry, so a case that is red once is red; "flaky" is counted with the red for a report that has it.
  const red = n(stats.unexpected) + n(stats.flaky);
  const ran = n(stats.expected) + red;
  return { ran, red, skipped: n(stats.skipped), outcome: ran === 0 ? "none" : red ? "red" : "green" };
}

/**
 * The command that runs a sample's cases: the cases of the files, one worker, no retry. In both projects of
 * Chromium, or in the one project the sample names.
 */
export const commandOf = (sample) => ["playwright", "test", ...sample.specs, ...(sample.grep ? ["-g", sample.grep] : []), ...(sample.project ? [`--project=${sample.project}`] : []), "--workers=1", "--retries=0", `--max-failures=${STOP_AT}`, "--reporter=list,json"];

/**
 * Runs a sample's cases in the checkout (its change is made already) and writes what came of it.
 * @param {{ id: string, specs: string[], grep?: string }} sample
 * @param {string} app the checkout
 * @param {string} resultFile where the result is written
 * @param {(args: string[], options: { cwd: string, stdio: "inherit", env: NodeJS.ProcessEnv, timeout?: number, killSignal?: "SIGKILL" }) => { status: number | null, error?: { code?: string } }} [start] what starts `npx`: a test gives its own
 * @param {{ seconds?: number, report?: string, env?: Record<string, string> }} [how] `seconds`: all the sample is
 *   given, 0 for no limit of its own; a sample cut off there has `cut` in its result and no counts. `report`:
 *   where Playwright writes its own report. `env`: what its environment has beside this process's.
 */
export function run(sample, app, resultFile, start = (args, options) => spawnSync("npx", args, options), { seconds = 0, report = `${resultFile}.playwright.json`, env = {} } = {}) {
  mkdirSync(dirname(resolve(resultFile)), { recursive: true });
  mkdirSync(dirname(resolve(report)), { recursive: true });
  const began = new Date().toISOString();
  // The projects of WebKit are there only with this (playwright.config.ts). Said in the log: which browser it is.
  const webkit = browserOf(sample) === "webkit" ? { KE_E2E_WEBKIT: "1" } : {};
  if (sample.project) console.log(`${sample.id}: the project ${sample.project}, which runs in ${browserOf(sample) === "webkit" ? "WebKit (KE_E2E_WEBKIT=1)" : "Chromium"}`);
  // No shell: the names of the files and the words of -g reach Playwright as they are in the list.
  const done = start(commandOf(sample), { cwd: app, stdio: "inherit", env: { ...process.env, ...env, ...webkit, PLAYWRIGHT_JSON_OUTPUT_NAME: resolve(report) }, ...(seconds > 0 ? { timeout: seconds * 1000, killSignal: "SIGKILL" } : {}) });
  const ended = new Date().toISOString();
  const cut = seconds > 0 && done.error?.code === "ETIMEDOUT";
  let read = null;
  try {
    // A sample that was cut off said nothing: what a report of it may hold is not taken.
    if (!cut) read = JSON.parse(readFileSync(resolve(report), "utf8"));
  } catch {
    // No report: Playwright did not get as far as its cases.
  }
  const result = { id: sample.id, began, ended, code: done.status ?? -1, ...(cut ? { cut: true } : {}), ...outcomeOf(read) };
  writeFileSync(resultFile, `${JSON.stringify(result)}\n`);
  return result;
}

/** The word of the environment that a sample's processes are told by; its value is that sample's alone. */
export const SAMPLE_MARK = "KE_BROKEN_SAMPLE";

/**
 * The processes that were started with `mark` in their environment, by their numbers: what a sample's cases
 * started and whatever those started, wherever they have got to (Playwright starts the app's server as a group of
 * its own, so a group would not find it). Linux tells (`/proc`); on a machine that has no such folder none is found.
 */
export function marked(mark, proc = "/proc") {
  let names;
  try {
    names = readdirSync(proc);
  } catch {
    return [];
  }
  const found = [];
  for (const name of names) {
    if (!/^[1-9][0-9]*$/.test(name) || Number(name) === process.pid) continue;
    try {
      if (readFileSync(join(proc, name, "environ"), "latin1").split("\0").includes(`${SAMPLE_MARK}=${mark}`)) found.push(Number(name));
    } catch {
      // It is gone, or it is another's.
    }
  }
  return found;
}

/**
 * Stops what a sample started and left behind: asked to end, so that Playwright can stop what it started, and then
 * not asked. Gives how many processes there were and how many are still there.
 * @param {string} mark
 * @param {{ proc?: string, kill?: (pid: number, signal: NodeJS.Signals) => unknown, pause?: (ms: number) => void }} [how] what a test gives its own of
 */
export function sweep(mark, { proc = "/proc", kill = (pid, signal) => process.kill(pid, signal), pause = (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } = {}) {
  const send = (pids, signal) => {
    for (const pid of pids) {
      try {
        kill(pid, signal);
      } catch {
        // Gone by now.
      }
    }
  };
  const found = marked(mark, proc);
  if (!found.length) return { found: 0, left: 0 };
  send(found, "SIGTERM");
  pause(1500);
  let left = marked(mark, proc);
  for (let round = 0; left.length && round < 10; round++) {
    send(left, "SIGKILL");
    pause(300);
    left = marked(mark, proc);
  }
  return { found: found.length, left: left.length };
}

/** What git says of the checkout: every file that is changed, new or passed over, each as git writes it. */
export function statusOf(app, git) {
  const done = git(["-C", app, "status", "--porcelain=v1", "--ignored", "-z"]);
  if (done.status !== 0) throw new Error(`git did not say how the checkout stands: ${String(done.stderr ?? "").trim().split("\n").slice(-1)[0] || `it ended with ${done.status}`}`);
  return String(done.stdout ?? "").split("\0").filter(Boolean);
}

/**
 * Makes the checkout what it was at `before` (a `statusOf`), once a sample's change is taken back: what the
 * sample's build and cases left there, new or passed over by git, is taken away. Gives what still differs, none
 * when the checkout is as it was; a file of the commit that is changed still is not put right here.
 */
export function tidy(app, before, git) {
  const root = realpathSync(app);
  const known = new Set(before);
  for (const entry of statusOf(app, git)) {
    if (known.has(entry) || !/^(\?\?|!!) /.test(entry)) continue;
    const full = resolve(root, entry.slice(3));
    if (full.startsWith(root + sep)) rmSync(full, { recursive: true, force: true });
  }
  const after = statusOf(app, git);
  return [...after.filter((entry) => !known.has(entry)), ...before.filter((entry) => !after.includes(entry)).map((entry) => `${entry} (was there, is not)`)];
}

/**
 * Runs the samples of one job of a run, one after another, in the one checkout (web#722). For each: its change,
 * what the change made of the files, its cases, then everything it started stopped, the change taken back and the
 * checkout made what it was. A sample's result is written as soon as its cases are over, so whatever comes after
 * takes none away. When the checkout is not what it was after a sample, the samples after it are not run: they
 * have no result, and the table says so.
 * @param {{ samples: { id: string, expect: string }[] }} list
 * @param {{ ids: string[] }} job one of `jobsOf(list)`
 * @param {string} app the checkout
 * @param {string} results the folder of the results
 * @param {{ start?: Function, git?: Function, show?: Function, say?: (line: string) => void, sweepOf?: Function, seconds?: number }} [deps] what a test gives its own of
 * @returns {{ rows: { id: string, result: ReturnType<typeof run> | null, why?: string }[], ok: boolean }}
 */
export function runJob(list, job, app, results, deps = {}) {
  const git = deps.git ?? ((args) => spawnSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
  const show = deps.show ?? ((args) => void spawnSync("git", args, { stdio: "inherit" }));
  // Written at once and in its place among what the cases write: they have the same output.
  const say = deps.say ?? ((line) => void writeSync(1, `${line}\n`));
  const sweepOf = deps.sweepOf ?? sweep;
  const samples = job.ids.map((id) => list.samples.find((s) => s.id === id));
  const seconds = deps.seconds ?? (samples.length > 1 ? SAMPLE_MINUTES * 60 : 0);
  const reports = mkdtempSync(join(tmpdir(), "ke-broken-reports-"));
  const before = statusOf(app, git);
  const rows = [];
  let stopped = "";
  for (const [n, sample] of samples.entries()) {
    if (stopped) {
      rows.push({ id: sample.id, result: null, why: `not run: the checkout was not what it was after ${stopped}` });
      continue;
    }
    say(`::group::${sample.id} (${n + 1} of ${samples.length})`);
    let row;
    try {
      const made = change(sample, app);
      const mark = randomUUID();
      try {
        say(`changed: ${made.changed.join(", ")}`);
        show(["-C", app, "diff"]);
        const result = run(sample, app, join(results, `${sample.id}.json`), deps.start, { seconds, report: join(reports, `${sample.id}.json`), env: { [SAMPLE_MARK]: mark } });
        row = { id: sample.id, result };
      } finally {
        const swept = sweepOf(mark);
        if (swept.found) say(`${swept.found} process${swept.found === 1 ? "" : "es"} of ${sample.id} ${swept.found === 1 ? "was" : "were"} still there and ${swept.found === 1 ? "was" : "were"} stopped${swept.left ? `; ${swept.left} would not stop` : ""}`);
        made.undo();
      }
    } catch (e) {
      row = { id: sample.id, result: null, why: e.message.split("\n")[0] };
    }
    rows.push(row);
    const off = tidy(app, before, git);
    const r = row.result;
    say(r ? `${sample.id}: ${r.cut ? `cut off after ${seconds} s, no result` : `${WORD[r.outcome]}, ${r.red} red of ${r.ran} that ran`} (${sample.expect} was expected)` : `${sample.id}: no result (${row.why})`);
    if (off.length) {
      stopped = sample.id;
      say(`The checkout is not what it was after ${sample.id}, so no sample after it is run in this job:`);
      for (const entry of off.slice(0, 20)) say(`  ${entry}`);
    }
    say("::endgroup::");
  }
  rmSync(reports, { recursive: true, force: true });
  const good = (row, i) => Boolean(row.result) && !row.result.cut && row.result.outcome === samples[i].expect;
  say("");
  for (const [i, row] of rows.entries()) say(`${good(row, i) ? "as expected" : "NOT as expected"}: ${row.id}${row.result ? "" : ` (${row.why})`}`);
  return { rows, ok: rows.every(good) };
}

/** GitHub's list of a run's jobs, as `gh api … --paginate` gives it: one page after another, or the pages in a list. */
export function readJobs(text) {
  const values = [];
  // One JSON value after another: cut where a value that began at depth 0 is closed.
  let depth = 0;
  let from = -1;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{" || c === "[") {
      if (depth++ === 0) from = i;
    } else if ((c === "}" || c === "]") && --depth === 0) values.push(JSON.parse(text.slice(from, i + 1)));
  }
  const jobs = [];
  const take = (v) => {
    if (Array.isArray(v)) v.forEach(take);
    else if (Array.isArray(v?.jobs)) v.jobs.forEach(take);
    else if (v && typeof v.name === "string") jobs.push(v);
  };
  values.forEach(take);
  return jobs;
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const time = (v) => (typeof v === "string" && TIME.test(v) ? new Date(v) : null);
const count = (v) => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : null);

/** A sample's result as its job wrote it, taken as data: null when it is not what `run` writes. */
export function readResult(text, id) {
  let r;
  try {
    r = JSON.parse(text);
  } catch {
    return null;
  }
  const began = time(r?.began);
  const ended = time(r?.ended);
  const ran = count(r?.ran);
  const red = count(r?.red);
  if (r?.id !== id || !began || !ended || ran === null || red === null || red > ran) return null;
  // A sample that was cut off at its limit said nothing of its cases: it has its two times and no counts.
  if (r.cut === true) return { began, ended, ran: 0, red: 0, outcome: "cut" };
  // Red or green is worked out again from the counts, not taken from the file.
  return { began, ended, ran, red, outcome: ran === 0 ? "none" : red ? "red" : "green" };
}

/** A time as the table shows it: the day and the clock in Sydney, where those who read it keep their clocks. */
export function clock(date, zone = "Australia/Sydney") {
  if (!date) return "—";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
const seconds = (a, b) => (a && b ? Math.max(0, Math.round((b - a) / 1000)) : null);
const span = (s) => (s === null ? "—" : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);
/** A note as one cell: one line, nothing that Markdown or GitHub reads as more than words. */
export const cell = (text) =>
  String(text)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .slice(0, 160)
    .replace(/[\\`*_~|<>[\]#!]/g, (c) => `\\${c}`)
    .replaceAll("@", "@\u200b")
    .trim();
const WORD = { red: "red", green: "green", none: "did not run" };

/**
 * The step of e2e-broken.yml that sets a job of WebKit's up, by its name, and the minutes it is given there
 * (`timeout-minutes`, web#954). It installed WebKit on the runner then, and a package mirror that crawled once
 * held it for 707 s, until the job itself was cut off, and no case ran. Since web#956 the job runs in the image
 * that has WebKit and the step starts that browser once and says its name: it installs nothing.
 */
export const WEBKIT_STEP = "WebKit, for the samples that name it";
/** GitHub's own step that pulls a job's image and starts its container, by the name its record gives it. */
export const IMAGE_STEP = "Initialize containers";
export const WEBKIT_STEP_MINUTES = 3;
/**
 * What became of that step in a job, from GitHub's record of the job: null when the job has no such step or the
 * step went through (or was passed over). Else the setup failed, and no sample of the job ran: `timedOut` when
 * the step had its minutes and was cut off (ten seconds are allowed for the record's own rounding), and `took`.
 */
export function setupOf(job) {
  const steps = Array.isArray(job?.steps) ? job.steps : [];
  const failed = (name) => steps.find((s) => s?.name === name && (s.conclusion === "failure" || s.conclusion === "cancelled"));
  // The image was not had, or the container did not start (web#956): no step of the job's own ran.
  const image = failed(IMAGE_STEP);
  if (image) return { took: seconds(time(image.started_at), time(image.completed_at)), timedOut: false, image: true };
  const step = failed(WEBKIT_STEP);
  if (!step) return null;
  const took = seconds(time(step.started_at), time(step.completed_at));
  return { took, timedOut: took !== null && took >= WEBKIT_STEP_MINUTES * 60 - 10 };
}
/** The words of the table for a sample whose job did not get past that step: not the same as cases that did not run. */
export const SETUP_TIMED_OUT = "环境准备失败（镜像里的 WebKit 没在时限内起来）";
/** And for one whose job never had its image or its container (ticket 959): the two are told apart. */
export const SETUP_NO_IMAGE = "环境准备失败（WebKit 镜像拉取或启动失败）";
const setupWords = (setup) => (setup.image ? `${SETUP_NO_IMAGE}: the image that has WebKit was not pulled or its container did not start${setup.took === null ? "" : ` (${span(setup.took)})`}` : setup.timedOut ? `${SETUP_TIMED_OUT}: the WebKit of the image did not start within its ${WEBKIT_STEP_MINUTES} min` : `the setup failed: the step that starts WebKit ended in failure${setup.took === null ? "" : ` after ${span(setup.took)}`}`);

/** GitHub's own machines, as its record of a job names their group. */
const GITHUBS = "GitHub Actions";

/**
 * The table of a run. `results` gives a sample's result text by its id (null when there is none). `ok`: every
 * sample came out as the list expects; `whole`: every sample has a result, as expected or not.
 */
export function table(list, jobs, results, about = {}) {
  const byName = new Map(jobs.map((j) => [j.name, j]));
  // The jobs the samples ran in, as the list has them (`jobsOf`), each with GitHub's own record of it.
  const parts = jobsOf(list).map((part) => {
    const job = byName.get(part.name);
    // How GitHub ended the job: "success", "failure", or "cancelled" for one cut off at its limit.
    const end = typeof job?.conclusion === "string" && /^[a-z_]{1,20}$/.test(job.conclusion) ? job.conclusion.replaceAll("_", " ") : "not run";
    return { ...part, end, setup: setupOf(job), queued: time(job?.created_at), left: time(job?.started_at), done: time(job?.completed_at), githubs: job?.runner_group_name === GITHUBS };
  });
  const partOf = new Map(parts.flatMap((part) => part.ids.map((id) => [id, part])));
  const rows = list.samples.map((s) => {
    const text = results(s.id);
    const read = text === null ? null : readResult(text, s.id);
    // A sample cut off at its limit has its times and no result.
    const cut = read?.outcome === "cut";
    const r = cut ? null : read;
    return { s, r, cut, part: partOf.get(s.id), began: read?.began ?? null, ended: read?.ended ?? null, asExpected: Boolean(r) && r.outcome === s.expect };
  });
  const out = [];
  const n = (outcome) => rows.filter((x) => x.r?.outcome === outcome).length;
  const lost = rows.filter((x) => !x.r);
  const off = rows.filter((x) => !x.asExpected);
  const waits = parts.map((x) => seconds(x.queued, x.left)).filter((x) => x !== null);
  const ends = new Map();
  for (const x of parts) ends.set(x.end, (ends.get(x.end) ?? 0) + 1);
  const ours = rows.filter((x) => x.part.githubs).length;
  // A sample with no result whose job did not get WebKit installed: said as that, not as its job's end alone.
  const unset = (x) => !x.r && !x.cut && x.part.setup;
  const why = (x) => (x.cut ? `cut off at its ${SAMPLE_MINUTES} min` : unset(x) ? setupWords(x.part.setup) : x.part.end);
  out.push("### The app broken on purpose: what the cases said");
  out.push("");
  if (about.sha) out.push(`- The commit that was broken: \`${cell(about.sha)}\``);
  if (about.listAt) out.push(`- The list: \`${String(about.listAt).replace(/[^A-Za-z0-9._/ -]/g, "").slice(0, 200)}\``);
  if (about.run) out.push(`- The run: ${about.run}`);
  out.push(`- ${rows.length} sample${rows.length === 1 ? "" : "s"}: **${n("red")} red, ${n("green")} green**, ${n("none")} whose cases did not run, ${lost.length} with no result${lost.some(unset) ? ` (${lost.filter(unset).length} of them because the setup failed: WebKit was not installed, and no case of theirs was started)` : ""}. As the list expects: **${rows.length - off.length} of ${rows.length}**.`);
  out.push(`- The samples ran in ${parts.length} job${parts.length === 1 ? "" : "s"}; how GitHub ended ${parts.length === 1 ? "it" : "them"}: ${[...ends].map(([end, k]) => `${k} ${end}`).join(", ")}. A job cut off at its time limit is among the cancelled; one with a sample that did not come out as expected is a failure.`);
  if (waits.length) out.push(`- In the queue: ${span(Math.max(...waits))} at the longest.`);
  out.push(`- ${ours === rows.length ? `All ${rows.length}` : `${ours} of ${rows.length}`} ran on machines of GitHub's own (the group "${GITHUBS}" in its record of the job)${ours === rows.length ? ": none waited for the one browser of imac" : ""}.`);
  if (lost.length) out.push(`- No result: ${lost.map((x) => `\`${x.s.id}\` (${x.cut || unset(x) ? why(x) : `its job: ${x.part.end}`})`).join(", ")}.`);
  out.push("- Times are Sydney's. Began, ended and took are a sample's own: its cases, the build of the app with them. In the queue, left the queue and a job's length are GitHub's own record of the job the sample ran in.");
  out.push("");
  out.push("| sample | what is broken | cases | red / ran | began | ended | took | its job | as expected |");
  out.push("|---|---|---|---|---|---|---|---|---|");
  for (const x of rows)
    out.push(
      `| \`${x.s.id}\` | ${cell(x.s.note) || "—"} | ${x.r ? `**${WORD[x.r.outcome]}**` : `no result (${why(x)})`} | ${x.r ? `${x.r.red} / ${x.r.ran}${x.r.red >= STOP_AT ? " (stopped there)" : ""}` : "—"} | ${clock(x.began)} | ${clock(x.ended)} | ${span(seconds(x.began, x.ended))} | ${x.part.job} | ${x.asExpected ? "yes" : `**no**: ${x.s.expect} was expected`} |`,
    );
  out.push("");
  out.push("| job | its name | samples | in the queue | left the queue | the job took | how GitHub ended it |");
  out.push("|---|---|---|---|---|---|---|");
  for (const part of parts) out.push(`| ${part.job} | \`${part.name}\` | ${part.ids.length} | ${span(seconds(part.queued, part.left))} | ${clock(part.left)} | ${span(seconds(part.left, part.done))} | ${part.end} |`);
  return { text: `${out.join("\n")}\n`, ok: off.length === 0, whole: lost.length === 0 };
}

/** What is to run, for the run's summary. */
function planOf(list) {
  const jobs = jobsOf(list);
  const jobOf = new Map(jobs.flatMap((job) => job.ids.map((id) => [id, job.job])));
  const out = [`### The app broken on purpose: ${list.samples.length} sample${list.samples.length === 1 ? "" : "s"} to run, in ${jobs.length} job${jobs.length === 1 ? "" : "s"}`, ""];
  out.push(`A sample that names its cases runs with the others of its kind, one after another in one job, ${GROUP_MOST} to a job at the most; a sample that runs its files whole has a job of its own.`);
  out.push("", "| sample | what is broken | files changed | case files | its job |", "|---|---|---|---|---|");
  for (const s of list.samples) out.push(`| \`${s.id}\` | ${cell(s.note) || "—"} | ${[...new Set(s.edits.map((e) => `\`${e.file}\``))].join(", ")} | ${s.specs.map((f) => `\`${f}\``).join(", ")}${s.grep ? ` (-g ${cell(s.grep)})` : ""}${s.project ? ` (the project \`${s.project}\`)` : ""} | ${jobOf.get(s.id)} |`);
  return `${out.join("\n")}\n`;
}

function isTheCommand() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isTheCommand()) {
  const [how, ...rest] = process.argv.slice(2);
  const listOf = (file) => readList(readFileSync(file, "utf8"));
  const sampleOf = (file, id) => {
    const s = listOf(file).samples.find((x) => x.id === id);
    if (!s) throw new Error(`the list has no sample ${JSON.stringify(id)}`);
    return s;
  };
  try {
    if (how === "plan" && rest.length === 3) {
      const [file, app, out] = rest;
      const list = listOf(file);
      const faults = faultsAgainst(list, app);
      if (faults.length) throw new Error(`the list does not fit the commit:\n${faults.join("\n")}`);
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, "list.json"), `${JSON.stringify(list, null, 1)}\n`);
      writeFileSync(join(out, "plan.md"), planOf(list));
      const lock = () => readFileSync(join(app, "package-lock.json"), "utf8");
      const include = jobsOf(list).map(({ job, name, minutes, ids }) => {
        const browsers = browsersOf(list.samples.filter((s) => ids.includes(s.id)));
        // The lock file is read only for a job of WebKit's.
        return { job, name, minutes, browsers, image: browsers.includes("webkit") ? imageOf(browsers, lock()) : "" };
      });
      console.log(JSON.stringify({ include }));
    } else if (how === "job" && rest.length === 4) {
      const [file, number, app, results] = rest;
      const list = listOf(file);
      const job = jobsOf(list).find((j) => String(j.job) === number);
      if (!job) throw new Error(`the list has no job ${JSON.stringify(number)}`);
      if (!runJob(list, job, app, results).ok) process.exit(1);
    } else if (how === "apply" && rest.length === 3) {
      const [file, id, app] = rest;
      console.log(`changed: ${apply(sampleOf(file, id), app).join(", ")}`);
    } else if (how === "run" && rest.length === 4) {
      const [file, id, app, result] = rest;
      const sample = sampleOf(file, id);
      const r = run(sample, app, result);
      console.log(`${id}: ${WORD[r.outcome]}, ${r.red} red of ${r.ran} that ran (${sample.expect} was expected)`);
      if (r.outcome !== sample.expect) process.exit(1);
    } else if (how === "report" && rest.length === 4) {
      const [file, jobs, results, out] = rest;
      const read = (id) => {
        try {
          return readFileSync(join(results, `${id}.json`), "utf8");
        } catch {
          return null;
        }
      };
      const { text, ok, whole } = table(listOf(file), readJobs(readFileSync(jobs, "utf8")), read, { sha: process.env.KE_BROKEN_SHA, listAt: process.env.KE_BROKEN_LIST_AT, run: process.env.KE_BROKEN_RUN });
      writeFileSync(out, text);
      // 2: a sample has no result, so the run owes it; 1: every sample has one, and one is not as the list expects.
      if (!whole) process.exit(2);
      if (!ok) process.exit(1);
    } else if (how === "since" && rest.length === 3) {
      // What the pull request broke of the lists, read from git: `since <merge base> <head> <checkout>`.
      const [base, head, app] = rest;
      const git = (...args) => spawnSync("git", ["-C", app, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
      const at = (sha) => {
        const got = new Map();
        return (path) => {
          if (!got.has(path)) {
            const r = git("show", `${sha}:${path}`);
            got.set(path, r.status === 0 ? r.stdout : null);
          }
          return got.get(path);
        };
      };
      for (const sha of [base, head]) if (git("cat-file", "-e", `${sha}^{commit}`).status !== 0) throw new Error(`${sha} is not a commit of ${app}`);
      const listed = git("ls-tree", "-r", "--name-only", head, "dev/e2e-broken/");
      if (listed.status !== 0) throw new Error(`the lists of ${head} could not be listed: ${listed.stderr.trim()}`);
      const lists = listed.stdout.split("\n").filter((p) => p.endsWith(".json"));
      const said = brokenSince(lists, at(base), at(head));
      if (said.length) throw new Error(`this pull request broke ${said.length === 1 ? "a list" : "lists"} of dev/e2e-broken: a text that was found exactly once before it is not found exactly once after it. Change the list in this pull request (the "file" or the "find" of the edit), so that the next one to send the list is not stopped.\n${said.join("\n")}`);
      console.log(`${lists.length} lists of ${head.slice(0, 12)} against the merge base ${base.slice(0, 12)}: no edit that fitted before no longer fits`);
    } else throw new Error("usage: node dev/e2e-broken.mjs plan <list.json> <app> <out> | job <list.json> <n> <app> <results> | apply <list.json> <id> <app> | run <list.json> <id> <app> <result.json> | report <list.json> <jobs> <results> <table.md> | since <merge base> <head> <app>");
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(1);
  }
}
