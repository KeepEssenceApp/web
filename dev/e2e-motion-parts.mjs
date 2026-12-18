// Which cases each of the five parts of the nightly run with motion on takes (.github/workflows/e2e-motion.yml,
// web#462). Playwright's own `--shard=n/4` cut the list of cases in four of like length, in the list's order: all of
// "desktop", then all of "phone". The heavy files stand early in each (notify-stopped, qa-116: 11 min of the two), so
// parts 1 and 3 took 22 and 24 min and parts 2 and 4 14 and 15 (run 50091574724). Here the parts are made of like
// time: what is dealt out is a file in one project, by the seconds it took in the runs before
// (dev/e2e-motion-seconds.tsv), heaviest first, each to the part that has the least so far. Five parts since run
// 50324693805: four of like time were 18 min of cases each, and one took 20m18s on a slow runner. How many: `PARTS`
// here, the matrix of the workflow and `PARTS` of dev/e2e-motion-report.mjs, the three the same.
//
// No list of files is kept: the parts are worked out again in every job from the list of all cases as it is in that
// checkout (`playwright test --list --reporter=json`), so a new file is in a part the night it is added, with no line
// written anywhere. With no time known for it, it is counted at what a case takes on average. The five jobs read the
// same checkout and the same table, and so make the same five parts.
//
//   node dev/e2e-motion-parts.mjs plan <list.json> <seconds.tsv> <n> <part.txt>
//     Writes what part <n> runs to <part.txt>, one "[project] › file" a line, for `playwright test --test-list`, and
//     says the five parts as Markdown. Ends with 1, and writes nothing, when the five parts are not the list: a file
//     in a project that is in no part or in two, or a part with nothing in it.
//   node dev/e2e-motion-parts.mjs seconds <report.json>...
//     The table of seconds, from the reports of one or more whole runs (the `part-*.json` of the run's
//     `motion-report-*` artifacts), older runs first. A file in a project gets the mean of the runs in which it had as
//     many cases as in the last one.
import { readFileSync, writeFileSync } from "node:fs";

const PARTS = 5;
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const clock = (seconds) => `${Math.floor(seconds / 60)}m${String(Math.round(seconds % 60)).padStart(2, "0")}s`;

/** A report's cases by file and project: how many, and how long they took together. */
function units(report) {
  const found = new Map();
  const walk = (suite) => {
    for (const inner of suite.suites ?? []) walk(inner);
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests ?? []) {
        const key = `${spec.file}\t${t.projectName}`;
        const u = found.get(key) ?? { file: spec.file, project: t.projectName, cases: 0, ms: 0 };
        u.cases++;
        for (const result of t.results ?? []) u.ms += result.duration;
        found.set(key, u);
      }
  };
  for (const suite of report.suites ?? []) walk(suite);
  return found;
}

/** The parts for a list of cases: every file in a project in exactly one, the parts of like time. */
function deal(list, table) {
  const known = new Map();
  let knownCases = 0, knownSeconds = 0;
  for (const line of table.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [file, project, cases, seconds] = line.split("\t");
    known.set(`${file}\t${project}`, { cases: Number(cases), seconds: Number(seconds) });
    knownCases += Number(cases);
    knownSeconds += Number(seconds);
  }
  const each = knownCases ? knownSeconds / knownCases : 1;
  const all = [...units(list).values()].map((u) => {
    const k = known.get(`${u.file}\t${u.project}`);
    // More or fewer cases than when it was measured: as much more or less time.
    return { ...u, measured: Boolean(k), seconds: k ? (k.seconds * u.cases) / k.cases : u.cases * each };
  });
  // Heaviest first, and by name where two weigh the same, so that every job deals the same way.
  all.sort((a, b) => b.seconds - a.seconds || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.project < b.project ? -1 : 1));
  const parts = Array.from({ length: PARTS }, () => ({ units: [], cases: 0, seconds: 0 }));
  for (const u of all) {
    const least = parts.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    least.units.push(u);
    least.cases += u.cases;
    least.seconds += u.seconds;
  }
  return { all, parts };
}

/** What is wrong with the parts against the list they were made from; nothing when they are the list. */
function faults(list, parts) {
  const wrong = [];
  const listed = units(list);
  const seen = new Map();
  for (const part of parts) for (const u of part.units) seen.set(`${u.file}\t${u.project}`, (seen.get(`${u.file}\t${u.project}`) ?? 0) + 1);
  for (const [key, u] of listed) {
    const times = seen.get(key) ?? 0;
    if (times !== 1) wrong.push(`\`e2e/${u.file}\` [${u.project}] is in ${times === 0 ? "no part" : `${times} parts`}`);
  }
  for (const key of seen.keys()) if (!listed.has(key)) wrong.push(`\`${key.replace("\t", "` [")}] is in a part and not in the list`);
  const cases = parts.reduce((sum, part) => sum + part.cases, 0);
  const listedCases = [...listed.values()].reduce((sum, u) => sum + u.cases, 0);
  if (cases !== listedCases) wrong.push(`the parts have ${cases} cases together, the list has ${listedCases}`);
  parts.forEach((part, i) => {
    if (!part.units.length) wrong.push(`part ${i + 1} has nothing in it`);
  });
  if (!listed.size) wrong.push("the list has no cases");
  return wrong;
}

const [how, ...rest] = process.argv.slice(2);

if (how === "plan") {
  const [listFile, tableFile, n, outFile] = rest;
  const list = read(listFile);
  const { all, parts } = deal(list, readFileSync(tableFile, "utf8"));
  const wrong = faults(list, parts);
  const out = (line = "") => process.stdout.write(`${line}\n`);
  out(`### Motion on, how the cases are dealt to the ${PARTS} parts (this is part ${n})`);
  out();
  out("| part | files in a project | cases | seconds before |");
  out("|---|---|---|---|");
  parts.forEach((part, i) => out(`| ${i + 1} | ${part.units.length} | ${part.cases} | ${clock(part.seconds)} |`));
  out(`| all | ${all.length} | ${all.reduce((sum, u) => sum + u.cases, 0)} | ${clock(all.reduce((sum, u) => sum + u.seconds, 0))} |`);
  out();
  const unmeasured = all.filter((u) => !u.measured);
  if (unmeasured.length) {
    out(`No time in \`${tableFile}\` yet, counted at the average of a case (the table is made again from a night's reports, see the head of \`dev/e2e-motion-parts.mjs\`):`);
    out();
    for (const u of unmeasured) out(`- \`e2e/${u.file}\` [${u.project}], ${u.cases} cases`);
    out();
  }
  if (wrong.length) {
    out(`**The ${PARTS} parts are not the list of cases:**`);
    out();
    for (const line of wrong) out(`- ${line}`);
    process.exit(1);
  }
  const mine = parts[Number(n) - 1];
  if (!mine) {
    process.stderr.write(`there is no part ${n}: 1 to ${PARTS}\n`);
    process.exit(2);
  }
  writeFileSync(outFile, mine.units.map((u) => `[${u.project}] › ${u.file}\n`).sort().join(""));
} else if (how === "seconds") {
  const runs = new Map();
  for (const file of rest)
    for (const [key, u] of units(read(file))) {
      const before = runs.get(key) ?? [];
      before.push(u);
      runs.set(key, before);
    }
  process.stdout.write("# file\tproject\tcases\tseconds: made by `node dev/e2e-motion-parts.mjs seconds <report.json>...`, not by hand\n");
  for (const key of [...runs.keys()].sort()) {
    const all = runs.get(key);
    const last = all[all.length - 1];
    const like = all.filter((u) => u.cases === last.cases);
    process.stdout.write(`${key}\t${last.cases}\t${(like.reduce((sum, u) => sum + u.ms, 0) / like.length / 1000).toFixed(1)}\n`);
  }
} else {
  process.stderr.write("usage: e2e-motion-parts.mjs plan <list.json> <seconds.tsv> <n> <part.txt> | seconds <report.json>...\n");
  process.exit(2);
}
