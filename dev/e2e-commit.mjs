// The browser cases of one commit on machines of GitHub's (.github/workflows/e2e-commit.yml, web#722; docs/e2e-commit.md).
//
// A review ran the whole suite, and files of it, on imac, one browser at a time behind the lock (docs/e2e-lock.md).
// The cases that need nothing of imac - Chromium without a window, against the stand-in of the core - are run by
// that workflow instead: it is given a commit, and either nothing more (the whole suite, in five parts side by
// side) or some case files, a `-g`, one of the two projects; or, with files or a `-g`, one of the two projects of
// WebKit (web#949); and, when it is asked for, how many times each case
// is run (web#336). This is what its jobs call.
//
//   node dev/e2e-commit.mjs asked
//     What the run was given, read from the environment (SHA, FILES, GREP, PROJECT, REPEAT_EACH, BY) and held to
//     its rules before anything is checked out with it; prints it as a few lines for the summary. Ends with 1 and
//     says why when something is not as the rules have it.
//   node dev/e2e-commit.mjs image <app>
//     The image the parts of that run are run in, on a line: the one the job of WebKit of ci.yml runs in, for a
//     project of WebKit (ticket 959; `imageOf` of dev/e2e-broken.mjs names it from the commit's lock file). An
//     empty line for Chromium, whose parts run on the runner itself.
//   node dev/e2e-commit.mjs browser
//     The browser the parts of that run need, in a word: "webkit" for a project of WebKit (web#949), else "chromium".
//   node dev/e2e-commit.mjs plan <app> <dir>
//     <app> is the checkout of the commit. Every file asked for is a file there; then the list of cases is cut
//     into parts with dev/e2e-whole.mjs (this checkout's copy of it, laid into <app>): the whole suite into
//     PARTS, anything less by the seconds it took before, PARTS at the most. The files in the parts are the ones
//     asked for and no other. Writes plan.md beside the plan (the parts, for the summary) and prints
//     {"part":[1,…,n]} for the jobs of the parts.
//     With REPEAT_EACH the plan is of the same cases, each once, and keeps the number (`repeat`); a part of it that
//     is expected to take more than REPEAT_PART_SECONDS is refused here, before a browser is started.
//     <dir> is made anew: a folder that is not there yet, an empty one, or a plan's from before (it has a
//     plan.json), which is removed whole and written again. Any other folder with something in it, or a file, is
//     refused and nothing of it is touched: a wrong folder typed by hand is not emptied.
//   node dev/e2e-commit.mjs part <app> <dir>
//     The part KE_E2E_PART of that plan, with `dev/e2e-whole.mjs part` (which looks that the cases are the ones
//     planned, and gives Playwright `--repeat-each` when the plan has a `repeat`). Ends with Playwright's code.
//   node dev/e2e-commit.mjs table <dir>
//     What the parts found, as a table for the summary: part by part and project by project, how many cases
//     passed, were red, were skipped, and how long the part took; the red ones by name. Ends with 0 whatever it
//     found: whether each case ran once is `dev/e2e-whole.mjs check`, and a red case makes its own part red.
//     Of a plan with a `repeat` it counts the runs of the cases, and says of a red case how many of its runs were.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { imageOf } from "./e2e-broken.mjs";

/** How many parts the whole suite is cut into, and the most any run has: the five of e2e-motion.yml. */
export const PARTS = 5;

/** A case file as a run may name it: a file of e2e/ itself, by its name. */
const CASE_FILE = /^e2e\/[A-Za-z0-9_][A-Za-z0-9._-]*\.spec\.ts$/;
const PROJECTS = ["desktop", "phone", "webkit-desktop", "webkit-phone"];
/**
 * The two projects of WebKit (web#949). They are in playwright.config.ts only when KE_E2E_WEBKIT=1, so a run of one
 * has its cases listed and started with that; and they list files of which only some cases were ever run in WebKit
 * (ci.yml names those by their titles), so a run of one is given its files or a `-g`, never the whole suite.
 */
const WEBKIT = /^webkit-/;
/** The browser a run needs: the one of its project, Chromium when both projects are run. */
export const browserOf = (project) => (WEBKIT.test(project ?? "") ? "webkit" : "chromium");
/** What the environment of Playwright has for the project of these arguments of its. */
export const envOf = (args) => ((args ?? []).some((arg) => /^--project=webkit-/.test(arg)) ? { KE_E2E_WEBKIT: "1" } : {});
/** A line break, a tab or any other character that is not to be seen. */
const CONTROL = /[\u0000-\u001f\u007f]/;
/** How many times each case may be run: 1 to REPEATS, in digits and nothing else. */
export const REPEATS = 100;
const TIMES = /^(?:[1-9][0-9]?|100)$/;
/**
 * What a part with repeats may be expected to take at the most, in seconds. A part's job is cut off at 45 minutes
 * and that is not made longer for repeats: a plan that is expected to come near it is not started.
 */
export const REPEAT_PART_SECONDS = 1800;

/**
 * What a run was given, held to its rules. Throws with what is wrong.
 * `whole` is the whole suite: no file and no `-g` (one project alone is still all the files).
 * `args` are the arguments of `playwright test`, each one word of its own: nothing of them reaches a shell.
 * `repeat` is how many times each case is run, 1 when nothing was said. It is not among `args`: the cases are
 * listed and cut into parts each once, and only the run of a part is given it (dev/e2e-whole.mjs).
 */
export function asked(env) {
  const sha = env.SHA ?? "";
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("sha is to be the full id of a commit: 40 hex digits, small letters");
  const project = env.PROJECT ?? "";
  if (project && !PROJECTS.includes(project)) throw new Error(`project is to be one of ${PROJECTS.join(", ")}, or left empty for desktop and phone`);
  const files = [...new Set((env.FILES ?? "").split(/\s+/).filter(Boolean))];
  for (const file of files) if (!CASE_FILE.test(file)) throw new Error(`files: "${file.slice(0, 80)}" is not a case file of e2e/ by its name, like e2e/shell.spec.ts`);
  const grep = env.GREP ?? "";
  if (grep.length > 200 || CONTROL.test(grep)) throw new Error("grep is to be one line of at most 200 characters");
  const by = env.BY ?? "";
  if (!/\S/.test(by) || by.length > 240 || CONTROL.test(by)) throw new Error("by is to say who starts the run, in a line");
  const times = env.REPEAT_EACH ?? "";
  if (times && !TIMES.test(times)) throw new Error(`repeat_each is to be a whole number from 1 to ${REPEATS}, in digits and nothing else, or left empty for once`);
  const repeat = times ? Number(times) : 1;
  const whole = !files.length && !grep;
  if (whole && WEBKIT.test(project)) throw new Error(`project ${project} is to come with files or a grep: the whole suite is not run in WebKit`);
  const args = ["--workers=1", "--retries=0", ...(project ? [`--project=${project}`] : []), ...(grep ? [`--grep=${grep}`] : []), ...files];
  return { sha, project, files, grep, by, repeat, whole, args };
}

/** How many times a plan has each case run: its `repeat`, which is written only when it is more than once. */
const repeatOf = (written) => (Number.isSafeInteger(written.repeat) && written.repeat > 1 ? written.repeat : 1);

/** A cell of a table: one line, nothing that ends the cell or opens a tag. */
export const cell = (text) => String(text).replace(/\s+/g, " ").replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/`/g, "'");

/** What was asked, for the summary of the run. */
export function askedLines(a) {
  return [
    `### The browser cases of \`${a.sha}\``,
    "",
    a.whole ? `The whole suite${a.project ? `, the project \`${a.project}\`` : ", both projects"}, in ${PARTS} parts.` : `Not the whole suite: ${a.files.length ? a.files.map((f) => `\`${f}\``).join(" ") : "every file"}${a.grep ? `, the cases whose name has \`${cell(a.grep)}\`` : ""}${a.project ? `, the project \`${a.project}\`` : ", both projects"}.`,
    "",
    ...(a.repeat > 1 ? [`Each case ${a.repeat} times, one after the other (Playwright's \`--repeat-each=${a.repeat}\`).`, ""] : []),
    `Started by: ${cell(a.by)}`,
    "",
  ];
}

/** The files of a plan (the lines of its part-<i>.txt: "[project] › file") against the files asked for. */
export function filesFaults(files, units, grep) {
  if (!files.length) return [];
  const name = (file) => file.replace(/^e2e\//, "");
  const want = new Set(files.map(name));
  const got = new Set(units.map((unit) => name(unit.replace(/^\[[^\]]*\] › /, ""))));
  const faults = [...got].filter((file) => !want.has(file)).map((file) => `${file} is in the plan and was not asked for`);
  // With a `-g` a file may have no case of that name: then it is in no part, and the others are run.
  if (!grep) faults.push(...[...want].filter((file) => !got.has(file)).map((file) => `${file} was asked for and no case of it is in the plan`));
  return faults;
}

/** The parts as the jobs' matrix. */
export const matrix = (n) => ({ part: Array.from({ length: n }, (_, i) => i + 1) });

const clock = (seconds) => `${Math.floor(seconds / 60)}m${String(Math.round(seconds % 60)).padStart(2, "0")}s`;

/** The plan dev/e2e-whole.mjs wrote (its plan.json), for the summary of the run. */
export function planLines(written) {
  const repeat = repeatOf(written);
  return [
    `${written.cases} cases in ${written.parts.length} part${written.parts.length === 1 ? "" : "s"}.${repeat > 1 ? ` Each is run ${repeat} times: ${written.cases * repeat} runs of cases, and a part is expected to take that many times as long.` : ""} How long a part is expected to take is from \`${cell(written.table)}\`, the seconds each file took in a run before.`,
    "",
    "| part | files in a project | cases | about |",
    "|---|---:|---:|---:|",
    ...written.parts.map((part, i) => `| ${i + 1} | ${part.units} | ${part.cases} | ${clock(part.seconds)} |`),
    "",
  ];
}

/**
 * Why a plan with repeats is not run, or null when it is: a part of it is expected to take longer than
 * REPEAT_PART_SECONDS. A plan without repeats is never refused for its time.
 */
export function repeatFault(written) {
  const repeat = repeatOf(written);
  if (repeat === 1) return null;
  const longest = Math.max(...written.parts.map((part) => part.seconds));
  if (!(longest > REPEAT_PART_SECONDS)) return null;
  return `repeat_each: ${repeat} times these cases is expected to take about ${clock(longest)} in one part, and a part with repeats may be expected to take ${clock(REPEAT_PART_SECONDS)} at the most (its job is cut off at 45 minutes, with or without repeats): ask for fewer times, or for fewer cases`;
}

/**
 * Every case of a report of Playwright's, as dev/e2e-whole.mjs names it. With repeats a case is there that many
 * times, under one line.
 */
export function casesOf(report) {
  const found = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests ?? [])
        found.push({ line: `[${t.projectName}] › ${spec.file}:${spec.line}:${spec.column} › ${[...titles, spec.title].join(" › ")}`, project: t.projectName, status: t.status });
    for (const inner of suite.suites ?? []) walk(inner, [...titles, inner.title]);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  return found;
}

const projectOf = (line) => /^\[([^\]]*)\]/.exec(line)?.[1] ?? "?";

/**
 * The table of a run.
 * `parts`: for each part of the plan, `planned` (the lines of its cases) and `report` (Playwright's, or null when
 * the part left none). `status` is the reporter's word for how a case ended against what was expected of it:
 * expected is passed, unexpected is red, flaky is red once and green on a retry (there is no retry here).
 * `repeat`: how many times the plan has each case run. Above 1 the numbers are of runs of cases, not of cases: a
 * planned case counts that many times, a run of it the report does not have is without a result, and a red case
 * is named once, with how many of its runs were red.
 */
export function table(parts, repeat = 1) {
  const count = () => ({ planned: 0, passed: 0, red: 0, flaky: 0, skipped: 0, none: 0 });
  const all = count();
  const byProject = new Map();
  const reds = [];
  const rows = [];
  // The parts that left no report at all, with how many cases (or runs of cases) each was to run.
  const bare = [];
  let seconds = 0;
  parts.forEach((part, i) => {
    const mine = count();
    // How each run of a case ended, in the report's order.
    const ended = new Map();
    for (const c of part.report ? casesOf(part.report) : []) ended.set(c.line, [...(ended.get(c.line) ?? []), c.status]);
    for (const line of part.planned) {
      const project = projectOf(line);
      if (!byProject.has(project)) byProject.set(project, count());
      // The last `repeat` of them: one, the last the report has, when each case is run once.
      const runs = (ended.get(line) ?? []).slice(-repeat);
      let red = 0;
      for (let run = 0; run < repeat; run++) {
        const status = runs[run];
        const what = status === "expected" ? "passed" : status === "unexpected" ? "red" : status === "flaky" ? "flaky" : status === "skipped" ? "skipped" : "none";
        for (const c of [mine, all, byProject.get(project)]) {
          c.planned++;
          c[what]++;
        }
        if (what === "red" || what === "flaky") red++;
      }
      if (red) reds.push(repeat > 1 ? `${line}: red ${red} of ${repeat}` : line);
    }
    const took = part.report?.stats?.duration;
    if (Number.isFinite(took)) seconds += took / 1000;
    if (!part.report) bare.push({ n: i + 1, planned: mine.planned });
    rows.push(`| ${i + 1} | ${mine.planned} | ${mine.passed} | ${mine.red} | ${mine.flaky} | ${mine.skipped} | ${mine.none} | ${part.report ? (Number.isFinite(took) ? clock(took / 1000) : "?") : "no report"} |`);
  });
  const counted = repeat > 1 ? "runs" : "cases";
  const lines = [
    ...(repeat > 1 ? [`Each case ${repeat} times: the numbers are of runs of cases.`, ""] : []),
    `| part | ${counted} | passed | red | red, then green | skipped | no result | the cases took |`,
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...rows,
    `| all | ${all.planned} | ${all.passed} | ${all.red} | ${all.flaky} | ${all.skipped} | ${all.none} | ${clock(seconds)} |`,
    "",
    `| project | ${counted} | passed | red | red, then green | skipped | no result |`,
    "|---|---:|---:|---:|---:|---:|---:|",
    ...[...byProject].map(([project, c]) => `| ${cell(project)} | ${c.planned} | ${c.passed} | ${c.red} | ${c.flaky} | ${c.skipped} | ${c.none} |`),
    "",
  ];
  if (reds.length) {
    lines.push("Red:", "");
    for (const line of reds.slice(0, 50)) lines.push(`- ${cell(line)}`);
    if (reds.length > 50) lines.push(`- and ${reds.length - 50} more`);
    lines.push("");
  }
  // A part with no report has a sentence of its own (ticket 964): none of its cases has a result, and that is not
  // the cases' doing. A part that has a report and cases without a result in it was cut off on its way.
  for (const part of bare)
    lines.push(`**Part ${part.n} has no result: its job left no report, so nothing is known of its ${part.planned} ${repeat > 1 ? "runs of cases" : "cases"}. The job was cut off before the cases ended, or what they run in (the image, the browser, the app's build) did not come up; the log of the job of part ${part.n} says which.**`, "");
  if (all.none) lines.push(`**${all.none} ${repeat > 1 ? "runs of cases" : "cases"} have no result: a part was cut off or left no report.**`, "");
  return { text: `${lines.join("\n")}\n`, all, byProject, reds, seconds };
}

const here = fileURLToPath(new URL("..", import.meta.url));
const linesOf = (file) => readFileSync(file, "utf8").split("\n").filter(Boolean);

/** This checkout's dev/e2e-whole.mjs into the commit's checkout (it reads the cases of the checkout it is in), and the table of seconds when the commit has none. */
function lay(app) {
  copyFileSync(join(here, "dev/e2e-whole.mjs"), join(app, "dev/e2e-whole.mjs"));
  if (!existsSync(join(app, "dev/e2e-whole-seconds.tsv")) && !existsSync(join(app, "dev/e2e-motion-seconds.tsv"))) copyFileSync(join(here, "dev/e2e-motion-seconds.tsv"), join(app, "dev/e2e-motion-seconds.tsv"));
}

/**
 * Why `plan` may not make this folder anew, or null when it may: it is removed whole before the plan is written,
 * so it is to be a folder that is not there, an empty one, or a plan's from before.
 */
export function planFolderFault(dir) {
  if (!existsSync(dir)) return null;
  if (!statSync(dir).isDirectory()) return `plan: ${dir} is not a folder: nothing of it is touched`;
  const names = readdirSync(dir);
  if (!names.length || names.includes("plan.json")) return null;
  return `plan: ${dir} has something in it and no plan.json, so it is not a plan's folder: nothing of it is touched. Give a folder that is not there yet, an empty one, or a plan's from before`;
}

function wholeOf(app, how, dir, args, env) {
  return spawnSync("node", [join(app, "dev/e2e-whole.mjs"), how, dir, ...(args ? ["--", ...args] : [])], { cwd: app, stdio: ["ignore", how === "plan" ? 2 : "inherit", "inherit"], env: { ...process.env, ...env } }).status ?? 130;
}

function main(argv) {
  const [how, one, two] = argv;
  if (how === "asked") {
    process.stdout.write(`${askedLines(asked(process.env)).join("\n")}\n`);
  } else if (how === "image" && one) {
    // For the workflow: the image the parts run in, "" when they run on the runner (Chromium).
    const browser = browserOf(asked(process.env).project);
    process.stdout.write(`${browser === "webkit" ? imageOf(browser, readFileSync(join(one, "package-lock.json"), "utf8")) : ""}\n`);
  } else if (how === "browser") {
    // For the workflow: which browser the parts install, "chromium" or "webkit".
    process.stdout.write(`${browserOf(asked(process.env).project)}\n`);
  } else if (how === "plan" && one && two) {
    const a = asked(process.env);
    for (const file of a.files) if (!existsSync(join(one, file)) || !statSync(join(one, file)).isFile()) throw new Error(`files: ${file} is not a file of the commit ${a.sha}`);
    // Before anything is written or removed, here or in the commit's checkout.
    const fault = planFolderFault(two);
    if (fault) throw new Error(fault);
    lay(one);
    const plan = (env) => {
      // Only a folder planFolderFault let through, or the plan this run wrote a moment ago.
      rmSync(two, { recursive: true, force: true });
      const code = wholeOf(one, "plan", two, a.args, env);
      if (code) throw new Error(`dev/e2e-whole.mjs plan ended with ${code}`);
      return JSON.parse(readFileSync(join(two, "plan.json"), "utf8")).parts.length;
    };
    // How many times each case is run goes to the plan by its own name, never among Playwright's arguments.
    const times = { KE_E2E_WHOLE_REPEAT: a.repeat > 1 ? String(a.repeat) : "", ...envOf(a.args) };
    let n = plan(a.whole ? { KE_E2E_WHOLE_PARTS: String(PARTS), ...times } : { KE_E2E_WHOLE_PARTS: "", ...times });
    if (n > PARTS) n = plan({ KE_E2E_WHOLE_PARTS: String(PARTS), ...times });
    const units = readdirSync(two).filter((name) => /^part-\d+\.txt$/.test(name)).flatMap((name) => linesOf(join(two, name)));
    const faults = filesFaults(a.files, units, a.grep);
    if (faults.length) throw new Error(`the plan is not what was asked for: ${faults.slice(0, 10).join("; ")}`);
    const written = JSON.parse(readFileSync(join(two, "plan.json"), "utf8"));
    if (repeatOf(written) !== a.repeat) throw new Error(`the plan has each case ${repeatOf(written)} times and ${a.repeat} was asked for`);
    const slow = repeatFault(written);
    if (slow) throw new Error(slow);
    writeFileSync(join(two, "plan.md"), `${planLines(written).join("\n")}\n`);
    process.stdout.write(`${JSON.stringify(matrix(n))}\n`);
  } else if (how === "part" && one && two) {
    lay(one);
    // The project is the plan's: this job is given nothing but which part it is.
    const args = JSON.parse(readFileSync(join(two, "plan.json"), "utf8")).args;
    const project = /^--project=(.+)$/.exec((args ?? []).find((arg) => arg.startsWith("--project=")) ?? "")?.[1];
    if (project) console.log(`e2e-commit: the project ${project}, which runs in ${browserOf(project) === "webkit" ? "WebKit (KE_E2E_WEBKIT=1)" : "Chromium"}`);
    process.exit(wholeOf(one, "part", two, undefined, envOf(args)));
  } else if (how === "table" && one) {
    const written = JSON.parse(readFileSync(join(one, "plan.json"), "utf8"));
    const parts = written.parts.map((_, i) => {
      const file = join(one, `part-${i + 1}.json`);
      let report = null;
      try {
        if (existsSync(file)) report = JSON.parse(readFileSync(file, "utf8"));
      } catch {
        report = null;
      }
      return { planned: linesOf(join(one, `part-${i + 1}.cases`)), report };
    });
    process.stdout.write(table(parts, repeatOf(written)).text);
  } else {
    process.stderr.write("usage: node dev/e2e-commit.mjs asked | browser | image <app> | plan <app> <dir> | part <app> <dir> | table <dir>\n");
    process.exit(2);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`::error::${e.message}`);
    process.exit(1);
  }
}
