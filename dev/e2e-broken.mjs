// The app broken on purpose, one place at a time, and the cases that have to go red for it (web#550). The tool of
// .github/workflows/e2e-broken.yml: that workflow runs every sample of a list on a machine of GitHub's, side by
// side, so that none of it waits for the one browser at a time that imac gives (docs/e2e-lock.md).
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
//                    "expect": "red" } ] }                       optional: "red" (as when left out) or "green"
//
// Beside "samples" the list may say what it is, in "about": that is for whoever reads the file, nothing reads it here.
// A sample marked "boundary" is run here as any other, with its list. The mark is for dev/e2e-broken-dispatch.mjs,
// which starts the marked samples of a commit's lists in a run of their own before every list (web#626).
//
// A place is told by its text, not by its line, so a list still fits a commit whose lines have moved; a text that
// is in its file twice or not at all stops the run before a browser is started, and the list says which.
//
//   node dev/e2e-broken.mjs plan <list.json> <app> <out>
//     Reads the list and lays it on the checkout at <app>: every text is in its file exactly once, every case file
//     is there. Writes <out>/list.json (the list as it was read) and <out>/plan.md (what is to run, for the run's
//     summary), and prints the jobs' matrix. Ends with 1, having said every fault, when the list does not fit.
//   node dev/e2e-broken.mjs apply <list.json> <id> <app>
//     Makes the change of sample <id> in the checkout at <app>.
//   node dev/e2e-broken.mjs run <list.json> <id> <app> <result.json>
//     Runs that sample's case files there: one worker, no retry. A red case does not stop the rest, the tenth
//     does: the sample is red by then, and every red case more may cost its half minute of waiting. Writes when it
//     began and ended, how many cases ran and how many were red. Ends with 0 when the sample came out as the list
//     expects, with 1 when it did not or when no case ran at all (the app did not build, say).
//   node dev/e2e-broken.mjs report <list.json> <jobs> <results> <table.md>
//     The table of the whole run, as Markdown: for every sample red or green, how long its job stood in the queue,
//     when it left it, when its cases began and ended. <jobs> is what GitHub says of the run's jobs
//     (`gh api …/jobs --paginate`), <results> the folder with every sample's <id>.json. What the samples wrote is
//     read as data and nothing of it is passed on as it came: a count is a count, a time is a time, or it is left
//     out. Ends with 1 when a sample did not come out as expected or left no result.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** How many samples one run takes: a matrix of GitHub's has 256 jobs at most, and a table has to be read. */
export const MOST = 100;
/** A sample is stopped at its tenth red case: it is red, and a red case more may wait out its 30 s. */
export const STOP_AT = 10;
/** The name of a sample's job in the workflow: the table finds a sample's times by it. */
export const jobName = (id) => `broken: ${id}`;

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
const CASE_FILE = /^e2e\/[A-Za-z0-9._-]+\.spec\.ts$/;
// A file of the app: no folder that starts with a dot (.github, .git), nothing above the checkout, no packages.
const APP_FILE = /^(?!node_modules\/)[A-Za-z0-9_][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;
const KEYS = ["id", "note", "boundary", "edits", "specs", "grep", "expect"];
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
    return { id: s.id, note: s.note ?? "", ...(s.boundary === true ? { boundary: true } : {}), edits: s.edits, specs: s.specs, ...(s.grep ? { grep: s.grep } : {}), expect: s.expect ?? "red" };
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

/** A sample's change, worked out on the checkout at `app` without writing: { files: path -> new text } or the faults. */
export function changeOf(sample, app) {
  const files = new Map();
  const faults = [];
  for (const [n, e] of sample.edits.entries()) {
    const full = fileOf(app, e.file);
    if (!full) {
      faults.push(`${sample.id}, edit ${n + 1}: ${e.file} is not a file of this commit`);
      continue;
    }
    const text = files.get(full) ?? readFileSync(full, "utf8");
    const times = text.split(e.find).length - 1;
    if (times !== 1) faults.push(`${sample.id}, edit ${n + 1}: the text to find is in ${e.file} ${times} times, not once`);
    else files.set(full, text.replace(e.find, () => e.replace));
  }
  return { files, faults };
}

/** Every fault of the list against the checkout: a text not in its file exactly once, a file that is not there. */
export function faultsAgainst(list, app) {
  const faults = [];
  for (const s of list.samples) {
    faults.push(...changeOf(s, app).faults);
    for (const f of s.specs) if (!fileOf(app, f)) faults.push(`${s.id}: ${f} is not a file of this commit`);
  }
  return faults;
}

/** Makes a sample's change in the checkout. Throws, with nothing written, when it does not fit. */
export function apply(sample, app) {
  const { files, faults } = changeOf(sample, app);
  if (faults.length) throw new Error(faults.join("\n"));
  for (const [full, text] of files) writeFileSync(full, text);
  return [...new Set(sample.edits.map((e) => e.file))];
}

/** What a run of Playwright came to, from its `json` report: how many cases ran, how many were red. */
export function outcomeOf(report) {
  const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const stats = report?.stats ?? {};
  // No retry, so a case that is red once is red; "flaky" is counted with the red for a report that has it.
  const red = n(stats.unexpected) + n(stats.flaky);
  const ran = n(stats.expected) + red;
  return { ran, red, skipped: n(stats.skipped), outcome: ran === 0 ? "none" : red ? "red" : "green" };
}

/** The command that runs a sample's cases: the cases of the files, both projects, one worker, no retry. */
export const commandOf = (sample) => ["playwright", "test", ...sample.specs, ...(sample.grep ? ["-g", sample.grep] : []), "--workers=1", "--retries=0", `--max-failures=${STOP_AT}`, "--reporter=list,json"];

/**
 * Runs a sample's cases in the checkout (its change is made already) and writes what came of it.
 * @param {{ id: string, specs: string[], grep?: string }} sample
 * @param {string} app the checkout
 * @param {string} resultFile where the result is written
 * @param {(args: string[], options: { cwd: string, stdio: "inherit", env: NodeJS.ProcessEnv }) => { status: number | null }} [start] what starts `npx`: a test gives its own
 */
export function run(sample, app, resultFile, start = (args, options) => spawnSync("npx", args, options)) {
  mkdirSync(dirname(resolve(resultFile)), { recursive: true });
  const report = resolve(`${resultFile}.playwright.json`);
  const began = new Date().toISOString();
  // No shell: the names of the files and the words of -g reach Playwright as they are in the list.
  const done = start(commandOf(sample), { cwd: app, stdio: "inherit", env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: report } });
  const ended = new Date().toISOString();
  let read = null;
  try {
    read = JSON.parse(readFileSync(report, "utf8"));
  } catch {
    // No report: Playwright did not get as far as its cases.
  }
  const result = { id: sample.id, began, ended, code: done.status ?? -1, ...outcomeOf(read) };
  writeFileSync(resultFile, `${JSON.stringify(result)}\n`);
  return result;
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

/** GitHub's own machines, as its record of a job names their group. */
const GITHUBS = "GitHub Actions";

/** The table of a run. `results` gives a sample's result text by its id (null when there is none). */
export function table(list, jobs, results, about = {}) {
  const byName = new Map(jobs.map((j) => [j.name, j]));
  const rows = list.samples.map((s) => {
    const job = byName.get(jobName(s.id));
    const text = results(s.id);
    const r = text === null ? null : readResult(text, s.id);
    // How GitHub ended the job: "success", "failure", or "cancelled" for one cut off at its limit.
    const end = typeof job?.conclusion === "string" && /^[a-z_]{1,20}$/.test(job.conclusion) ? job.conclusion.replaceAll("_", " ") : "not run";
    return { s, r, end, queued: time(job?.created_at), left: time(job?.started_at), done: time(job?.completed_at), githubs: job?.runner_group_name === GITHUBS, asExpected: Boolean(r) && r.outcome === s.expect };
  });
  const out = [];
  const n = (outcome) => rows.filter((x) => x.r?.outcome === outcome).length;
  const lost = rows.filter((x) => !x.r);
  const off = rows.filter((x) => !x.asExpected);
  const waits = rows.map((x) => seconds(x.queued, x.left)).filter((x) => x !== null);
  const ends = new Map();
  for (const x of rows) ends.set(x.end, (ends.get(x.end) ?? 0) + 1);
  const ours = rows.filter((x) => x.githubs).length;
  out.push("### The app broken on purpose: what the cases said");
  out.push("");
  if (about.sha) out.push(`- The commit that was broken: \`${cell(about.sha)}\``);
  if (about.listAt) out.push(`- The list: \`${String(about.listAt).replace(/[^A-Za-z0-9._/ -]/g, "").slice(0, 200)}\``);
  if (about.run) out.push(`- The run: ${about.run}`);
  out.push(`- ${rows.length} sample${rows.length === 1 ? "" : "s"}: **${n("red")} red, ${n("green")} green**, ${n("none")} whose cases did not run, ${lost.length} with no result. As the list expects: **${rows.length - off.length} of ${rows.length}**.`);
  out.push(`- How GitHub ended the samples' jobs: ${[...ends].map(([end, k]) => `${k} ${end}`).join(", ")}. A job cut off at its time limit is among the cancelled; one whose sample did not come out as expected is a failure.`);
  if (waits.length) out.push(`- In the queue: ${span(Math.max(...waits))} at the longest.`);
  out.push(`- ${ours === rows.length ? `All ${rows.length}` : `${ours} of ${rows.length}`} ran on machines of GitHub's own (the group "${GITHUBS}" in its record of the job)${ours === rows.length ? ": none waited for the one browser of imac" : ""}.`);
  if (lost.length) out.push(`- No result: ${lost.map((x) => `\`${x.s.id}\` (its job: ${x.end})`).join(", ")}.`);
  out.push("- Times are Sydney's. In the queue, left the queue and the job's length are GitHub's own record of the job; began and ended are the cases' own, the build of the app with them.");
  out.push("");
  out.push("| sample | what is broken | cases | red / ran | in the queue | left the queue | began | ended | the job took | as expected |");
  out.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const { s, r, end, queued, left, done, asExpected } of rows)
    out.push(
      `| \`${s.id}\` | ${cell(s.note) || "—"} | ${r ? `**${WORD[r.outcome]}**` : `no result (${end})`} | ${r ? `${r.red} / ${r.ran}${r.red >= STOP_AT ? " (stopped there)" : ""}` : "—"} | ${span(seconds(queued, left))} | ${clock(left)} | ${clock(r?.began)} | ${clock(r?.ended)} | ${span(seconds(left, done))} | ${asExpected ? "yes" : `**no**: ${s.expect} was expected`} |`,
    );
  return { text: `${out.join("\n")}\n`, ok: off.length === 0 };
}

/** What is to run, for the run's summary. */
function planOf(list) {
  const out = [`### The app broken on purpose: ${list.samples.length} sample${list.samples.length === 1 ? "" : "s"} to run`, "", "| sample | what is broken | files changed | case files |", "|---|---|---|---|"];
  for (const s of list.samples) out.push(`| \`${s.id}\` | ${cell(s.note) || "—"} | ${[...new Set(s.edits.map((e) => `\`${e.file}\``))].join(", ")} | ${s.specs.map((f) => `\`${f}\``).join(", ")}${s.grep ? ` (-g ${cell(s.grep)})` : ""} |`);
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
      console.log(JSON.stringify({ include: list.samples.map((s) => ({ id: s.id })) }));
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
      const { text, ok } = table(listOf(file), readJobs(readFileSync(jobs, "utf8")), read, { sha: process.env.KE_BROKEN_SHA, listAt: process.env.KE_BROKEN_LIST_AT, run: process.env.KE_BROKEN_RUN });
      writeFileSync(out, text);
      if (!ok) process.exit(1);
    } else throw new Error("usage: node dev/e2e-broken.mjs plan <list.json> <app> <out> | apply <list.json> <id> <app> | run <list.json> <id> <app> <result.json> | report <list.json> <jobs> <results> <table.md>");
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(1);
  }
}
