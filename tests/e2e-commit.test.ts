// web#722: the browser cases of one commit on machines of GitHub's (.github/workflows/e2e-commit.yml), and what its
// jobs call (dev/e2e-commit.mjs). What is held here: what a run may be given, that a plan is of the files asked for,
// the table of a run, and what the workflow may do. The cases themselves are not run here.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { PARTS, asked, askedLines, casesOf, cell, filesFaults, matrix, planLines, table } from "../dev/e2e-commit.mjs";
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
    expect(asked(given())).toEqual({ sha: SHA, project: "", files: [], grep: "", by: "Ke 复核（web PR #1）", whole: true, args: ["--workers=1", "--retries=0"] });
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
    ["a third project", { PROJECT: "webkit-phone" }],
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
  ])("refuses %s", (_, more) => {
    expect(() => asked(given(more))).toThrow();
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
    expect(t.all).toEqual({ planned: 6, passed: 3, red: 1, flaky: 1, skipped: 1, none: 0 });
  });

  it("says which part left no report, and counts its cases as without a result", () => {
    const t = table([{ planned: ONE_PLANNED, report: ONE }, { planned: TWO_PLANNED, report: null }]);
    expect(t.text).toContain("| 2 | 2 | 0 | 0 | 0 | 0 | 2 | no report |");
    expect(t.text).toContain("**2 cases have no result: a part was cut off or left no report.**");
    expect(t.all.none).toBe(2);
  });

  it("counts a planned case the report does not have as without a result, and no case the plan does not have", () => {
    const t = table([{ planned: [...ONE_PLANNED, "[phone] › a.spec.ts:30:1 › never ran"], report: ONE }]);
    expect(t.all).toEqual({ planned: 5, passed: 2, red: 1, flaky: 0, skipped: 1, none: 1 });
    expect(table([{ planned: ONE_PLANNED.slice(0, 1), report: ONE }]).all).toEqual({ planned: 1, passed: 1, red: 0, flaky: 0, skipped: 0, none: 0 });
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

  it("`plan` refuses what `asked` refuses, before it looks at the checkout", () => {
    const ran = start(["plan", path.join(temp(), "no-such-checkout"), temp()], given({ PROJECT: "webkit-phone" }));
    expect(ran.status).toBe(1);
    expect(ran.stderr).toBe("::error::project is to be desktop or phone, or left empty for both\n");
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
    expect(ran.stderr).toContain("usage: node dev/e2e-commit.mjs asked | plan <app> <dir> | part <app> <dir> | table <dir>");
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
    // The five things a run is given, under the names dev/e2e-commit.mjs reads them by, and where it reads them.
    const typed = "        env:\n          SHA: ${{ inputs.sha }}\n          FILES: ${{ inputs.files }}\n          GREP: ${{ inputs.grep }}\n          PROJECT: ${{ inputs.project }}\n          BY: ${{ inputs.by }}\n";
    expect(jobOf("plan").split(typed)).toHaveLength(3);
    expect(text.split(typed)).toHaveLength(3);
    // Apart from those, what was typed stands in the run's name and in the two places the commit is checked out.
    expect(text.replaceAll(typed, "").match(/inputs\.[a-z]+/g)).toEqual(["inputs.sha", "inputs.files", "inputs.grep", "inputs.project", "inputs.project", "inputs.by", "inputs.sha", "inputs.sha"]);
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

  it("asks for no motion and no WebKit: the two projects of Chromium, as the review's whole suite on imac", () => {
    expect(text).not.toMatch(/KE_E2E_MOTION|KE_E2E_WEBKIT|BASE_URL:/);
    expect(jobOf("part")).toContain("      - run: npx playwright install --only-shell chromium\n");
  });

  it("is in the documents with a command to copy, and with what stays on imac and why", () => {
    const doc = read("docs/e2e-commit.md");
    expect(doc).toContain('gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>"');
    for (const kept of ["real-core.spec.ts", "web-434-webkit.spec.ts", "web-574-page.spec.ts", "web-586-page.spec.ts", "web-604-page.spec.ts"]) expect(doc).toContain(`\`${kept}\``);
    expect(read("docs/e2e-lock.md")).toContain("docs/e2e-commit.md");
  });

  it("says, where it is started from and in its own file, which commits it is to be started for", () => {
    expect(read("docs/e2e-commit.md")).toContain("只给信得过的提交起");
    expect(text).toContain("# Start it only for a commit you trust: it runs that commit's own code.\n");
  });
});
