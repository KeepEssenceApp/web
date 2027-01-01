// web#722: the browser cases of one commit on machines of GitHub's (.github/workflows/e2e-commit.yml), and what its
// jobs call (dev/e2e-commit.mjs). What is held here: what a run may be given, that a plan is of the files asked for,
// the table of a run, and what the workflow may do. The cases themselves are not run here.
// web#336: a run may be given how many times each case is run (`repeat_each`). Held here as well: what that may be,
// that a run without it is command for command the run it was, and that the plan, the table and the check count
// the runs of a case.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { PARTS, REPEATS, REPEAT_PART_SECONDS, browserOf, envOf, asked, askedLines, casesOf, cell, filesFaults, matrix, planLines, repeatFault, table } from "../dev/e2e-commit.mjs";
import { ROOT, read } from "./helpers";

const SHA = "efb969c1927ebbc75cf4c81c66e8734093cb78c0";
const given = (more: Record<string, string> = {}) => ({ SHA, BY: "Ke 复核（web PR #1）", ...more });

const made: string[] = [];
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-commit-"));
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

describe("what a run is given, held to its rules", () => {
  it("a commit and who starts it are the whole suite, both projects, one worker and no retry", () => {
    expect(asked(given())).toEqual({ sha: SHA, project: "", files: [], grep: "", by: "Ke 复核（web PR #1）", repeat: 1, whole: true, args: ["--workers=1", "--retries=0"] });
  });

  it("how many times each case is run: nothing said, or 1, is once, and that is the run it was before this could be said", () => {
    const more = { FILES: "e2e/today.spec.ts", GREP: "W3", PROJECT: "phone" };
    expect(asked(given({ REPEAT_EACH: "" }))).toEqual(asked(given()));
    expect(asked(given({ REPEAT_EACH: "1" }))).toEqual(asked(given()));
    expect(asked(given({ ...more, REPEAT_EACH: "1" }))).toEqual(asked(given(more)));
    expect(askedLines(asked(given({ ...more, REPEAT_EACH: "1" })))).toEqual(askedLines(asked(given(more))));
    expect(askedLines(asked(given(more))).join("\n")).not.toMatch(/times|repeat/);
  });

  it("how many times each case is run: 2 to 100 is that many, and Playwright's arguments for the list of cases stay what they are without it", () => {
    const more = { FILES: "e2e/today.spec.ts", GREP: "W3", PROJECT: "phone" };
    expect(REPEATS).toBe(100);
    for (const times of ["2", "9", "10", "60", "99", "100"]) {
      const a = asked(given({ ...more, REPEAT_EACH: times }));
      expect(a.repeat).toBe(Number(times));
      // The times are not among the arguments: a list made with `--repeat-each` has every case that many times.
      expect(a.args).toEqual(asked(given(more)).args);
      expect(a).toEqual({ ...asked(given(more)), repeat: Number(times) });
    }
    // With the whole suite too: whether that is too long for a part is the plan's to say (`repeatFault`).
    expect(asked(given({ REPEAT_EACH: "2" }))).toMatchObject({ whole: true, repeat: 2, args: ["--workers=1", "--retries=0"] });
    const text = askedLines(asked(given({ ...more, REPEAT_EACH: "60" }))).join("\n");
    expect(text).toContain("Not the whole suite: `e2e/today.spec.ts`, the cases whose name has `W3`, the project `phone`.\n\nEach case 60 times, one after the other (Playwright's `--repeat-each=60`).\n\nStarted by: ");
  });

  it("one project alone is still the whole suite; a file or a `-g` is not", () => {
    expect(asked(given({ PROJECT: "phone" }))).toMatchObject({ whole: true, args: ["--workers=1", "--retries=0", "--project=phone"] });
    expect(asked(given({ FILES: "e2e/today.spec.ts" })).whole).toBe(false);
    expect(asked(given({ GREP: "W3" })).whole).toBe(false);
  });

  it("files are split at spaces and line breaks, each once, and go last; the `-g` is one word whatever it has in it", () => {
    const a = asked(given({ FILES: " e2e/today.spec.ts  e2e/web-286.spec.ts\ne2e/today.spec.ts ", GREP: "8. the signed-in devices; $(id) `x` --project=webkit-phone", PROJECT: "desktop" }));
    expect(a.files).toEqual(["e2e/today.spec.ts", "e2e/web-286.spec.ts"]);
    expect(a.args).toEqual(["--workers=1", "--retries=0", "--project=desktop", "--grep=8. the signed-in devices; $(id) `x` --project=webkit-phone", "e2e/today.spec.ts", "e2e/web-286.spec.ts"]);
  });

  it.each([
    ["no commit", { SHA: "" }],
    ["a short id", { SHA: "efb969c1" }],
    ["a branch's name", { SHA: "main" }],
    ["capital letters", { SHA: SHA.toUpperCase() }],
    ["41 digits", { SHA: `${SHA}0` }],
    ["a line after the id", { SHA: `${SHA}\nmain` }],
    ["a project there is not", { PROJECT: "webkit" }],
    ["a project of WebKit for the whole suite", { PROJECT: "webkit-phone" }],
    ["two projects", { PROJECT: "desktop phone" }],
    ["a file outside e2e/", { FILES: "tests/words.test.ts" }],
    ["a file under a folder of e2e/", { FILES: "e2e/more/today.spec.ts" }],
    ["a way out of e2e/", { FILES: "e2e/../playwright.config.ts" }],
    ["a file that is no case file", { FILES: "e2e/helpers.ts" }],
    ["an option where a file is to be", { FILES: "--project=webkit-phone" }],
    ["one good file and one that is not", { FILES: "e2e/today.spec.ts e2e/*.spec.ts" }],
    ["a `-g` of two lines", { GREP: "one\ntwo" }],
    ["a `-g` of 201 characters", { GREP: "x".repeat(201) }],
    ["nobody who starts it", { BY: "" }],
    ["only spaces for who starts it", { BY: "   " }],
    ["two lines for who starts it", { BY: "one\ntwo" }],
    ["241 characters for who starts it", { BY: "x".repeat(241) }],
    ["no times at all: 0", { REPEAT_EACH: "0" }],
    ["101 times", { REPEAT_EACH: "101" }],
    ["1000 times", { REPEAT_EACH: "1000" }],
    ["less than no times", { REPEAT_EACH: "-3" }],
    ["a part of a time", { REPEAT_EACH: "1.5" }],
    ["a whole number written with a point", { REPEAT_EACH: "3.0" }],
    ["a number written with an e", { REPEAT_EACH: "1e2" }],
    ["a number with a sign", { REPEAT_EACH: "+5" }],
    ["a number that begins with a nought", { REPEAT_EACH: "03" }],
    ["a number in words", { REPEAT_EACH: "ten" }],
    ["a number with a space after it", { REPEAT_EACH: "3 " }],
    ["a number with a space before it", { REPEAT_EACH: " 3" }],
    ["only a space where the times are to be", { REPEAT_EACH: " " }],
    ["a line after the times", { REPEAT_EACH: "3\n4" }],
    ["two numbers", { REPEAT_EACH: "3 4" }],
    ["an option where the times are to be", { REPEAT_EACH: "--repeat-each=3" }],
    ["times in digits that are not the ten of the keyboard", { REPEAT_EACH: "６０" }],
  ])("refuses %s", (_, more) => {
    expect(() => asked(given(more))).toThrow();
  });

  it("says in one plain line what the times may be, whatever was wrong with them", () => {
    for (const times of ["0", "101", "1.5", "ten", "3 ", "-3"]) expect(() => asked(given({ REPEAT_EACH: times }))).toThrow("repeat_each is to be a whole number from 1 to 100, in digits and nothing else, or left empty for once");
  });

  it("says what was asked, for the summary, with nothing that could end a cell or open a tag", () => {
    expect(askedLines(asked(given())).join("\n")).toContain(`The whole suite, both projects, in ${PARTS} parts.`);
    const text = askedLines(asked(given({ FILES: "e2e/today.spec.ts", GREP: "a | <b> `c`", BY: "one | <two>" }))).join("\n");
    expect(text).toContain("Not the whole suite: `e2e/today.spec.ts`, the cases whose name has `a \\| &lt;b> 'c'`, both projects.");
    expect(text).toContain("Started by: one \\| &lt;two>");
    expect(cell("a\nb | c")).toBe("a b \\| c");
  });
});

describe("a plan against the files asked for", () => {
  const units = ["[desktop] › today.spec.ts", "[phone] › today.spec.ts", "[desktop] › web-286.spec.ts"];

  it("is right when its files are the ones asked for, and when nothing was asked for by name", () => {
    expect(filesFaults(["e2e/today.spec.ts", "e2e/web-286.spec.ts"], units, "")).toEqual([]);
    expect(filesFaults([], units, "")).toEqual([]);
  });

  it("names a file that is in the plan and was not asked for", () => {
    expect(filesFaults(["e2e/today.spec.ts"], units, "")).toEqual(["web-286.spec.ts is in the plan and was not asked for"]);
  });

  it("names a file that was asked for and is in no part, unless a `-g` left it without a case", () => {
    expect(filesFaults(["e2e/today.spec.ts", "e2e/web-286.spec.ts", "e2e/digest.spec.ts"], units, "")).toEqual(["digest.spec.ts was asked for and no case of it is in the plan"]);
    expect(filesFaults(["e2e/today.spec.ts", "e2e/web-286.spec.ts", "e2e/digest.spec.ts"], units, "W3")).toEqual([]);
  });

  it("is the jobs' matrix, a part a job", () => {
    expect(matrix(1)).toEqual({ part: [1] });
    expect(matrix(PARTS)).toEqual({ part: [1, 2, 3, 4, 5] });
  });

  it("is said in the summary, part by part", () => {
    const text = planLines({ cases: 234, table: "dev/e2e-motion-seconds.tsv", parts: [{ units: 4, cases: 200, seconds: 253 }, { units: 1, cases: 34, seconds: 61 }] }).join("\n");
    expect(text).toContain("234 cases in 2 parts.");
    expect(text).toContain("| 1 | 4 | 200 | 4m13s |\n| 2 | 1 | 34 | 1m01s |");
    expect(planLines({ cases: 2, table: "t", parts: [{ units: 1, cases: 2, seconds: 1 }] })[0]).toContain("2 cases in 1 part.");
  });

  it("says in the summary how many times each case is run, and only when that is more than once", () => {
    const parts = [{ units: 1, cases: 2, seconds: 70 }];
    const once = planLines({ cases: 2, table: "t", parts });
    expect(once[0]).toBe("2 cases in 1 part. How long a part is expected to take is from `t`, the seconds each file took in a run before.");
    expect(planLines({ cases: 2, repeat: 1, table: "t", parts })).toEqual(once);
    const text = planLines({ cases: 2, repeat: 60, table: "t", parts });
    expect(text[0]).toBe("2 cases in 1 part. Each is run 60 times: 120 runs of cases, and a part is expected to take that many times as long. How long a part is expected to take is from `t`, the seconds each file took in a run before.");
    expect(text.slice(1)).toEqual(once.slice(1));
  });

  it("refuses a plan with repeats whose part is expected to take more than half an hour, and no plan without repeats", () => {
    expect(REPEAT_PART_SECONDS).toBe(1800);
    const plan = (seconds: number[], repeat?: number) => ({ cases: 2, ...(repeat === undefined ? {} : { repeat }), table: "t", parts: seconds.map((s) => ({ units: 1, cases: 1, seconds: s })) });
    // Without repeats a part is as long as it is: that was so before, and the whole suite's parts are what they are.
    expect(repeatFault(plan([4000, 9000]))).toBeNull();
    expect(repeatFault(plan([4000], 1))).toBeNull();
    expect(repeatFault(plan([35, 1800], 60))).toBeNull();
    expect(repeatFault(plan([35, 1801], 60))).toBe("repeat_each: 60 times these cases is expected to take about 30m01s in one part, and a part with repeats may be expected to take 30m00s at the most (its job is cut off at 45 minutes, with or without repeats): ask for fewer times, or for fewer cases");
    expect(repeatFault(plan([4000, 20], 100))).toContain("100 times these cases is expected to take about 66m40s in one part");
  });
});

/** A report as Playwright's `json` reporter writes it: one file, its cases, one of them in a `describe`. */
const report = (file: string, cases: [line: number, title: string, project: string, status: string][], duration: number) => ({
  stats: { duration },
  suites: [
    {
      title: file,
      file,
      specs: cases.slice(0, -1).map(([line, title, projectName, status]) => ({ title, file, line, column: 1, tests: [{ projectName, status }] })),
      suites: [{ title: "inside", file, specs: cases.slice(-1).map(([line, title, projectName, status]) => ({ title, file, line, column: 3, tests: [{ projectName, status }] })) }],
    },
  ],
});
const ONE = report("a.spec.ts", [[3, "first", "desktop", "expected"], [9, "second", "desktop", "unexpected"], [3, "first", "phone", "skipped"], [20, "deep", "phone", "expected"]], 125000);
const ONE_PLANNED = ["[desktop] › a.spec.ts:3:1 › first", "[desktop] › a.spec.ts:9:1 › second", "[phone] › a.spec.ts:3:1 › first", "[phone] › a.spec.ts:20:3 › inside › deep"];
const TWO_PLANNED = ["[desktop] › b.spec.ts:5:1 › third", "[phone] › b.spec.ts:5:1 › third"];

describe("the table of a run", () => {
  it("names a case as dev/e2e-whole.mjs does: project, file and place, the names from the outside in", () => {
    expect(casesOf(ONE).map((c) => c.line)).toEqual(ONE_PLANNED);
    expect(read("dev/e2e-whole.mjs")).toContain('line: `[${t.projectName}] › ${spec.file}:${spec.line}:${spec.column} › ${[...titles, spec.title].join(" › ")}`');
  });

  it("counts every planned case once, by part and by project, and names the red ones", () => {
    const TWO = report("b.spec.ts", [[5, "third", "desktop", "flaky"], [5, "third", "phone", "expected"]], 61000);
    // The last case of `report` goes into a `describe`: lay TWO's cases flat as the plan has them.
    TWO.suites[0].specs.push(...TWO.suites[0].suites[0].specs.map((s) => ({ ...s, column: 1 })));
    TWO.suites[0].suites = [];
    const t = table([{ planned: ONE_PLANNED, report: ONE }, { planned: TWO_PLANNED, report: TWO }]);
    expect(t.text).toContain("| 1 | 4 | 2 | 1 | 0 | 1 | 0 | 2m05s |\n| 2 | 2 | 1 | 0 | 1 | 0 | 0 | 1m01s |\n| all | 6 | 3 | 1 | 1 | 1 | 0 | 3m06s |");
    expect(t.text).toContain("| desktop | 3 | 1 | 1 | 1 | 0 | 0 |\n| phone | 3 | 2 | 0 | 0 | 1 | 0 |");
    expect(t.text).toContain("Red:\n\n- [desktop] › a.spec.ts:9:1 › second\n- [desktop] › b.spec.ts:5:1 › third\n");
    expect(t.text).not.toContain("have no result");
    expect(t.text).not.toContain("has no result");
    expect(t.all).toEqual({ planned: 6, passed: 3, red: 1, flaky: 1, skipped: 1, none: 0 });
  });

  it("says which part left no report, and counts its cases as without a result", () => {
    const t = table([{ planned: ONE_PLANNED, report: ONE }, { planned: TWO_PLANNED, report: null }]);
    expect(t.text).toContain("| 2 | 2 | 0 | 0 | 0 | 0 | 2 | no report |");
    expect(t.text).toContain("**2 cases have no result: a part was cut off or left no report.**");
    // And the part has a sentence of its own (ticket 964), before the count of all.
    expect(t.text).toContain("**Part 2 has no result: its job left no report, so nothing is known of its 2 cases. The job was cut off before the cases ended, or what they run in (the image, the browser, the app's build) did not come up; the log of the job of part 2 says which.**" + "\n\n**2 cases have no result");
    expect(t.text).not.toContain("**Part 1 has no result");
    expect(t.all.none).toBe(2);
  });

  it("counts a planned case the report does not have as without a result, and no case the plan does not have", () => {
    const t = table([{ planned: [...ONE_PLANNED, "[phone] › a.spec.ts:30:1 › never ran"], report: ONE }]);
    expect(t.all).toEqual({ planned: 5, passed: 2, red: 1, flaky: 0, skipped: 1, none: 1 });
    expect(table([{ planned: ONE_PLANNED.slice(0, 1), report: ONE }]).all).toEqual({ planned: 1, passed: 1, red: 0, flaky: 0, skipped: 0, none: 0 });
  });

  /** A report of a run with repeats: every case is there as many times as it ran, under its one line. */
  const repeated = (file: string, cases: [line: number, title: string, project: string, statuses: string[]][], duration: number) => ({
    stats: { duration },
    suites: [{ title: file, file, specs: cases.map(([line, title, projectName, statuses]) => ({ title, file, line, column: 1, tests: statuses.map((status) => ({ projectName, status })) })) }],
  });

  it("with repeats counts the runs of every planned case, and names a red case once with how many of its runs were red", () => {
    const planned = ["[phone] › a.spec.ts:3:1 › first", "[phone] › a.spec.ts:9:1 › second", "[desktop] › a.spec.ts:3:1 › first"];
    const ran = repeated("a.spec.ts", [[3, "first", "phone", ["expected", "unexpected", "expected", "unexpected"]], [9, "second", "phone", ["expected", "expected", "expected", "expected"]], [3, "first", "desktop", ["skipped", "skipped", "skipped", "skipped"]]], 8000);
    const t = table([{ planned, report: ran }], 4);
    expect(t.text).toBe(
      [
        "Each case 4 times: the numbers are of runs of cases.",
        "",
        "| part | runs | passed | red | red, then green | skipped | no result | the cases took |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
        "| 1 | 12 | 6 | 2 | 0 | 4 | 0 | 0m08s |",
        "| all | 12 | 6 | 2 | 0 | 4 | 0 | 0m08s |",
        "",
        "| project | runs | passed | red | red, then green | skipped | no result |",
        "|---|---:|---:|---:|---:|---:|---:|",
        "| phone | 8 | 6 | 2 | 0 | 0 | 0 |",
        "| desktop | 4 | 0 | 0 | 0 | 4 | 0 |",
        "",
        "Red:",
        "",
        "- [phone] › a.spec.ts:3:1 › first: red 2 of 4",
        "",
        "",
      ].join("\n"),
    );
    expect(t.all).toEqual({ planned: 12, passed: 6, red: 2, flaky: 0, skipped: 4, none: 0 });
    expect(t.reds).toEqual(["[phone] › a.spec.ts:3:1 › first: red 2 of 4"]);
  });

  it("with repeats counts a run the report does not have as without a result: a part cut off in the middle of its repeats", () => {
    const planned = ["[phone] › a.spec.ts:3:1 › first", "[phone] › a.spec.ts:9:1 › second"];
    const cut = repeated("a.spec.ts", [[3, "first", "phone", ["expected", "expected", "expected"]], [9, "second", "phone", ["expected"]]], 3000);
    const t = table([{ planned, report: cut }, { planned: ["[desktop] › b.spec.ts:5:1 › third"], report: null }], 3);
    expect(t.text).toContain("| 1 | 6 | 4 | 0 | 0 | 0 | 2 | 0m03s |\n| 2 | 3 | 0 | 0 | 0 | 0 | 3 | no report |\n| all | 9 | 4 | 0 | 0 | 0 | 5 | 0m03s |");
    expect(t.text).toContain("**5 runs of cases have no result: a part was cut off or left no report.**");
    // Only the part with no report at all has the sentence of its own; the one cut off on its way has a report.
    expect(t.text).toContain("**Part 2 has no result: its job left no report, so nothing is known of its 3 runs of cases. The job was cut off before the cases ended, or what they run in (the image, the browser, the app's build) did not come up; the log of the job of part 2 says which.**");
    expect(t.text).not.toContain("**Part 1 has no result");
    expect(t.text).not.toContain("Red:");
  });

  it("without repeats is, letter for letter, the table it was: said or not said, once is once", () => {
    const TWO = repeated("b.spec.ts", [[5, "third", "desktop", ["flaky"]], [5, "third", "phone", ["expected"]]], 61000);
    const parts = [{ planned: ONE_PLANNED, report: ONE }, { planned: TWO_PLANNED, report: TWO }, { planned: ["[phone] › c.spec.ts:1:1 › gone"], report: null }];
    expect(table(parts, 1).text).toBe(table(parts).text);
    expect(table(parts).text).toBe(
      [
        "| part | cases | passed | red | red, then green | skipped | no result | the cases took |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
        "| 1 | 4 | 2 | 1 | 0 | 1 | 0 | 2m05s |",
        "| 2 | 2 | 1 | 0 | 1 | 0 | 0 | 1m01s |",
        "| 3 | 1 | 0 | 0 | 0 | 0 | 1 | no report |",
        "| all | 7 | 3 | 1 | 1 | 1 | 1 | 3m06s |",
        "",
        "| project | cases | passed | red | red, then green | skipped | no result |",
        "|---|---:|---:|---:|---:|---:|---:|",
        "| desktop | 3 | 1 | 1 | 1 | 0 | 0 |",
        "| phone | 4 | 2 | 0 | 0 | 1 | 1 |",
        "",
        "Red:",
        "",
        "- [desktop] › a.spec.ts:9:1 › second",
        "- [desktop] › b.spec.ts:5:1 › third",
        "",
        "**Part 3 has no result: its job left no report, so nothing is known of its 1 cases. The job was cut off before the cases ended, or what they run in (the image, the browser, the app's build) did not come up; the log of the job of part 3 says which.**",
        "",
        "**1 cases have no result: a part was cut off or left no report.**",
        "",
        "",
      ].join("\n"),
    );
    expect(table(parts).reds).toEqual(["[desktop] › a.spec.ts:9:1 › second", "[desktop] › b.spec.ts:5:1 › third"]);
  });

  it("lists fifty red cases and says how many more there are", () => {
    const planned = Array.from({ length: 60 }, (_, i) => `[desktop] › a.spec.ts:${i + 1}:1 › case ${i + 1}`);
    const all = { stats: { duration: 1000 }, suites: [{ title: "a.spec.ts", file: "a.spec.ts", specs: planned.map((_, i) => ({ title: `case ${i + 1}`, file: "a.spec.ts", line: i + 1, column: 1, tests: [{ projectName: "desktop", status: "unexpected" }] })) }] };
    const t = table([{ planned, report: all }]);
    expect(t.text.match(/^- \[desktop\]/gm)).toHaveLength(50);
    expect(t.text).toContain("- and 10 more\n");
  });
});

describe("the script, started as the workflow starts it", () => {
  const start = (args: string[], env: Record<string, string>) => spawnSync("node", [path.join(ROOT, "dev/e2e-commit.mjs"), ...args], { encoding: "utf8", env: { PATH: process.env.PATH ?? "", ...env } });

  it("`asked` prints what was asked and ends with 0", () => {
    const ran = start(["asked"], given({ FILES: "e2e/today.spec.ts" }));
    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain(`### The browser cases of \`${SHA}\``);
    expect(ran.stdout).toContain("Not the whole suite: `e2e/today.spec.ts`, both projects.");
  });

  it("`asked` ends with 1 and one line of why, and prints nothing for the summary", () => {
    const ran = start(["asked"], given({ SHA: "main" }));
    expect(ran.status).toBe(1);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toBe("::error::sha is to be the full id of a commit: 40 hex digits, small letters\n");
  });

  it("`asked` refuses times that are not a whole number from 1 to 100 in one plain line, and prints nothing for the summary", () => {
    for (const times of ["0", "101", "2.5", "many"]) {
      const ran = start(["asked"], given({ FILES: "e2e/today.spec.ts", REPEAT_EACH: times }));
      expect(ran.status).toBe(1);
      expect(ran.stdout).toBe("");
      expect(ran.stderr).toBe("::error::repeat_each is to be a whole number from 1 to 100, in digits and nothing else, or left empty for once\n");
    }
    const ran = start(["asked"], given({ FILES: "e2e/today.spec.ts", REPEAT_EACH: "100" }));
    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain("Each case 100 times, one after the other (Playwright's `--repeat-each=100`).");
  });

  it("takes a project of WebKit with files or a `-g`, never for the whole suite, and says which browser the parts install (web#949)", () => {
    for (const project of ["webkit-desktop", "webkit-phone"]) {
      expect(asked(given({ PROJECT: project, FILES: "e2e/web-904.spec.ts" }))).toMatchObject({ whole: false, project, args: ["--workers=1", "--retries=0", `--project=${project}`, "e2e/web-904.spec.ts"] });
      expect(asked(given({ PROJECT: project, GREP: "the row" })).args).toEqual(["--workers=1", "--retries=0", `--project=${project}`, "--grep=the row"]);
      expect(() => asked(given({ PROJECT: project }))).toThrow(`project ${project} is to come with files or a grep: the whole suite is not run in WebKit`);
      expect(browserOf(project)).toBe("webkit");
      expect(envOf(asked(given({ PROJECT: project, GREP: "x" })).args)).toEqual({ KE_E2E_WEBKIT: "1" });
    }
    // Chromium, and nothing more in the environment, for everything a run could be given before.
    for (const project of ["", "desktop", "phone"]) {
      expect(browserOf(project)).toBe("chromium");
      expect(envOf(asked(given({ PROJECT: project, FILES: "e2e/today.spec.ts", GREP: "--project=webkit-phone" })).args)).toEqual({});
    }
    expect(envOf(undefined)).toEqual({});
    for (const [project, browser] of [["webkit-desktop", "webkit"], ["phone", "chromium"], ["", "chromium"]]) {
      const ran = start(["browser"], given({ PROJECT: project, FILES: "e2e/today.spec.ts" }));
      expect([ran.status, ran.stdout]).toEqual([0, `${browser}\n`]);
    }
    expect(start(["browser"], given({ PROJECT: "webkit-desktop" })).status).toBe(1);
    // And which image they run in (ticket 959): the one of this repository's own lock file for WebKit, none else.
    const version = JSON.parse(read("package-lock.json")).packages["node_modules/@playwright/test"].version;
    for (const [project, image] of [["webkit-desktop", `mcr.microsoft.com/playwright:v${version}-resolute`], ["webkit-phone", `mcr.microsoft.com/playwright:v${version}-resolute`], ["phone", ""], ["", ""]]) {
      const ran = start(["image", "."], given({ PROJECT: project, FILES: "e2e/today.spec.ts" }));
      expect([ran.status, ran.stdout], project).toEqual([0, `${image}\n`]);
    }
    // Without the commit's checkout it is not a command: the usage, and 2.
    expect(start(["image"], given({ PROJECT: "webkit-desktop", FILES: "e2e/today.spec.ts" })).status).toBe(2);
  });

  it("`plan` refuses what `asked` refuses, before it looks at the checkout", () => {
    const ran = start(["plan", path.join(temp(), "no-such-checkout"), temp()], given({ PROJECT: "firefox" }));
    expect(ran.status).toBe(1);
    expect(ran.stderr).toBe("::error::project is to be one of desktop, phone, webkit-desktop, webkit-phone, or left empty for desktop and phone\n");
  });

  it("`plan` refuses a file that is not in the commit's checkout, and leaves that checkout as it was", () => {
    const app = temp();
    fs.mkdirSync(path.join(app, "e2e"));
    fs.writeFileSync(path.join(app, "e2e/today.spec.ts"), "");
    const ran = start(["plan", app, temp()], given({ FILES: "e2e/today.spec.ts e2e/gone.spec.ts" }));
    expect(ran.status).toBe(1);
    expect(ran.stderr).toBe(`::error::files: e2e/gone.spec.ts is not a file of the commit ${SHA}\n`);
    expect(fs.readdirSync(app)).toEqual(["e2e"]);
  });

  /**
   * A checkout that `plan` can cut without Playwright: `dev/e2e-whole.mjs` asks `npx playwright test --list` for the
   * list of cases, and here an `npx` that stands first on the PATH answers with a list of one file in two projects.
   */
  const standIn = () => {
    const app = temp();
    fs.mkdirSync(path.join(app, "dev"));
    const list = { suites: [{ title: "one.spec.ts", file: "one.spec.ts", specs: [{ title: "a case", file: "one.spec.ts", line: 3, column: 1, tests: [{ projectName: "desktop", results: [], status: "skipped" }, { projectName: "phone", results: [], status: "skipped" }] }] }] };
    const bin = temp();
    fs.writeFileSync(path.join(bin, "npx"), `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(JSON.stringify(list))});\n`, { mode: 0o755 });
    return { app, env: given({ PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}` }) };
  };

  it("`plan` refuses a folder that has something in it and is not a plan's, and touches nothing of it or of the checkout", () => {
    const { app, env } = standIn();
    const dir = temp();
    fs.writeFileSync(path.join(dir, "notes.txt"), "not a plan\n");
    const ran = start(["plan", app, dir], env);
    expect(ran.status).toBe(1);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toBe(`::error::plan: ${dir} has something in it and no plan.json, so it is not a plan's folder: nothing of it is touched. Give a folder that is not there yet, an empty one, or a plan's from before\n`);
    expect(fs.readdirSync(dir)).toEqual(["notes.txt"]);
    expect(fs.readFileSync(path.join(dir, "notes.txt"), "utf8")).toBe("not a plan\n");
    expect(fs.readdirSync(path.join(app, "dev"))).toEqual([]);
  });

  it("`plan` refuses a file where its folder is to be, and leaves the file", () => {
    const { app, env } = standIn();
    const file = path.join(temp(), "plan");
    fs.writeFileSync(file, "a file\n");
    const ran = start(["plan", app, file], env);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toBe(`::error::plan: ${file} is not a folder: nothing of it is touched\n`);
    expect(fs.readFileSync(file, "utf8")).toBe("a file\n");
  });

  it("`plan` makes its folder anew when it is not there, when it is empty, and when it is a plan's from before", () => {
    const { app, env } = standIn();
    const dir = path.join(temp(), "plan");
    const planned = () => {
      const ran = start(["plan", app, dir], env);
      expect(ran.status).toBe(0);
      expect(ran.stdout).toBe('{"part":[1,2]}\n');
      expect(JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"))).toMatchObject({ args: ["--workers=1", "--retries=0"], cases: 2 });
      expect(fs.readFileSync(path.join(dir, "list.cases"), "utf8")).toBe("[desktop] › one.spec.ts:3:1 › a case\n[phone] › one.spec.ts:3:1 › a case\n");
      expect(fs.readFileSync(path.join(dir, "plan.md"), "utf8")).toContain("2 cases in 2 parts.");
    };
    // Not there yet, as in the workflow.
    planned();
    // The plan from before, with a file of it that the new plan does not write: it is gone, and the plan is as new.
    fs.writeFileSync(path.join(dir, "part-9.txt"), "[desktop] › gone.spec.ts\n");
    fs.writeFileSync(path.join(dir, "plan.json"), "{}");
    planned();
    expect(fs.readdirSync(dir).sort()).toEqual(["list.cases", "list.json", "part-1.cases", "part-1.txt", "part-2.cases", "part-2.txt", "plan.json", "plan.md"]);
    // Empty.
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    planned();
  });

  /**
   * A checkout whose cases can be planned AND "run" without Playwright. The `npx` that stands first on the PATH
   * writes every command it is given into `log`, a line a command; answers `--list` with the cases of the files in
   * a project that `--test-list` names (all of them without it), each once; and for a run writes the report those
   * cases would leave, each as many times as `--repeat-each` says, where PLAYWRIGHT_JSON_OUTPUT_NAME says. A list
   * that is given `--repeat-each` is answered as Playwright answers it: every case that many times under one line.
   */
  const runs = (seconds?: string) => {
    const app = temp();
    fs.mkdirSync(path.join(app, "dev"));
    fs.mkdirSync(path.join(app, "e2e"));
    fs.writeFileSync(path.join(app, "e2e/one.spec.ts"), "");
    if (seconds) fs.writeFileSync(path.join(app, "dev/e2e-whole-seconds.tsv"), seconds);
    const bin = temp();
    const log = path.join(bin, "commands.log");
    const npx = [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      "const argv = process.argv.slice(2);",
      `fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(argv) + "\\n");`,
      'const at = argv.indexOf("--test-list");',
      'const units = at < 0 ? null : fs.readFileSync(argv[at + 1], "utf8").split("\\n").filter(Boolean);',
      'const times = Number((argv.find((word) => word.startsWith("--repeat-each=")) ?? "=1").split("=")[1]);',
      'const listing = argv.includes("--list");',
      'const tests = ["desktop", "phone"].filter((project) => !units || units.includes(`[${project}] › one.spec.ts`)).flatMap((projectName) => Array.from({ length: times }, () => ({ projectName, results: listing ? [] : [{}], status: listing ? "skipped" : "expected" })));',
      'const report = JSON.stringify({ stats: { duration: 1000 }, suites: [{ title: "one.spec.ts", file: "one.spec.ts", specs: [{ title: "a case", file: "one.spec.ts", line: 3, column: 1, tests }] }] });',
      "if (listing) process.stdout.write(report);",
      "else fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, report);",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(bin, "npx"), npx, { mode: 0o755 });
    // BASE_URL: with it the part does not look whether a stand-in of the core listens at 8803 on this machine.
    const PATH = `${bin}${path.delimiter}${process.env.PATH ?? ""}`;
    const env = (more: Record<string, string> = {}) => given({ PATH, FILES: "e2e/one.spec.ts", BASE_URL: "http://127.0.0.1:9", ...more });
    const commands = () => fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as string[]);
    return { app, env, commands, PATH };
  };
  const check = (dir: string) => spawnSync("node", [path.join(ROOT, "dev/e2e-whole.mjs"), "check", dir], { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } });

  it("without `repeat_each` every command given to Playwright is the one it was, and so are the plan, the table and the check", () => {
    const { app, env, commands } = runs();
    const dir = path.join(temp(), "plan");
    const planned = start(["plan", app, dir], env());
    expect(planned.status).toBe(0);
    expect(planned.stdout).toBe('{"part":[1]}\n');
    // The plan as it was written before there were repeats: these keys, in this order, and no other.
    expect(fs.readFileSync(path.join(dir, "plan.json"), "utf8")).toBe(`${JSON.stringify({ args: ["--workers=1", "--retries=0", "e2e/one.spec.ts"], table: "dev/e2e-motion-seconds.tsv", cases: 2, parts: [{ units: 2, cases: 2, seconds: 2 }] }, null, 2)}\n`);
    expect(fs.readFileSync(path.join(dir, "plan.md"), "utf8")).not.toMatch(/times|repeat/);
    const part = start(["part", app, dir], env({ KE_E2E_PART: "1" }));
    expect(part.status).toBe(0);
    expect(part.stderr).toContain("e2e-whole: part 1 of 1: 2 cases, the same as planned; nothing listened at 8803\n");
    expect(commands()).toEqual([
      ["playwright", "test", "--list", "--reporter=json", "--workers=1", "--retries=0", "e2e/one.spec.ts"],
      ["playwright", "test", "--list", "--reporter=json", "--test-list", path.join(dir, "part-1.txt"), "--workers=1", "--retries=0", "e2e/one.spec.ts"],
      ["playwright", "test", "--test-list", path.join(dir, "part-1.txt"), "--reporter=list,json", "--output", path.join(dir, "out-1"), "--workers=1", "--retries=0", "e2e/one.spec.ts"],
    ]);
    // Said as 1, it is the same three commands and the same plan.
    const again = runs();
    const dirAgain = path.join(temp(), "plan");
    expect(start(["plan", again.app, dirAgain], again.env({ REPEAT_EACH: "1" })).status).toBe(0);
    expect(start(["part", again.app, dirAgain], again.env({ REPEAT_EACH: "1", KE_E2E_PART: "1" })).status).toBe(0);
    expect(again.commands().map((words) => words.map((word) => word.replace(dirAgain, dir)))).toEqual(commands());
    expect(fs.readFileSync(path.join(dirAgain, "plan.json"), "utf8")).toBe(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
    const made = start(["table", dir], {});
    expect(made.stdout).toContain("| part | cases | passed | red | red, then green | skipped | no result | the cases took |\n|---|---:|---:|---:|---:|---:|---:|---:|\n| 1 | 2 | 2 | 0 | 0 | 0 | 0 | 0m01s |");
    const checked = check(dir);
    expect(checked.status).toBe(0);
    expect(fs.readFileSync(path.join(dir, "check.txt"), "utf8")).toBe(
      "before (the list, `playwright test --list`): 2 cases\nafter (the reports of the 1 parts): 2 cases ran\nmissing: 0; ran more than once: 0; ran and not in the list: 0\nlist.cases and ran.cases are the same, line for line\nhow they ended: expected 2\n",
    );
  });

  it("with `repeat_each` the cases are listed and cut each once, only the run is given `--repeat-each`, and the table and the check count the runs", () => {
    const { app, env, commands } = runs();
    const dir = path.join(temp(), "plan");
    const planned = start(["plan", app, dir], env({ REPEAT_EACH: "3" }));
    expect(planned.status).toBe(0);
    expect(planned.stdout).toBe('{"part":[1]}\n');
    expect(JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"))).toEqual({ args: ["--workers=1", "--retries=0", "e2e/one.spec.ts"], repeat: 3, table: "dev/e2e-motion-seconds.tsv", cases: 2, parts: [{ units: 2, cases: 2, seconds: 7 }] });
    // The list of the plan has each case once: with the times in it there would be six lines, three and three alike.
    expect(fs.readFileSync(path.join(dir, "list.cases"), "utf8")).toBe("[desktop] › one.spec.ts:3:1 › a case\n[phone] › one.spec.ts:3:1 › a case\n");
    expect(fs.readFileSync(path.join(dir, "plan.md"), "utf8")).toContain("2 cases in 1 part. Each is run 3 times: 6 runs of cases, and a part is expected to take that many times as long.");
    // The part's job is given nothing but which part it is: the times are the plan's.
    const part = start(["part", app, dir], env({ KE_E2E_PART: "1" }));
    expect(part.status).toBe(0);
    expect(part.stderr).toContain("e2e-whole: part 1 of 1: 2 cases, the same as planned; nothing listened at 8803; each case is run 3 times\n");
    expect(commands()).toEqual([
      ["playwright", "test", "--list", "--reporter=json", "--workers=1", "--retries=0", "e2e/one.spec.ts"],
      ["playwright", "test", "--list", "--reporter=json", "--test-list", path.join(dir, "part-1.txt"), "--workers=1", "--retries=0", "e2e/one.spec.ts"],
      ["playwright", "test", "--test-list", path.join(dir, "part-1.txt"), "--reporter=list,json", "--output", path.join(dir, "out-1"), "--workers=1", "--retries=0", "e2e/one.spec.ts", "--repeat-each=3"],
    ]);
    const made = start(["table", dir], {});
    expect(made.status).toBe(0);
    expect(made.stdout).toContain("Each case 3 times: the numbers are of runs of cases.\n\n| part | runs | passed | red | red, then green | skipped | no result | the cases took |\n|---|---:|---:|---:|---:|---:|---:|---:|\n| 1 | 6 | 6 | 0 | 0 | 0 | 0 | 0m01s |");
    const checked = check(dir);
    expect(checked.status).toBe(0);
    expect(fs.readFileSync(path.join(dir, "check.txt"), "utf8")).toBe(
      "before (the list, `playwright test --list`): 2 cases, each to run 3 times\nafter (the reports of the 1 parts): 2 cases ran\nmissing: 0; ran more than 3 times: 0; ran fewer than 3 times: 0; ran and not in the list: 0\nlist.cases and ran.cases are the same, line for line\nhow they ended: expected 6\n",
    );
  });

  it("the check is red when a case ran fewer times than was asked for, or more", () => {
    const { app, env } = runs();
    const dir = path.join(temp(), "plan");
    expect(start(["plan", app, dir], env({ REPEAT_EACH: "3" })).status).toBe(0);
    expect(start(["part", app, dir], env({ KE_E2E_PART: "1" })).status).toBe(0);
    const file = path.join(dir, "part-1.json");
    const whole = JSON.parse(fs.readFileSync(file, "utf8"));
    const tests = whole.suites[0].specs[0].tests as { projectName: string }[];
    // One run of the phone's case is gone from the report: a part cut off before its last repeat.
    const less = structuredClone(whole);
    less.suites[0].specs[0].tests = tests.filter((t, i) => !(t.projectName === "phone" && i === tests.length - 1));
    fs.writeFileSync(file, JSON.stringify(less));
    let checked = check(dir);
    expect(checked.status).toBe(1);
    expect(fs.readFileSync(path.join(dir, "check.txt"), "utf8")).toContain("missing: 0; ran more than 3 times: 0; ran fewer than 3 times: 1; ran and not in the list: 0\n");
    expect(fs.readFileSync(path.join(dir, "check.txt"), "utf8")).toContain("fewer than 3 times: [phone] › one.spec.ts:3:1 › a case: 2 times\n");
    expect(start(["table", dir], {}).stdout).toContain("| 1 | 6 | 5 | 0 | 0 | 0 | 1 | 0m01s |");
    // One run more than was asked for.
    const more = structuredClone(whole);
    more.suites[0].specs[0].tests = [...tests, tests[0]];
    fs.writeFileSync(file, JSON.stringify(more));
    checked = check(dir);
    expect(checked.status).toBe(1);
    expect(fs.readFileSync(path.join(dir, "check.txt"), "utf8")).toContain("missing: 0; ran more than 3 times: 1; ran fewer than 3 times: 0; ran and not in the list: 0\n");
    expect(fs.readFileSync(path.join(dir, "check.txt"), "utf8")).toContain("more than 3 times: [desktop] › one.spec.ts:3:1 › a case: 4 times\n");
    // And as it was: every case three times.
    fs.writeFileSync(file, JSON.stringify(whole));
    expect(check(dir).status).toBe(0);
  });

  it("a report with a case twice is red for a plan without repeats, as it always was", () => {
    const { app, env } = runs();
    const dir = path.join(temp(), "plan");
    expect(start(["plan", app, dir], env()).status).toBe(0);
    expect(start(["part", app, dir], env({ KE_E2E_PART: "1" })).status).toBe(0);
    const file = path.join(dir, "part-1.json");
    const whole = JSON.parse(fs.readFileSync(file, "utf8"));
    whole.suites[0].specs[0].tests.push(whole.suites[0].specs[0].tests[0]);
    fs.writeFileSync(file, JSON.stringify(whole));
    expect(check(dir).status).toBe(1);
    const text = fs.readFileSync(path.join(dir, "check.txt"), "utf8");
    expect(text).toContain("missing: 0; ran more than once: 1; ran and not in the list: 0\n");
    expect(text).toContain("twice: [desktop] › one.spec.ts:3:1 › a case: 2 times\n");
  });

  it("`plan` refuses repeats that are expected to take a part more than half an hour, before any part is started; the same cases once are planned", () => {
    // A file that took 40 seconds a case before: a hundred times that is more than an hour a part.
    const slow = "one.spec.ts\tdesktop\t1\t40\none.spec.ts\tphone\t1\t40\n";
    const { app, env, commands } = runs(slow);
    const dir = path.join(temp(), "plan");
    const ran = start(["plan", app, dir], env({ REPEAT_EACH: "100" }));
    expect(ran.status).toBe(1);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toContain("::error::repeat_each: 100 times these cases is expected to take about 66m40s in one part, and a part with repeats may be expected to take 30m00s at the most (its job is cut off at 45 minutes, with or without repeats): ask for fewer times, or for fewer cases\n");
    // Nothing was run: Playwright was asked for lists and for nothing else, and there is no matrix for the parts.
    for (const words of commands()) expect(words).toContain("--list");
    expect(fs.existsSync(path.join(dir, "plan.md"))).toBe(false);
    // Twenty times is under half an hour a part, and is planned; once is planned whatever it takes.
    expect(start(["plan", app, dir], env({ REPEAT_EACH: "20" })).stdout).toBe('{"part":[1,2]}\n');
    expect(start(["plan", app, dir], env()).stdout).toBe('{"part":[1]}\n');
  });

  it("dev/e2e-whole.mjs takes the times from KE_E2E_WHOLE_REPEAT and from nowhere else, and refuses what is no whole number from 1", () => {
    const { app, PATH } = runs();
    fs.copyFileSync(path.join(ROOT, "dev/e2e-whole.mjs"), path.join(app, "dev/e2e-whole.mjs"));
    fs.copyFileSync(path.join(ROOT, "dev/e2e-motion-seconds.tsv"), path.join(app, "dev/e2e-motion-seconds.tsv"));
    const whole = (dir: string, more: Record<string, string>) => spawnSync("node", [path.join(app, "dev/e2e-whole.mjs"), "plan", dir, "--", "--workers=1"], { encoding: "utf8", env: { PATH, ...more } });
    for (const times of ["0", "-1", "2.5", "x", "3 ", "9".repeat(40)]) {
      const dir = path.join(temp(), "plan");
      const ran = whole(dir, { KE_E2E_WHOLE_REPEAT: times });
      expect(ran.status).toBe(2);
      expect(ran.stderr).toContain("it is to be a whole number from 1 in digits, or not set for once");
      expect(fs.existsSync(dir)).toBe(false);
    }
    const dir = path.join(temp(), "plan");
    expect(whole(dir, { KE_E2E_WHOLE_REPEAT: "1" }).status).toBe(0);
    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8")))).toEqual(["args", "table", "cases", "parts"]);
    const five = path.join(temp(), "plan");
    const ran = whole(five, { KE_E2E_WHOLE_REPEAT: "5" });
    expect(ran.status).toBe(0);
    expect(ran.stderr).toContain(", each case 5 times:\n");
    expect(JSON.parse(fs.readFileSync(path.join(five, "plan.json"), "utf8"))).toMatchObject({ args: ["--workers=1"], repeat: 5, cases: 2 });
  });

  it("`table` reads the plan and the parts' reports of a folder, and ends with 0 with a part's report missing", () => {
    const dir = temp();
    fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify({ args: [], table: "t", cases: 6, parts: [{ units: 2, cases: 4, seconds: 1 }, { units: 2, cases: 2, seconds: 1 }] }));
    fs.writeFileSync(path.join(dir, "part-1.cases"), `${ONE_PLANNED.join("\n")}\n`);
    fs.writeFileSync(path.join(dir, "part-2.cases"), `${TWO_PLANNED.join("\n")}\n`);
    fs.writeFileSync(path.join(dir, "part-1.json"), JSON.stringify(ONE));
    const ran = start(["table", dir], {});
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe(table([{ planned: ONE_PLANNED, report: ONE }, { planned: TWO_PLANNED, report: null }]).text);
  });

  it("says how it is used when it is given nothing it knows, and ends with 2", () => {
    const ran = start(["whole"], {});
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain("usage: node dev/e2e-commit.mjs asked | browser | image <app> | plan <app> <dir> | part <app> <dir> | table <dir>");
  });
});

describe("the workflow, as its ticket asks", () => {
  const text = read(".github/workflows/e2e-commit.yml");
  /** A job's own lines: from its name to the next job's. */
  const jobOf = (name: string) => {
    const from = text.indexOf(`\n  ${name}:\n`);
    const to = text.slice(from + 1).search(/\n {2}[a-z]+:\n/);
    expect(from).toBeGreaterThan(-1);
    return to < 0 ? text.slice(from) : text.slice(from, from + 1 + to);
  };
  /** Every script of a step, whether the step begins with its `run:` or has a name first. */
  const scripts = [...text.matchAll(/^ {6}(?:- | {2})run: (?:\|\n((?: {10}.*\n|\n)+)|(.*)\n)/gm)].map((m) => m[1] ?? m[2]);

  it("is started by hand and by nothing else", () => {
    const on = text.slice(text.indexOf("\non:\n") + 1, text.indexOf("\npermissions:\n"));
    expect(on.split("\n").filter((line) => /^ {2}\S/.test(line))).toEqual(["  workflow_dispatch:"]);
    // The other triggers are not so much as named, in a line or in a comment.
    expect(text).not.toMatch(/pull_request|schedule|cron|workflow_run|\bpush\b/);
  });

  it("has the three jobs, and ci.yml does not name it: no job there starts it or waits for it", () => {
    expect([...text.slice(text.indexOf("\njobs:\n")).matchAll(/^ {2}([a-z]+):$/gm)].map((m) => m[1])).toEqual(["plan", "part", "whole"]);
    expect(read(".github/workflows/ci.yml")).not.toContain("e2e-commit");
  });

  it("reads the code and may write nothing: one set of permissions, no token, no secret", () => {
    expect(text).toContain("\npermissions:\n  contents: read\n\njobs:\n");
    expect(text.match(/^ *permissions:$/gm)).toHaveLength(1);
    expect(text).not.toMatch(/: write\b/);
    expect(text).not.toMatch(/secrets\./);
    expect(text).not.toMatch(/GH_TOKEN|GITHUB_TOKEN|github\.token/);
  });

  it("leaves the run's token in no checkout, and keeps nothing of the commit for another run", () => {
    expect(text.match(/uses: actions\/checkout@v4\n {8}with:\n(?: {10}(?:ref|path): .*\n)+ {10}persist-credentials: false\n/g)).toHaveLength(text.match(/uses: actions\/checkout@/g)?.length ?? 0);
    expect(text.match(/uses: actions\/checkout@/g)).toHaveLength(5);
    expect(text).not.toMatch(/uses: actions\/cache@|uses: actions\/cache\/save@|^ +cache: /m);
    expect(jobOf("part").match(/uses: actions\/cache\/restore@v4/g)).toHaveLength(2);
    expect(text.match(/uses: actions\/cache\/restore@v4/g)).toHaveLength(2);
    // The commit is checked out where its cases are listed and run, and nowhere near the table.
    expect(jobOf("whole")).not.toContain("inputs.sha");
  });

  // The one tie to ci.yml that is real: this workflow writes no cache and reads the two that ci.yml's jobs keep.
  // When ci.yml changes a key, the key here is changed with it, or a run here finds nothing kept and fetches the
  // browser and the fonts every time.
  it("reads the browser and the fonts under the keys ci.yml keeps them under", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("          key: playwright-${{ runner.os }}-${{ hashFiles('package-lock.json') }}\n");
    expect(jobOf("part")).toContain("          key: playwright-${{ runner.os }}-${{ hashFiles('app/package-lock.json') }}\n");
    const fonts = "          key: fonts-noto-cjk-deb-${{ runner.os }}-${{ steps.image.outputs.os }}\n";
    expect(ci).toContain(fonts);
    expect(jobOf("part")).toContain(fonts);
  });

  it("puts what was typed into a script's environment, never into its text", () => {
    expect(scripts.length).toBeGreaterThan(8);
    for (const script of scripts) expect(script).not.toContain("${{");
    // The six things a run is given, under the names dev/e2e-commit.mjs reads them by, and where it reads them.
    const typed = "        env:\n          SHA: ${{ inputs.sha }}\n          FILES: ${{ inputs.files }}\n          GREP: ${{ inputs.grep }}\n          PROJECT: ${{ inputs.project }}\n          REPEAT_EACH: ${{ inputs.repeat_each }}\n          BY: ${{ inputs.by }}\n";
    expect(jobOf("plan").split(typed)).toHaveLength(3);
    expect(text.split(typed)).toHaveLength(3);
    // Apart from those, what was typed stands in the run's name and in the two places the commit is checked out.
    expect(text.replaceAll(typed, "").match(/inputs\.[a-z_]+/g)).toEqual(["inputs.sha", "inputs.files", "inputs.grep", "inputs.project", "inputs.project", "inputs.repeat_each", "inputs.repeat_each", "inputs.repeat_each", "inputs.by", "inputs.sha", "inputs.sha"]);
    // The jobs of the parts and of the table are given nothing that was typed but the commit: the times are the plan's.
    expect(jobOf("part").match(/inputs\.[a-z_]+/g)).toEqual(["inputs.sha"]);
    expect(jobOf("whole")).not.toMatch(/inputs\./);
  });

  it("takes how many times each case is run as one more thing a run may be given, not as one it must", () => {
    const on = text.slice(text.indexOf("\non:\n") + 1, text.indexOf("\npermissions:\n"));
    expect([...on.matchAll(/^ {6}([a-z_]+):$/gm)].map((m) => m[1])).toEqual(["sha", "files", "grep", "project", "repeat_each", "by"]);
    // Not to be given, a string like the others, and with nothing in it when it is not given: no `default:`.
    expect(on).toMatch(/\n {6}repeat_each:\n {8}description: ".*1 to 100.*--repeat-each.*"\n {8}required: false\n {8}type: string\n {6}by:\n/);
    expect(on).not.toMatch(/^ +default:/m);
    // The two that must be given are the two that had to be.
    expect([...on.matchAll(/^ {6}([a-z_]+):\n {8}description: .*\n {8}required: true$/gm)].map((m) => m[1])).toEqual(["sha", "by"]);
  });

  it("names a run as it did when the times are not given or are 1, and with them after that", () => {
    const name = text.split("\n").find((line) => line.startsWith("run-name: ")) ?? "";
    const times = "${{ inputs.repeat_each != '' && inputs.repeat_each != '1' && format(' x{0}', inputs.repeat_each) || '' }}";
    // The name with the one new piece taken out is, letter for letter, the name before web#336.
    expect(name.split(times)).toHaveLength(2);
    expect(name.replace(times, "")).toBe(
      "run-name: \"cases of ${{ inputs.sha }}${{ inputs.files == '' && inputs.grep == '' && ' the whole suite' || ' a list' }}${{ inputs.project && format(' {0}', inputs.project) || '' }} by ${{ inputs.by }}\"",
    );
  });

  it("gives no job more time for repeats, and names the jobs as it did: what a check is called does not change", () => {
    expect([...text.matchAll(/^ {4}timeout-minutes: (\d+)$/gm)].map((m) => m[1])).toEqual(["10", "45", "5"]);
    expect([...text.matchAll(/^ {4}name: (.*)$/gm)].map((m) => m[1])).toEqual(["which cases", '"part ${{ matrix.part }} of ${{ strategy.job-total }}"', "the table"]);
    expect(text.split("\n")[0]).toBe("name: e2e-commit");
    // The commands of the jobs are the ones they were: the times reach them through the environment and the plan.
    expect(jobOf("plan")).toContain('        run: node tool/dev/e2e-commit.mjs asked >> "$GITHUB_STEP_SUMMARY"\n');
    expect(jobOf("plan")).toContain('          node tool/dev/e2e-commit.mjs plan "$GITHUB_WORKSPACE/app" "$GITHUB_WORKSPACE/plan" > "$RUNNER_TEMP/matrix.json"\n');
    expect(jobOf("part")).toContain("        env:\n          KE_E2E_PART: ${{ matrix.part }}\n        run: node tool/dev/e2e-commit.mjs part");
    expect(jobOf("whole")).toContain("          node tool/dev/e2e-commit.mjs table plan > plan/table.md\n");
  });

  it("holds what was typed to its rules before the commit is checked out by it", () => {
    const plan = jobOf("plan");
    const rules = plan.indexOf("        run: node tool/dev/e2e-commit.mjs asked >> \"$GITHUB_STEP_SUMMARY\"\n");
    expect(rules).toBeGreaterThan(-1);
    expect(plan.indexOf("          ref: ${{ inputs.sha }}\n")).toBeGreaterThan(rules);
    expect(jobOf("part")).toContain("    needs: plan\n");
  });

  it("lets two runs go side by side: no run stops another, and a red part stops no other part", () => {
    expect(text).not.toMatch(/^\s*concurrency:|cancel-in-progress/m);
    expect(jobOf("part")).toContain("      fail-fast: false\n");
  });

  it("runs a part with the tool of imac's whole suite, and reads the parts with its check", () => {
    expect(jobOf("part")).toContain('        run: node tool/dev/e2e-commit.mjs part "$GITHUB_WORKSPACE/app" "$GITHUB_WORKSPACE/plan"\n');
    expect(read("dev/e2e-commit.mjs")).toContain('join(app, "dev/e2e-whole.mjs"), how, dir');
    expect(jobOf("whole")).toContain("          node tool/dev/e2e-whole.mjs check plan || code=$?\n");
    expect(jobOf("whole")).toContain('          exit "$code"\n');
  });

  it("asks for no motion, and for WebKit only when the run's project is one of WebKit's (web#949): else Chromium, as the review's whole suite on imac", () => {
    // The workflow names no such word: what Playwright's environment has is the script's to say (`envOf`).
    expect(text).not.toMatch(/KE_E2E_MOTION|KE_E2E_WEBKIT|BASE_URL:/);
    const part = jobOf("part");
    expect(jobOf("plan")).toContain("      browser: ${{ steps.plan.outputs.browser }}\n");
    expect(jobOf("plan")).toContain('          echo "browser=$(node tool/dev/e2e-commit.mjs browser)" >> "$GITHUB_OUTPUT"\n');
    // Chromium's three steps as they were, unless the browser is WebKit; WebKit's one step only then.
    expect(part).toContain("      - if: needs.plan.outputs.browser != 'webkit'\n        run: npx playwright install --only-shell chromium\n        working-directory: app\n");
    expect(part).toContain("      - if: needs.plan.outputs.browser != 'webkit'\n        uses: actions/cache/restore@v4\n        with:\n          path: ~/.cache/ms-playwright\n");
    expect(part).toContain("      - name: the fonts and the browser of this run\n        if: needs.plan.outputs.browser != 'webkit'\n");
    // WebKit is the image's (ticket 959): the part runs in the image the plan named, which is the one ci.yml
    // names for its job of WebKit, and nothing is installed for it. Chromium's parts have no image.
    expect(jobOf("plan")).toContain("      image: ${{ steps.plan.outputs.image }}\n");
    expect(jobOf("plan")).toContain('          echo "image=$(node tool/dev/e2e-commit.mjs image "$GITHUB_WORKSPACE/app")" >> "$GITHUB_OUTPUT"\n');
    expect(part).toContain("    runs-on: ubuntu-latest\n");
    expect(part).toContain("    container: ${{ needs.plan.outputs.image }}\n");
    expect(text).not.toMatch(/playwright install[^\n]*webkit|--with-deps/);
    expect(part).toContain("      - name: WebKit, in place of Chromium\n        if: needs.plan.outputs.browser == 'webkit'\n        timeout-minutes: 3\n        working-directory: app\n        env:\n          IMAGE: ${{ needs.plan.outputs.image }}\n        run: |\n          git config --global --add safe.directory \"$GITHUB_WORKSPACE/app\"\n          echo \"the image of this job: $IMAGE\"\n");
    // What is the runner's own (the fonts put there with sudo) is Chromium's alone.
    expect(part).toContain("      - name: Chinese fonts\n        if: needs.plan.outputs.browser != 'webkit'\n");
    expect(read(".github/workflows/ci.yml")).toContain("    container: mcr.microsoft.com/playwright:v${{ needs.playwright-version.outputs.version }}-resolute\n");
    // The log has the browser's own name and version, from the browser.
    expect(part).toContain("console.log(`the cases of this part run in: ${b.browserType().name()} ${b.version()}`)");
    expect(part.match(/needs\.plan\.outputs\.browser != 'webkit'/g)).toHaveLength(6);
    expect(part.match(/needs\.plan\.outputs\.browser == 'webkit'/g)).toHaveLength(1);
  });

  it("is in the documents with a command to copy, and with what stays on imac and why", () => {
    const doc = read("docs/e2e-commit.md");
    expect(doc).toContain('gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>"');
    // How many times each case is run: the name to give it by, a command to copy, and what it may be.
    expect(doc).toContain("| `repeat_each` |");
    expect(doc).toContain("-f repeat_each=60");
    expect(doc).toContain("1 到 100");
    for (const kept of ["real-core.spec.ts", "web-434-webkit.spec.ts", "web-574-page.spec.ts", "web-586-page.spec.ts", "web-604-page.spec.ts"]) expect(doc).toContain(`\`${kept}\``);
    expect(read("docs/e2e-lock.md")).toContain("docs/e2e-commit.md");
  });

  it("says, where it is started from and in its own file, which commits it is to be started for", () => {
    expect(read("docs/e2e-commit.md")).toContain("只给信得过的提交起");
    expect(text).toContain("# Start it only for a commit you trust: it runs that commit's own code.\n");
  });
});
