// web#550: the app broken on purpose, one place at a time, on machines of GitHub's (.github/workflows/e2e-broken.yml).
// What is held here is the tool of that workflow, dev/e2e-broken.mjs, without a browser: how a list is read and laid
// on a checkout, how one change is made, what a run of Playwright is taken to have said, and the table, which is
// made from what the samples' jobs hand over and so takes nothing of it as it came. And of the workflow file itself,
// what its ticket asks of it: started by hand only, one job that may write, no secret.
// The cases themselves run only in that workflow: this file is run by the `check` job of ci.yml (`npm test`).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import {
  ALONE_MINUTES,
  GROUP_MOST,
  MOST,
  SAMPLE_MARK,
  SAMPLE_MINUTES,
  SETUP_MINUTES,
  STOP_AT,
  apply,
  brokenSince,
  cell,
  change,
  changeOf,
  clock,
  IMAGE_STEP,
  PROJECTS,
  SETUP_NO_IMAGE,
  SETUP_TIMED_OUT,
  WEBKIT_STEP,
  WEBKIT_STEP_MINUTES,
  setupOf,
  browsersOf,
  imageOf,
  commandOf,
  faultsAgainst,
  groupName,
  isShort,
  jobName,
  jobsOf,
  marked,
  outcomeOf,
  readJobs,
  readList,
  readResult,
  run,
  runJob,
  statusOf,
  sweep,
  table,
  tidy,
  timesOf,
} from "../dev/e2e-broken.mjs";
import { ROOT, read } from "./helpers";

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ke-e2e-broken-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A checkout, made up: two files of an app and a case file. */
function checkout(name: string) {
  const app = path.join(tmp, name);
  fs.mkdirSync(path.join(app, "src"), { recursive: true });
  fs.mkdirSync(path.join(app, "e2e"), { recursive: true });
  fs.writeFileSync(path.join(app, "src/a.ts"), "const one = 1;\nconst two = 2;\nexport const sum = one + two;\n");
  fs.writeFileSync(path.join(app, "src/b.ts"), "export const twice = [1, 1];\n");
  fs.writeFileSync(path.join(app, "e2e/a.spec.ts"), "// cases\n");
  return app;
}
const sample = (more: object = {}) => ({ id: "S1", edits: [{ file: "src/a.ts", find: "one + two", replace: "one - two" }], specs: ["e2e/a.spec.ts"], ...more });
const listOf = (...samples: object[]) => readList(JSON.stringify({ samples }));
const faultsOf = (...samples: unknown[]) => {
  try {
    readList(JSON.stringify({ samples }));
  } catch (e) {
    return (e as Error).message.split("\n");
  }
  return [];
};

describe("a list, read", () => {
  it("is taken as it is used: red is expected when nothing else is said", () => {
    const { samples } = listOf(sample(), sample({ id: "S2", note: "what is broken", grep: "only this", expect: "green" }));
    expect(samples).toEqual([
      { id: "S1", note: "", edits: [{ file: "src/a.ts", find: "one + two", replace: "one - two" }], specs: ["e2e/a.spec.ts"], expect: "red" },
      { id: "S2", note: "what is broken", edits: [{ file: "src/a.ts", find: "one + two", replace: "one - two" }], specs: ["e2e/a.spec.ts"], grep: "only this", expect: "green" },
    ]);
  });

  it("may say beside its samples what it is", () => {
    expect(readList(JSON.stringify({ about: "the places of some pull request", samples: [sample()] })).samples).toHaveLength(1);
  });

  it("says every fault at once, each with its sample", () => {
    const faults = faultsOf(sample(), sample(), sample({ id: "-x" }), sample({ id: "S4", spec: "e2e/a.spec.ts" }), sample({ id: "S5", expect: "amber" }), "S6");
    expect(faults).toEqual([
      "sample 2 (S1): its id is another sample's too",
      expect.stringMatching(/^sample 3 \(-x\): "id" is to be /),
      expect.stringMatching(/^sample 4 \(S4\): "spec" is not a word of the list /),
      'sample 5 (S5): "expect" is "red" or "green"',
      "sample 6: is not { … }",
    ]);
  });

  it.each([
    [".github/workflows/ci.yml", "a folder that starts with a dot"],
    ["../other/src/a.ts", "above the checkout"],
    ["src/../../a.ts", "above the checkout, further in"],
    ["/etc/hosts", "from the top of the disk"],
    ["node_modules/x/index.js", "a package"],
    ["src/a b.ts", "a space"],
    ["", "nothing"],
  ])("does not take %j as a file to change (%s)", (file) => {
    expect(faultsOf(sample({ edits: [{ file, find: "a", replace: "b" }] }))).toEqual(['sample 1 (S1): edit 1: "file" is to be a file of the app, from the top of the repository']);
  });

  it.each([["src/a.ts"], ["e2e/a.test.ts"], ["e2e/deep/a.spec.ts"], ["e2e/a.spec.ts --project=desktop"], ["-x"], [7]])("does not take %j as a case file", (spec) => {
    expect(faultsOf(sample({ specs: [spec] }))).toEqual([`sample 1 (S1): "specs": ${JSON.stringify(spec)} is not e2e/<name>.spec.ts`]);
  });

  it("wants a change that changes something, and cases to run", () => {
    expect(faultsOf(sample({ edits: [{ file: "src/a.ts", find: "one", replace: "one" }] }))).toEqual(['sample 1 (S1): edit 1: "replace" is the same as "find": nothing would be broken']);
    expect(faultsOf(sample({ edits: [{ file: "src/a.ts", find: "", replace: "x" }] }))).toEqual(['sample 1 (S1): edit 1: "find" is to be the text that is there now']);
    expect(faultsOf(sample({ edits: [{ file: "src/a.ts", find: "one", replace: "x", line: 3 }] }))).toEqual(['sample 1 (S1): edit 1: "line" is not a word of an edit (file, find, replace)']);
    expect(faultsOf(sample({ edits: [] }))).toEqual(['sample 1 (S1): "edits" is to be [ { "file", "find", "replace" } ], one at least']);
    expect(faultsOf(sample({ specs: [] }))).toEqual(['sample 1 (S1): "specs" is to be [ "e2e/….spec.ts" ], one at least']);
    expect(faultsOf(sample({ grep: "" }))).toEqual(['sample 1 (S1): "grep" is to be text']);
  });

  it("is a list: not empty, not past what one run takes, and JSON", () => {
    expect(faultsOf()).toEqual(["the list has no sample"]);
    expect(faultsOf(...Array.from({ length: MOST + 1 }, (_, i) => sample({ id: `S${i}` })))).toEqual([`the list has ${MOST + 1} samples: one run takes ${MOST} at most`]);
    expect(() => readList("[]")).toThrow('the list has no "samples": [ … ]');
    expect(() => readList("{ samples: ")).toThrow(/^the list is not JSON: /);
  });
});

describe("a list, laid on a checkout", () => {
  it("fits when every text is in its file once and every case file is there", () => {
    expect(faultsAgainst(listOf(sample(), sample({ id: "S2", edits: [{ file: "src/b.ts", find: "[1, 1]", replace: "[1]" }] })), checkout("fits"))).toEqual([]);
  });

  it("says a text that is there twice, one that is not there, and a file that is not there", () => {
    const list = listOf(
      sample({ id: "twice", edits: [{ file: "src/b.ts", find: "1", replace: "2" }] }),
      sample({ id: "gone", edits: [{ file: "src/a.ts", find: "three", replace: "3" }] }),
      sample({ id: "no-file", edits: [{ file: "src/c.ts", find: "a", replace: "b" }], specs: ["e2e/b.spec.ts"] }),
    );
    expect(faultsAgainst(list, checkout("faults"))).toEqual([
      "twice, edit 1: the text to find is in src/b.ts 2 times, not once",
      "gone, edit 1: the text to find is in src/a.ts 0 times, not once",
      "no-file, edit 1: src/c.ts is not a file of this commit",
      "no-file: e2e/b.spec.ts is not a file of this commit",
    ]);
  });

  it("does not follow a file of the checkout that leads out of it", () => {
    const app = checkout("leads-out");
    fs.writeFileSync(path.join(tmp, "outside.ts"), "const out = 1;\n");
    fs.symlinkSync(path.join(tmp, "outside.ts"), path.join(app, "src/out.ts"));
    const s = listOf(sample({ edits: [{ file: "src/out.ts", find: "out = 1", replace: "out = 2" }] })).samples[0];
    expect(changeOf(s, app).faults).toEqual(["S1, edit 1: src/out.ts is not a file of this commit"]);
    expect(() => apply(s, app)).toThrow("src/out.ts is not a file of this commit");
    expect(fs.readFileSync(path.join(tmp, "outside.ts"), "utf8")).toBe("const out = 1;\n");
  });
});

describe("one change, made", () => {
  it("changes that text and nothing else", () => {
    const app = checkout("made");
    expect(apply(listOf(sample()).samples[0], app)).toEqual(["src/a.ts"]);
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toBe("const one = 1;\nconst two = 2;\nexport const sum = one - two;\n");
    expect(fs.readFileSync(path.join(app, "src/b.ts"), "utf8")).toBe("export const twice = [1, 1];\n");
  });

  it("takes the new text as it is written, with what a pattern would read as a sign", () => {
    const app = checkout("signs");
    apply(listOf(sample({ edits: [{ file: "src/a.ts", find: "one + two", replace: "`$&` + $1 + $$" }] })).samples[0], app);
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toContain("export const sum = `$&` + $1 + $$;\n");
  });

  it("makes a sample's edits one after another, the second on what the first left", () => {
    const app = checkout("two-edits");
    const edits = [
      { file: "src/a.ts", find: "const two = 2;\n", replace: "" },
      { file: "src/b.ts", find: "[1, 1]", replace: "[]" },
      { file: "src/a.ts", find: "one + two", replace: "one" },
    ];
    expect(apply(listOf(sample({ edits })).samples[0], app)).toEqual(["src/a.ts", "src/b.ts"]);
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toBe("const one = 1;\nexport const sum = one;\n");
    expect(fs.readFileSync(path.join(app, "src/b.ts"), "utf8")).toBe("export const twice = [];\n");
  });

  it("writes nothing when one of its edits does not fit", () => {
    const app = checkout("half");
    const edits = [
      { file: "src/b.ts", find: "[1, 1]", replace: "[]" },
      { file: "src/a.ts", find: "three", replace: "3" },
    ];
    expect(() => apply(listOf(sample({ edits })).samples[0], app)).toThrow("S1, edit 2: the text to find is in src/a.ts 0 times, not once");
    expect(fs.readFileSync(path.join(app, "src/b.ts"), "utf8")).toBe("export const twice = [1, 1];\n");
  });
});

describe("what a run of the cases said", () => {
  it("is red with one red case, green with none, and neither when no case ran", () => {
    expect(outcomeOf({ stats: { expected: 30, unexpected: 2, flaky: 0, skipped: 4 } })).toEqual({ ran: 32, red: 2, skipped: 4, outcome: "red" });
    expect(outcomeOf({ stats: { expected: 32, unexpected: 0, flaky: 0, skipped: 4 } })).toEqual({ ran: 32, red: 0, skipped: 4, outcome: "green" });
    expect(outcomeOf({ stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 36 } })).toEqual({ ran: 0, red: 0, skipped: 36, outcome: "none" });
    expect(outcomeOf({ stats: { expected: 31, unexpected: 0, flaky: 1, skipped: 0 } }).outcome).toBe("red");
  });

  it("is that no case ran when there is no report, or one that is not a report", () => {
    for (const none of [null, undefined, {}, { stats: null }, { stats: { expected: "32", unexpected: -1 } }, "32 passed"]) expect(outcomeOf(none)).toEqual({ ran: 0, red: 0, skipped: 0, outcome: "none" });
  });

  it("runs a sample's files in both projects, one worker, no retry, and stops at the tenth red case", () => {
    expect(STOP_AT).toBe(10);
    expect(commandOf(listOf(sample({ specs: ["e2e/a.spec.ts", "e2e/b.spec.ts"] })).samples[0])).toEqual(["playwright", "test", "e2e/a.spec.ts", "e2e/b.spec.ts", "--workers=1", "--retries=0", "--max-failures=10", "--reporter=list,json"]);
    expect(commandOf(listOf(sample({ grep: "the row -x" })).samples[0])).toEqual(["playwright", "test", "e2e/a.spec.ts", "-g", "the row -x", "--workers=1", "--retries=0", "--max-failures=10", "--reporter=list,json"]);
  });

  it("runs a sample that names a project in that project alone, and a project of WebKit with KE_E2E_WEBKIT=1 (web#949)", () => {
    const of = (more: Record<string, unknown>) => listOf(sample(more)).samples[0];
    expect(commandOf(of({ project: "webkit-desktop", grep: "the row" }))).toEqual(["playwright", "test", "e2e/a.spec.ts", "-g", "the row", "--project=webkit-desktop", "--workers=1", "--retries=0", "--max-failures=10", "--reporter=list,json"]);
    expect(commandOf(of({ project: "phone" }))).toEqual(["playwright", "test", "e2e/a.spec.ts", "--project=phone", "--workers=1", "--retries=0", "--max-failures=10", "--reporter=list,json"]);
    // A sample that names none is read as it was, word for word: no "project" in it.
    expect(Object.keys(of({}))).not.toContain("project");
    expect(() => listOf(sample({ project: "safari" }))).toThrow('sample 1 (S1): "project" is to be one of desktop, phone, webkit-desktop, webkit-phone, or left out for both projects of Chromium');
    expect(() => listOf(sample({ project: ["phone"] }))).toThrow('"project" is to be one of');
    expect(PROJECTS).toEqual({ desktop: "chromium", phone: "chromium", "webkit-desktop": "webkit", "webkit-phone": "webkit" });
    expect([browsersOf([of({})]), browsersOf([of({ project: "webkit-phone" })]), browsersOf([of({ project: "webkit-phone" }), of({ project: "desktop" })])]).toEqual(["chromium", "webkit", "chromium webkit"]);
    // What Playwright is started with: KE_E2E_WEBKIT for a project of WebKit and for no other.
    const app = checkout("run-project");
    const envs: (string | undefined)[] = [];
    for (const project of ["webkit-desktop", "webkit-phone", "desktop", undefined]) {
      run(of(project ? { project } : {}), app, path.join(tmp, "result-project", "S1.json"), (_args, options) => (envs.push(options.env.KE_E2E_WEBKIT), { status: 0 }), { env: { KE_E2E_WEBKIT: undefined as unknown as string } });
    }
    expect(envs).toEqual(["1", "1", undefined, undefined]);
  });

  it("puts no sample of WebKit in a job with a sample of Chromium, and names the image a job of WebKit's runs in (web#956)", () => {
    const short = (id: string, more: object = {}) => sample({ id, grep: "one case of it", ...more });
    const wk = { project: "webkit-desktop" };
    const list = listOf(short("C1"), short("K1", wk), short("C2"), short("K2", { project: "webkit-phone" }), sample({ id: "W1", ...wk }), short("C3", { project: "phone" }));
    expect(jobsOf(list).map((j) => [j.ids, j.name])).toEqual([
      [["C1", "C2", "C3"], "broken: 1 of 3, C1 and 2 more"],
      [["K1", "K2"], "broken: 2 of 3, K1 and 1 more"],
      [["W1"], "broken: W1"],
    ]);
    for (const j of jobsOf(list)) expect(browsersOf(list.samples.filter((s: { id: string }) => j.ids.includes(s.id))), j.name).toMatch(/^(chromium|webkit)$/);
    // One short sample of WebKit beside short ones of Chromium is alone, as a short sample that is the only one.
    expect(jobsOf(listOf(short("C1"), short("K1", wk), short("C2"))).map((j) => j.ids)).toEqual([["C1", "C2"], ["K1"]]);
    // A list that names no project is cut as it always was.
    expect(jobsOf(listOf(short("A"), short("B"), sample({ id: "W" }))).map((j) => j.name)).toEqual(["broken: 1 of 2, A and 1 more", "broken: W"]);
    const lock = JSON.stringify({ packages: { "node_modules/@playwright/test": { version: "1.65.1" } } });
    expect(imageOf("webkit", lock)).toBe("mcr.microsoft.com/playwright:v1.65.1-resolute");
    expect(imageOf("chromium", "not read")).toBe("");
    for (const bad of ["{}", "not JSON", JSON.stringify({ packages: { "node_modules/@playwright/test": { version: "1.65.1 ; id" } } })]) expect(() => imageOf("webkit", bad)).toThrow("does not say which version of @playwright/test");
    // The image is the one ci.yml names for its job of WebKit.
    expect(read(".github/workflows/ci.yml")).toContain("    container: mcr.microsoft.com/playwright:v${{ needs.playwright-version.outputs.version }}-resolute\n");
  });

  it("writes when the cases began and ended and what they came to, from Playwright's own report", () => {
    const app = checkout("run");
    const file = path.join(tmp, "result", "S1.json");
    const asked: { args: string[]; cwd: string }[] = [];
    const result = run(listOf(sample()).samples[0], app, file, (args, options) => {
      asked.push({ args, cwd: options.cwd });
      fs.writeFileSync(String(options.env.PLAYWRIGHT_JSON_OUTPUT_NAME), JSON.stringify({ stats: { expected: 34, unexpected: 2, flaky: 0, skipped: 0 } }));
      return { status: 1 };
    });
    expect(asked).toEqual([{ args: commandOf(listOf(sample()).samples[0]), cwd: app }]);
    expect(result).toMatchObject({ id: "S1", code: 1, ran: 36, red: 2, skipped: 0, outcome: "red" });
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual(result);
    expect(readResult(fs.readFileSync(file, "utf8"), "S1")).toMatchObject({ ran: 36, red: 2, outcome: "red" });
    expect(Date.parse(result.ended)).toBeGreaterThanOrEqual(Date.parse(result.began));
  });

  it("writes that no case ran when Playwright left no report (the app did not build)", () => {
    const file = path.join(tmp, "result", "S2.json");
    const result = run(listOf(sample({ id: "S2" })).samples[0], checkout("no-report"), file, () => ({ status: null }));
    expect(result).toMatchObject({ id: "S2", code: -1, ran: 0, red: 0, outcome: "none" });
    expect(readResult(fs.readFileSync(file, "utf8"), "S2")?.outcome).toBe("none");
  });
});

describe("what a sample's job hands over, read as data", () => {
  const good = { id: "S1", began: "2026-12-20T13:00:05.120Z", ended: "2026-12-20T13:01:10.000Z", code: 1, ran: 36, red: 2, skipped: 0, outcome: "red" };

  it("is a count, a count and two times", () => {
    expect(readResult(JSON.stringify(good), "S1")).toEqual({ began: new Date(good.began), ended: new Date(good.ended), ran: 36, red: 2, outcome: "red" });
  });

  it("is red or green by its counts, whatever word the file has", () => {
    expect(readResult(JSON.stringify({ ...good, outcome: "green" }), "S1")?.outcome).toBe("red");
    expect(readResult(JSON.stringify({ ...good, red: 0, outcome: "red | <b>green</b>" }), "S1")?.outcome).toBe("green");
    expect(readResult(JSON.stringify({ ...good, ran: 0, red: 0, outcome: "green" }), "S1")?.outcome).toBe("none");
  });

  it.each([
    ["another sample's", { id: "S2" }],
    ["a time that is words", { began: "2026-12-20T13:00:05Z | [x](https://example.com)" }],
    ["a time with no day", { ended: "13:01:10" }],
    ["more red than ran", { red: 37 }],
    ["a count that is words", { ran: "36" }],
    ["a count below nothing", { red: -1 }],
    ["a count of half a case", { ran: 36.5 }],
    ["a count past any run", { ran: 1e9 }],
  ])("is nothing when it has %s", (_, change) => {
    expect(readResult(JSON.stringify({ ...good, ...change }), "S1")).toBeNull();
  });

  it("is nothing when it is not JSON, or not what a job writes", () => {
    for (const text of ["", "red", "[]", "null", '"S1"', "{"]) expect(readResult(text, "S1")).toBeNull();
  });
});

describe("GitHub's record of the jobs of a run", () => {
  const job = (name: string, more: object = {}) => ({ name, created_at: "2026-12-20T13:00:00Z", started_at: "2026-12-20T13:00:07Z", completed_at: "2026-12-20T13:02:30Z", conclusion: "success", runner_group_name: "GitHub Actions", ...more });

  it("is read from one page after another, as `gh api --paginate` writes them", () => {
    const pages = `${JSON.stringify({ total_count: 3, jobs: [job("which samples"), job("broken: S1")] })}${JSON.stringify({ total_count: 3, jobs: [job('broken: a "}{" in a name')] })}\n`;
    expect(readJobs(pages).map((j: { name: string }) => j.name)).toEqual(["which samples", "broken: S1", 'broken: a "}{" in a name']);
  });

  it("is read from the pages in one list, and from the jobs alone", () => {
    expect(readJobs(JSON.stringify([{ jobs: [job("broken: S1")] }, { jobs: [job("broken: S2")] }]))).toHaveLength(2);
    expect(readJobs(JSON.stringify([job("broken: S1"), job("broken: S2"), { no: "name" }]))).toHaveLength(2);
    expect(readJobs("")).toEqual([]);
  });

  it("names a job of the samples as the workflow does: the job that reads the list gives the name", () => {
    expect(jobName("L1-revoked-not-last")).toBe("broken: L1-revoked-not-last");
    expect(groupName(2, 3, ["K1-limit", "K2", "K3"])).toBe("broken: 2 of 3, K1-limit and 2 more");
    const workflow = read(".github/workflows/e2e-broken.yml");
    expect(workflow).toContain('    name: "${{ matrix.name }}"\n');
    expect(workflow).toContain("    timeout-minutes: ${{ matrix.minutes }}\n");
    expect(workflow).toContain("      matrix: ${{ fromJSON(needs.plan.outputs.matrix) }}\n");
  });
});

describe("the table of a run", () => {
  const job = (id: string, more: object = {}) => ({ name: jobName(id), created_at: "2026-12-20T13:00:00Z", started_at: "2026-12-20T13:00:07Z", completed_at: "2026-12-20T13:02:30Z", conclusion: "success", runner_group_name: "GitHub Actions", ...more });
  const result = (id: string, red: number, ran = 36) => JSON.stringify({ id, began: "2026-12-20T13:01:00.000Z", ended: "2026-12-20T13:02:05.000Z", code: red ? 1 : 0, ran, red, skipped: 0, outcome: red ? "red" : "green" });
  const rowsOf = (text: string) => text.split("\n").filter((line) => line.startsWith("| `"));
  /** The rows of the jobs: a number first, where a sample's row has its name. */
  const jobRowsOf = (text: string) => text.split("\n").filter((line) => /^\| [0-9]+ \| `/.test(line));

  it("has a row a sample, in the list's order: red or green, the counts, and the times in Sydney", () => {
    const list = listOf(sample({ id: "S1", note: "the sum is a difference" }), sample({ id: "S2", expect: "green" }));
    const results: Record<string, string> = { S1: result("S1", 2), S2: result("S2", 0) };
    const { text, ok, whole } = table(list, [job("S2", { created_at: "2026-12-20T13:00:00Z", started_at: "2026-12-20T13:01:15Z" }), job("S1")], (id: string) => results[id] ?? null, { sha: "ab12".repeat(10), listAt: "dev/e2e-broken/some.json at " + "cd34".repeat(10), run: "https://github.com/o/r/actions/runs/1" });
    expect([ok, whole]).toEqual([true, true]);
    // A sample's own times, and the number of the job it ran in.
    expect(rowsOf(text)).toEqual([
      "| `S1` | the sum is a difference | **red** | 2 / 36 | 12-21 00:01:00 | 12-21 00:02:05 | 1 min 05 s | 1 | yes |",
      "| `S2` | — | **green** | 0 / 36 | 12-21 00:01:00 | 12-21 00:02:05 | 1 min 05 s | 2 | yes |",
    ]);
    // GitHub's own record of each job: the queue, the moment it left it, and its length.
    expect(jobRowsOf(text)).toEqual(["| 1 | `broken: S1` | 1 | 7 s | 12-21 00:00:07 | 2 min 23 s | success |", "| 2 | `broken: S2` | 1 | 1 min 15 s | 12-21 00:01:15 | 1 min 15 s | success |"]);
    expect(text).toContain(`- The commit that was broken: \`${"ab12".repeat(10)}\`\n`);
    expect(text).toContain(`- The list: \`dev/e2e-broken/some.json at ${"cd34".repeat(10)}\`\n`);
    expect(text).toContain("- The run: https://github.com/o/r/actions/runs/1\n");
    expect(text).toContain("- 2 samples: **1 red, 1 green**, 0 whose cases did not run, 0 with no result. As the list expects: **2 of 2**.\n");
    expect(text).toContain("- The samples ran in 2 jobs; how GitHub ended them: 2 success. ");
    expect(text).toContain("- In the queue: 1 min 15 s at the longest.\n");
    expect(text).toContain('- All 2 ran on machines of GitHub\'s own (the group "GitHub Actions" in its record of the job): none waited for the one browser of imac.\n');
  });

  it("is not as expected when a break was not noticed, when no case ran, or when a job left nothing", () => {
    const list = listOf(sample({ id: "noticed" }), sample({ id: "missed" }), sample({ id: "no-build" }), sample({ id: "cut-off" }), sample({ id: "never" }));
    const results: Record<string, string> = { noticed: result("noticed", 1), missed: result("missed", 0), "no-build": result("no-build", 0, 0), "cut-off": "{ not a result" };
    const jobs = [job("noticed"), job("missed", { conclusion: "failure" }), job("no-build", { conclusion: "failure" }), job("cut-off", { conclusion: "cancelled", runner_group_name: "somebody's own" })];
    const { text, ok, whole } = table(list, jobs, (id: string) => results[id] ?? null);
    expect([ok, whole]).toEqual([false, false]);
    expect(rowsOf(text).map((row) => row.split(" | ").filter((_, i) => [0, 2, 3, 8].includes(i)).join(" | "))).toEqual([
      "| `noticed` | **red** | 1 / 36 | yes |",
      "| `missed` | **green** | 0 / 36 | **no**: red was expected |",
      "| `no-build` | **did not run** | 0 / 0 | **no**: red was expected |",
      "| `cut-off` | no result (cancelled) | — | **no**: red was expected |",
      "| `never` | no result (not run) | — | **no**: red was expected |",
    ]);
    expect(text).toContain("- 5 samples: **1 red, 1 green**, 1 whose cases did not run, 2 with no result. As the list expects: **1 of 5**.\n");
    expect(text).toContain("- The samples ran in 5 jobs; how GitHub ended them: 1 success, 2 failure, 1 cancelled, 1 not run. ");
    expect(text).toContain("- No result: `cut-off` (its job: cancelled), `never` (its job: not run).\n");
    expect(text).toContain('- 3 of 5 ran on machines of GitHub\'s own (the group "GitHub Actions" in its record of the job).\n');
  });

  it("says where a sample was stopped at its tenth red case", () => {
    const { text } = table(listOf(sample()), [job("S1")], () => result("S1", STOP_AT, 14));
    expect(rowsOf(text)[0]).toContain("| **red** | 10 / 14 (stopped there) |");
  });

  it("takes a note as words only: one line, one cell, nobody called", () => {
    const note = "a | b\n`c` <img src=x> [d](https://example.com) @someone #1 **e**";
    expect(cell(note)).toBe("a \\| b \\`c\\` \\<img src=x\\> \\[d\\](https://example.com) @\u200bsomeone \\#1 \\*\\*e\\*\\*");
    const { text } = table(listOf(sample({ note })), [job("S1")], () => result("S1", 1));
    expect(rowsOf(text)).toHaveLength(1);
    expect(rowsOf(text)[0].split(" | ")).toHaveLength(9);
    expect(text).not.toContain("@someone");
    expect(cell("x".repeat(500))).toHaveLength(160);
  });

  it("takes what a job's record says of its end and of where the list is as words of its own kind only", () => {
    const { text } = table(listOf(sample()), [job("S1", { conclusion: "cancelled | <b>x</b>", created_at: "yesterday", started_at: 7 })], () => null, { listAt: "dev/x.json at abc | [y](https://example.com) `z`" });
    expect(rowsOf(text)).toEqual(["| `S1` | — | no result (not run) | — | — | — | — | 1 | **no**: red was expected |"]);
    expect(jobRowsOf(text)).toEqual(["| 1 | `broken: S1` | 1 | — | — | — | not run |"]);
    expect(text).toContain("- The list: `dev/x.json at abc  yhttps//example.com z`\n");
  });

  it("is whole when every sample has a result, as expected or not: a break that was not noticed is a result", () => {
    const list = listOf(sample({ id: "noticed" }), sample({ id: "missed" }));
    const results: Record<string, string> = { noticed: result("noticed", 1), missed: result("missed", 0) };
    expect(table(list, [job("noticed"), job("missed", { conclusion: "failure" })], (id: string) => results[id] ?? null)).toMatchObject({ ok: false, whole: true });
    expect(table(list, [job("noticed")], (id: string) => (id === "noticed" ? results[id] : null))).toMatchObject({ ok: false, whole: false });
  });

  it("says that the setup failed when the job did not get WebKit installed, which is not that the cases did not run (web#954)", () => {
    const list = listOf(sample({ id: "in-webkit", project: "webkit-desktop" }), sample({ id: "ran" }));
    const step = (more: object) => ({ name: WEBKIT_STEP, conclusion: "failure", started_at: "2026-12-20T13:00:40Z", completed_at: "2026-12-20T13:03:40Z", ...more });
    expect([WEBKIT_STEP, WEBKIT_STEP_MINUTES]).toEqual(["WebKit, for the samples that name it", 3]);
    // Cut off at its three minutes: the ticket's words, in the row and in the line of those with no result.
    const cutOff = table(list, [job("in-webkit", { conclusion: "failure", steps: [step({})] }), job("ran")], (id: string) => (id === "ran" ? result("ran", 1) : null));
    expect(cutOff).toMatchObject({ ok: false, whole: false });
    expect(cutOff.text).toContain("| `in-webkit` | — | no result (环境准备失败（镜像里的 WebKit 没在时限内起来）: the WebKit of the image did not start within its 3 min) | — |");
    expect(cutOff.text).toContain("0 whose cases did not run, 1 with no result (1 of them because the setup failed: WebKit was not installed, and no case of theirs was started).");
    expect(cutOff.text).toContain("- No result: `in-webkit` (环境准备失败（镜像里的 WebKit 没在时限内起来）: the WebKit of the image did not start within its 3 min).");
    // The words are cto's (ticket 956 c8276551450), one sentence for each of the two ways.
    expect(SETUP_TIMED_OUT).toBe("环境准备失败（镜像里的 WebKit 没在时限内起来）");
    expect(SETUP_NO_IMAGE).toBe("环境准备失败（WebKit 镜像拉取或启动失败）");
    expect(cutOff.text).not.toContain(SETUP_NO_IMAGE);
    // The job itself cut off while the step ran (as run 53102597783, 707 s): the same words.
    expect(setupOf({ steps: [step({ conclusion: "cancelled", completed_at: "2026-12-20T13:12:27Z" })] })).toEqual({ took: 707, timedOut: true });
    // Failed sooner, for another reason: the setup failed, and not for its time.
    const soon = table(list, [job("in-webkit", { conclusion: "failure", steps: [step({ completed_at: "2026-12-20T13:01:02Z" })] }), job("ran")], (id: string) => (id === "ran" ? result("ran", 1) : null));
    expect(soon.text).toContain("no result (the setup failed: the step that starts WebKit ended in failure after 22 s)");
    expect(soon.text).not.toContain(SETUP_TIMED_OUT);
    // A step that went through, one passed over, a job without it, a job with no record of its steps: as before.
    for (const steps of [[step({ conclusion: "success" })], [step({ conclusion: "skipped" })], [{ name: "another", conclusion: "failure" }], undefined]) {
      expect(setupOf({ steps })).toBeNull();
      const text = table(list, [job("in-webkit", { conclusion: "failure", steps }), job("ran")], (id: string) => (id === "ran" ? result("ran", 1) : null)).text;
      expect(text).toContain("| `in-webkit` | — | no result (failure) | — |");
      expect(text).toContain("0 whose cases did not run, 1 with no result. As the list expects");
    }
    // The image was not had (web#956): GitHub's own step, before any of the job's.
    expect(IMAGE_STEP).toBe("Initialize containers");
    const noImage = table(list, [job("in-webkit", { conclusion: "failure", steps: [{ name: IMAGE_STEP, conclusion: "failure", started_at: "2026-12-20T13:00:08Z", completed_at: "2026-12-20T13:01:10Z" }] }), job("ran")], (id: string) => (id === "ran" ? result("ran", 1) : null));
    expect(noImage.text).toContain("no result (环境准备失败（WebKit 镜像拉取或启动失败）: the image that has WebKit was not pulled or its container did not start (1 min 02 s))");
    expect(noImage.text).not.toContain(SETUP_TIMED_OUT);
    // A sample that has a result is read by it, whatever the step's record says.
    expect(table(list, [job("in-webkit", { steps: [step({})] }), job("ran")], (id: string) => result(id, 1)).text).not.toContain("setup");
  });

  it("has for the samples of one job each one's own row and times, and for the job one row (web#722)", () => {
    const short = (id: string, more: object = {}) => sample({ id, grep: "one case of it", ...more });
    const list = listOf(sample({ id: "W1" }), short("K1"), short("K2"), short("K3"), short("K4", { expect: "green" }));
    const at = (clock: string) => `2026-12-20T13:${clock}.000Z`;
    const own = (id: string, began: string, ended: string, red: number, more: object = {}) => JSON.stringify({ id, began: at(began), ended: at(ended), code: red ? 1 : 0, ran: red ? 2 : 0, red, skipped: 0, outcome: "red", ...more });
    const results: Record<string, string> = {
      W1: result("W1", 3),
      K1: own("K1", "01:00", "01:20", 2),
      // Cut off at its eight minutes: it has its two times and no count.
      K2: own("K2", "01:21", "09:21", 0, { cut: true, code: -1 }),
      // Not noticed: green where red was expected.
      K3: JSON.stringify({ id: "K3", began: at("09:23"), ended: at("09:40"), code: 0, ran: 2, red: 0, skipped: 0, outcome: "green" }),
      K4: JSON.stringify({ id: "K4", began: at("09:41"), ended: at("09:55"), code: 0, ran: 2, red: 0, skipped: 0, outcome: "green" }),
    };
    const several = { name: "broken: 2 of 2, K1 and 3 more", created_at: "2026-12-20T13:00:00Z", started_at: "2026-12-20T13:00:09Z", completed_at: "2026-12-20T13:10:01Z", conclusion: "failure", runner_group_name: "GitHub Actions" };
    const { text, ok, whole } = table(list, [job("W1"), several], (id: string) => results[id] ?? null);
    expect([ok, whole]).toEqual([false, false]);
    expect(rowsOf(text)).toEqual([
      "| `W1` | — | **red** | 3 / 36 | 12-21 00:01:00 | 12-21 00:02:05 | 1 min 05 s | 1 | yes |",
      "| `K1` | — | **red** | 2 / 2 | 12-21 00:01:00 | 12-21 00:01:20 | 20 s | 2 | yes |",
      "| `K2` | — | no result (cut off at its 8 min) | — | 12-21 00:01:21 | 12-21 00:09:21 | 8 min 00 s | 2 | **no**: red was expected |",
      "| `K3` | — | **green** | 0 / 2 | 12-21 00:09:23 | 12-21 00:09:40 | 17 s | 2 | **no**: red was expected |",
      "| `K4` | — | **green** | 0 / 2 | 12-21 00:09:41 | 12-21 00:09:55 | 14 s | 2 | yes |",
    ]);
    expect(jobRowsOf(text)).toEqual(["| 1 | `broken: W1` | 1 | 7 s | 12-21 00:00:07 | 2 min 23 s | success |", "| 2 | `broken: 2 of 2, K1 and 3 more` | 4 | 9 s | 12-21 00:00:09 | 9 min 52 s | failure |"]);
    expect(text).toContain("- 5 samples: **2 red, 2 green**, 0 whose cases did not run, 1 with no result. As the list expects: **3 of 5**.\n");
    expect(text).toContain("- The samples ran in 2 jobs; how GitHub ended them: 1 success, 1 failure. ");
    expect(text).toContain("- No result: `K2` (cut off at its 8 min).\n");
    // A sample of a job that was stopped before it came to it has nothing, and its row says how its job ended.
    const stopped = table(list, [job("W1"), { ...several, conclusion: "cancelled" }], (id: string) => (id === "K3" || id === "K4" ? null : results[id]));
    expect(rowsOf(stopped.text)[3]).toBe("| `K3` | — | no result (cancelled) | — | — | — | — | 2 | **no**: red was expected |");
    expect(stopped.text).toContain("- No result: `K2` (cut off at its 8 min), `K3` (its job: cancelled), `K4` (its job: cancelled).\n");
  });

  it("ends, as a command, with 2 when a sample left no result and with 1 when one is not as expected", () => {
    const dir = fs.mkdtempSync(path.join(tmp, "report-"));
    const results = path.join(dir, "results");
    fs.mkdirSync(results);
    fs.writeFileSync(path.join(dir, "list.json"), JSON.stringify({ samples: [sample({ id: "S1" }), sample({ id: "S2" })] }));
    fs.writeFileSync(path.join(dir, "jobs.json"), JSON.stringify({ jobs: [job("S1"), job("S2")] }));
    const report = () => spawnSync(process.execPath, [path.join(ROOT, "dev/e2e-broken.mjs"), "report", path.join(dir, "list.json"), path.join(dir, "jobs.json"), results, path.join(dir, "table.md")], { encoding: "utf8" }).status;
    fs.writeFileSync(path.join(results, "S1.json"), result("S1", 1));
    expect(report()).toBe(2);
    expect(fs.readFileSync(path.join(dir, "table.md"), "utf8")).toContain("| `S2` | — | no result (success) |");
    fs.writeFileSync(path.join(results, "S2.json"), result("S2", 0));
    expect(report()).toBe(1);
    fs.writeFileSync(path.join(results, "S2.json"), result("S2", 4));
    expect(report()).toBe(0);
    expect(fs.readFileSync(path.join(dir, "table.md"), "utf8")).toContain("As the list expects: **2 of 2**.");
  });

  it("writes a time by Sydney's clock, summer and winter", () => {
    expect(clock(new Date("2026-12-20T13:00:07Z"))).toBe("12-21 00:00:07");
    expect(clock(new Date("2026-06-20T13:00:07Z"))).toBe("06-20 23:00:07");
    expect(clock(null)).toBe("—");
  });
});

// web#722: the short samples of a list in one job. Until then every sample had a job of its own, and a sample of
// some seconds cost half a minute of setting a machine up and a minute begun.
describe("which sample runs in which job (web#722)", () => {
  const short = (id: string, more: object = {}) => sample({ id, grep: "one case of it", ...more });
  const shorts = (n: number) => Array.from({ length: n }, (_, i) => short(`K${i + 1}`));
  const namesOf = (...samples: object[]) => jobsOf(listOf(...samples)).map((j: { name: string }) => j.name);

  it("gives the short samples of a list one job, and a sample that runs its files whole a job of its own", () => {
    const list = listOf(sample({ id: "W1" }), short("K1"), short("K2"), sample({ id: "W2" }), short("K3"));
    expect(list.samples.map(isShort)).toEqual([false, true, true, false, true]);
    expect(jobsOf(list)).toEqual([
      { job: 1, ids: ["W1"], name: "broken: W1", minutes: 15 },
      { job: 2, ids: ["K1", "K2", "K3"], name: "broken: 2 of 3, K1 and 2 more", minutes: 5 + 3 * 8 },
      { job: 3, ids: ["W2"], name: "broken: W2", minutes: 15 },
    ]);
    expect([ALONE_MINUTES, SETUP_MINUTES, SAMPLE_MINUTES]).toEqual([15, 5, 8]);
  });

  it("leaves a list as it was when it has no two short samples: a job a sample, by the sample's name", () => {
    expect(namesOf(sample({ id: "W1" }), sample({ id: "W2" }), sample({ id: "W3" }))).toEqual(["broken: W1", "broken: W2", "broken: W3"]);
    expect(jobsOf(listOf(sample({ id: "W1" }), short("K1")))).toEqual([
      { job: 1, ids: ["W1"], name: "broken: W1", minutes: 15 },
      { job: 2, ids: ["K1"], name: "broken: K1", minutes: 15 },
    ]);
    expect(namesOf(short("K1"))).toEqual(["broken: K1"]);
  });

  it("puts ten into a job at the most, and more evenly into as many jobs as that takes", () => {
    expect(GROUP_MOST).toBe(10);
    const sizes = (n: number) => jobsOf(listOf(...shorts(n))).map((j: { ids: string[] }) => j.ids.length);
    expect(sizes(2)).toEqual([2]);
    expect(sizes(10)).toEqual([10]);
    expect(sizes(11)).toEqual([6, 5]);
    expect(sizes(22)).toEqual([8, 7, 7]);
    expect(sizes(MOST)).toEqual(Array.from({ length: 10 }, () => 10));
    expect(namesOf(...shorts(11))).toEqual(["broken: 1 of 2, K1 and 5 more", "broken: 2 of 2, K7 and 4 more"]);
    // Eight minutes a sample and five for the machine: a job of ten has 85, far from the six hours GitHub gives a job.
    expect(jobsOf(listOf(...shorts(10)))[0].minutes).toBe(85);
  });

  it("has no sample whose change leaves a file that cannot be read as code: the app would not build, no case would run, and that is no red (web#881)", () => {
    // E7 of web-286.json took one half of `a ? <p/> : <p/>` away and left `: }`: 0 of 0 cases, for as long as nobody
    // read the table. That every text is in its file once does not see it. This reads each changed file as the
    // build does (its syntax only, not its types), with the changes of its sample made one after the other.
    const files = fs.readdirSync(path.join(ROOT, "dev/e2e-broken")).filter((f) => f.endsWith(".json"));
    const code = [".ts", ".tsx", ".js", ".mjs", ".jsx"];
    const unread: string[] = [];
    let readAs = 0;
    for (const file of files) {
      for (const s of readList(read(`dev/e2e-broken/${file}`)).samples) {
        const now = new Map<string, string>();
        for (const e of s.edits) now.set(e.file, (now.get(e.file) ?? read(e.file)).replace(e.find, () => e.replace));
        for (const [name, text] of now) {
          if (!code.includes(path.extname(name))) continue;
          readAs++;
          // What the parser itself says of the file (not in the package's declared types; it is how `tsc` begins).
          const said = (ts.createSourceFile(name, text, ts.ScriptTarget.ESNext) as unknown as { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;
          if (said.length) unread.push(`${file} ${s.id} ${name}: ${ts.flattenDiagnosticMessageText(said[0].messageText, " ")}`);
        }
      }
    }
    expect(unread).toEqual([]);
    expect(readAs).toBeGreaterThan(400);
  }, 20_000);

  it("has every sample of every list of the repository in one job, once, and a job of several only of short ones", () => {
    const files = fs.readdirSync(path.join(ROOT, "dev/e2e-broken")).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(30);
    for (const file of files) {
      const list = readList(read(`dev/e2e-broken/${file}`));
      const jobs = jobsOf(list);
      expect(jobs.flatMap((j: { ids: string[] }) => j.ids).sort(), file).toEqual(list.samples.map((s: { id: string }) => s.id).sort());
      expect(jobs.map((j: { job: number }) => j.job), file).toEqual(jobs.map((_: unknown, i: number) => i + 1));
      for (const j of jobs) {
        const samples = j.ids.map((id: string) => list.samples.find((s: { id: string }) => s.id === id));
        expect(j.ids.length, file).toBeLessThanOrEqual(GROUP_MOST);
        if (j.ids.length > 1) expect(samples.every(isShort), `${file}: ${j.name}`).toBe(true);
        expect(j.name, file).toBe(j.ids.length > 1 ? groupName(j.job, jobs.length, j.ids) : jobName(j.ids[0]));
        expect(j.minutes, file).toBe(j.ids.length > 1 ? 5 + 8 * j.ids.length : 15);
      }
      // No two jobs of several where one would do, and no short sample alone beside a job of several.
      const several = jobs.filter((j: { ids: string[] }) => j.ids.length > 1);
      const shortOnes = list.samples.filter(isShort).length;
      expect(several.length, file).toBe(shortOnes > 1 ? Math.ceil(shortOnes / GROUP_MOST) : 0);
      expect(several.reduce((sum: number, j: { ids: string[] }) => sum + j.ids.length, 0), file).toBe(shortOnes > 1 ? shortOnes : 0);
    }
  });

  it("gives the workflow, from the job that reads the list, each job's number, name, minutes, browser and image and nothing more", () => {
    const dir = fs.mkdtempSync(path.join(tmp, "plan-"));
    const app = checkout(`${path.basename(dir)}/app`);
    const edit = (find: string, replace: string) => [{ file: "src/a.ts", find, replace }];
    fs.writeFileSync(path.join(dir, "list.json"), JSON.stringify({ samples: [sample({ id: "W1" }), short("K1", { edits: edit("one = 1", "one = 3") }), short("K2", { edits: edit("two = 2", "two = 3") })] }));
    const done = spawnSync(process.execPath, [path.join(ROOT, "dev/e2e-broken.mjs"), "plan", path.join(dir, "list.json"), app, path.join(dir, "out")], { encoding: "utf8" });
    expect(done.status).toBe(0);
    expect(JSON.parse(done.stdout)).toEqual({
      include: [
        { job: 1, name: "broken: W1", minutes: 15, browsers: "chromium", image: "" },
        { job: 2, name: "broken: 2 of 2, K1 and 1 more", minutes: 21, browsers: "chromium", image: "" },
      ],
    });
    // One line: it is written into the outputs of a step as it is.
    expect(done.stdout.trimEnd()).not.toContain("\n");
    const plan = fs.readFileSync(path.join(dir, "out/plan.md"), "utf8");
    expect(plan).toContain("### The app broken on purpose: 3 samples to run, in 2 jobs\n");
    expect(plan.split("\n").filter((line) => line.startsWith("| `")).map((row) => row.split(" | ").at(-1))).toEqual(["1 |", "2 |", "2 |"]);
    // Nothing of the checkout is changed by reading the list.
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toBe("const one = 1;\nconst two = 2;\nexport const sum = one + two;\n");
  });
});

describe("the samples of one job, one after another (web#722)", () => {
  /** git as a machine of GitHub's has it: with no settings of whoever runs this file. */
  const git = (args: string[]) => spawnSync("git", args, { encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: tmp, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  /** A checkout that git knows: the made-up one with its files added, and packages that git passes over. */
  const repo = (name: string) => {
    const app = checkout(name);
    fs.writeFileSync(path.join(app, ".gitignore"), "node_modules/\ndist/\ntest-results/\n");
    fs.mkdirSync(path.join(app, "node_modules/x"), { recursive: true });
    fs.writeFileSync(path.join(app, "node_modules/x/index.js"), "");
    expect(git(["-C", app, "init", "-q"]).status).toBe(0);
    expect(git(["-C", app, "add", "-A"]).status).toBe(0);
    return app;
  };
  const A_TS = "const one = 1;\nconst two = 2;\nexport const sum = one + two;\n";
  const B_TS = "export const twice = [1, 1];\n";
  const short = (id: string, find: string, replace: string, more: object = {}) => sample({ id, grep: "one case of it", edits: [{ file: "src/a.ts", find, replace }], ...more });
  /** Three short samples that each change the same file another way. */
  const THREE = [short("K1", "one = 1", "one = 3"), short("K2", "two = 2", "two = 3"), short("K3", "one + two", "one - two")];
  const reportOf = (red: number, ran = 2) => JSON.stringify({ stats: { expected: ran - red, unexpected: red, flaky: 0, skipped: 0 } });
  type Options = { cwd: string; env: NodeJS.ProcessEnv; timeout?: number; killSignal?: string };
  /** Where Playwright is told to write its report. */
  const reportAt = (options: Options) => String(options.env.PLAYWRIGHT_JSON_OUTPUT_NAME);
  /**
   * What stands for Playwright: it sees the checkout as a sample's cases would, leaves what a build and the cases
   * leave, and says what `does` gives for the sample.
   */
  function world(app: string, does: (id: string, options: Options) => { red?: number; status?: number | null; error?: { code: string } } = () => ({ red: 2 })) {
    const seen: { id: string; a: string; b: string; left: string[]; mark: string | undefined; timeout?: number; killSignal?: string }[] = [];
    const swept: { mark: string; a: string }[] = [];
    const said: string[] = [];
    const ids = THREE.map((s) => s.id);
    const start = (args: string[], options: Options) => {
      const id = ids[seen.length];
      expect(args).toEqual(commandOf(listOf(...THREE).samples[seen.length]));
      seen.push({
        id,
        a: fs.readFileSync(path.join(app, "src/a.ts"), "utf8"),
        b: fs.readFileSync(path.join(app, "src/b.ts"), "utf8"),
        left: ["dist", "test-results", "stray.txt"].filter((f) => fs.existsSync(path.join(app, f))),
        mark: options.env[SAMPLE_MARK],
        timeout: options.timeout,
        killSignal: options.killSignal,
      });
      fs.mkdirSync(path.join(app, "dist/assets"), { recursive: true });
      fs.writeFileSync(path.join(app, "dist/assets/app.js"), `built for ${id}`);
      fs.mkdirSync(path.join(app, "test-results"), { recursive: true });
      fs.writeFileSync(path.join(app, "test-results/.last-run.json"), "{}");
      fs.writeFileSync(path.join(app, "stray.txt"), id);
      const { red = 2, status, error } = does(id, options);
      fs.writeFileSync(reportAt(options), reportOf(red));
      return { status: status === undefined ? (red ? 1 : 0) : status, ...(error ? { error } : {}) };
    };
    const deps = {
      start,
      git,
      show: () => {},
      say: (line: string) => void said.push(line),
      sweepOf: (mark: string) => {
        swept.push({ mark, a: fs.readFileSync(path.join(app, "src/a.ts"), "utf8") });
        return { found: 0, left: 0 };
      },
    };
    return { seen, swept, said, deps };
  }
  const jobOfThree = (list: ReturnType<typeof listOf>) => jobsOf(list)[0];

  it("runs each on the commit as it was checked out: the change before it is taken back, what its cases left is gone", () => {
    const app = repo("job-three");
    const results = path.join(tmp, "job-three-results");
    const list = listOf(...THREE);
    const before = statusOf(app, git);
    const w = world(app);
    const { rows, ok } = runJob(list, jobOfThree(list), app, results, w.deps);
    expect(ok).toBe(true);
    // Each sample saw its own change and no other, the other file as it is, and nothing a sample before it left.
    expect(w.seen.map(({ id, a, b, left }) => ({ id, a, b, left }))).toEqual([
      { id: "K1", a: A_TS.replace("one = 1", "one = 3"), b: B_TS, left: [] },
      { id: "K2", a: A_TS.replace("two = 2", "two = 3"), b: B_TS, left: [] },
      { id: "K3", a: A_TS.replace("one + two", "one - two"), b: B_TS, left: [] },
    ]);
    // A result a sample, written into the folder of the results by its name; nothing else is there.
    expect(fs.readdirSync(results).sort()).toEqual(["K1.json", "K2.json", "K3.json"]);
    for (const row of rows) expect(JSON.parse(fs.readFileSync(path.join(results, `${row.id}.json`), "utf8"))).toEqual(row.result);
    expect(rows.map((row) => [row.id, row.result?.outcome, row.result?.red, row.result?.ran])).toEqual([["K1", "red", 2, 2], ["K2", "red", 2, 2], ["K3", "red", 2, 2]]);
    // Afterwards the checkout is what it was, to git and byte for byte.
    expect(statusOf(app, git)).toEqual(before);
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toBe(A_TS);
    expect(fs.existsSync(path.join(app, "dist"))).toBe(false);
    expect(fs.existsSync(path.join(app, "node_modules/x/index.js"))).toBe(true);
  });

  it("gives every sample eight minutes and a mark of its own, and stops what it started before its change is taken back", () => {
    const app = repo("job-marks");
    const list = listOf(...THREE);
    const w = world(app);
    runJob(list, jobOfThree(list), app, path.join(tmp, "job-marks-results"), w.deps);
    expect(w.seen.map((s) => [s.timeout, s.killSignal])).toEqual([[480000, "SIGKILL"], [480000, "SIGKILL"], [480000, "SIGKILL"]]);
    const marks = w.seen.map((s) => s.mark);
    expect(new Set(marks).size).toBe(3);
    for (const mark of marks) expect(mark).toMatch(/^[0-9a-f-]{36}$/);
    // What a sample started is looked for by that sample's mark, while its change is still there.
    expect(w.swept.map((s) => s.mark)).toEqual(marks);
    expect(w.swept.map((s) => s.a)).toEqual(w.seen.map((s) => s.a));
  });

  it("says in the log which sample is which, what each came to, and at the end which were as expected", () => {
    const app = repo("job-said");
    const list = listOf(THREE[0], THREE[1], { ...THREE[2], expect: "green" });
    const w = world(app, (id) => ({ red: id === "K2" ? 0 : 2 }));
    const { ok } = runJob(list, jobOfThree(list), app, path.join(tmp, "job-said-results"), w.deps);
    expect(ok).toBe(false);
    expect(w.said).toEqual([
      "::group::K1 (1 of 3)",
      "changed: src/a.ts",
      "K1: red, 2 red of 2 that ran (red was expected)",
      "::endgroup::",
      "::group::K2 (2 of 3)",
      "changed: src/a.ts",
      "K2: green, 0 red of 2 that ran (red was expected)",
      "::endgroup::",
      "::group::K3 (3 of 3)",
      "changed: src/a.ts",
      "K3: red, 2 red of 2 that ran (green was expected)",
      "::endgroup::",
      "",
      "as expected: K1",
      "NOT as expected: K2",
      "NOT as expected: K3",
    ]);
  });

  it("takes nothing from the others when one is cut off at its eight minutes: that one has no result, the next goes on", () => {
    const app = repo("job-cut");
    const results = path.join(tmp, "job-cut-results");
    const list = listOf(...THREE);
    const w = world(app, (id) => (id === "K2" ? { status: null, error: { code: "ETIMEDOUT" } } : { red: 2 }));
    const { rows, ok } = runJob(list, jobOfThree(list), app, results, w.deps);
    expect(ok).toBe(false);
    expect(rows.map((row) => [row.id, row.result?.cut === true, row.result?.outcome])).toEqual([["K1", false, "red"], ["K2", true, "none"], ["K3", false, "red"]]);
    expect(w.seen.map((s) => s.id)).toEqual(["K1", "K2", "K3"]);
    expect(w.seen[2]).toMatchObject({ a: A_TS.replace("one + two", "one - two"), left: [] });
    expect(w.said).toContain("K2: cut off after 480 s, no result (red was expected)");
    expect(w.said.slice(-3)).toEqual(["as expected: K1", "NOT as expected: K2", "as expected: K3"]);
    // The table reads it as a sample with no result, whatever a report of it may have held.
    expect(readResult(fs.readFileSync(path.join(results, "K2.json"), "utf8"), "K2")).toMatchObject({ outcome: "cut", ran: 0, red: 0 });
    const read = (id: string) => fs.readFileSync(path.join(results, `${id}.json`), "utf8");
    const { text, whole } = table(list, [], read);
    expect(whole).toBe(false);
    expect(text).toContain("| `K2` | — | no result (cut off at its 8 min) | — |");
  });

  it("runs no sample after one that left the checkout other than it was: those have no result", () => {
    const app = repo("job-stopped");
    const results = path.join(tmp, "job-stopped-results");
    const list = listOf(...THREE);
    // The cases of K1 write into a file of the commit, which no change of a sample takes back.
    const w = world(app, (id) => {
      if (id === "K1") fs.writeFileSync(path.join(app, "src/b.ts"), "export const twice = [2, 2];\n");
      return { red: 2 };
    });
    const { rows, ok } = runJob(list, jobOfThree(list), app, results, w.deps);
    expect(ok).toBe(false);
    expect(w.seen.map((s) => s.id)).toEqual(["K1"]);
    expect(fs.readdirSync(results)).toEqual(["K1.json"]);
    expect(rows.map((row) => [row.id, Boolean(row.result), row.why])).toEqual([
      ["K1", true, undefined],
      ["K2", false, "not run: the checkout was not what it was after K1"],
      ["K3", false, "not run: the checkout was not what it was after K1"],
    ]);
    expect(w.said).toContain("The checkout is not what it was after K1, so no sample after it is run in this job:");
    expect(w.said.some((line) => line.includes("src/b.ts"))).toBe(true);
    expect(w.said.slice(-3)).toEqual(["as expected: K1", "NOT as expected: K2 (not run: the checkout was not what it was after K1)", "NOT as expected: K3 (not run: the checkout was not what it was after K1)"]);
    // K1's own result stands: it was written when its cases were over.
    expect(readResult(fs.readFileSync(path.join(results, "K1.json"), "utf8"), "K1")?.outcome).toBe("red");
  });

  it("goes on with the next when a sample's change does not fit, and gives a job of one sample no limit of its own", () => {
    const app = repo("job-no-fit");
    const list = listOf(THREE[0], short("K2", "three = 3", "three = 4"), THREE[2]);
    const w = world(app);
    // What stands for Playwright is asked for K1 and K3 only: it counts its calls.
    const ran: string[] = [];
    const start = (_args: string[], options: Options) => {
      ran.push(fs.readFileSync(path.join(app, "src/a.ts"), "utf8"));
      fs.writeFileSync(reportAt(options), reportOf(2));
      return { status: 1 };
    };
    const { rows } = runJob(list, jobOfThree(list), app, path.join(tmp, "job-no-fit-results"), { ...w.deps, start });
    expect(rows.map((row) => [row.id, Boolean(row.result), row.why])).toEqual([
      ["K1", true, undefined],
      ["K2", false, "K2, edit 1: the text to find is in src/a.ts 0 times, not once"],
      ["K3", true, undefined],
    ]);
    expect(ran).toEqual([A_TS.replace("one = 1", "one = 3"), A_TS.replace("one + two", "one - two")]);
    // A sample alone in its job is held by the job's own 15 minutes, as it was.
    const alone = listOf(sample({ id: "W1" }));
    const limits: (number | undefined)[] = [];
    runJob(alone, jobsOf(alone)[0], repo("job-alone"), path.join(tmp, "job-alone-results"), {
      ...w.deps,
      start: (_args: string[], options: Options) => {
        limits.push(options.timeout);
        fs.writeFileSync(reportAt(options), reportOf(1));
        return { status: 1 };
      },
    });
    expect(limits).toEqual([undefined]);
  });

  it("takes a change back byte for byte, whatever the file's line ends and last line are", () => {
    const app = checkout("undo-bytes");
    const bytes = Buffer.from("\ufeffconst one = 1;\r\nconst two = 2;\r\nexport const sum = one + two;", "utf8");
    fs.writeFileSync(path.join(app, "src/a.ts"), bytes);
    const s = listOf(sample({ edits: [{ file: "src/a.ts", find: "one + two", replace: "one - two" }, { file: "src/b.ts", find: "[1, 1]", replace: "[]" }] })).samples[0];
    const made = change(s, app);
    expect(made.changed).toEqual(["src/a.ts", "src/b.ts"]);
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toContain("one - two");
    expect(fs.readFileSync(path.join(app, "src/b.ts"), "utf8")).toBe("export const twice = [];\n");
    made.undo();
    expect(fs.readFileSync(path.join(app, "src/a.ts")).equals(bytes)).toBe(true);
    expect(fs.readFileSync(path.join(app, "src/b.ts"), "utf8")).toBe(B_TS);
  });

  it("writes of a sample cut off at its limit that it was cut off, and takes no count from what it left", () => {
    const file = path.join(tmp, "result-cut", "S1.json");
    const report = path.join(tmp, "result-cut", "reports", "S1.json");
    const limits: unknown[] = [];
    const result = run(
      listOf(sample()).samples[0],
      checkout("run-cut"),
      file,
      (_args: string[], options: Options) => {
        limits.push([options.timeout, options.killSignal, options.env.KE_BROKEN_SAMPLE]);
        fs.writeFileSync(reportAt(options), reportOf(0, 30));
        return { status: null, error: { code: "ETIMEDOUT" } };
      },
      { seconds: 480, report, env: { KE_BROKEN_SAMPLE: "a-mark" } },
    );
    expect(limits).toEqual([[480000, "SIGKILL", "a-mark"]]);
    expect(result).toMatchObject({ id: "S1", code: -1, cut: true, ran: 0, red: 0, outcome: "none" });
    expect(fs.existsSync(report)).toBe(true);
    // With no limit asked for nothing is cut off, and the result has no such word.
    const free = run(listOf(sample()).samples[0], checkout("run-free"), path.join(tmp, "result-free", "S1.json"), (_args: string[], options: Options) => {
      expect(options.timeout).toBeUndefined();
      fs.writeFileSync(reportAt(options), reportOf(1, 30));
      return { status: 1 };
    });
    expect(free).not.toHaveProperty("cut");
    expect(free).toMatchObject({ ran: 30, red: 1, outcome: "red" });
  });

  it("makes the checkout what it was: what a build and the cases left is taken away, the packages stay", () => {
    const app = repo("tidy");
    const before = statusOf(app, git);
    expect(before).toContain("!! node_modules/");
    fs.mkdirSync(path.join(app, "dist/assets"), { recursive: true });
    fs.writeFileSync(path.join(app, "dist/assets/app.js"), "built");
    fs.mkdirSync(path.join(app, "test-results/a"), { recursive: true });
    fs.writeFileSync(path.join(app, "test-results/a/trace.zip"), "");
    fs.writeFileSync(path.join(app, "src/new file.ts"), "");
    expect(tidy(app, before, git)).toEqual([]);
    expect(["dist", "test-results", "src/new file.ts"].filter((f) => fs.existsSync(path.join(app, f)))).toEqual([]);
    expect(fs.existsSync(path.join(app, "node_modules/x/index.js"))).toBe(true);
    expect(statusOf(app, git)).toEqual(before);
  });

  it("says what still differs when a file of the commit was changed or is gone: it puts none right", () => {
    const app = repo("tidy-differs");
    const before = statusOf(app, git);
    fs.writeFileSync(path.join(app, "src/a.ts"), "export const sum = 0;\n");
    fs.rmSync(path.join(app, "src/b.ts"));
    const off = tidy(app, before, git);
    expect(off.filter((entry: string) => entry.includes("src/a.ts")).length).toBeGreaterThan(0);
    expect(off.filter((entry: string) => entry.includes("src/b.ts")).length).toBeGreaterThan(0);
    expect(fs.readFileSync(path.join(app, "src/a.ts"), "utf8")).toBe("export const sum = 0;\n");
    // And when git cannot say, that is said: nothing is taken for unchanged.
    expect(() => statusOf(path.join(tmp, "no-such-checkout"), git)).toThrow(/^git did not say how the checkout stands: /);
  });
});

describe("what a sample started and left behind (web#722)", () => {
  /** A folder as Linux keeps one of its processes: a process by its number, with its environment in a file. */
  const procOf = (name: string, processes: Record<string, string[] | null>) => {
    const proc = path.join(tmp, name);
    for (const [pid, env] of Object.entries(processes)) {
      fs.mkdirSync(path.join(proc, pid), { recursive: true });
      if (env) fs.writeFileSync(path.join(proc, pid, "environ"), env.join("\0") + "\0");
    }
    return proc;
  };

  it("is found by the mark in its environment, whole: no other mark, no other word that ends so", () => {
    const proc = procOf("proc-marked", {
      "123": ["PATH=/usr/bin", `${SAMPLE_MARK}=m1`, "CI=true"],
      "124": [`${SAMPLE_MARK}=m2`],
      "125": [`${SAMPLE_MARK}=m1x`, `X${SAMPLE_MARK}=m1`, `NOTE=${SAMPLE_MARK}=m1`],
      "126": null,
      "127": [`${SAMPLE_MARK}=m1`],
      self: [`${SAMPLE_MARK}=m1`],
      [String(process.pid)]: [`${SAMPLE_MARK}=m1`],
    });
    expect(marked("m1", proc).sort()).toEqual([123, 127]);
    expect(marked("m2", proc)).toEqual([124]);
    expect(marked("m3", proc)).toEqual([]);
    // A machine with no such folder (a Mac) finds none, and says nothing.
    expect(marked("m1", path.join(tmp, "no-proc"))).toEqual([]);
  });

  it("is asked to end, and after a moment not asked: until none is left", () => {
    const signals: [number, string][] = [];
    const pauses: number[] = [];
    const proc = procOf("proc-sweep", { "200": [`${SAMPLE_MARK}=m1`], "201": [`${SAMPLE_MARK}=m1`], "202": [`${SAMPLE_MARK}=other`] });
    // 200 ends when it is asked; 201 only when it is not asked.
    const kill = (pid: number, signal: string) => {
      signals.push([pid, signal]);
      if (pid === 200 || signal === "SIGKILL") fs.rmSync(path.join(proc, String(pid)), { recursive: true });
    };
    expect(sweep("m1", { proc, kill, pause: (ms: number) => void pauses.push(ms) })).toEqual({ found: 2, left: 0 });
    expect(signals.sort()).toEqual([[200, "SIGTERM"], [201, "SIGKILL"], [201, "SIGTERM"]]);
    expect(pauses).toEqual([1500, 300]);
    expect(fs.existsSync(path.join(proc, "202"))).toBe(true);
  });

  it("stops nothing and waits for nothing when a sample left nothing, and says how many would not stop", () => {
    const pauses: number[] = [];
    const none = procOf("proc-none", { "300": [`${SAMPLE_MARK}=other`] });
    expect(sweep("m1", { proc: none, kill: () => expect.unreachable(), pause: (ms: number) => void pauses.push(ms) })).toEqual({ found: 0, left: 0 });
    expect(pauses).toEqual([]);
    const stuck = procOf("proc-stuck", { "400": [`${SAMPLE_MARK}=m1`] });
    const signals: string[] = [];
    // One that is gone by the time it is asked throws, as the system does: that is not a fault.
    expect(sweep("m1", { proc: stuck, kill: (_pid: number, signal: string) => (signals.push(signal), expect.fail("ESRCH")), pause: () => {} })).toEqual({ found: 1, left: 1 });
    expect(signals).toEqual(["SIGTERM", ...Array.from({ length: 10 }, () => "SIGKILL")]);
  });

  // The real thing, where there is one: a machine of GitHub's is Linux, and so is the `check` job that runs this file.
  it.skipIf(process.platform !== "linux")("stops, on Linux, a process a sample started and the one that process started, in a group of its own", async () => {
    const mark = `test-${process.pid}-${Date.now()}`;
    const idle = "setInterval(() => {}, 1000)";
    const parent = `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(idle)}], { detached: true, stdio: "ignore" }).unref(); ${idle}`;
    const child = spawn(process.execPath, ["-e", parent], { detached: true, stdio: "ignore", env: { ...process.env, [SAMPLE_MARK]: mark } });
    child.unref();
    try {
      for (let tries = 0; tries < 100 && marked(mark).length < 2; tries++) await new Promise((done) => setTimeout(done, 100));
      const found = marked(mark);
      expect(found).toHaveLength(2);
      expect(found).toContain(child.pid);
      expect(sweep(mark)).toEqual({ found: 2, left: 0 });
      expect(marked(mark)).toEqual([]);
    } finally {
      for (const pid of marked(mark)) process.kill(pid, "SIGKILL");
    }
  });
});

describe("the list of PR #548, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-548.json"));

  it("has its 24 places, each one change, each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id.split("-")[0])).toEqual(Array.from({ length: 24 }, (_, i) => `L${i + 1}`));
    for (const s of samples) {
      expect(s.edits).toHaveLength(1);
      expect(s.expect).toBe("red");
      expect(s.note).not.toBe("");
    }
  });

  it("runs the cases of the list of your keys for 18 of them, those of the rows of signed-in devices for L3 and L4, those of a key's making for L21; and one of each file for the last three", () => {
    const of = (s: { id: string; specs: string[] }) => [s.id.split("-")[0], s.specs.join()];
    const rows = ["L3", "L4"];
    expect(samples.slice(0, 20).map(of)).toEqual(Array.from({ length: 20 }, (_, i) => [`L${i + 1}`, rows.includes(`L${i + 1}`) ? "e2e/web-434-rows.spec.ts" : "e2e/web-434-list.spec.ts"]));
    expect(samples[20].specs).toEqual(["e2e/web-434.spec.ts"]);
    // And one for each of the three files where a notice that was said and went by itself is seen only by a look at once (web#878).
    expect(samples.slice(21).map((s: { specs: string[] }) => s.specs.join())).toEqual(["e2e/web-434-list.spec.ts", "e2e/web-434-rows.spec.ts", "e2e/web-434.spec.ts"]);
  });

  it("breaks the rows of signed-in devices in L3 and L4, where the list of devices that a key told of its change was", () => {
    // That list went with the rows (the word a key sent it, `changed`, with it): nothing is left there to break.
    expect(read("src/components/KeysList.tsx")).not.toContain("changed?.()");
    for (const s of samples.slice(2, 4)) {
      expect(s.edits[0].file).toBe("src/components/DeviceRows.tsx");
      expect(s.edits[0].find).toContain("list.poll();");
      expect(s.edits[0].replace).not.toContain("list.poll();");
    }
  });
});

describe("the list of web#574, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-574.json"));
  const ids = samples.map((s: { id: string }) => s.id);

  it("has its 62 places, each one change, each expected red, each with a word of what is broken", () => {
    expect(samples).toHaveLength(62);
    expect(ids.filter((id: string) => id.startsWith("K"))).toHaveLength(38);
    expect(ids.filter((id: string) => id.startsWith("R"))).toHaveLength(19);
    expect(ids.filter((id: string) => /^P[1-5]$/.test(id))).toEqual(["P1", "P2", "P3", "P4", "P5"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
  });

  it("fits the code that is here: every text to change is in its file exactly once, and the change is one", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
    }
  });

  it("runs, for the time limit made longer (K1), one case of the keys and one of the rows, not the two files whole", () => {
    const k1 = samples.find((s: { id: string }) => s.id === "K1-limit-fifteen");
    expect(k1.specs).toEqual(["e2e/web-574-keys.spec.ts", "e2e/web-574-rows.spec.ts"]);
    const named = new RegExp(k1.grep);
    for (const spec of k1.specs) {
      const titles = [...read(spec).matchAll(/^\s*test\("((?:[^"\\]|\\.)*)"/gm)].map((m) => m[1]).filter((title) => named.test(title));
      expect(titles, spec).toHaveLength(1);
    }
    for (const s of samples) if (s !== k1) expect(s.grep, s.id).toBeUndefined();
  });

  it("runs the cases written for it: those of the keys for K, of the rows for R, and the cases of the list of your keys where one of those was changed", () => {
    for (const s of samples) {
      const first = s.id[0] === "K" ? "e2e/web-574-keys.spec.ts" : s.id[0] === "R" ? "e2e/web-574-rows.spec.ts" : s.id === "P4" ? "e2e/web-434-list.spec.ts" : "e2e/web-574-page.spec.ts";
      expect(s.specs[0], s.id).toBe(first);
      for (const spec of s.specs) expect(["e2e/web-574-keys.spec.ts", "e2e/web-574-rows.spec.ts", "e2e/web-574-page.spec.ts", "e2e/web-434-list.spec.ts"], s.id).toContain(spec);
    }
  });
});

describe("the list of web#583, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-583.json"));

  it("has its 8 places: the time limit shorter and longer, and the five places that had no case (one of them twice), each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["E1-limit-nine-and-a-half", "E2-limit-fifteen", "B1a-record-reread-no-limit", "B1b-line-reread-no-limit", "B2-record-left-read-lines-not-shown", "B3-stale-all-done-en-word", "B4-revoked-row-stays-open", "B5-made-read-list-not-used"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
  });

  it("fits the code that is here: every text to change is in its file exactly once, and the change is one", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
    }
  });

  it("runs, for each place, the cases named for it and no file whole: one case in each file it names", () => {
    for (const s of samples) {
      const named = new RegExp(s.grep);
      for (const spec of s.specs) {
        const titles = [...read(spec).matchAll(/^\s*test\("((?:[^"\\]|\\.)*)"/gm)].map((m) => m[1]).filter((title) => named.test(title));
        expect(titles, `${s.id} ${spec}`).toHaveLength(1);
      }
    }
  });

  it("breaks the time limit as the list of web#574 does for the longer one, and names the same two cases", () => {
    const k1 = readList(read("dev/e2e-broken/web-574.json")).samples.find((s: { id: string }) => s.id === "K1-limit-fifteen");
    const longer = samples.find((s: { id: string }) => s.id === "E2-limit-fifteen");
    expect(longer.edits).toEqual(k1.edits);
    expect([longer.specs, longer.grep]).toEqual([k1.specs, k1.grep]);
  });
});

describe("the list of web#577, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-577.json"));

  it("has its 6 places (F7 from web#591; F4 is gone since web#596), each one change in the keys block, each expected red, each with a word of what is broken", () => {
    // F4 broke the rule of what the core's own refusal is (a 5xx taken as one). Since web#596 the two cards that make a
    // key say the core's sentence for a 4xx alone and read the list for everything else, so no case here can notice
    // it. It is not kept as a sample that stays green: the rule is held by A1 of web#585, and the list says so.
    expect(samples.map((s: { id: string }) => s.id.slice(0, 2))).toEqual(["F1", "F2", "F3", "F5", "F6", "F7"]);
    expect(JSON.parse(read("dev/e2e-broken/web-577.json")).about).toContain("F4 已删，见 web-585 A1");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toBe("src/components/KeysBlock.tsx");
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
  });

  it("fits the code that is here, and runs the four cases written for it: two cards, two languages", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.specs, s.id).toEqual(["e2e/web-434.spec.ts"]);
      // The titles of those four are made in two loops: the words they share stand in the file once.
      expect(read("e2e/web-434.spec.ts").split(s.grep), s.id).toHaveLength(2);
    }
  });
});

describe("the list of web#596, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-596.json"));

  it("has its 4 places, one for each card that makes a key, one for an answer without the key's text and one for such an answer that leaves out the word of a kept copy, each one change in the keys block, each expected red, each with a word of what is broken", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["G1-new-key-no-answer-list-not-read", "G2-swap-no-answer-list-not-read", "G3-answer-without-text-said-made", "G4-word-left-out-said-made"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toBe("src/components/KeysBlock.tsx");
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
  });

  it("fits the code that is here, and runs the cases written for its card, which are there", () => {
    const spec = read("e2e/web-585.spec.ts");
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.specs, s.id).toEqual(["e2e/web-585.spec.ts"]);
      expect(new RegExp(s.grep).test(spec), s.id).toBe(true);
    }
  });

  it("leaves no word of the two sentences that asked for the button again", () => {
    for (const file of ["src/i18n/zh.ts", "src/i18n/en.ts", "src/components/KeysBlock.tsx"]) {
      expect(read(file), file).not.toContain("keys.new.failed");
      expect(read(file), file).not.toContain("keys.swap.failed");
    }
  });
});

describe("the list of web#604, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-604.json"));

  it("has its 4 places: another account's credential taken over without the page loaded again, the sentence not said, the sentence said again, the sentence said at every load for five seconds (web#878); each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["S1-other-account-not-loaded-again", "S2-switched-not-said", "S3-said-every-time", "S4-said-at-every-load-for-five-seconds"]);
    // A page that hears of another account is loaded again in two places, each enough alone (what its storage says,
    // and who the core says it is): S1 breaks both. The others are one change each.
    expect(samples.map((s: { edits: unknown[] }) => s.edits.length)).toEqual([2, 1, 1, 1]);
    for (const s of samples) {
      for (const e of s.edits) expect(["src/session.ts", "src/App.tsx"], s.id).toContain(e.file);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
  });

  it("fits the code that is here, and runs the one file where nothing is answered in the core's place and the service worker is not blocked", () => {
    for (const s of samples) {
      for (const { file, find, replace } of s.edits) {
        expect(read(file).split(find), s.id).toHaveLength(2);
        expect(replace, s.id).not.toBe(find);
      }
      expect(s.specs, s.id).toEqual(["e2e/web-604-page.spec.ts"]);
    }
    const spec = read("e2e/web-604-page.spec.ts");
    expect(spec).not.toMatch(/\.route\(|\.fulfill\(|serviceWorkers/);
  });

  it("is a file that WebKit runs too, in the job that has that browser", () => {
    expect(read("playwright.config.ts")).toContain("const WEBKIT_TOO = /\\/web-(574|586|604)-page\\.spec\\.ts$/;");
    expect(read(".github/workflows/ci.yml")).toContain("npx playwright test e2e/web-604-page.spec.ts --project=webkit-phone");
  });
});

describe("the workflow, as its ticket asks", () => {
  const text = read(".github/workflows/e2e-broken.yml");
  /** A job's own lines: from its name to the next job's. */
  const jobOf = (name: string) => {
    const from = text.indexOf(`\n  ${name}:\n`);
    const to = text.slice(from + 1).search(/\n {2}[a-z]+:\n/);
    expect(from).toBeGreaterThan(-1);
    return to < 0 ? text.slice(from) : text.slice(from, from + 1 + to);
  };

  it("is started by hand and by nothing else", () => {
    const on = text.slice(text.indexOf("\non:\n") + 1, text.indexOf("\npermissions:\n"));
    expect(on.split("\n").filter((line) => /^ {2}\S/.test(line))).toEqual(["  workflow_dispatch:"]);
    // The other triggers are not so much as named, in a line or in a comment.
    expect(text).not.toMatch(/pull_request|schedule|cron|workflow_run|\bpush\b/);
  });

  it("reads the code, and only the job of the table may write: one comment on a pull request", () => {
    expect(text).toContain("\npermissions:\n  contents: read\n\njobs:\n");
    expect(text.match(/^ *permissions:$/gm)).toHaveLength(2);
    expect(jobOf("report")).toContain("    permissions:\n      contents: read\n      actions: read\n      pull-requests: write\n    steps:\n");
    expect(text.match(/: write\b/g)).toEqual([": write"]);
  });

  it("names no secret, and gives the run's token to the job of the table alone", () => {
    expect(text).not.toMatch(/secrets\./);
    expect(text.match(/github\.token/g)).toHaveLength(jobOf("report").match(/github\.token/g)?.length ?? 0);
    expect(jobOf("plan") + jobOf("sample")).not.toMatch(/GH_TOKEN|GITHUB_TOKEN|token/);
  });

  it("leaves the run's token in no checkout, and keeps nothing of a broken app for another run", () => {
    expect(text.match(/uses: actions\/checkout@v4\n {8}with:\n(?: {10}(?:ref|path): .*\n)+ {10}persist-credentials: false\n/g)).toHaveLength(text.match(/uses: actions\/checkout@/g)?.length ?? 0);
    expect(jobOf("sample")).not.toMatch(/uses: actions\/cache@|^ +cache: /m);
    expect(jobOf("sample").match(/uses: actions\/cache\/restore@v4/g)).toHaveLength(2);
    // The commit that was broken is checked out where it is run, and nowhere near the table.
    expect(jobOf("report")).not.toContain("inputs.sha }}\n          path:");
  });

  it("puts what was typed into a script's environment, never into its text", () => {
    const scripts = [...text.matchAll(/^ {8}run: (?:\|\n((?: {10}.*\n|\n)+)|(.*)\n)/gm)].map((m) => m[1] ?? m[2]);
    expect(scripts.length).toBeGreaterThan(10);
    for (const script of scripts) expect(script).not.toContain("${{");
  });

  it("gives the step that runs a job's samples the number of the job and nothing more (web#722)", () => {
    const job = jobOf("sample");
    expect(job).toContain('      - name: the cases that are to notice it\n        env:\n          JOB: ${{ matrix.job }}\n        run: node tool/dev/e2e-broken.mjs job plan/list.json "$JOB" app result\n');
    // That step and the one that starts WebKit (which is told the job's image) are the two with an environment of
    // their own, and nothing typed into the run is in the job.
    expect(job.match(/^ {8}env:$/gm)).toHaveLength(2);
    expect(job).not.toMatch(/inputs\.(list|list_ref|list_json|pr|by)\b/);
    // The tool is the workflow's own copy, never the one of the commit that is broken.
    expect(job.match(/node (\S+)/g)).toEqual(["node dev/e2e-machine.mjs;", "node --input-type=module", "node tool/dev/e2e-broken.mjs"]);
    // The browsers are the job's own, from the list (web#949): Chromium's steps when a sample of it runs in
    // Chromium, WebKit's one step when a sample names a project of WebKit. That step says the browser's own name.
    expect(job).toContain("      - if: contains(matrix.browsers, 'chromium')\n        run: npx playwright install --only-shell chromium\n        working-directory: app\n");
    // A job of WebKit's runs in the image the list's job named, and installs nothing (web#956): no step of the
    // job asks for WebKit or for what it needs of the system. A job of Chromium's has no image.
    expect(job).toContain("    runs-on: ubuntu-latest\n");
    expect(job).toContain("    container: ${{ matrix.image }}\n");
    expect(job).not.toMatch(/install[^\n]*webkit|--with-deps/);
    expect(job).toContain("      - name: WebKit, for the samples that name it\n        if: contains(matrix.browsers, 'webkit')\n        timeout-minutes: 3\n        working-directory: app\n        env:\n          IMAGE: ${{ matrix.image }}\n        run: |\n          git config --global --add safe.directory \"$GITHUB_WORKSPACE/app\"\n          echo \"the image of this job: $IMAGE\"\n");
    // What is the runner's own (the fonts put there with sudo, the browser kept between runs) is Chromium's alone.
    expect(job).toContain("      - if: contains(matrix.browsers, 'chromium')\n        name: Chinese fonts\n");
    expect(job).toContain("console.log(`the samples that name WebKit run in: ${b.browserType().name()} ${b.version()}`)");
    expect(job.match(/contains\(matrix\.browsers, 'chromium'\)/g)).toHaveLength(6);
    expect(job.match(/contains\(matrix\.browsers, 'webkit'\)/g)).toHaveLength(1);
    // Every sample's result, one file each, whatever became of the job.
    expect(job).toContain("      - if: always()\n        uses: actions/upload-artifact@v4\n        with:\n          name: broken-result-${{ matrix.job }}\n          path: result\n");
  });

  it("stops nobody's run: no run of it is cancelled for another", () => {
    expect(text).not.toContain("concurrency");
    expect(text).not.toContain("cancel-in-progress");
  });
});

describe("the list of web#575 and web#579, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-575.json"));

  it("has its 8 places: seven sentences in English put back as they were, and \"Close\" reading the list; each expected red, each with a word of what is broken", () => {
    expect(samples.map((s: { id: string }) => s.id.slice(0, 2))).toEqual(["W1", "W2", "W3", "W4", "W5", "W6", "W7", "C1"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toBe(s.id.startsWith("W") ? "src/i18n/en.ts" : "src/components/KeysList.tsx");
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
  });

  it("fits the code that is here, and names cases that are in the file it runs", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.specs, s.id).toHaveLength(1);
      // The words stand in a title in the file as it is written there (a quote in a title has a backslash before it).
      expect(read(s.specs[0]).includes(s.grep!.replaceAll('"', '\\"')), s.id).toBe(true);
    }
  });
});

describe("the list of web#587, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-587.json"));

  it("has its 2 places: the line of a key copied once left in the card of a key that is lost, and a line's red notice not said whole; each one change, each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["H1-lost-key-keeps-once-line", "H2-line-notice-not-whole"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-574-keys.spec.ts"]);
    }
  });

  it("fits the code that is here, and names for each place one case of the file it runs, written once for the two languages", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      const named = read(s.specs[0]).split("\n").filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(`.*, in \$\{lang\}: /);
    }
  });
});

describe("the list of web#585, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-585.json"));

  it("has its 15 places (the last is web#612's: a line put back when the record is read), each one change, each expected red, each with a word of what is broken and the cases of web-585.spec.ts it runs", () => {
    expect(samples.map((s: { id: string }) => s.id.split("-")[0])).toEqual(Array.from({ length: 15 }, (_, i) => `A${i + 1}`));
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(["src/api.ts", "src/components/KeysList.tsx"], s.id).toContain(s.edits[0].file);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-585.spec.ts"]);
      expect(() => new RegExp(s.grep!), s.id).not.toThrow();
    }
  });

  it("fits the code that is here: every text to change is in its file exactly once, and the change is one", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
    }
  });
});

describe("the list of web#597, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-597.json"));

  it("has its 4 places: the core's own refusal taken as not known for a record cleared, a line cleared, a row revoked and this device's other sign-ins revoked; each one change, each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["C1-record-refused-read-again", "C2-line-refused-read-again", "C3-row-refused-read-first", "C4-own-row-refused-read-first"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
    }
    expect(samples.map((s: { edits: { file: string }[] }) => s.edits[0].file)).toEqual(["src/components/KeysList.tsx", "src/components/KeysList.tsx", "src/components/DeviceRows.tsx", "src/components/DeviceRows.tsx"]);
  });

  it("fits the code that is here: every text to change is in its file exactly once, and the change is one", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
    }
  });

  it("runs, for each place, the one case written for it (in both languages) in the file of that place, and no file whole", () => {
    expect(samples.map((s: { specs: string[] }) => s.specs)).toEqual([["e2e/web-434-list.spec.ts"], ["e2e/web-434-list.spec.ts"], ["e2e/web-434-rows.spec.ts"], ["e2e/web-434-rows.spec.ts"]]);
    for (const s of samples) {
      // The case is written once, for the two languages: its name is in the file once, and it is a case of web#597.
      const named = read(s.specs[0]).split("\n").filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(`.*, in \$\{lang\}: /);
    }
    // No case is named by two of them.
    const greps = samples.map((s: { grep?: string }) => s.grep);
    for (const s of samples) for (const g of greps) if (g !== s.grep) expect(read(s.specs[0]).split("\n").find((line: string) => line.includes(s.grep!)), s.id).not.toContain(g);
  });
});

describe("the list of web#631, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-631.json"));

  it("has its 4 places: a browser's whole line shown in the line Last used, in the record and in the question before revoking, and a long caller not cut; each one change, each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["B1-last-line-whole", "B2-record-whole", "B3-revoke-question-whole", "B4-long-not-cut"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-434-list.spec.ts"]);
    }
    expect(samples.map((s: { edits: { file: string }[] }) => s.edits[0].file)).toEqual(["src/keys.ts", "src/keys.ts", "src/keys.ts", "src/browser-name.ts"]);
  });

  it("fits the code that is here, and names for each place one case of the file it runs, written once for the two languages", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      const named = read(s.specs[0]).split("\n").filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(`.*, in \$\{lang\}: /);
    }
  });

  it("is of the one way a browser is named: a sign-in's device and who came with a key are named by the same lines", () => {
    expect(read("src/pages/SignIn.tsx")).toContain("device_name: deviceNameOf(navigator.userAgent),");
    expect(read("src/pages/SignIn.tsx")).not.toMatch(/Firefox/);
    expect(read("src/browser-name.ts").split("const { browser, os } = browserOf(")).toHaveLength(3);
  });
});

describe("the list of web#630, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-630.json"));

  it("has its 2 places: the sentence that says where this device is revoked not under this device's row, and under every row; each one change, each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["D1-own-row-does-not-say-where", "D2-every-row-says-where"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toBe("src/components/DeviceRows.tsx");
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-434-rows.spec.ts"]);
    }
  });

  it("fits the code that is here, and names for each place one case of the file it runs, written once for the two languages, no case twice", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      const named = read(s.specs[0]).split("\n").filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(`.*, in \$\{lang\}: /);
    }
    expect(samples[0].grep).not.toBe(samples[1].grep);
  });

  it("is of the sentence as it was set, word for word in both languages, the word that leads to Account in it once", () => {
    const zh = read("src/i18n/zh.ts"), en = read("src/i18n/en.ts");
    expect(zh).toContain('  "rows.revoke_where": "要撤掉这台设备，到「账户」里点「退出」。",\n  "rows.revoke_where_link": "账户",\n');
    expect(en).toContain('  "rows.revoke_where": "To revoke this device, sign out under Account.",\n  "rows.revoke_where_link": "Account",\n');
    expect("要撤掉这台设备，到「账户」里点「退出」。".split("账户")).toHaveLength(2);
    expect("To revoke this device, sign out under Account.".split("Account")).toHaveLength(2);
  });
});

describe("the list of web#286, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-286.json"));

  it("has its 23 places: three of the one press, four of the queue's cards, seven of an entry's page, two of how a long queue reads its items, three of the region beside the queue, three of the ways between an item, its entry and another assistant; each one change, each expected red, each with a word of what is broken; and one of a refusal that also says 'queued' for a few seconds, which only a look at once sees (web#878)", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "P1-press-does-nothing", "P2-queued-button-leads-nowhere", "P3-notice-says-restore-not-undo",
      "C1-card-has-a-button", "C2-card-leads-to-the-item", "C3-no-bars-while-the-item-is-read", "C4-idle-line-gone",
      "E1-failed-is-not-told", "E2-not-ready-has-no-sentence", "E3-chat-is-not-the-first-button", "E4-says-chat-where-nobody-can",
      "E5-connect-not-offered", "E6-remove-has-no-undo", "E7-gone-entry-is-an-empty-page",
      "L1-more-than-four-at-once", "L2-reads-cards-not-on-the-screen",
      "R1-panel-is-not-a-region", "R2-focus-does-not-go-in", "R3-focus-does-not-come-back",
      "W1-elsewhere-from-the-item-queues-it", "W2-back-from-the-item-is-the-list", "W3-no-open-this-item-under-the-conversation",
      "N1-refusal-also-says-queued",
    ]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toMatch(/^src\/(components\/Cards\.tsx|pages\/NotesPage\.tsx|pages\/QueueEntryPage\.tsx|pages\/ItemPage\.tsx|queue-card\.ts)$/);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
    }
  });

  it("fits the code that is here, and names for each place one case of web-286.spec.ts, no case twice", () => {
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      // The words go to Playwright as a pattern: a bracket in them would be read as one, and no case would be found
      // (E5 on the first prerun, run 52014363710: "No tests found").
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });

  it("runs in CI: the file is in a step of e2e-today", () => {
    expect(read(".github/workflows/ci.yml")).toContain("        run: npx playwright test e2e/web-286.spec.ts\n");
  });
});

describe("the list of web#650, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-650.json"));

  it("has its 4 places: Deep dive beside Today's list put back as it was, and the undo left without its way back to the item, each for the case of each of the two addresses; each one change, each expected red, each with a word of what is broken", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "D1-own-address-dive-does-not-go-to-the-next",
      "D2-item-address-dive-does-not-move-on",
      "U1-own-address-undo-does-not-come-back",
      "U2-item-address-undo-does-not-come-back",
    ]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toBe("src/pages/ItemPage.tsx");
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
    }
  });

  it("fits the code that is here, and names for each place one case of web-286.spec.ts: each of the two changes once for each of the two cases", () => {
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    const pairs = samples.map((s: { grep?: string; edits: { find: string }[] }) => `${s.edits[0].find}\n${s.grep}`);
    expect(new Set(pairs).size).toBe(samples.length);
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(2);
    expect(new Set(samples.map((s: { edits: { find: string }[] }) => s.edits[0].find)).size).toBe(2);
    // The undo's own samples break only the undo: what they take out is the way back, nothing of the press on Deep dive.
    for (const s of samples.filter((s: { id: string }) => s.id.startsWith("U"))) expect(s.edits[0].find, s.id).toContain("undo.run()");
  });
});

describe("the list of web#656, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-656.json"));

  it("has its 2 places: Deep dive made to read the item once more, and to read its conversation; each one change in the press itself, each expected red, both naming the one case that counts what the press reads", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["R1-dive-reads-the-item-once-more", "R2-dive-reads-the-conversation"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(file, s.id).toBe("src/components/Cards.tsx");
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
  });
});

describe("the list of web#652, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-652.json"));

  it("has its 5 places: the button to another assistant without its picture, on an item that was not read, and wider than a narrow page; the queue said twice at a phone's foot; Close as words at the top left; each one change, each expected red, each naming the one case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "L1-elsewhere-without-its-picture",
      "L2-queued-said-twice-on-a-phone",
      "L3-close-is-words-at-the-top-left",
      "L4-elsewhere-on-an-item-not-read",
      "L5-elsewhere-wider-than-a-narrow-page",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});


describe("the list of web#651, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-651.json"));

  it("has its 9 places: the core told as the dialog opens; not told when the assistant is opened; told again by every press; told of the assistant first shown; a refused telling counted as told; not told when what the assistant attached is followed; a refused preview not said; a late preview shown over the one chosen after it; Copy writing nothing on the clipboard; each one change in the dialog, each expected red, each naming the one case that holds it, the last in the file that names the clipboard", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "G1-told-as-the-dialog-opens",
      "G2-opening-the-assistant-tells-nothing",
      "G3-every-press-tells-again",
      "G4-told-of-the-assistant-first-shown",
      "G5-a-refused-telling-counts-as-told",
      "G6-following-what-was-attached-tells-nothing",
      "G7-a-refused-preview-is-not-said",
      "G8-a-late-preview-is-shown-over-the-one-chosen-after",
      "G9-copy-writes-nothing-on-the-clipboard",
    ]);
    // The case that reads the clipboard has a file of its own (web#714): the last sample runs that one.
    const COPIED = "G9-copy-writes-nothing-on-the-clipboard";
    const at = (id: string) => (id === COPIED ? "e2e/web-286-clipboard.spec.ts" : "e2e/web-286.spec.ts");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(file, s.id).toBe("src/components/DeepDive.tsx");
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual([at(s.id)]);
      const named = read(at(s.id)).split("\n").filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});


describe("the list of web#687, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-687.json"));

  it("has its 6 places: out of the queue before the mark, out of the queue though the mark was refused, a refusal to leave the queue not said, the item not read again after a refusal, an item not in the queue asked out of it, and a refused mark said with the item taken out all the same; each one change, each expected red, each naming the cases that hold it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "Q1-out-of-the-queue-before-the-mark",
      "Q2-out-of-the-queue-though-the-mark-was-refused",
      "Q3-refusal-to-leave-the-queue-not-said",
      "Q4-not-read-again-after-a-refusal",
      "Q5-asked-out-of-the-queue-though-not-in-it",
      "Q6-refused-mark-said-and-out-of-the-queue-all-the-same",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      // The cases are written once for both marks: the words are on one line of the file.
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#688, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-688.json"));

  it("has its 3 places: Close as words at the top left while the item is still being read; the words of the button to another assistant kept on one line; a desk's foot leaving the queue's words out; each one change, each expected red, each naming the one case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "R1-close-is-words-while-the-item-is-read",
      "R2-elsewhere-words-kept-on-one-line",
      "R3-desk-foot-leaves-the-queue-words-out",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#692, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-692.json"));

  it("has its 3 places: the queue said twice on the card over Today; the title beside Close and giving it room; Close beside the title on an entry's page; each one change, each expected red, each naming the one case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "U1-queued-said-twice-on-the-card-over-today",
      "U2-title-gives-close-room",
      "U3-entry-close-beside-the-title",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#710, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-710.json"));

  it("has its 4 places: the queue's words kept from a screen reader two ways, and the head with Close 8 px short of the reading on each of the two pages", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["R1-queue-words-hidden-from-the-screen-reader", "R2-queue-words-not-rendered", "S1-entry-head-short-of-the-reading", "S2-item-head-short-of-the-reading"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#708, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-708.json"));

  it("has its 4 places: the head as wide as the column while the item is read; Close leading to the list while the item is read; the picture after the words; a wide desk's foot leaving the queue's words out", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["C1-head-as-wide-as-the-column-while-the-item-is-read", "C2-close-leads-to-the-list-while-the-item-is-read", "C3-the-picture-after-the-words", "C4-wide-desk-foot-leaves-the-queue-words-out"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#665, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-665.json"));

  it("has its 6 places: the two requests of a marked item's Deep dive put back in their old order, and the mark never taken away; then the mark taken away though the item was not queued, a mark asked away from an item that has none, only \"seen\" taken away, and a refused unmarking not said; each one change in the press itself, each expected red, each naming the one case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "O1-mark-taken-away-before-queued",
      "O2-mark-never-taken-away",
      // web#685: four more ways, each held by a case of its own.
      "O3-mark-taken-away-though-not-queued",
      "O4-unmarked-item-asked-to-lose-a-mark",
      "O5-only-seen-is-taken-away",
      "O6-refused-unmarking-not-said",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(file, s.id).toBe("src/components/Cards.tsx");
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#660, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-660.json"));

  it("has its 5 places: the keyboard not noted on the entry's page, the gone page not able to take it on a phone, a lost card leaving it on body, a page given a keyboard it did not have, and every item read again at a coming back; each one change, each expected red, each naming the case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "H1-entry-page-does-not-note-the-keyboard",
      "H2-gone-page-takes-no-keyboard-on-a-phone",
      "H3-lost-card-leaves-keyboard-on-body",
      "H4-page-given-a-keyboard-it-did-not-have",
      "H5-coming-back-reads-every-item-again",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#706, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-706.json"));

  it("has its 6 places: an entry's page and the queue's list noting the keyboard only when the page is behind something, and an entry's page noting it after it is drawn; and three that were green when broken: an entry's page taking the keyboard wherever it is, the list not forgetting the card it lost, the list noting a card whose entry stays; each one change, each expected red, each naming the case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "W1-entry-page-notes-only-behind-something",
      "W2-list-notes-only-behind-something",
      "W3-entry-page-notes-after-it-is-drawn",
      "W4-entry-page-takes-the-keyboard-wherever-it-is",
      "W5-the-lost-card-is-not-forgotten",
      "W6-the-card-is-noted-while-its-entry-stays",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#705, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-705.json"));

  it("has its 5 places: the title taking the keyboard wherever it is, the gone page a stop of Tab, a frame round it, an entry's page reading its item again, every item read again when the queue changes; each one change, each expected red, each naming the case that holds it (the last two share one)", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "V1-title-takes-the-keyboard-wherever-it-is",
      "V2-gone-page-is-a-stop-of-tab",
      "V3-frame-round-the-gone-page",
      "V5-entry-page-reads-its-item-again",
      "V6-every-item-read-again-when-the-queue-changes",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length - 1);
  });
});

describe("the list of web#684, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-684.json"));

  it("has its 4 places: a turn taken at another address, the keyboard taken from where it was put, a turn dropped after five seconds, and Undo on the item already shown; each one change, each expected red, each naming the case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "M4-turn-taken-at-another-address",
      "N1-keyboard-taken-from-where-it-was-put",
      "N2-turn-dropped-after-five-seconds",
      "N3-undo-on-the-item-already-shown",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#707, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-707.json"));

  it("eleven samples, each one edit of a place that is there once, each a case of the sheet that stays by its own name", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["P1-the-sheet-goes-with-the-entry-and-what-was-written", "P2-the-sheet-that-stays-says-nothing", "P3-the-button-of-a-sheet-that-stayed-can-be-pressed", "P4-a-sheet-that-stayed-still-sends", "P5-the-sheet-stays-with-nothing-written", "P6-words-taken-out-again-still-count-as-written", "P7-the-sheet-says-gone-whether-the-entry-is-or-not", "P8-a-changed-title-does-not-count-as-written", "P9-a-title-changed-back-still-counts", "P10-the-keyboard-moves-while-the-sheet-stays", "P11-a-title-made-what-it-was-forgets-the-words"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#709, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-709.json"));

  it("has its 3 places: the turn spent before the item is there, a ring for somebody who goes about with keys, and the title given the keyboard wherever it is; each one change, each expected red, each naming the case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["X1-turn-spent-before-the-item-is-there", "X2-ring-for-somebody-with-keys", "X3-the-title-given-the-keyboard-wherever-it-is"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#680, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-680.json"));

  it("has its 11 places: a mouse resting that does not keep the notice, the mouse leaving or the keyboard leaving letting go of it while the other is still there, and a notice never let go of; and three of the column drawn anew under the mouse: a place taken away that never lets go, a new place under the mouse that does not count, where the mouse lay not kept; and four that were green when broken: a notice with nothing to press kept too, the button let go letting go of the notice, a notice taking another's place not kept, a mouse that never moved counting; each one change, each expected red, each naming the case that holds it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["Y1-mouse-resting-does-not-keep-it", "Y2-mouse-leaving-lets-go-with-the-keyboard-in-it", "Y3-keyboard-leaving-lets-go-with-the-mouse-on-it", "Y4-never-let-go-after-the-mouse-left", "Y5-a-place-taken-from-under-the-mouse-never-lets-go", "Y6-the-new-place-is-not-under-the-mouse", "Y7-where-the-mouse-lay-is-not-kept", "Y8-a-notice-with-nothing-to-press-is-kept-too", "Y9-letting-go-of-the-button-lets-go-of-the-notice", "Y10-a-notice-that-takes-anothers-place-is-not-kept", "Y11-a-mouse-that-never-moved-counts-as-on-it"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#715, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-715.json"));

  it("has its 9 places: the middle button telling nothing on the two ways out; any button telling; one telling for one opening; a refusal said at once over Copied.; a late refusal waiting again; and three that were green when broken: no second look after the wait, a refusal waiting though Copy was never pressed, a telling taken shown late", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["M1-middle-button-on-open-tells-nothing", "M2-middle-button-on-the-attached-address-tells-nothing", "M3-any-button-of-the-mouse-tells", "M4-one-telling-for-one-opening", "M6-a-refusal-is-said-at-once-over-copied", "M7-a-late-refusal-waits-again", "M8-no-second-look-after-the-wait", "M9-a-refusal-waits-though-copy-was-never-pressed", "M10-a-telling-taken-is-shown-late"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#717, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-717.json"));

  it("has its 3 places: no button for seen, and none for not interested, on an item that carries that mark in the queue; the mark carried already not put again", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["B1-no-seen-button-on-an-item-marked-seen-in-queue", "B2-no-not-interested-button-on-an-item-so-marked-in-queue", "B3-the-mark-carried-already-is-not-put-again"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#717-leave, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-717-leave.json"));

  it("sixteen samples, each one edit of a place that is there once, each a case of the way back by its own name", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["L1-asked-out-of-the-queue-while-the-sentence-stands", "L2-undo-does-not-keep-the-item-in-the-queue", "L3-nothing-sent-when-the-page-goes-behind-something", "L4-nothing-sent-when-the-page-is-put-away", "L5-sent-by-a-request-that-ends-with-the-page", "L6-the-sentence-stays-though-the-request-is-out", "L7-asked-out-before-the-mark-is-answered", "L8-the-items-page-shows-what-was-read-meanwhile", "L9-the-queues-pages-show-what-was-read-meanwhile", "L10-today-shows-what-was-read-meanwhile", "L11-deep-dive-asks-the-queue-though-the-item-never-left", "L12-the-other-mark-sends-the-item-out-at-once", "L13-a-refused-leaving-stands-over-what-is-read-after", "L14-a-late-refusal-turns-the-column-back", "L15-a-late-refusal-takes-the-keyboard", "L16-beside-the-digest-a-late-refusal-turns-the-column-away"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#735, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-735.json"));

  it("has its 5 places: compared with every assistant told of and not the last, held four ways (Copy, the button, the middle button, the address attached); a refused telling staying the last", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["T1-compared-with-every-one-told-of", "T2-every-one-told-of-by-the-open-button", "T3-every-one-told-of-by-the-middle-button", "T4-every-one-told-of-by-the-attached-address", "T5-a-refused-telling-stays-the-last"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#727, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-727.json"));

  it("has its 14 places, the last four beside the queue (the keyboard left on nothing after a mark, the sentence taking it though the person put it on nothing, the title not given it after all, the title taking it from wherever it is), the three before them beside a daily digest's rows (the turn not kept there, the title not given it after all, the title taking it from wherever it is): the sentence not given the keyboard, on the turn and when the column held it already; the title not given it after all; the title and the sentence taking it from wherever it is; a ring round the sentence; the sentence a stop of Tab", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["F1-the-sentence-is-not-given-the-keyboard", "F2-not-when-the-column-held-the-sentence-already", "F3-the-title-is-not-given-it-after-all", "F4-the-title-takes-it-from-wherever-it-is", "F5-the-sentence-takes-it-from-wherever-it-is", "F6-a-ring-round-the-sentence", "F7-the-sentence-is-a-stop-of-tab", "F8-beside-the-digest-the-turn-is-not-kept", "F9-beside-the-digest-the-title-is-not-given-it-after-all", "F10-beside-the-digest-the-title-takes-it-from-wherever-it-is", "F11-beside-the-queue-the-keyboard-is-left-on-nothing", "F12-beside-the-queue-the-sentence-takes-it-from-nothing", "F13-beside-the-queue-the-title-is-not-given-it-after-all", "F14-beside-the-queue-the-title-takes-it-from-wherever-it-is"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#661, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-661.json"));

  it("thirteen samples, each one edit of a place that is there once, each a case of the page that says an entry is not in the queue by its own name", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["N1-any-note-is-said-to-be-saved-just-now", "N2-a-note-from-before-the-queue-is-said-to-be-saved", "N3-see-the-note-leads-to-the-oldest-note", "N4-open-this-item-though-the-item-is-gone", "N5-notes-asked-for-an-entry-that-is-in-the-queue", "N6-open-this-item-as-full-as-see-the-note", "N7-the-saved-sentence-is-never-said", "N8-no-way-to-the-item-from-the-page", "N9-notes-asked-at-a-coming-back-only", "N10-notes-that-cannot-be-read-are-not-taken-for-none", "N11-the-item-asked-once-more-out-of-the-queue", "N12-the-item-asked-for-an-entry-that-is-in-the-queue", "N13-a-note-of-the-same-millisecond-does-not-count"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#768, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-768.json"));

  it("two samples, each one edit of a place that is there once: Close at the top left again, and a phone's way back sent to the right", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["K1-close-at-the-top-left-again", "K2-the-way-back-of-a-phone-goes-to-the-right"]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#788, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-788.json"));

  it("has its seventeen places, three in the question that Delete asks, three of web#794, two of web#795 and the last of web#817, the sentence's own half for a press on words of the column (the sixth: a pressed button drawn anew as another one keeping the keyboard; the seventh: the title taking the keyboard from any control that went with it; the eighth: the state line's control keeping it when it is drawn anew as the way out of the queue): the keyboard left on nothing beside a list, the path kept to the queue alone, a press on nothing not heard, the title taking it from wherever it is, and beside the queue a button that went leaving the keyboard on nothing", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["C1-beside-a-list-the-keyboard-is-left-on-nothing", "C2-only-beside-the-queue-again", "C3-a-press-on-nothing-is-not-heard", "C4-the-title-takes-it-from-wherever-it-is", "C5-a-button-that-went-leaves-the-keyboard-on-nothing", "C6-a-button-drawn-as-another-keeps-the-keyboard", "C7-the-title-takes-it-from-any-control-that-went", "C8-the-undone-mark-leaves-the-keyboard-on-the-way-out", "C9-the-question-does-not-take-the-keyboard", "C10-the-question-gone-leaves-the-keyboard-on-nothing", "C11-tab-does-not-go-round-the-question", "X1-the-keyboard-going-into-the-column-is-not-heard", "X2-held-in-the-column-counts-as-lost", "X3-the-look-does-not-ask-whether-it-is-on-nothing", "C12-a-press-in-the-column-with-no-keyboard-is-not-caught", "C13-only-a-press-in-the-column-is-caught", "C14-the-sentence-does-not-catch-a-press-on-words"]);
    const spec = read("e2e/column-keyboard.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/column-keyboard.spec.ts"]);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#666, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-666.json"));

  it("has its 4 places: the keyboard left on body after a mark, after Undo, and with the column empty, and a ring drawn round the title; each one change, each expected red, each naming the cases that hold it", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "T1-mark-leaves-keyboard-on-body",
      "T2-undo-leaves-keyboard-on-body",
      "T3-empty-column-leaves-keyboard-on-body",
      "T4-title-drawn-with-a-ring",
    ]);
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
      // The cases are written once for every button and both ways of pressing: the words are on one line of the file.
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
  });
});

describe("the list of web#655, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-655.json"));

  it("has its 6 places: three of the keyboard after an entry's page is closed with its card gone, one of the name of the page of an entry that is not in the queue, two of the queue read again at the front; each one change, each expected red, each with a word of what is broken", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "F1-removed-keyboard-on-body", "F2-gone-closed-keyboard-on-body", "F3-gone-escape-keyboard-on-body",
      "G1-gone-page-has-no-name",
      "B1-list-not-read-again-at-the-front", "B2-entry-not-read-again-at-the-front",
    ]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.edits[0].file, s.id).toMatch(/^src\/(pages\/NotesPage\.tsx|pages\/QueueEntryPage\.tsx|queue-card\.ts)$/);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.specs, s.id).toEqual(["e2e/web-286.spec.ts"]);
    }
  });

  it("fits the code that is here, and names for each place one case of web-286.spec.ts, no case twice", () => {
    const spec = read("e2e/web-286.spec.ts").split("\n");
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
      const named = spec.filter((line: string) => line.includes(s.grep!));
      expect(named, s.id).toHaveLength(1);
      expect(named[0], s.id).toMatch(/^\s*test\(/);
      expect(s.grep, s.id).not.toMatch(/[()[\]{}|*+?^$\\]/);
    }
    expect(new Set(samples.map((s: { grep?: string }) => s.grep)).size).toBe(samples.length);
  });
});

describe("the list of web#586, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-586.json"));

  it("has its 12 places: the four a review added (V), seven of the change itself (W) and one of a sentence said at every load for five seconds (W8, web#878); each one change, each expected red, each with a note that names where it is spoken of", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["V1", "V2", "V3", "V4", "W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).toMatch(s.id === "W8" ? /web#878/ : /^见 internal-qa#228 c\d+( B4)?$/);
      expect(["src/session.ts", "src/App.tsx"], s.id).toContain(s.edits[0].file);
    }
  });

  it("fits the code that is here: every text to change is in its file exactly once, and the change is one", () => {
    for (const s of samples) {
      const { file, find, replace } = s.edits[0];
      expect(read(file).split(find), s.id).toHaveLength(2);
      expect(replace, s.id).not.toBe(find);
    }
  });

  it("runs the cases written for the change, and those of web#574's page where what is said after a reload is broken", () => {
    for (const s of samples) expect(s.specs, s.id).toEqual(s.id === "W7" ? ["e2e/web-574-page.spec.ts", "e2e/web-586-page.spec.ts"] : ["e2e/web-586-page.spec.ts"]);
  });

  it("is run in WebKit too: the file is one of those the project of WebKit takes, and the job of WebKit names it", () => {
    expect(read("playwright.config.ts")).toContain("testMatch: [WEBKIT_ONLY, WEBKIT_TOO, WEBKIT_KEYS, WEBKIT_PHONE_MORE]");
    expect(read(".github/workflows/ci.yml")).toContain("npx playwright test e2e/web-574-page.spec.ts e2e/web-586-page.spec.ts --project=webkit-phone");
  });
});

describe("the list of web#608 that needs a real core, as it is in the repository", () => {
  const FILE = "dev/e2e-broken/web-608-real-core.json";
  const list = readList(read(FILE));

  it("has its two places, both in the stand-in's making of a key, each expected red, both naming the one case that holds the order", () => {
    expect(list.samples.map((s: { id: string }) => s.id)).toEqual(["R1-day-not-looked-at-before-the-hundred", "R2-refusal-at-the-hundred-counted-against-the-day"]);
    for (const s of list.samples) {
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).not.toBe("");
      expect(s.edits.map((e: { file: string }) => e.file), s.id).toEqual(Array(s.edits.length).fill("dev/fake-core.mjs"));
      expect(s.specs, s.id).toEqual(["e2e/real-core.spec.ts"]);
      // The case is there under the name the list asks for, once.
      expect(read("e2e/real-core.spec.ts").split(`test("${s.grep}`), s.id).toHaveLength(2);
    }
  });

  it("fits the code that is here: every text to change is in the stand-in exactly once, one edit after the other", () => {
    // No workflow lays this list on a commit (it cannot run there), so this is what notices a text that has moved.
    expect(faultsAgainst(list, ROOT)).toEqual([]);
  });

  it("says that it does not run in the workflow, and why: the cases it names are skipped where no real core is", () => {
    expect(JSON.parse(read(FILE)).about).toContain("DOES NOT RUN IN .github/workflows/e2e-broken.yml");
    expect(read("e2e/real-core.spec.ts")).toContain('test.skip(!OWN, "needs the operator\'s secret: each case makes accounts of its own");');
    // A run in which no case ran is no red: the tool ends such a sample with 1 whatever the list expected.
    expect(outcomeOf({ stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 2 } }).outcome).toBe("none");
  });
});

// Ticket 909: a pull request that moves code and leaves a list behind is red itself, in `check`, and the next one to
// send that list is not the one who finds out (the phone part of ticket 904 moved a hook to another file, and D7 of
// the list of its first part still named the old one). Only what the pull request broke: a list that did not fit
// before it is an old list's.
describe("what a pull request broke of the lists", () => {
  const LIST = "dev/e2e-broken/a.json";
  const text = (...samples: object[]) => JSON.stringify({ samples });
  const commit = (files: Record<string, string>) => (p: string) => files[p] ?? null;
  const moved = { id: "D7", edits: [{ file: "src/a.ts", find: "one + two", replace: "one - two" }], specs: ["e2e/a.spec.ts"] };
  const A = "const one = 1;\nconst two = 2;\nexport const sum = one + two;\n";

  it("once at the merge base and not at all at the head: red, and it names the list, the sample, which edit and how many times", () => {
    const base = commit({ [LIST]: text(moved), "src/a.ts": A });
    const head = commit({ [LIST]: text(moved), "src/a.ts": "export { sum } from './b';\n", "src/b.ts": A });
    expect(brokenSince([LIST], base, head)).toEqual([`${LIST}, D7, edit 1: the text to find was in src/a.ts once at the merge base, and is in src/a.ts 0 times at the head`]);
  });

  it("once at the merge base and once at the head: nothing, whether the code stayed or the list went with it", () => {
    const base = commit({ [LIST]: text(moved), "src/a.ts": A });
    expect(brokenSince([LIST], base, base)).toEqual([]);
    const went = commit({ [LIST]: text({ ...moved, edits: [{ ...moved.edits[0], file: "src/b.ts" }] }), "src/a.ts": "export { sum } from './b';\n", "src/b.ts": A });
    expect(brokenSince([LIST], base, went)).toEqual([]);
  });

  it("not there at the merge base and not there at the head: nothing, an old list is not this pull request's", () => {
    const stale = commit({ [LIST]: text(moved), "src/a.ts": "export const sum = 3;\n" });
    expect(brokenSince([LIST], stale, stale)).toEqual([]);
    const twice = commit({ [LIST]: text(moved), "src/a.ts": `${A}// one + two\n` });
    expect(brokenSince([LIST], twice, stale)).toEqual([]);
  });

  it("twice at the head, or the file gone: red, with the count or with the file that is not there", () => {
    const base = commit({ [LIST]: text(moved), "src/a.ts": A });
    expect(brokenSince([LIST], base, commit({ [LIST]: text(moved), "src/a.ts": `${A}// one + two\n` }))).toEqual([`${LIST}, D7, edit 1: the text to find was in src/a.ts once at the merge base, and is in src/a.ts 2 times at the head`]);
    expect(brokenSince([LIST], base, commit({ [LIST]: text(moved), "src/b.ts": A }))).toEqual([`${LIST}, D7, edit 1: the text to find was in src/a.ts once at the merge base, and src/a.ts is not a file of the head`]);
  });

  it("the second edit of a sample is counted after the first is made, at both commits, and is named as edit 2", () => {
    const two = { id: "S", edits: [{ file: "src/a.ts", find: "one + two", replace: "one - one" }, { file: "src/a.ts", find: "one - one", replace: "0" }], specs: ["e2e/a.spec.ts"] };
    const base = commit({ [LIST]: text(two), "src/a.ts": A });
    expect(timesOf(readList(text(two)).samples[0], base)).toEqual([1, 1]);
    expect(brokenSince([LIST], base, base)).toEqual([]);
    const head = commit({ [LIST]: text(two), "src/a.ts": `${A}// one - one\n` });
    expect(timesOf(readList(text(two)).samples[0], head)).toEqual([1, 2]);
    expect(brokenSince([LIST], base, head)).toEqual([`${LIST}, S, edit 2: the text to find was in src/a.ts once at the merge base, and is in src/a.ts 2 times at the head`]);
  });

  it("a list, a sample or an edit the merge base does not have is not looked at; a list the head no longer has neither; a list the head can no longer read is said", () => {
    const base = commit({ [LIST]: text(moved), "src/a.ts": A });
    const fresh = { id: "NEW", edits: [{ file: "src/a.ts", find: "not there", replace: "x" }], specs: ["e2e/a.spec.ts"] };
    expect(brokenSince([LIST, "dev/e2e-broken/b.json"], base, commit({ [LIST]: text(moved, fresh), "dev/e2e-broken/b.json": text(fresh), "src/a.ts": A }))).toEqual([]);
    const longer = { ...moved, edits: [...moved.edits, { file: "src/a.ts", find: "not there", replace: "x" }] };
    expect(brokenSince([LIST], base, commit({ [LIST]: text(longer), "src/a.ts": A }))).toEqual([]);
    expect(brokenSince([LIST], base, commit({ "src/a.ts": "" }))).toEqual([]);
    expect(brokenSince([LIST], base, commit({ [LIST]: "{", "src/a.ts": A }))).toEqual([`${LIST}: the list could be read at the merge base and cannot be read at the head`]);
  });

  it("the step of the phone part of ticket 904 again: the hook goes from the page's file to another, the list stays, and D7 of that list is what is named", () => {
    const list = JSON.parse(read("dev/e2e-broken/web-904.json"));
    const d7 = list.samples.find((s: { id: string }) => s.id.startsWith("D7-"));
    const find = d7.edits[0].find;
    // As the list stood before the phone part: D7 looked in the page's file.
    const before = text({ ...d7, edits: [{ ...d7.edits[0], file: "src/pages/DigestDesk.tsx" }] });
    const base = commit({ "dev/e2e-broken/web-904.json": before, "src/pages/DigestDesk.tsx": `function useCame() { return ${find}: 0 }; }\n`, "src/desk.ts": "export {};\n" });
    const head = commit({ "dev/e2e-broken/web-904.json": before, "src/pages/DigestDesk.tsx": "import { useCame } from '../desk';\n", "src/desk.ts": `export function useCame() { return ${find}: 0 }; }\n` });
    expect(brokenSince(["dev/e2e-broken/web-904.json"], base, head)).toEqual([`dev/e2e-broken/web-904.json, ${d7.id}, edit 1: the text to find was in src/pages/DigestDesk.tsx once at the merge base, and is in src/pages/DigestDesk.tsx 0 times at the head`]);
    // And with the one line the phone part then added, D7 looking where the hook now is: nothing.
    expect(brokenSince(["dev/e2e-broken/web-904.json"], base, commit({ "dev/e2e-broken/web-904.json": JSON.stringify({ samples: [d7] }), "src/pages/DigestDesk.tsx": "import { useCame } from '../desk';\n", "src/desk.ts": `export function useCame() { return ${find}: 0 }; }\n` }))).toEqual([]);
    expect(d7.edits[0].file).toBe("src/desk.ts");
  });

  it("is a step of the check job, for pull requests only, between the merge base and the head of the pull request", () => {
    const ci = read(".github/workflows/ci.yml");
    const check = ci.slice(ci.indexOf("\n  check:\n"), ci.indexOf("\n  e2e-install:\n"));
    const NAME = "      - name: the lists of dev/e2e-broken that this pull request broke\n";
    expect(check.split(NAME)).toHaveLength(2);
    const after = check.split(NAME)[1];
    const step = after.slice(0, after.search(/\n      (- |# )/));
    expect(step).toContain("if: github.event_name == 'pull_request'\n");
    expect(step).toContain("BASE: ${{ github.event.pull_request.base.sha }}\n");
    expect(step).toContain("HEAD: ${{ github.event.pull_request.head.sha }}\n");
    expect(step).toContain('node dev/e2e-broken.mjs since "$(git merge-base "$BASE" "$HEAD")" "$HEAD" .');
  });
});
