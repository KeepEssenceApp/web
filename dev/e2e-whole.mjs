// The whole suite in a browser, in parts, with the lock given up between two parts (web#508; docs/e2e-lock.md).
//
// The whole suite is one user's state behind one stand-in of the core, so its cases take turns: an hour and a half
// on imac. As one run it had the lock (dev/e2e-lock.sh) for all of that, and a short run that came behind it waited
// that long. Here the list of cases is cut into parts of some minutes, each part is one `playwright test` of its
// own, and between two parts the lock goes to those who wait (`dev/e2e-lock.sh --parts`).
//
//   node dev/e2e-whole.mjs [-- <arguments of playwright test>]     `npm run e2e:whole`
//     plan, then every part under the lock, then check. In e2e-whole/<when>/ (KE_E2E_WHOLE_DIR names another).
//     Ends with the lock's code (1 when a case is red), and with 1 when the parts that ran are not the list.
//   node dev/e2e-whole.mjs plan <dir> [-- <arguments>]
//     The list of all cases as this checkout has it (`playwright test --list`, no browser), cut where it stands
//     into parts of about KE_E2E_WHOLE_PART_SECONDS (420) by the seconds a file in a project took before
//     (dev/e2e-whole-seconds.tsv when it is there, else dev/e2e-motion-seconds.tsv); KE_E2E_WHOLE_PARTS=<n> says
//     how many parts instead. The order is the list's: the parts one after the other are the cases in the order
//     one run would take them. Writes list.json, list.cases (one line a case), plan.json, and for part <i>
//     part-<i>.txt (for `--test-list`) and part-<i>.cases. Ends with 1 when the parts are not the list.
//     KE_E2E_WHOLE_REPEAT=<n> has every case run <n> times, one after the other (Playwright's `--repeat-each`): the
//     list and the parts are of the cases, each once, as without it (a list made with `--repeat-each` has a case
//     <n> times under one line, and no plan can be cut of that); the seconds of a part are <n> times its cases',
//     and the plan keeps the number as `repeat`. Not set, or 1, the plan is the one it always was.
//   node dev/e2e-whole.mjs part <dir>
//     The part KE_E2E_PART, as dev/e2e-lock.sh --parts starts it, when this run has the lock. Before a browser
//     starts: nothing listens where the stand-in of the core is to listen (a run that had the lock between two
//     parts has gone and left nothing; else 3, and the lock ends the run), and the cases Playwright would run for
//     this part now are, line for line, the ones the plan wrote (else 4). Then `playwright test --test-list`, with
//     its own output directory (out-<i>) and its report in part-<i>.json, and with `--repeat-each=<n>` when the
//     plan has a `repeat`.
//   node dev/e2e-whole.mjs check <dir>
//     The reports of the parts against the list: every case of the list ran in exactly one part, once, and nothing
//     ran that is not in the list. Writes ran.cases (the same lines as list.cases when all is well) and check.txt.
//     Ends with 1 when a case is missing, ran twice or is not in the list, or a part has no report. A plan with a
//     `repeat` of <n> has every case run <n> times in its part: more often or less often ends with 1 as well.
//
// What a short run between two parts cannot touch: between two parts no process of the suite is alive (each part's
// Playwright has ended and has stopped the stand-in it started), so no port is held; the reports and traces are in
// e2e-whole/, which no other run writes or clears (`test-results/` is cleared by every Playwright that starts in
// this checkout); and what a part runs is the plan's file, written before the first part.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const top = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const clock = (seconds) => `${Math.floor(seconds / 60)}m${String(Math.round(seconds % 60)).padStart(2, "0")}s`;
const say = (line) => process.stderr.write(`e2e-whole: ${line}\n`);
/** How many times a plan has each case run: its `repeat`, which is written only when it is more than once. */
const repeatOf = (written) => (Number.isSafeInteger(written.repeat) && written.repeat > 1 ? written.repeat : 1);

/** Every case of a report (or a list), in its order: its line, its file in a project, how often it ran. */
function cases(report) {
  const found = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests ?? [])
        found.push({
          // Not Playwright's id of the case: in a report that is the id of the first project that has the case, so
          // the same case has another when only "phone" is listed. Playwright takes no two cases of one name in a
          // file, and the plan is red when two lines are the same.
          line: `[${t.projectName}] › ${spec.file}:${spec.line}:${spec.column} › ${[...titles, spec.title].join(" › ")}`,
          unit: `[${t.projectName}] › ${spec.file}`,
          file: spec.file,
          project: t.projectName,
          ran: (t.results ?? []).length,
          status: t.status,
        });
    for (const inner of suite.suites ?? []) walk(inner, [...titles, inner.title]);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  return found;
}

/** `playwright test --list` with these arguments, as JSON. */
function list(args) {
  const out = spawnSync("npx", ["playwright", "test", "--list", "--reporter=json", ...args], { cwd: top, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "inherit"] });
  if (out.status !== 0) {
    say(`\`playwright test --list\` ended with ${out.status}`);
    process.exit(2);
  }
  return out.stdout;
}

function plan(dir, args) {
  // How many times each case is to run. The list below is made without it: the cases, each once.
  const times = process.env.KE_E2E_WHOLE_REPEAT ?? "";
  if (times && !(/^[1-9][0-9]*$/.test(times) && Number.isSafeInteger(Number(times)))) {
    say(`KE_E2E_WHOLE_REPEAT is "${times.slice(0, 40)}": it is to be a whole number from 1 in digits, or not set for once`);
    process.exit(2);
  }
  const repeat = times ? Number(times) : 1;
  mkdirSync(dir, { recursive: true });
  const text = list(args);
  writeFileSync(join(dir, "list.json"), text);
  const all = cases(JSON.parse(text));
  writeFileSync(join(dir, "list.cases"), all.map((c) => `${c.line}\n`).sort().join(""));
  // The seconds a file in a project took before; one that is not in the table counts as its cases at the average.
  const table = existsSync(join(top, "dev/e2e-whole-seconds.tsv")) ? "dev/e2e-whole-seconds.tsv" : "dev/e2e-motion-seconds.tsv";
  const known = new Map();
  let knownCases = 0, knownSeconds = 0;
  for (const row of readFileSync(join(top, table), "utf8").split("\n")) {
    if (!row || row.startsWith("#")) continue;
    const [file, project, n, seconds] = row.split("\t");
    known.set(`[${project}] › ${file}`, { cases: Number(n), seconds: Number(seconds) });
    knownCases += Number(n);
    knownSeconds += Number(seconds);
  }
  const each = knownCases ? knownSeconds / knownCases : 1;
  // The files in a project, in the order a run takes them: project after project (the list has a file's cases of
  // every project side by side), and within a project the files as the list has them.
  const projects = [...new Set(all.map((c) => c.project))];
  const units = new Map();
  for (const c of [...all].sort((x, y) => projects.indexOf(x.project) - projects.indexOf(y.project))) {
    const u = units.get(c.unit) ?? { unit: c.unit, cases: [] };
    u.cases.push(c.line);
    units.set(c.unit, u);
  }
  let total = 0;
  for (const u of units.values()) {
    const k = known.get(u.unit);
    u.seconds = (k ? (k.seconds * u.cases.length) / k.cases : u.cases.length * each) * repeat;
    total += u.seconds;
  }
  const asked = Number(process.env.KE_E2E_WHOLE_PARTS) || 0;
  const about = Number(process.env.KE_E2E_WHOLE_PART_SECONDS) || 420;
  const n = Math.max(1, Math.min(units.size, asked || Math.ceil(total / about)));
  // Cut where the list stands: a file in a project goes to the part its middle falls in.
  const parts = Array.from({ length: n }, () => ({ units: [], cases: [], seconds: 0 }));
  let before = 0;
  for (const u of units.values()) {
    const part = parts[Math.min(n - 1, Math.floor(((before + u.seconds / 2) / total) * n))];
    part.units.push(u.unit);
    part.cases.push(...u.cases);
    part.seconds += u.seconds;
    before += u.seconds;
  }
  const made = parts.filter((part) => part.units.length);
  // The parts against the list: every case in exactly one part.
  const seen = new Map();
  for (const part of made) for (const line of part.cases) seen.set(line, (seen.get(line) ?? 0) + 1);
  const wrong = all.filter((c) => seen.get(c.line) !== 1).map((c) => `${c.line}: in ${seen.get(c.line) ?? 0} parts`);
  if (seen.size !== all.length) wrong.push(`the parts have ${seen.size} different cases, the list has ${all.length}`);
  if (!all.length) wrong.push("the list has no cases");
  if (wrong.length) {
    say("the parts are not the list of cases:");
    for (const line of wrong.slice(0, 20)) say(`  ${line}`);
    process.exit(1);
  }
  made.forEach((part, i) => {
    writeFileSync(join(dir, `part-${i + 1}.txt`), part.units.map((u) => `${u}\n`).join(""));
    writeFileSync(join(dir, `part-${i + 1}.cases`), part.cases.map((line) => `${line}\n`).sort().join(""));
  });
  const written = { args, ...(repeat > 1 ? { repeat } : {}), table, cases: all.length, parts: made.map((part) => ({ units: part.units.length, cases: part.cases.length, seconds: Math.round(part.seconds) })) };
  writeFileSync(join(dir, "plan.json"), `${JSON.stringify(written, null, 2)}\n`);
  say(`${all.length} cases, ${units.size} files in a project, ${made.length} parts (seconds from ${table}; ${clock(total)} together)${repeat > 1 ? `, each case ${repeat} times` : ""}:`);
  made.forEach((part, i) => say(`  part ${i + 1}: ${part.units.length} files in a project, ${part.cases.length} cases, about ${clock(part.seconds)}`));
  return written;
}

/** Does something listen at this port of this machine? */
const listens = (port) =>
  new Promise((done) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.once("connect", () => (socket.destroy(), done(true)));
    socket.once("error", () => done(false));
  });

async function part(dir) {
  const i = Number(process.env.KE_E2E_PART);
  const written = read(join(dir, "plan.json"));
  if (!(i >= 1 && i <= written.parts.length)) {
    say(`KE_E2E_PART is "${process.env.KE_E2E_PART ?? ""}": the plan in ${dir} has parts 1 to ${written.parts.length}`);
    process.exit(2);
  }
  // Without BASE_URL Playwright starts the stand-in of the core at 8803, and takes one that is already there
  // (playwright.config.ts): one that another run left behind would be another checkout's build. Half a minute for
  // a run that is just ending; then this part does not start.
  if (!process.env.BASE_URL) {
    let waited = 0;
    while (await listens(8803)) {
      if (waited >= 30) {
        say(`part ${i}: something listens at 127.0.0.1:8803 and this run did not start it (\`lsof -nP -iTCP:8803 -sTCP:LISTEN\`); the part is not run against it`);
        process.exit(3);
      }
      await new Promise((done) => setTimeout(done, 1000));
      waited++;
    }
  }
  const now = cases(JSON.parse(list(["--test-list", join(dir, `part-${i}.txt`), ...written.args]))).map((c) => `${c.line}\n`).sort().join("");
  if (now !== readFileSync(join(dir, `part-${i}.cases`), "utf8")) {
    writeFileSync(join(dir, `part-${i}.cases.now`), now);
    say(`part ${i}: the cases Playwright would run now are not the ones the plan wrote (the checkout changed since): diff ${join(dir, `part-${i}.cases`)} ${join(dir, `part-${i}.cases.now`)}`);
    process.exit(4);
  }
  // The list above is of the cases, each once, as the plan's: only the run itself is given the times.
  const repeat = repeatOf(written);
  say(`part ${i} of ${written.parts.length}: ${written.parts[i - 1].cases} cases, the same as planned; nothing listened at 8803${repeat > 1 ? `; each case is run ${repeat} times` : ""}`);
  const ran = spawnSync("npx", ["playwright", "test", "--test-list", join(dir, `part-${i}.txt`), "--reporter=list,json", "--output", join(dir, `out-${i}`), ...written.args, ...(repeat > 1 ? [`--repeat-each=${repeat}`] : [])], {
    cwd: top,
    stdio: "inherit",
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: join(dir, `part-${i}.json`) },
  });
  process.exit(ran.status ?? 130);
}

function check(dir) {
  const written = read(join(dir, "plan.json"));
  // With repeats a report has a case that many times under one line, and each of them ran once.
  const repeat = repeatOf(written);
  const listed = new Set(readFileSync(join(dir, "list.cases"), "utf8").split("\n").filter(Boolean));
  const ran = new Map();
  const wrong = [];
  const status = {};
  written.parts.forEach((p, n) => {
    const file = join(dir, `part-${n + 1}.json`);
    if (!existsSync(file)) return wrong.push(`part ${n + 1} has no report (${file})`);
    const mine = new Set(readFileSync(join(dir, `part-${n + 1}.cases`), "utf8").split("\n").filter(Boolean));
    for (const c of cases(read(file))) {
      if (!c.ran) continue;
      status[c.status] = (status[c.status] ?? 0) + 1;
      ran.set(c.line, (ran.get(c.line) ?? 0) + c.ran);
      if (!mine.has(c.line)) wrong.push(`ran in part ${n + 1} and is not in its plan: ${c.line}`);
    }
  });
  const missing = [...listed].filter((line) => !ran.has(line));
  const twice = [...ran].filter(([, times]) => times > repeat).map(([line, times]) => `${line}: ${times} times`);
  // Only with repeats: a case that ran at all ran once.
  const short = [...ran].filter(([, times]) => times < repeat).map(([line, times]) => `${line}: ${times} times`);
  const strange = [...ran.keys()].filter((line) => !listed.has(line));
  writeFileSync(join(dir, "ran.cases"), [...ran.keys()].map((line) => `${line}\n`).sort().join(""));
  const same = readFileSync(join(dir, "ran.cases"), "utf8") === readFileSync(join(dir, "list.cases"), "utf8");
  const lines = [
    `before (the list, \`playwright test --list\`): ${listed.size} cases${repeat > 1 ? `, each to run ${repeat} times` : ""}`,
    `after (the reports of the ${written.parts.length} parts): ${ran.size} cases ran`,
    repeat > 1
      ? `missing: ${missing.length}; ran more than ${repeat} times: ${twice.length}; ran fewer than ${repeat} times: ${short.length}; ran and not in the list: ${strange.length}`
      : `missing: ${missing.length}; ran more than once: ${twice.length}; ran and not in the list: ${strange.length}`,
    `list.cases and ran.cases are ${same ? "the same, line for line" : "NOT the same"}`,
    `how they ended: ${Object.entries(status).map(([name, n]) => `${name} ${n}`).join(", ") || "nothing ran"}`,
    ...wrong,
    ...missing.map((line) => `missing: ${line}`),
    ...twice.map((line) => `${repeat > 1 ? `more than ${repeat} times` : "twice"}: ${line}`),
    ...short.map((line) => `fewer than ${repeat} times: ${line}`),
    ...strange.map((line) => `not in the list: ${line}`),
  ];
  writeFileSync(join(dir, "check.txt"), `${lines.join("\n")}\n`);
  for (const line of lines.slice(0, 25)) say(line);
  if (lines.length > 25) say(`… and ${lines.length - 25} lines more in ${join(dir, "check.txt")}`);
  return wrong.length || missing.length || twice.length || short.length || strange.length || !same ? 1 : 0;
}

const argv = process.argv.slice(2);
const cut = argv.indexOf("--");
const own = cut < 0 ? argv : argv.slice(0, cut);
const args = cut < 0 ? [] : argv.slice(cut + 1);
const [how, dir] = own;

if (how === "plan" && dir) plan(dir, args);
else if (how === "part" && dir) await part(dir);
else if (how === "check" && dir) process.exit(check(dir));
else if (!how) {
  const when = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace(/[-:]/g, "");
  const into = process.env.KE_E2E_WHOLE_DIR ?? join(top, "e2e-whole", when);
  const written = plan(into, args);
  // What each part is expected to take, for the line of who has the lock (when it is expected to be free).
  const ran = spawnSync("bash", [join(top, "dev/e2e-lock.sh"), "--parts", String(written.parts.length), "node", join(top, "dev/e2e-whole.mjs"), "part", into], {
    cwd: top,
    stdio: "inherit",
    env: { ...process.env, KE_E2E_EXPECT: process.env.KE_E2E_EXPECT ?? written.parts.map((p) => p.seconds).join(",") },
  });
  const code = ran.status ?? 130;
  const faults = check(into);
  say(`the lock's code ${code}; the parts ${faults ? "are NOT the list" : `are the list, each case ${repeatOf(written) > 1 ? `${repeatOf(written)} times` : "once"}`} (${join(into, "check.txt")})`);
  process.exit(code || faults);
} else {
  process.stderr.write("usage: e2e-whole.mjs [-- <arguments of playwright test>] | plan <dir> [-- <arguments>] | part <dir> | check <dir>\n");
  process.exit(2);
}
