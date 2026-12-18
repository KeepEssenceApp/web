// What the nightly run with motion on (.github/workflows/e2e-motion.yml, web#389) says about itself, as Markdown for
// the run's summary. It reads the reports Playwright's `json` reporter writes; nothing here runs a case.
//
//   node dev/e2e-motion-report.mjs shard <n> <report.json> <seconds> <red.tsv>
//     One part of five: how long it took, how many cases passed, were red, were skipped, and the red ones by name.
//     The red ones are written to <red.tsv>, one "file:line<TAB>project" a line, each once: what is run again.
//   node dev/e2e-motion-report.mjs again <report.json>...
//     The red ones run three more times each: how many of the three were red and how many green, case by case.
//   node dev/e2e-motion-report.mjs whole <list.json> <report.json>...
//     The five parts against the list of all cases (`playwright test --list --reporter=json`): every case is in
//     exactly one part. A case that is in none or in two, or a part whose report is missing, ends this with 1.
import { readFileSync, writeFileSync } from "node:fs";

// How many parts the run has: as `PARTS` of dev/e2e-motion-parts.mjs and the matrix of the workflow.
const PARTS = 5;

/** Every case of a report, one for each project it runs in and each time it is repeated. */
function cases(report) {
  const found = [];
  // A case is told by its file and line, the names of what it stands in, its own name and its project: the
  // reporter's own id of a case is not the same in a part's report as in the list of all.
  const walk = (suite, inside) => {
    for (const inner of suite.suites ?? []) walk(inner, [...inside, inner.title]);
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests ?? []) found.push({ id: JSON.stringify([spec.file, spec.line, ...inside, spec.title, t.projectName]), where: `${spec.file}:${spec.line}`, title: spec.title, project: t.projectName, status: t.status });
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  return found;
}
/** `status` is the reporter's word for how a case ended against what was expected of it. */
const red = (c) => c.status === "unexpected" || c.status === "flaky";
const green = (c) => c.status === "expected";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const clock = (seconds) => `${Math.floor(seconds / 60)}m${String(Math.round(seconds % 60)).padStart(2, "0")}s`;
/** A case's name as one cell of a table. */
const cell = (text) => text.replaceAll("|", "\\|").replaceAll("\n", " ");
const out = (line = "") => process.stdout.write(`${line}\n`);

const [how, ...rest] = process.argv.slice(2);

if (how === "shard") {
  const [n, file, seconds, redFile] = rest;
  const all = cases(read(file));
  const reds = all.filter(red);
  out(`### Motion on, part ${n} of ${PARTS}: ${clock(Number(seconds))}`);
  out();
  out("| passed | red | skipped | files |");
  out("|---|---|---|---|");
  out(`| ${all.filter(green).length} | ${reds.length} | ${all.filter((c) => c.status === "skipped").length} | ${new Set(all.map((c) => c.where.split(":")[0])).size} |`);
  out();
  if (reds.length) {
    out("Red:");
    out();
    for (const c of reds) out(`- \`e2e/${c.where}\` [${c.project}] ${cell(c.title)}`);
    out();
  }
  writeFileSync(redFile, [...new Set(reds.map((c) => `e2e/${c.where}\t${c.project}`))].map((line) => `${line}\n`).join(""));
} else if (how === "again") {
  const tally = new Map();
  for (const file of rest) {
    for (const c of cases(read(file))) {
      if (c.status === "skipped") continue;
      const key = `\`e2e/${c.where}\` [${c.project}] ${cell(c.title)}`;
      const t = tally.get(key) ?? { red: 0, green: 0 };
      if (red(c)) t.red++;
      else t.green++;
      tally.set(key, t);
    }
  }
  out("Each red one run three more times (a case red every time is broken; one that is green some of the times is not steady):");
  out();
  out("| case | red | green |");
  out("|---|---|---|");
  for (const [key, t] of tally) out(`| ${key} | ${t.red} | ${t.green} |`);
  out();
} else if (how === "whole") {
  const [listFile, ...files] = rest;
  const listed = cases(read(listFile));
  const seen = new Map();
  let passed = 0, reds = 0, skipped = 0;
  for (const file of files) {
    for (const c of cases(read(file))) {
      seen.set(c.id, (seen.get(c.id) ?? 0) + 1);
      if (green(c)) passed++;
      else if (red(c)) reds++;
      else skipped++;
    }
  }
  const missing = listed.filter((c) => !seen.has(c.id));
  const twice = listed.filter((c) => (seen.get(c.id) ?? 0) > 1);
  out(`### Motion on, the ${PARTS} parts together`);
  out();
  out("| cases listed | in a part | passed | red | skipped | in no part | in two parts | reports |");
  out("|---|---|---|---|---|---|---|---|");
  out(`| ${listed.length} | ${seen.size} | ${passed} | ${reds} | ${skipped} | ${missing.length} | ${twice.length} | ${files.length} of ${PARTS} |`);
  out();
  for (const [what, some] of [["In no part", missing], ["In two parts", twice]]) {
    if (!some.length) continue;
    out(`${what}:`);
    out();
    for (const c of some.slice(0, 50)) out(`- \`e2e/${c.where}\` [${c.project}] ${cell(c.title)}`);
    if (some.length > 50) out(`- and ${some.length - 50} more`);
    out();
  }
  if (files.length !== PARTS || missing.length || twice.length || seen.size !== listed.length) {
    out(`**The run is not whole: a part's report is missing, or the parts are not the list of cases split in ${PARTS}.**`);
    process.exit(1);
  }
} else {
  process.stderr.write("usage: e2e-motion-report.mjs shard <n> <report.json> <seconds> <red.tsv> | again <report.json>... | whole <list.json> <report.json>...\n");
  process.exit(2);
}
