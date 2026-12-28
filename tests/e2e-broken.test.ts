// web#550: the app broken on purpose, one place at a time, on machines of GitHub's (.github/workflows/e2e-broken.yml).
// What is held here is the tool of that workflow, dev/e2e-broken.mjs, without a browser: how a list is read and laid
// on a checkout, how one change is made, what a run of Playwright is taken to have said, and the table, which is
// made from what the samples' jobs hand over and so takes nothing of it as it came. And of the workflow file itself,
// what its ticket asks of it: started by hand only, one job that may write, no secret.
// The cases themselves run only in that workflow: this file is run by the `check` job of ci.yml (`npm test`).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { MOST, STOP_AT, apply, cell, changeOf, clock, commandOf, faultsAgainst, jobName, outcomeOf, readJobs, readList, readResult, run, table } from "../dev/e2e-broken.mjs";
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

  it("names a sample's job as the workflow does", () => {
    expect(jobName("L1-revoked-not-last")).toBe("broken: L1-revoked-not-last");
    expect(read(".github/workflows/e2e-broken.yml")).toContain(`    name: "${jobName("${{ matrix.id }}")}"\n`);
  });
});

describe("the table of a run", () => {
  const job = (id: string, more: object = {}) => ({ name: jobName(id), created_at: "2026-12-20T13:00:00Z", started_at: "2026-12-20T13:00:07Z", completed_at: "2026-12-20T13:02:30Z", conclusion: "success", runner_group_name: "GitHub Actions", ...more });
  const result = (id: string, red: number, ran = 36) => JSON.stringify({ id, began: "2026-12-20T13:01:00.000Z", ended: "2026-12-20T13:02:05.000Z", code: red ? 1 : 0, ran, red, skipped: 0, outcome: red ? "red" : "green" });
  const rowsOf = (text: string) => text.split("\n").filter((line) => line.startsWith("| `"));

  it("has a row a sample, in the list's order: red or green, the counts, and the times in Sydney", () => {
    const list = listOf(sample({ id: "S1", note: "the sum is a difference" }), sample({ id: "S2", expect: "green" }));
    const results: Record<string, string> = { S1: result("S1", 2), S2: result("S2", 0) };
    const { text, ok } = table(list, [job("S2", { created_at: "2026-12-20T13:00:00Z", started_at: "2026-12-20T13:01:15Z" }), job("S1")], (id: string) => results[id] ?? null, { sha: "ab12".repeat(10), listAt: "dev/e2e-broken/some.json at " + "cd34".repeat(10), run: "https://github.com/o/r/actions/runs/1" });
    expect(ok).toBe(true);
    expect(rowsOf(text)).toEqual([
      "| `S1` | the sum is a difference | **red** | 2 / 36 | 7 s | 12-21 00:00:07 | 12-21 00:01:00 | 12-21 00:02:05 | 2 min 23 s | yes |",
      "| `S2` | — | **green** | 0 / 36 | 1 min 15 s | 12-21 00:01:15 | 12-21 00:01:00 | 12-21 00:02:05 | 1 min 15 s | yes |",
    ]);
    expect(text).toContain(`- The commit that was broken: \`${"ab12".repeat(10)}\`\n`);
    expect(text).toContain(`- The list: \`dev/e2e-broken/some.json at ${"cd34".repeat(10)}\`\n`);
    expect(text).toContain("- The run: https://github.com/o/r/actions/runs/1\n");
    expect(text).toContain("- 2 samples: **1 red, 1 green**, 0 whose cases did not run, 0 with no result. As the list expects: **2 of 2**.\n");
    expect(text).toContain("- How GitHub ended the samples' jobs: 2 success.");
    expect(text).toContain("- In the queue: 1 min 15 s at the longest.\n");
    expect(text).toContain('- All 2 ran on machines of GitHub\'s own (the group "GitHub Actions" in its record of the job): none waited for the one browser of imac.\n');
  });

  it("is not as expected when a break was not noticed, when no case ran, or when a job left nothing", () => {
    const list = listOf(sample({ id: "noticed" }), sample({ id: "missed" }), sample({ id: "no-build" }), sample({ id: "cut-off" }), sample({ id: "never" }));
    const results: Record<string, string> = { noticed: result("noticed", 1), missed: result("missed", 0), "no-build": result("no-build", 0, 0), "cut-off": "{ not a result" };
    const jobs = [job("noticed"), job("missed", { conclusion: "failure" }), job("no-build", { conclusion: "failure" }), job("cut-off", { conclusion: "cancelled", runner_group_name: "somebody's own" })];
    const { text, ok } = table(list, jobs, (id: string) => results[id] ?? null);
    expect(ok).toBe(false);
    expect(rowsOf(text).map((row) => row.split(" | ").filter((_, i) => [0, 2, 3, 9].includes(i)).join(" | "))).toEqual([
      "| `noticed` | **red** | 1 / 36 | yes |",
      "| `missed` | **green** | 0 / 36 | **no**: red was expected |",
      "| `no-build` | **did not run** | 0 / 0 | **no**: red was expected |",
      "| `cut-off` | no result (cancelled) | — | **no**: red was expected |",
      "| `never` | no result (not run) | — | **no**: red was expected |",
    ]);
    expect(text).toContain("- 5 samples: **1 red, 1 green**, 1 whose cases did not run, 2 with no result. As the list expects: **1 of 5**.\n");
    expect(text).toContain("- How GitHub ended the samples' jobs: 1 success, 2 failure, 1 cancelled, 1 not run.");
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
    expect(rowsOf(text)[0].split(" | ")).toHaveLength(10);
    expect(text).not.toContain("@someone");
    expect(cell("x".repeat(500))).toHaveLength(160);
  });

  it("takes what a job's record says of its end and of where the list is as words of its own kind only", () => {
    const { text } = table(listOf(sample()), [job("S1", { conclusion: "cancelled | <b>x</b>", created_at: "yesterday", started_at: 7 })], () => null, { listAt: "dev/x.json at abc | [y](https://example.com) `z`" });
    expect(rowsOf(text)).toEqual(["| `S1` | — | no result (not run) | — | — | — | — | — | — | **no**: red was expected |"]);
    expect(text).toContain("- The list: `dev/x.json at abc  yhttps//example.com z`\n");
  });

  it("writes a time by Sydney's clock, summer and winter", () => {
    expect(clock(new Date("2026-12-20T13:00:07Z"))).toBe("12-21 00:00:07");
    expect(clock(new Date("2026-06-20T13:00:07Z"))).toBe("06-20 23:00:07");
    expect(clock(null)).toBe("—");
  });
});

describe("the list of PR #548, as it is in the repository", () => {
  const { samples } = readList(read("dev/e2e-broken/web-548.json"));

  it("has its 21 places, each one change, each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id.split("-")[0])).toEqual(Array.from({ length: 21 }, (_, i) => `L${i + 1}`));
    for (const s of samples) {
      expect(s.edits).toHaveLength(1);
      expect(s.expect).toBe("red");
      expect(s.note).not.toBe("");
    }
  });

  it("runs the cases of the list of your keys for 18 of them, those of the rows of signed-in devices for L3 and L4, those of a key's making for the last", () => {
    const of = (s: { id: string; specs: string[] }) => [s.id.split("-")[0], s.specs.join()];
    const rows = ["L3", "L4"];
    expect(samples.slice(0, 20).map(of)).toEqual(Array.from({ length: 20 }, (_, i) => [`L${i + 1}`, rows.includes(`L${i + 1}`) ? "e2e/web-434-rows.spec.ts" : "e2e/web-434-list.spec.ts"]));
    expect(samples[20].specs).toEqual(["e2e/web-434.spec.ts"]);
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

  it("has its 59 places, each one change, each expected red, each with a word of what is broken", () => {
    expect(samples).toHaveLength(59);
    expect(ids.filter((id: string) => id.startsWith("K"))).toHaveLength(37);
    expect(ids.filter((id: string) => id.startsWith("R"))).toHaveLength(18);
    expect(ids.filter((id: string) => /^P[1-4]$/.test(id))).toEqual(["P1", "P2", "P3", "P4"]);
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

  it("has its 3 places: another account's credential taken over without the page loaded again, the sentence not said, the sentence said again; each expected red", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["S1-other-account-not-loaded-again", "S2-switched-not-said", "S3-said-every-time"]);
    // A page that hears of another account is loaded again in two places, each enough alone (what its storage says,
    // and who the core says it is): S1 breaks both. The others are one change each.
    expect(samples.map((s: { edits: unknown[] }) => s.edits.length)).toEqual([2, 1, 1]);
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

  it("has its 13 places, each one change, each expected red, each with a word of what is broken and the cases of web-585.spec.ts it runs", () => {
    expect(samples.map((s: { id: string }) => s.id.split("-")[0])).toEqual(Array.from({ length: 13 }, (_, i) => `A${i + 1}`));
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

  it("has its 22 places: three of the one press, four of the queue's cards, seven of an entry's page, two of how a long queue reads its items, three of the region beside the queue, three of the ways between an item, its entry and another assistant; each one change, each expected red, each with a word of what is broken", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual([
      "P1-press-does-nothing", "P2-queued-button-leads-nowhere", "P3-notice-says-restore-not-undo",
      "C1-card-has-a-button", "C2-card-leads-to-the-item", "C3-no-bars-while-the-item-is-read", "C4-idle-line-gone",
      "E1-failed-is-not-told", "E2-not-ready-has-no-sentence", "E3-chat-is-not-the-first-button", "E4-says-chat-where-nobody-can",
      "E5-connect-not-offered", "E6-remove-has-no-undo", "E7-gone-entry-is-an-empty-page",
      "L1-more-than-four-at-once", "L2-reads-cards-not-on-the-screen",
      "R1-panel-is-not-a-region", "R2-focus-does-not-go-in", "R3-focus-does-not-come-back",
      "W1-elsewhere-from-the-item-queues-it", "W2-back-from-the-item-is-the-list", "W3-no-open-this-item-under-the-conversation",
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

  it("ten samples, each one edit of a place that is there once, each a case of the sheet that stays by its own name", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["P1-the-sheet-goes-with-the-entry-and-what-was-written", "P2-the-sheet-that-stays-says-nothing", "P3-the-button-of-a-sheet-that-stayed-can-be-pressed", "P4-a-sheet-that-stayed-still-sends", "P5-the-sheet-stays-with-nothing-written", "P6-words-taken-out-again-still-count-as-written", "P7-the-sheet-says-gone-whether-the-entry-is-or-not", "P8-a-changed-title-does-not-count-as-written", "P9-a-title-changed-back-still-counts", "P10-the-keyboard-moves-while-the-sheet-stays"]);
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

  it("has its 10 places, the last three beside a daily digest's rows (the turn not kept there, the title not given it after all, the title taking it from wherever it is): the sentence not given the keyboard, on the turn and when the column held it already; the title not given it after all; the title and the sentence taking it from wherever it is; a ring round the sentence; the sentence a stop of Tab", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["F1-the-sentence-is-not-given-the-keyboard", "F2-not-when-the-column-held-the-sentence-already", "F3-the-title-is-not-given-it-after-all", "F4-the-title-takes-it-from-wherever-it-is", "F5-the-sentence-takes-it-from-wherever-it-is", "F6-a-ring-round-the-sentence", "F7-the-sentence-is-a-stop-of-tab", "F8-beside-the-digest-the-turn-is-not-kept", "F9-beside-the-digest-the-title-is-not-given-it-after-all", "F10-beside-the-digest-the-title-takes-it-from-wherever-it-is"]);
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

  it("has its 11 places: the four a review added (V) and seven of the change itself (W); each one change, each expected red, each with a note that names where it is spoken of", () => {
    expect(samples.map((s: { id: string }) => s.id)).toEqual(["V1", "V2", "V3", "V4", "W1", "W2", "W3", "W4", "W5", "W6", "W7"]);
    for (const s of samples) {
      expect(s.edits, s.id).toHaveLength(1);
      expect(s.expect, s.id).toBe("red");
      expect(s.note, s.id).toMatch(/^见 internal-qa#228 c\d+( B4)?$/);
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
    expect(read("playwright.config.ts")).toContain("testMatch: [WEBKIT_ONLY, WEBKIT_TOO]");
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
